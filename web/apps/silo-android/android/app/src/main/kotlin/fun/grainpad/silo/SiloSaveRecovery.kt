package `fun`.grainpad.silo

/**
 * The Android-free part of the file save (SiloFileSave.kt): the durable record of the one open save, and what happens to it after the
 * activity or the whole process ended in the middle. JVM unit tested (src/test). No Android, no JSON library, no crypto here.
 *
 * The record is rewritten (atomically) at every phase change and deleted when the save ends, so after any restart there is exactly one
 * answer: keep waiting for a picker result the system will still deliver, or finish now. Finishing never reports "saved" unless the
 * destination's full content was read back (bounded to the announced size) and hashed equal; anything else is "failed / interrupted",
 * a partial destination is deleted, the private files and the record are discarded, and the busy state is free again.
 */
enum class SavePhase { RECEIVING, PICKING, WRITING }

data class SaveRecord(val id: String, val name: String, val size: Long, val sha256: String, val phase: SavePhase, val destination: String?) {
    fun encode(): String = listOf("silo-save-v1", id, name, size.toString(), sha256, phase.name, destination ?: "").joinToString("\n")

    companion object {
        private val ID = Regex("^[A-Za-z0-9-]{1,64}$")
        private val NAME = Regex("^[A-Za-z0-9._-]{1,120}$")
        private val SHA = Regex("^[0-9a-f]{64}$")

        fun decode(text: String): SaveRecord? {
            val parts = text.split("\n")
            if (parts.size != 7 || parts[0] != "silo-save-v1") return null
            val phase = SavePhase.entries.firstOrNull { it.name == parts[5] } ?: return null
            val size = parts[3].toLongOrNull() ?: return null
            val destination = parts[6].ifEmpty { null }
            if (!ID.matches(parts[1]) || !NAME.matches(parts[2]) || size < 1) return null
            if (phase != SavePhase.RECEIVING && !SHA.matches(parts[4])) return null
            if (phase == SavePhase.WRITING && destination == null) return null
            if (destination != null && (destination.length > 2048 || destination.any { it.isWhitespace() })) return null
            return SaveRecord(parts[1], parts[2], size, parts[4], phase, destination)
        }
    }
}

data class SaveOutcome(val status: String, val reason: String)

/** The file operations recovery needs; the Android implementation bounds every one with a cancellation signal and a deadline. */
interface SaveFiles {
    /** The verified private copy of the file exists (it is only created complete, after its length and hash were checked). */
    fun stagedComplete(id: String): Boolean
    /** Writes the private copy to the destination, replacing what is there; stops before the next buffer once `alive` is false.
     * Throws on any failure or timeout. */
    fun copyStaged(id: String, destination: String, alive: () -> Boolean)
    /** SHA-256 (hex) of the destination, reading at most size + 1 bytes; null if unreadable, cancelled, or longer than size. */
    fun destinationHash(destination: String, size: Long): String?
    fun deleteDestination(destination: String)
    /** Deletes the private files of this operation, and the record only while it is still this operation's record. */
    fun discard(id: String)
}

/**
 * The one save of this PROCESS (not of an activity: a recreated activity finds the same holder). Every holder gets its own generation;
 * a released generation is stale for good, so a worker that outlived its operation (timed out, or replaced) can never act for it again.
 */
class SaveLane {
    private var holder = 0L
    private var last = 0L
    /** A new generation, or null while another save holds the lane. */
    @Synchronized fun claim(): Long? { if (holder != 0L) return null; last++; holder = last; return holder }
    @Synchronized fun holds(generation: Long) = generation != 0L && holder == generation
    /** True only for the first release while `generation` still held the lane. */
    @Synchronized fun release(generation: Long): Boolean { if (!holds(generation)) return false; holder = 0L; return true }
    @Synchronized fun busy() = holder != 0L
}

/** Where SaveRun runs things; Android: the main Handler and a plain thread. Tests: a manual clock. */
interface SaveScheduler {
    fun post(task: Runnable)
    fun postDelayed(task: Runnable, delayMs: Long)
    fun cancel(task: Runnable)
    fun thread(name: String, body: Runnable)
}

object SaveRun {
    /**
     * Runs blocking provider work for lane holder `generation` on a thread of its own, under a hard deadline that does NOT wait for that
     * thread: at the deadline `timedOut` runs (on the scheduler) whatever the provider is doing, even if it never returns. Exactly one of
     * `done` / `timedOut` runs, and only while `generation` still holds the lane; a late result is dropped. `work` gets the fence `alive`,
     * false from the moment the operation is settled, and must check it before every touch of the destination or the record.
     */
    fun <T> start(lane: SaveLane, generation: Long, deadlineMs: Long, scheduler: SaveScheduler, name: String,
                  work: (alive: () -> Boolean) -> T, done: (T?) -> Unit, timedOut: () -> Unit,
                  exited: java.util.concurrent.CountDownLatch? = null) {
        val settled = java.util.concurrent.atomic.AtomicBoolean(false)
        val alive = { !settled.get() && lane.holds(generation) }
        val deadline = Runnable { if (settled.compareAndSet(false, true) && lane.holds(generation)) timedOut() }
        scheduler.postDelayed(deadline, deadlineMs)
        scheduler.thread(name, Runnable {
            val result = try { work(alive) } catch (_: Throwable) { null } finally { exited?.countDown() }
            scheduler.post(Runnable { scheduler.cancel(deadline); if (settled.compareAndSet(false, true) && lane.holds(generation)) done(result) })
        })
    }
}

object SaveCall {
    /**
     * One provider call with its own deadline. At the deadline `cancel` (Android: CancellationSignal.cancel and closing the held
     * descriptor) runs on a throwaway thread, never on the scheduler's (main) thread: a cancel or close that blocks can hold neither
     * the UI nor the operation deadline.
     */
    fun <T> bounded(scheduler: SaveScheduler, deadlineMs: Long, cancel: () -> Unit, work: () -> T): T {
        val timer = Runnable { scheduler.thread("silo-file-save-cancel", Runnable { try { cancel() } catch (_: Throwable) { } }) }
        scheduler.postDelayed(timer, deadlineMs)
        try { return work() } finally { scheduler.cancel(timer) }
    }
}

/**
 * The write and recovery phases of a save, Android-free (SiloFileSave wires the content provider, the main Handler and the grant).
 * An operation that times out is ended at once (its lane is free, saves to other destinations proceed), but its destination Uri is
 * QUARANTINED: a new save to that same Uri is refused ("destination-busy") until the old worker has truly exited and the old cleanup
 * has run. The cleanup deletes the destination only while the quarantine still names the abandoned generation, then lifts it.
 */
class SaveController(private val lane: SaveLane, private val scheduler: SaveScheduler, private val files: SaveFiles,
                     private val releaseGrant: (String) -> Unit) {
    private val quarantine = HashMap<String, Long>()
    fun quarantined(destination: String) = synchronized(quarantine) { quarantine.containsKey(destination) }

    /** `finished(status, reason, keepGrant)` runs exactly once, on the scheduler (or at once, if the destination is refused). */
    fun write(generation: Long, record: SaveRecord, deadlineMs: Long, finished: (String, String, Boolean) -> Unit) {
        val destination = record.destination ?: run { finished("failed", "write", false); return }
        // keepGrant: the grant on that Uri is still needed by the abandoned save's cleanup.
        if (quarantined(destination)) { finished("failed", "destination-busy", true); return }
        run(generation, destination, deadlineMs, "silo-file-save-write",
            work = { alive -> SaveRecovery.writeAndVerify(record, destination, files, copy = true, alive = alive) },
            done = { ok -> if (ok == true) finished("saved", "saved", false) else finished("failed", "write", false) },
            timedOut = { finished("failed", "timeout", true) })
    }

    /** After a restart (SaveRecovery.reconcile), under the same deadline and quarantine. */
    fun recover(generation: Long, record: SaveRecord, recreated: Boolean, deadlineMs: Long, finished: (SaveOutcome, Boolean) -> Unit) {
        // A stale record of a save that timed out in THIS process (its cleanup is still pending): its Uri belongs to that cleanup.
        // Before any provider or file access: never write, verify, delete or report it here.
        if (record.destination != null && quarantined(record.destination)) { finished(SaveRecovery.interrupted, true); return }
        run(generation, record.destination, deadlineMs, "silo-file-save-recover",
            work = { alive -> SaveRecovery.reconcile(record, recreated, files, alive) ?: SaveRecovery.interrupted },
            done = { outcome -> finished(outcome ?: SaveRecovery.interrupted, false) },
            timedOut = { finished(SaveOutcome("failed", "timeout"), record.destination != null) })
    }

    private fun <T> run(generation: Long, destination: String?, deadlineMs: Long, name: String, work: (() -> Boolean) -> T,
                        done: (T?) -> Unit, timedOut: () -> Unit) {
        val exited = java.util.concurrent.CountDownLatch(1)
        SaveRun.start(lane, generation, deadlineMs, scheduler, name, work, done,
            timedOut = { if (destination != null) abandon(generation, destination, exited); timedOut() }, exited = exited)
    }

    private fun abandon(generation: Long, destination: String, exited: java.util.concurrent.CountDownLatch) {
        synchronized(quarantine) { quarantine[destination] = generation }
        scheduler.thread("silo-file-save-abandon", Runnable {
            exited.await()   // the old IO has truly finished (if the provider never returns, the Uri stays quarantined)
            if (synchronized(quarantine) { quarantine[destination] == generation }) {
                try { files.deleteDestination(destination) } catch (_: Exception) { }
                try { releaseGrant(destination) } catch (_: Exception) { }
            }
            synchronized(quarantine) { if (quarantine[destination] == generation) quarantine.remove(destination) }
        })
    }
}

/** What onCreate does with a save. */
enum class RestoreAction {
    /** No record: clean the private folder. */
    CLEAN,
    /** This process still holds the save (the activity was recreated, the process lived): keep that one owner; start nothing. */
    ADOPT,
    /** Recreated from saved state while the picker was open: its result is still delivered to the new activity. */
    WAIT_FOR_PICKER,
    /** The process that held the save is gone: finish or report it now (SaveRecovery.reconcile, under its own deadline). */
    RECONCILE,
}

object SaveRecovery {
    val interrupted = SaveOutcome("failed", "interrupted")

    /** Writes and verifies; the one rule for both a normal write and a resumed one. Never throws. A writer whose `alive` fence has
     * dropped (its operation timed out or was taken over) touches the destination no further: no copy, no read-back, no delete. */
    fun writeAndVerify(record: SaveRecord, destination: String, files: SaveFiles, copy: Boolean, alive: () -> Boolean = { true }): Boolean {
        val verified = try {
            if (copy) { if (!alive()) return false; files.copyStaged(record.id, destination, alive) }
            if (!alive()) return false
            files.destinationHash(destination, record.size) == record.sha256
        } catch (_: Exception) { false }
        if (!alive()) return false
        if (!verified) try { files.deleteDestination(destination) } catch (_: Exception) { }
        return verified
    }

    fun restoreAction(record: SaveRecord?, processHoldsSave: Boolean, recreated: Boolean, staged: Boolean): RestoreAction = when {
        processHoldsSave -> RestoreAction.ADOPT
        record == null -> RestoreAction.CLEAN
        record.phase == SavePhase.PICKING && recreated && staged -> RestoreAction.WAIT_FOR_PICKER
        else -> RestoreAction.RECONCILE
    }

    /**
     * After a restart. `recreated` is true only when the system recreated the activity from saved state, which is when a pending
     * picker result is still delivered; after a fresh start (crash, process killed with no saved state) no result will come.
     * Returns null to keep waiting for the picker; otherwise the operation is over and its files are discarded.
     */
    fun reconcile(record: SaveRecord, recreated: Boolean, files: SaveFiles, alive: () -> Boolean = { true }): SaveOutcome? {
        val discard = { if (alive()) files.discard(record.id) }
        when (record.phase) {
            SavePhase.RECEIVING -> { discard(); return interrupted }
            SavePhase.PICKING -> {
                if (recreated && files.stagedComplete(record.id)) return null
                discard(); return interrupted
            }
            SavePhase.WRITING -> {
                val destination = record.destination ?: run { discard(); return interrupted }
                val verified = writeAndVerify(record, destination, files, copy = files.stagedComplete(record.id), alive = alive)
                discard()
                return if (verified) SaveOutcome("saved", "resumed") else interrupted
            }
        }
    }
}
