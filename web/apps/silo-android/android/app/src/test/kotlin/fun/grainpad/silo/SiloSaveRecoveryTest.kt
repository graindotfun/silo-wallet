package `fun`.grainpad.silo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.MessageDigest
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/** What a restart does with an open save: recreation and termination during copy and during read-back, a picker that never answers,
 * an oversized or stalled provider. A fake provider keeps destination bytes in memory and can fail or stall on demand. */
class SiloSaveRecoveryTest {
    private val content = ByteArray(1_300_000) { (it * 31).toByte() }
    private val sha = MessageDigest.getInstance("SHA-256").digest(content).joinToString("") { "%02x".format(it) }
    private val dest = "content://provider/document/42"

    private class Fake(val content: ByteArray) : SaveFiles {
        var staged = true
        val destinations = mutableMapOf<String, ByteArray>()
        var failCopy = false
        var extraBytes = 0
        var stall = false
        val discarded = mutableListOf<String>()
        val deleted = mutableListOf<String>()
        override fun stagedComplete(id: String) = staged
        override fun copyStaged(id: String, destination: String, alive: () -> Boolean) {
            if (failCopy) { destinations[destination] = content.copyOf(content.size / 2); throw java.io.IOException("provider failed mid-copy") }
            destinations[destination] = content + ByteArray(extraBytes)
        }
        override fun destinationHash(destination: String, size: Long): String? {
            if (stall) return null   // the Android implementation's deadline cancels the read and reports null
            val bytes = destinations[destination] ?: return null
            if (bytes.size.toLong() > size) return null   // read at most size + 1 bytes
            if (bytes.size.toLong() != size) return null
            return MessageDigest.getInstance("SHA-256").digest(bytes).joinToString("") { "%02x".format(it) }
        }
        override fun deleteDestination(destination: String) { deleted.add(destination); destinations.remove(destination) }
        override fun discard(id: String) { discarded.add(id); staged = false }
    }

    private fun record(phase: SavePhase, destination: String? = null) = SaveRecord("s1-7", "silo-backup.json", content.size.toLong(), if (phase == SavePhase.RECEIVING) "" else sha, phase, destination)

    @Test fun recordRoundTripsAndRefusesDamage() {
        val r = record(SavePhase.WRITING, dest)
        assertEquals(r, SaveRecord.decode(r.encode()))
        assertEquals(record(SavePhase.RECEIVING), SaveRecord.decode(record(SavePhase.RECEIVING).encode()))
        assertNull(SaveRecord.decode(r.encode().replace("WRITING", "DONE")))
        assertNull(SaveRecord.decode(record(SavePhase.WRITING, null).encode()))
        assertNull(SaveRecord.decode(r.encode().replace(sha, "zz")))
        assertNull(SaveRecord.decode("garbage"))
    }

    @Test fun terminatedDuringCopyResumesFromTheVerifiedPrivateCopyAndVerifies() {
        val files = Fake(content).apply { destinations[dest] = content.copyOf(1000) }   // the copy was cut off
        assertEquals(SaveOutcome("saved", "resumed"), SaveRecovery.reconcile(record(SavePhase.WRITING, dest), recreated = false, files = files))
        assertTrue(files.destinations[dest]!!.contentEquals(content)); assertEquals(listOf("s1-7"), files.discarded)
    }

    @Test fun terminatedDuringCopyWithAFailingProviderIsInterruptedAndThePartialFileIsDeleted() {
        val files = Fake(content).apply { failCopy = true }
        assertEquals(SaveRecovery.interrupted, SaveRecovery.reconcile(record(SavePhase.WRITING, dest), recreated = true, files = files))
        assertEquals(listOf(dest), files.deleted); assertFalse(files.destinations.containsKey(dest)); assertEquals(listOf("s1-7"), files.discarded)
    }

    @Test fun recreatedDuringReadBackVerifiesAgainNeverAssumesSaved() {
        val complete = Fake(content).apply { staged = false; destinations[dest] = content.copyOf() }   // copy done, read-back cut off, staging gone
        assertEquals(SaveOutcome("saved", "resumed"), SaveRecovery.reconcile(record(SavePhase.WRITING, dest), recreated = true, files = complete))
        val partial = Fake(content).apply { staged = false; destinations[dest] = content.copyOf(10) }
        assertEquals(SaveRecovery.interrupted, SaveRecovery.reconcile(record(SavePhase.WRITING, dest), recreated = true, files = partial))
        assertEquals(listOf(dest), partial.deleted)
    }

    @Test fun anOversizedOrStalledProviderFails() {
        val oversized = Fake(content).apply { extraBytes = 1 }
        assertFalse(SaveRecovery.writeAndVerify(record(SavePhase.WRITING, dest), dest, oversized, copy = true)); assertEquals(listOf(dest), oversized.deleted)
        val stalled = Fake(content).apply { stall = true }
        assertFalse(SaveRecovery.writeAndVerify(record(SavePhase.WRITING, dest), dest, stalled, copy = true))
        assertTrue(SaveRecovery.writeAndVerify(record(SavePhase.WRITING, dest), dest, Fake(content), copy = true))
    }

    @Test fun aPickerFreesTheBusyStateUnlessTheSystemWillStillDeliverItsResult() {
        val waiting = Fake(content)
        assertNull("recreated from saved state: the result is still coming", SaveRecovery.reconcile(record(SavePhase.PICKING), recreated = true, files = waiting))
        assertTrue(waiting.discarded.isEmpty())
        val fresh = Fake(content)
        assertEquals(SaveRecovery.interrupted, SaveRecovery.reconcile(record(SavePhase.PICKING), recreated = false, files = fresh)); assertEquals(listOf("s1-7"), fresh.discarded)
        val noCopy = Fake(content).apply { staged = false }
        assertEquals(SaveRecovery.interrupted, SaveRecovery.reconcile(record(SavePhase.PICKING), recreated = true, files = noCopy))
    }

    @Test fun anInterruptedTransferIsDiscarded() {
        val files = Fake(content)
        assertEquals(SaveRecovery.interrupted, SaveRecovery.reconcile(record(SavePhase.RECEIVING), recreated = true, files = files)); assertEquals(listOf("s1-7"), files.discarded)
    }

    /** The main thread of SaveRun, by hand: posts run at once on the posting thread, deadlines fire only when the test says so. */
    private class Clock : SaveScheduler {
        val deadlines = mutableListOf<Runnable>()
        val threads = mutableListOf<Thread>()
        override fun post(task: Runnable) { synchronized(this) { task.run() } }
        override fun postDelayed(task: Runnable, delayMs: Long) { synchronized(this) { deadlines.add(task) } }
        override fun cancel(task: Runnable) { synchronized(this) { deadlines.remove(task) } }
        override fun thread(name: String, body: Runnable) { Thread(body, name).apply { isDaemon = true; threads.add(this); start() } }
        fun fire() { val due = synchronized(this) { deadlines.toList().also { deadlines.clear() } }; synchronized(this) { due.forEach { it.run() } } }
    }

    /** A provider that blocks inside a call and never returns (it ignores cancellation), counting every call made to it. */
    private class Stalling(val content: ByteArray, val stallIn: String) : SaveFiles {
        val entered = CountDownLatch(1)
        val never = CountDownLatch(1)          // never counted down: the provider truly never returns
        val calls = java.util.Collections.synchronizedList(mutableListOf<String>())
        private fun stall(call: String) { if (call == stallIn) { entered.countDown(); never.await() } }
        override fun stagedComplete(id: String) = true
        override fun copyStaged(id: String, destination: String, alive: () -> Boolean) { calls.add("copy"); stall("copy") }
        override fun destinationHash(destination: String, size: Long): String? { calls.add("hash"); stall("hash"); return "0".repeat(64) }
        override fun deleteDestination(destination: String) { calls.add("delete"); stall("delete") }
        override fun discard(id: String) { calls.add("discard") }
    }

    private fun stalledLaneIsReleasedAtTheDeadline(stallIn: String) {
        val lane = SaveLane(); val clock = Clock(); val files = Stalling(content, stallIn)
        val generation = lane.claim()!!
        var done = 0; var timedOut = 0
        SaveRun.start(lane, generation, 1_000, clock, "test-writer",
            work = { alive -> SaveRecovery.writeAndVerify(record(SavePhase.WRITING, dest), dest, files, copy = true, alive = alive) },
            done = { done++ }, timedOut = { timedOut++; lane.release(generation) })
        assertTrue("the provider is blocked in $stallIn", files.entered.await(5, TimeUnit.SECONDS))
        assertTrue(lane.busy())
        clock.fire()                                                     // the deadline, while the provider is still blocked
        assertEquals(1, timedOut); assertEquals(0, done)
        assertFalse("the lane is free although the worker never returned", lane.busy())
        val next = lane.claim(); assertTrue("a new save gets the lane", next != null && next != generation)
        assertTrue("the worker is still stuck in the provider", clock.threads.single().isAlive)
        clock.fire(); assertEquals(1, timedOut); assertEquals(0, done)
        assertTrue(lane.holds(next!!))
    }

    // Blocker 2: the lane is released on the deadline whatever the provider does; tested where a real provider can hang.
    @Test fun aProviderThatNeverReturnsFromTheCopyCannotKeepTheLaneBusy() = stalledLaneIsReleasedAtTheDeadline("copy")
    @Test fun aProviderThatNeverReturnsFromTheReadBackCannotKeepTheLaneBusy() = stalledLaneIsReleasedAtTheDeadline("hash")
    @Test fun aProviderThatNeverReturnsFromDeleteDocumentCannotKeepTheLaneBusy() = stalledLaneIsReleasedAtTheDeadline("delete")

    @Test fun aLateResultAfterTheDeadlineIsIgnoredByGeneration() {
        val lane = SaveLane(); val clock = Clock(); val release = CountDownLatch(1); val entered = CountDownLatch(1)
        val generation = lane.claim()!!
        var done = 0; var timedOut = 0
        SaveRun.start(lane, generation, 1_000, clock, "test-writer", work = { _ -> entered.countDown(); release.await(); true },
            done = { done++ }, timedOut = { timedOut++; lane.release(generation) })
        assertTrue(entered.await(5, TimeUnit.SECONDS)); clock.fire()
        val next = lane.claim()!!
        release.countDown(); clock.threads.single().join(5_000)
        assertEquals(0, done); assertEquals(1, timedOut); assertTrue("the new holder keeps the lane", lane.holds(next))
    }

    // Blocker 3: a recreated activity in the same process adopts the one open save; it never starts a second writer.
    @Test fun aRecreatedActivityAdoptsTheSaveThisProcessHoldsAndStartsNoSecondWriter() {
        val writing = record(SavePhase.WRITING, dest)
        assertEquals(RestoreAction.ADOPT, SaveRecovery.restoreAction(writing, processHoldsSave = true, recreated = true, staged = true))
        assertEquals(RestoreAction.ADOPT, SaveRecovery.restoreAction(record(SavePhase.PICKING), processHoldsSave = true, recreated = true, staged = true))
        assertEquals(RestoreAction.RECONCILE, SaveRecovery.restoreAction(writing, processHoldsSave = false, recreated = true, staged = true))
        assertEquals(RestoreAction.WAIT_FOR_PICKER, SaveRecovery.restoreAction(record(SavePhase.PICKING), processHoldsSave = false, recreated = true, staged = true))
        assertEquals(RestoreAction.CLEAN, SaveRecovery.restoreAction(null, processHoldsSave = false, recreated = false, staged = false))
        // And the lane itself refuses a second holder while the first is live.
        val lane = SaveLane(); val first = lane.claim()!!
        assertNull(lane.claim()); assertTrue(lane.holds(first))
    }

    /** A provider whose copy writes buffer by buffer (checking the fence, as the Android copy loop does) and can be paused mid-copy. */
    private class Pausable(val content: ByteArray) : SaveFiles {
        val paused = CountDownLatch(1)
        val resume = CountDownLatch(1)
        val touches = java.util.Collections.synchronizedList(mutableListOf<String>())
        override fun stagedComplete(id: String) = true
        override fun copyStaged(id: String, destination: String, alive: () -> Boolean) {
            for (i in 0 until 8) {
                if (!alive()) throw java.io.IOException("superseded")
                touches.add("write $destination #$i")
                if (i == 3) { paused.countDown(); resume.await() }
            }
        }
        override fun destinationHash(destination: String, size: Long): String? { touches.add("read $destination"); return null }
        override fun deleteDestination(destination: String) { touches.add("delete $destination") }
        override fun discard(id: String) { touches.add("discard $id") }
    }

    // Blocker 3: recreation while writing; once the old writer's operation is over and a new owner holds the lane (a new save to the
    // same place, or the recovery that a new owner runs), the old writer must not touch the file or the record again.
    @Test fun afterATakeoverTheOldWriterTouchesNeitherTheFileNorTheRecord() {
        val lane = SaveLane(); val clock = Clock(); val files = Pausable(content)
        val old = lane.claim()!!
        var oldDone = 0
        SaveRun.start(lane, old, 1_000, clock, "old-writer",
            work = { alive -> SaveRecovery.reconcile(record(SavePhase.WRITING, dest), recreated = true, files = files, alive = alive) },
            done = { oldDone++ }, timedOut = { lane.release(old) })
        assertTrue("the old writer is mid-copy", files.paused.await(5, TimeUnit.SECONDS))
        clock.fire()                                         // its operation ends (deadline); the lane is free
        val successor = lane.claim()!!                       // the new owner takes over
        val before = files.touches.toList()
        files.resume.countDown(); clock.threads.single().join(5_000)
        assertEquals("not one more write, read, delete or discard by the old writer", before, files.touches.toList())
        assertEquals(0, oldDone); assertTrue(lane.holds(successor))
    }

    /** The scheduler with deadlines keyed by delay, so the per-call deadline (SaveCall) and the operation deadline fire separately. */
    private class TimedClock : SaveScheduler {
        private val deadlines = mutableListOf<Pair<Long, Runnable>>()
        val threads = java.util.Collections.synchronizedList(mutableListOf<Thread>())
        override fun post(task: Runnable) { synchronized(this) { task.run() } }
        override fun postDelayed(task: Runnable, delayMs: Long) { synchronized(this) { deadlines.add(delayMs to task) } }
        override fun cancel(task: Runnable) { synchronized(this) { deadlines.removeAll { it.second === task } } }
        override fun thread(name: String, body: Runnable) { Thread(body, name).apply { isDaemon = true; threads.add(this); start() } }
        fun fire(delayMs: Long) = synchronized(this) { val due = deadlines.filter { it.first == delayMs }; deadlines.removeAll(due); due.forEach { it.second.run() } }
    }

    /**
     * A provider with one stalled destination, written through SaveCall.bounded exactly like the Android copy: the stalled call ignores
     * cancellation and its cancel callback (signal.cancel / close) itself blocks. Other destinations work normally.
     */
    private inner class Provider(val clock: TimedClock, val stalled: String) : SaveFiles {
        val cancelEntered = CountDownLatch(1); val cancelBlock = CountDownLatch(1)
        val oldIoEntered = CountDownLatch(1); val oldIo = CountDownLatch(1)
        val stored = java.util.concurrent.ConcurrentHashMap<String, ByteArray>()
        val deleted = java.util.Collections.synchronizedList(mutableListOf<String>())
        val grantsReleased = java.util.Collections.synchronizedList(mutableListOf<String>())
        @Volatile var stalling = true
        val calls = java.util.Collections.synchronizedList(mutableListOf<String>())
        override fun stagedComplete(id: String): Boolean { calls.add("staged $id"); return true }
        override fun copyStaged(id: String, destination: String, alive: () -> Boolean) =
            SaveCall.bounded(clock, CALL_MS, cancel = { cancelEntered.countDown(); cancelBlock.await() }) {
                calls.add("copy $destination")
                if (destination == stalled && stalling) { oldIoEntered.countDown(); oldIo.await(); stored[destination] = content.copyOf(10) }
                else stored[destination] = content.copyOf()
            }
        override fun destinationHash(destination: String, size: Long): String? { calls.add("hash $destination")
            return stored[destination]?.takeIf { it.size.toLong() == size }?.let { MessageDigest.getInstance("SHA-256").digest(it).joinToString("") { b -> "%02x".format(b) } } }
        override fun deleteDestination(destination: String) { calls.add("delete $destination"); deleted.add(destination); stored.remove(destination) }
        override fun discard(id: String) { calls.add("discard $id") }
    }

    // Reviewer's bypass: after a timeout, a recreation reads the stale WRITING record (its queued deletion has not run yet) and recovers
    // it. On a quarantined Uri recovery must not touch the provider or the files at all and must never report saved.
    @Test fun recoveringAStaleRecordOnAQuarantinedUriTouchesNothingAndIsNeverSaved() {
        val clock = TimedClock(); val lane = SaveLane(); val provider = Provider(clock, dest)
        val controller = SaveController(lane, clock, provider) { provider.grantsReleased.add(it) }
        val old = lane.claim()!!
        var oldResult: Triple<String, String, Boolean>? = null
        val stale = writing("s1-1", dest)
        controller.write(old, stale, OP_MS) { s, r, keep -> lane.release(old); oldResult = Triple(s, r, keep) }
        assertTrue(provider.oldIoEntered.await(5, TimeUnit.SECONDS))
        clock.fire(OP_MS)                                   // timed out; the old IO is still stalled, the Uri is quarantined
        assertEquals(Triple("failed", "timeout", true), oldResult); assertTrue(controller.quarantined(dest))
        // The recreated activity recovers the stale record (same id, same Uri), as SiloFileSave.restore does.
        provider.stalling = false                           // a recovery write, if one happened, would now succeed and verify
        val before = provider.calls.toList()
        val recovery = lane.claim()!!
        var recovered: Pair<SaveOutcome, Boolean>? = null
        controller.recover(recovery, stale, recreated = true, deadlineMs = OP_MS) { outcome, keep -> lane.release(recovery); recovered = outcome to keep }
        assertEquals(SaveRecovery.interrupted to true, recovered)
        assertEquals("zero provider or file touches by the recovery", before, provider.calls.toList())
        assertTrue(clock.threads.none { it.name == "silo-file-save-recover" })
        // The old cleanup runs: it removes only the abandoned save's own partial file; nothing was ever reported saved for that Uri.
        provider.oldIo.countDown(); provider.cancelBlock.countDown()
        waitFor { !controller.quarantined(dest) }
        assertEquals(listOf(dest), provider.deleted.toList())
        // A retry to that Uri after the cleanup saves, and the destination survives: no late old cleanup is left to delete it.
        val retry = lane.claim()!!
        var retried: Triple<String, String, Boolean>? = null
        controller.write(retry, writing("s1-5", dest), OP_MS) { s, r, keep -> lane.release(retry); retried = Triple(s, r, keep) }
        waitFor { retried != null }
        clock.threads.toList().forEach { it.join(5_000) }
        assertEquals(Triple("saved", "saved", false), retried)
        assertTrue(provider.stored[dest]!!.contentEquals(content)); assertEquals(listOf(dest), provider.deleted.toList())
    }

    private fun writing(id: String, destination: String) = SaveRecord(id, "silo-backup.json", content.size.toLong(), sha, SavePhase.WRITING, destination)

    // The Android wiring of a stalled provider: cancel/close blocked off main, a second save completes meanwhile, and the abandoned Uri
    // is quarantined until the old IO and its cleanup ended, so a late cleanup can never delete a successful retry to the same Uri.
    @Test fun aBlockedCancelNeverHoldsTheDeadlineAndALateCleanupNeverDeletesARetry() {
        val clock = TimedClock(); val lane = SaveLane(); val provider = Provider(clock, dest)
        val controller = SaveController(lane, clock, provider) { provider.grantsReleased.add(it) }
        val results = java.util.Collections.synchronizedList(mutableListOf<Pair<String, Triple<String, String, Boolean>>>())
        fun save(label: String, id: String, destination: String) {
            val generation = lane.claim()!!
            controller.write(generation, writing(id, destination), OP_MS) { s, r, keep -> lane.release(generation); results.add(label to Triple(s, r, keep)) }
        }
        save("old", "s1-1", dest)
        assertTrue(provider.oldIoEntered.await(5, TimeUnit.SECONDS))
        // 1. The per-call deadline runs the real cancellation callback, which blocks; firing it returns at once (main is not blocked).
        val firing = Thread { clock.fire(CALL_MS) }.apply { start(); join(2_000) }
        assertFalse("the main thread is not held by a blocking cancel/close", firing.isAlive)
        assertTrue(provider.cancelEntered.await(5, TimeUnit.SECONDS))
        // The operation deadline still fires and ends the old save, while its cancel and its IO are both still blocked.
        clock.fire(OP_MS)
        assertEquals(listOf("old" to Triple("failed", "timeout", true)), results.toList())
        assertTrue(controller.quarantined(dest))
        // 2. A second save to a DISTINCT destination completes while the old cancel and IO are blocked.
        val other = "content://provider/document/43"
        save("second", "s1-2", other)
        waitFor { results.size == 2 }
        assertEquals("second" to Triple("saved", "saved", false), results[1])
        // 4a. A retry to the SAME Uri is refused while it is quarantined, and does not take the grant away from the old cleanup.
        save("retry-early", "s1-3", dest)
        assertEquals("retry-early" to Triple("failed", "destination-busy", true), results[2])
        assertTrue(provider.deleted.isEmpty())
        // 3. Release the old cleanup: the old IO returns (late, partial), its cancel ends; the cleanup deletes only that Uri, then lifts.
        provider.stalling = false; provider.oldIo.countDown(); provider.cancelBlock.countDown()
        waitFor { !controller.quarantined(dest) }
        assertEquals(listOf(dest), provider.deleted.toList()); assertEquals(listOf(dest), provider.grantsReleased.toList())
        assertTrue("the distinct destination is untouched", provider.stored[other]!!.contentEquals(content))
        // 4b. Now a retry to the same Uri succeeds, and nothing from the old save touches it afterwards.
        save("retry", "s1-4", dest)
        waitFor { results.size == 4 }
        assertEquals("retry" to Triple("saved", "saved", false), results[3])
        clock.threads.toList().forEach { it.join(5_000) }
        assertTrue("the retry survives the old save's late cleanup", provider.stored[dest]!!.contentEquals(content))
        assertEquals(listOf(dest), provider.deleted.toList())
    }

    private fun waitFor(condition: () -> Boolean) {
        val until = System.currentTimeMillis() + 5_000
        while (!condition()) { assertTrue("timed out waiting", System.currentTimeMillis() < until); Thread.sleep(5) }
    }

    private companion object { const val CALL_MS = 1_000L; const val OP_MS = 5_000L }
}
