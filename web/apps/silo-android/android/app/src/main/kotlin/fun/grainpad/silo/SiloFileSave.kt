package `fun`.grainpad.silo

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.DocumentsContract
import android.util.Base64
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.webkit.JavaScriptReplyProxy
import org.json.JSONObject
import java.io.Closeable
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicReference

/**
 * Saving a file the page generated (the encrypted backup file, receipts) with a TRUE result for that one operation.
 *
 * Protocol (shell.js), for one operation id; one chunk in flight, so in-flight bytes are bounded by one 512 KiB chunk:
 *   {method: "save-begin", id, name, type, size, chunks}            answered {method: "save-ack", id, index: -1}
 *   {method: "save-chunk", id, index, data(base64), sha256}          answered {method: "save-ack", id, index}
 *   {method: "save-end", id}
 *   {method: "save-hello"}  (page load)  answered with the outcome of a save that ended while no page was there, if any
 * and at any point the operation can end with {method: "save-result", id, status, reason}. Each chunk's SHA-256 is checked before it
 * is appended to a private file (noBackupFilesDir; its content is the already passphrase-sealed file); the whole-file SHA-256 is computed
 * here, incrementally (platform MessageDigest). Then the system "save as" picker opens; the chosen place is written and read back (at
 * most size + 1 bytes, with a cancellation signal and a deadline, on a thread of its own so a stalled provider never blocks later saves).
 * Status "saved" only if the read-back hash matches; otherwise "cancelled", "busy" or "failed" with a reason, and a partial destination
 * is deleted. Private files are deleted in every outcome.
 *
 * Restarts: a record of the open save (phase, size, hash, and the destination once picked) is rewritten at every phase change; see
 * SiloSaveRecovery.kt for what a restart does with it. The page that asked is gone after a restart, so the outcome is shown as a system
 * message and handed to the next page that says hello.
 *
 * One owner per PROCESS: the open save, its lane generation and the file operations live in the companion, not in the activity, so an
 * activity recreated while a save is being written adopts that same save and never starts a second writer on the same Uri. Every
 * provider call runs under SaveRun: a hard operation deadline releases the lane even if the provider never returns, and a worker that
 * outlived its generation touches neither the destination nor the record again.
 */
class SiloFileSave(private val activity: ComponentActivity) {
    private class Op(var record: SaveRecord, val chunks: Int, var reply: JavaScriptReplyProxy?, val generation: Long) {
        var next = 0
        var received = 0L
        val digest: MessageDigest = MessageDigest.getInstance("SHA-256")
        var out: FileOutputStream? = null
        var touched = SystemClock.elapsedRealtime()
        var recovering = false
    }

    // Registered per activity (the system delivers a pending picker result to the recreated activity's launcher); everything else is
    // the process-wide state in the companion.
    private val launcher = activity.registerForActivityResult(ActivityResultContracts.CreateDocument("application/octet-stream")) { uri -> picked(uri) }

    /** From onCreate. A save interrupted by a restart is finished or reported here; see SaveRecovery.restoreAction and reconcile. */
    fun restore(state: Bundle?) {
        app = activity.applicationContext
        val live = op
        val record = readRecord()
        when (SaveRecovery.restoreAction(record, live != null, state != null, record?.let { staged(it.id).isFile } == true)) {
            RestoreAction.ADOPT -> {
                // Same process, new activity: the one owner continues and nothing new is started. The page that asked is gone, so the
                // outcome goes to the next page that says hello; a transfer from that page can never complete and ends now.
                val o = live!!; o.reply = null
                if (o.record.phase == SavePhase.RECEIVING) finish(o, "failed", "interrupted")
            }
            RestoreAction.CLEAN -> dir.listFiles()?.forEach { it.delete() }
            RestoreAction.WAIT_FOR_PICKER -> { val generation = lane.claim() ?: return; op = Op(record!!, 0, null, generation) }
            RestoreAction.RECONCILE -> {
                val generation = lane.claim() ?: return
                // Finished off the main thread; until then a new save is answered "busy", and never for longer than the deadline.
                val placeholder = Op(record!!, 0, null, generation).apply { recovering = true }; op = placeholder
                controller.recover(generation, record, state != null, operationDeadline(record.size)) { outcome, keepGrant ->
                    finish(placeholder, outcome.status, outcome.reason, keepGrant) }
            }
        }
    }

    /** Kept for MainActivity's delimited block; the state lives in the record file, which also survives a process that was killed. */
    fun saveState(@Suppress("UNUSED_PARAMETER") state: Bundle) { }

    fun request(message: JSONObject, reply: JavaScriptReplyProxy) {
        if (message.optString("method") == "save-hello") { recovered?.let { (id, outcome) -> recovered = null; result(reply, id, outcome.status, outcome.reason) }; return }
        val id = message.optString("id").takeIf { ID.matches(it) } ?: return
        when (message.optString("method")) {
            "save-begin" -> begin(id, message, reply)
            "save-chunk" -> chunk(id, message, reply)
            "save-end" -> end(id)
        }
    }

    private fun begin(id: String, message: JSONObject, reply: JavaScriptReplyProxy) {
        op?.let { current ->
            if (current.recovering) { result(reply, id, "busy", "busy"); return }
            else if (current.record.phase == SavePhase.RECEIVING && current.reply != null && SystemClock.elapsedRealtime() - current.touched > STALE_MS) finish(current, "failed", "stale")
            // A picker restored after a recreation gets its result when the activity starts, before the page can ask again; a page that
            // asks while it is still pending means that result is never coming, so the old save ends as interrupted instead of "busy" forever.
            else if (current.record.phase == SavePhase.PICKING && current.reply == null) finish(current, "failed", "interrupted")
            else { result(reply, id, "busy", "busy"); return }
        }
        val size = message.optLong("size", -1)
        val chunks = message.optInt("chunks", -1)
        if (size > MAX_BYTES) { result(reply, id, "failed", "too-large"); return }
        if (size < 1 || chunks.toLong() != (size + CHUNK - 1) / CHUNK) { result(reply, id, "failed", "invalid"); return }
        val name = message.optString("name").replace(Regex("[^A-Za-z0-9._-]"), "_").take(120).ifEmpty { "silo-file" }
        val generation = lane.claim() ?: run { result(reply, id, "busy", "busy"); return }
        val o = Op(SaveRecord(id, name, size, "", SavePhase.RECEIVING, null), chunks, reply, generation)
        op = o
        io.execute {
            val ok = try { persist(o.record); o.out = FileOutputStream(partial(id)); true } catch (_: Exception) { false }
            main.post { if (op === o) { if (ok) ack(reply, id, -1) else finish(o, "failed", "write") } }
        }
    }

    private fun chunk(id: String, message: JSONObject, reply: JavaScriptReplyProxy) {
        val o = op?.takeIf { it.record.id == id && it.record.phase == SavePhase.RECEIVING && it.reply != null } ?: return
        val index = message.optInt("index", -1)
        if (index != o.next) { finish(o, "failed", "order"); return }
        val bytes = try { Base64.decode(message.optString("data"), Base64.DEFAULT) } catch (_: Exception) { null }
        if (bytes == null || bytes.isEmpty() || bytes.size > CHUNK) { finish(o, "failed", "invalid"); return }
        if (hex(MessageDigest.getInstance("SHA-256").digest(bytes)) != message.optString("sha256")) { finish(o, "failed", "corrupt"); return }
        o.next++; o.touched = SystemClock.elapsedRealtime()
        io.execute {
            val ok = try {
                if (o.received + bytes.size > o.record.size) false
                else { (o.out ?: throw IOException()).write(bytes); o.digest.update(bytes); o.received += bytes.size; true }
            } catch (_: Exception) { false }
            main.post { if (op === o) { if (ok) ack(reply, id, index) else finish(o, "failed", "size") } }
        }
    }

    private fun end(id: String) {
        val o = op?.takeIf { it.record.id == id && it.record.phase == SavePhase.RECEIVING && it.reply != null } ?: return
        if (o.next != o.chunks) { finish(o, "failed", "size"); return }
        io.execute {
            val picking = try {
                o.out?.close(); o.out = null
                if (o.received != o.record.size || !partial(id).renameTo(staged(id))) null
                else o.record.copy(sha256 = hex(o.digest.digest()), phase = SavePhase.PICKING).also { persist(it) }
            } catch (_: Exception) { null }
            main.post {
                if (op !== o) return@post
                if (picking == null) { finish(o, "failed", "corrupt"); return@post }
                o.record = picking
                try { launcher.launch(o.record.name) } catch (_: Exception) { finish(o, "failed", "picker") }
            }
        }
    }

    private fun picked(uri: Uri?) {
        val o = op?.takeIf { it.record.phase == SavePhase.PICKING } ?: return
        if (uri == null) { finish(o, "cancelled", "cancelled"); return }
        // The grant must outlive this process, so a restart can still finish or delete what was written there.
        try { app.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (_: Exception) { }
        val writing = o.record.copy(phase = SavePhase.WRITING, destination = uri.toString())
        try { persist(writing) } catch (_: Exception) { finish(o, "failed", "write"); return }
        o.record = writing
        controller.write(o.generation, writing, operationDeadline(writing.size)) { status, reason, keepGrant -> finish(o, status, reason, keepGrant) }
    }

    private companion object {
        const val CHUNK = 512 * 1024                     // must equal SAVE_CHUNK in shell.js
        const val MAX_BYTES = 256L * 1024 * 1024         // must equal SAVE_MAX in shell.js
        const val STALE_MS = 30_000L
        val ID = Regex("^[A-Za-z0-9-]{1,64}$")
        val io = Executors.newSingleThreadExecutor { r -> Thread(r, "silo-file-save").apply { isDaemon = true } }
        fun hex(bytes: ByteArray) = bytes.joinToString("") { "%02x".format(it) }

        // ---- process-wide state: one save per process, whatever happens to the activities (main thread unless noted) ----
        lateinit var app: Context
        val lane = SaveLane()                              // thread-safe
        var op: Op? = null
        var recovered: Pair<String, SaveOutcome>? = null
        val main = Handler(Looper.getMainLooper())
        val scheduler = object : SaveScheduler {
            override fun post(task: Runnable) { main.post(task) }
            override fun postDelayed(task: Runnable, delayMs: Long) { main.postDelayed(task, delayMs) }
            override fun cancel(task: Runnable) { main.removeCallbacks(task) }
            override fun thread(name: String, body: Runnable) { Thread(body, name).apply { isDaemon = true }.start() }
        }
        val dir get() = File(app.noBackupFilesDir, "pending-save")
        val recordFile get() = File(dir, "record")
        fun staged(id: String) = File(dir, id)
        fun partial(id: String) = File(dir, "$id.part")
        fun readRecord() = try { recordFile.takeIf { it.isFile }?.readText()?.let { SaveRecord.decode(it) } } catch (_: Exception) { null }
        fun persist(record: SaveRecord) {
            dir.mkdirs(); val tmp = File(dir, "record.tmp"); tmp.writeText(record.encode()); if (!tmp.renameTo(recordFile)) throw IOException()
        }
        fun deadline(size: Long) = 60_000L + size / (1024 * 1024) * 1_000L   // per provider call: 60 s plus 1 s per MiB
        fun operationDeadline(size: Long) = 2 * deadline(size) + 5_000L        // the whole write: copy, read-back, delete

        /** Runs `work` with a cancellation signal; at the deadline the signal is cancelled and the held descriptor closed (off the main
         * thread, SaveCall.bounded), which ends a stalled read or write. */
        fun <T> bounded(deadlineMs: Long, work: (CancellationSignal, (Closeable) -> Unit) -> T): T {
            val signal = CancellationSignal(); val held = AtomicReference<Closeable?>(null)
            try {
                return SaveCall.bounded(scheduler, deadlineMs, cancel = { signal.cancel(); try { held.get()?.close() } catch (_: Exception) { } }) {
                    work(signal) { held.set(it) }
                }
            } finally { try { held.get()?.close() } catch (_: Exception) { } }
        }

        /** Bounded, cancellable file operations on the content provider. Each call has its own deadline; any thread. */
        val files = object : SaveFiles {
            override fun stagedComplete(id: String) = staged(id).isFile
            override fun copyStaged(id: String, destination: String, alive: () -> Boolean) {
                val size = staged(id).length()
                bounded(deadline(size)) { signal, hold ->
                    if (!alive()) throw IOException("superseded")
                    val fd = app.contentResolver.openAssetFileDescriptor(Uri.parse(destination), "wt", signal) ?: throw IOException()
                    hold(fd)
                    staged(id).inputStream().use { input ->
                        fd.createOutputStream().use { output ->
                            val buffer = ByteArray(64 * 1024)
                            while (true) { if (!alive()) throw IOException("superseded"); val n = input.read(buffer); if (n < 0) break; output.write(buffer, 0, n) }
                            output.flush()
                        }
                    }
                }
            }
            override fun destinationHash(destination: String, size: Long): String? = try {
                bounded(deadline(size)) { signal, hold ->
                    val fd = app.contentResolver.openAssetFileDescriptor(Uri.parse(destination), "r", signal) ?: throw IOException()
                    hold(fd)
                    fd.createInputStream().use { input ->
                        val digest = MessageDigest.getInstance("SHA-256"); val buffer = ByteArray(64 * 1024); var total = 0L
                        while (true) {
                            val n = input.read(buffer, 0, minOf(buffer.size.toLong(), size + 1 - total).toInt().coerceAtLeast(1))
                            if (n < 0) break
                            total += n; if (total > size) throw IOException("longer than announced")
                            digest.update(buffer, 0, n)
                        }
                        if (total != size) throw IOException("shorter than announced")
                        hex(digest.digest())
                    }
                }
            } catch (_: Exception) { null }
            override fun deleteDestination(destination: String) { try { DocumentsContract.deleteDocument(app.contentResolver, Uri.parse(destination)) } catch (_: Exception) { } }
            // The record only while it is still this operation's: a stale worker can never delete a newer save's record.
            override fun discard(id: String) { partial(id).delete(); staged(id).delete(); if (readRecord()?.id == id) recordFile.delete() }
        }

        // After `files` and `scheduler`: the write and recovery phases, with the timeout quarantine of an abandoned destination Uri.
        val controller = SaveController(lane, scheduler, files) { release(it) }

        /**
         * Ends `o` once: releases its lane generation (a second call, or a late worker, does nothing), discards the private files, releases
         * the grant, and reports to the page that asked or, if that page is gone, to the next page that says hello. `keepGrant`: the Uri
         * belongs to a timed-out save's cleanup (SaveController quarantine), which deletes it and releases the grant once the old IO ended.
         */
        private fun finish(o: Op, status: String, reason: String, keepGrant: Boolean = false) {
            if (!lane.release(o.generation)) return
            if (op === o) op = null
            val out = o.out; o.out = null
            val record = o.record
            io.execute { try { out?.close() } catch (_: Exception) { }; files.discard(record.id) }
            if (!keepGrant) release(record.destination)
            notify(record.name, status)
            val reply = o.reply
            if (reply != null) result(reply, record.id, status, reason) else recovered = record.id to SaveOutcome(status, reason)
        }

        fun release(destination: String?) {
            if (destination != null) try { app.contentResolver.releasePersistableUriPermission(Uri.parse(destination), Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) } catch (_: Exception) { }
        }

        fun notify(name: String, status: String) {
            val text = when (status) { "saved" -> "Saved: $name"; "cancelled" -> "Not saved: no place was picked."; else -> "The file could not be saved. Try again." }
            try { Toast.makeText(app, text, Toast.LENGTH_LONG).show() } catch (_: Exception) { }
        }

        fun ack(reply: JavaScriptReplyProxy, id: String, index: Int) = post(reply, JSONObject().put("method", "save-ack").put("id", id).put("index", index))
        fun result(reply: JavaScriptReplyProxy, id: String, status: String, reason: String) =
            post(reply, JSONObject().put("method", "save-result").put("id", id).put("status", status).put("reason", reason))
        fun post(reply: JavaScriptReplyProxy, message: JSONObject) { try { reply.postMessage(message.toString()) } catch (_: Exception) { } }
    }
}
