package `fun`.grainpad.silo

import android.content.ClipboardManager
import android.os.SystemClock
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.lifecycle.Lifecycle
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import org.json.JSONObject
import java.security.SecureRandom
import java.util.WeakHashMap

/**
 * Paste for the wallet page, one plain-text read per explicit Paste click (the WebView has no navigator.clipboard.readText).
 *
 * The clipboard can hold secrets, so a read happens only when ALL of these hold:
 *  - page side (assets/silo-clipboard.js): one read per trusted click on a [data-silo-paste] control, consumed by that read;
 *  - here, in this order, before anything is parsed: the wallet origin (listener rule), the main frame, a string message of at most
 *    MAX_RAW characters; then an exact schema (no other keys, fixed order, fixed formats; no JSON parser);
 *  - the bootstrap: a private 256-bit value minted here for this app run and substituted into the text of the document-start
 *    script assets/silo-clipboard.js, where it lives only in that script's closure (never a global, log, URL, or page-replaceable
 *    serialization). A hello registers a document's capability only with it, so a caller without it, first or not, gets nothing.
 *    A read must carry the registered capability and a one-time nonce the answer echoes. The page-global port object can still be
 *    called by page code, but cannot register or read;
 *  - the activity resumed and holding window focus, and not more than one read per PasteGate interval (no polling).
 * The answer is the first clip item's plain text (never a URI or other content, never coerced), trimmed, at most 256 characters and
 * without control characters; anything else is refused, not shortened. Nothing read is logged, stored, or sent anywhere but the
 * reply to that document's own request.
 */
object SiloClipboard {
    /** Called once from MainActivity.onCreate (delimited block), before the page loads. */
    fun register(web: WebView, origin: String, activity: ComponentActivity) {
        val boot = ByteArray(32).also { SecureRandom().nextBytes(it) }.joinToString("") { "%02x".format(it) }
        val native = PasteNative(boot)
        // Only the one quoted placeholder literal is replaced; the value is never logged.
        val script = activity.assets.open("silo-clipboard.js").bufferedReader().use { it.readText() }.replace("'__SILO_PASTE_BOOTSTRAP__'", "'$boot'")
        WebViewCompat.addDocumentStartJavaScript(web, script, setOf(origin))
        WebViewCompat.addWebMessageListener(web, "SiloClipboardNative", setOf(origin)) { _, message, _, isMainFrame, reply ->
            // Frame and type first; the string is read only then, and parsed only by PasteNative after its length check.
            if (!isMainFrame || message.type != WebMessageCompat.TYPE_STRING) return@addWebMessageListener
            val raw = message.data ?: return@addWebMessageListener
            val foreground = activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED) && activity.hasWindowFocus() && !activity.isFinishing
            val answer = native.handle(reply, isMainFrame, raw, foreground, SystemClock.elapsedRealtime()) {
                val clip = activity.getSystemService(ClipboardManager::class.java)?.primaryClip
                if (clip == null || clip.itemCount < 1) null else clip.getItemAt(0).text   // plain text only, no coerceToText
            } ?: return@addWebMessageListener
            val json = JSONObject()
            when (answer) {
                is PasteNative.Answer.Hello -> json.put("op", "hello").put("ok", answer.ok).put("nonce", answer.nonce)
                is PasteNative.Answer.Read -> { json.put("id", answer.id).put("nonce", answer.nonce); if (answer.text != null) json.put("ok", true).put("text", answer.text) else json.put("ok", false).put("error", answer.refused) }
            }
            try { reply.postMessage(json.toString()) } catch (_: Exception) { }
        }
    }
}

/**
 * The native admission of one message (no Android here; JVM tested). `document` is the message's reply proxy: one per document.
 * Returns what to answer, or null for no answer at all (wrong frame, oversized, not the exact schema).
 */
internal class PasteNative(private val boot: String, private val gate: PasteGate = PasteGate()) {
    sealed class Answer {
        data class Hello(val ok: Boolean, val nonce: String) : Answer()
        data class Read(val id: String, val nonce: String, val text: String?, val refused: String?) : Answer()
    }

    // A document's capability, set only by a hello carrying the bootstrap.
    private val capabilities = WeakHashMap<Any, String>()

    fun handle(document: Any, mainFrame: Boolean, raw: String, foreground: Boolean, now: Long, read: () -> CharSequence?): Answer? {
        if (!mainFrame || raw.length > MAX_RAW) return null
        HELLO.matchEntire(raw)?.let { m ->
            // Without the bootstrap nothing is registered, whoever asks first; nothing is closed either (only the script holds it).
            if (!constantTimeEquals(boot, m.groupValues[1])) return Answer.Hello(false, m.groupValues[3])
            // With it, the document's script (re)registers: a reply proxy reused by a reload gets the new document's capability.
            synchronized(capabilities) { capabilities[document] = m.groupValues[2] }
            return Answer.Hello(true, m.groupValues[3])
        }
        val m = READ.matchEntire(raw) ?: return null
        val id = m.groupValues[1]; val nonce = m.groupValues[3]
        val registered = synchronized(capabilities) { capabilities[document] }
        if (registered == null || !constantTimeEquals(registered, m.groupValues[2])) return Answer.Read(id, nonce, null, "capability")
        val outcome = gate.decide(mainFrame, foreground, now, read)
        return Answer.Read(id, nonce, outcome.text, outcome.refused)
    }

    private fun constantTimeEquals(a: String, b: String): Boolean {
        if (a.length != b.length) return false
        var diff = 0; for (i in a.indices) diff = diff or (a[i].code xor b[i].code); return diff == 0
    }

    companion object {
        const val MAX_RAW = 256
        // Exactly what silo-clipboard.js sends (fixed key order, built as plain strings); nothing else is accepted.
        private val HELLO = Regex("^\\{\"op\":\"hello\",\"boot\":\"([0-9a-f]{64})\",\"cap\":\"([0-9a-f]{64})\",\"nonce\":\"([0-9a-f]{32})\"\\}$")
        private val READ = Regex("^\\{\"op\":\"read\",\"id\":\"(p[1-9][0-9]{0,8})\",\"cap\":\"([0-9a-f]{64})\",\"nonce\":\"([0-9a-f]{32})\"\\}$")
    }
}

/** The decision for one admitted read (no Android here; JVM tested). `read` runs only when every check passed. */
internal class PasteGate(private val minIntervalMs: Long = 500) {
    data class Outcome(val text: String?, val refused: String?)

    private var lastRead = Long.MIN_VALUE / 2

    fun decide(mainFrame: Boolean, foreground: Boolean, now: Long, read: () -> CharSequence?): Outcome {
        if (!mainFrame) return Outcome(null, "frame")
        if (!foreground) return Outcome(null, "background")
        if (now - lastRead < minIntervalMs) return Outcome(null, "busy")
        lastRead = now
        val raw = try { read() } catch (_: Exception) { return Outcome(null, "unavailable") } ?: return Outcome(null, "empty")
        if (raw.length > MAX_CHARS * 4) return Outcome(null, "too-long")   // bounded before any copy of a huge clip
        val text = raw.toString().trim()
        if (text.isEmpty()) return Outcome(null, "empty")
        if (text.length > MAX_CHARS) return Outcome(null, "too-long")
        if (text.any { it < ' ' || it == '\u007f' }) return Outcome(null, "invalid")
        return Outcome(text, null)
    }

    companion object {
        /** Enough for any address the wallet takes (a Monero integrated address is 106 characters) or an amount. Must equal silo-clipboard.js. */
        const val MAX_CHARS = 256
    }
}
