package `fun`.grainpad.silo

import android.app.Activity
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.os.SystemClock
import android.util.Base64
import android.webkit.WebView
import androidx.webkit.WebMessageCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject
import java.security.KeyStore
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicInteger
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Device-bound wrapping of wallet records that are ALREADY sealed with the passphrase (docs/silo-android/VAULT_WRAP.md).
 *
 * One AES-256-GCM key, generated inside AndroidKeyStore, never exportable, used only for encrypt/decrypt. Every wrap gets a fresh
 * random 12-byte IV chosen by the keystore (randomized encryption is required, so a caller can never pick an IV), and the record
 * name is authenticated as associated data, so a wrapped record moved to another name fails. Output: 0x01 || IV(12) || ciphertext || tag(16).
 * Nothing here derives keys from the passphrase, sees the passphrase, or changes the passphrase envelope; it only wraps its bytes.
 *
 * Bridge (installed by shell.js as globalThis.__SILO_NATIVE_VAULT__), on the "SiloVaultNative" listener, allowed for the wallet
 * origin's main frame only. Two transports for the same operations, chosen by the page (shell.js) per call:
 *  - text: {id, op: "wrap"|"unwrap", name, data(base64)}, reply {id, ok: true, data} or {id, ok: false, error: "invalid"|"tampered"|"failed"};
 *  - binary (only when the WebView supports WEB_MESSAGE_ARRAY_BUFFER, advertised to the page as __SILO_VAULT_TRANSPORT__): one
 *    versioned frame each way (VaultFrame below), raw bytes, no base64 or JSON. At most two frames admitted (VaultAdmission: one per
 *    document across a reload); beyond that an explicit "busy" frame, before the refused frame is read.
 * Requests run one at a time on one background thread. Nothing is logged.
 */
object SiloVaultWrap {
    private const val ALIAS = "silo-vault-wrap-v1"
    private const val VERSION: Byte = 1
    private const val IV_BYTES = 12
    private const val TAG_BITS = 128
    private const val MAX_PART_BYTES = 6 * 1024 * 1024        // the page sends parts of at most 4 MiB (lib/silo/native-vault-wrap.mjs)
    private val NAME = Regex("^[A-Za-z0-9._:/+=#-]{1,256}$")   // record name, "#", generation id, ":", part i "of" n
    private val worker: ExecutorService by lazy { Executors.newSingleThreadExecutor { r -> Thread(r, "silo-vault-wrap").apply { isDaemon = true } } }
    private val admission = VaultAdmission()

    class Invalid : IllegalArgumentException()

    private fun aad(name: String) = "silo-vault-wrap-v1\u0000$name".toByteArray(Charsets.UTF_8)

    @Synchronized
    private fun key(create: Boolean): SecretKey {
        val store = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
        (store.getKey(ALIAS, null) as? SecretKey)?.let { return it }
        if (!create) throw Invalid()
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(
            KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setRandomizedEncryptionRequired(true)
                .build()
        )
        return generator.generateKey()
    }

    fun wrap(name: String, data: ByteArray, offset: Int = 0, length: Int = data.size): ByteArray {
        if (!NAME.matches(name) || length < 1 || length > MAX_PART_BYTES) throw Invalid()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key(create = true))   // the keystore picks the random IV
        val iv = cipher.iv
        if (iv == null || iv.size != IV_BYTES) throw IllegalStateException()
        cipher.updateAAD(aad(name))
        val sealed = cipher.doFinal(data, offset, length)
        return ByteArray(1 + IV_BYTES + sealed.size).also { out ->
            out[0] = VERSION; System.arraycopy(iv, 0, out, 1, IV_BYTES); System.arraycopy(sealed, 0, out, 1 + IV_BYTES, sealed.size)
        }
    }

    fun unwrap(name: String, data: ByteArray, offset: Int = 0, length: Int = data.size): ByteArray {
        if (!NAME.matches(name) || length < 1 + IV_BYTES + TAG_BITS / 8 || length > MAX_PART_BYTES + 64 || data[offset] != VERSION) throw Invalid()
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, key(create = false), GCMParameterSpec(TAG_BITS, data, offset + 1, IV_BYTES))
        cipher.updateAAD(aad(name))
        return cipher.doFinal(data, offset + 1 + IV_BYTES, length - 1 - IV_BYTES)
    }

    // Non-secret timing of one call, in milliseconds (fixed fields, no names or data): queued on the worker, JSON parse, base64 decode,
    // keystore cipher, base64 encode. The page keeps the last few for measuring on a device (shell.js, __SILO_NATIVE_VAULT_TIMING__).
    private fun ms(from: Long, to: Long) = (to - from) / 1_000_000
    private fun handle(raw: String, received: Long = SystemClock.elapsedRealtimeNanos()): String {
        val started = SystemClock.elapsedRealtimeNanos()
        val request = try { JSONObject(raw) } catch (_: Exception) { return "{}" }
        val parsed = SystemClock.elapsedRealtimeNanos()
        val id = request.opt("id")
        val reply = JSONObject().put("id", id)
        return try {
            val name = request.getString("name")
            val input = Base64.decode(request.getString("data"), Base64.NO_WRAP)
            val decoded = SystemClock.elapsedRealtimeNanos()
            val output = when (request.getString("op")) { "wrap" -> wrap(name, input); "unwrap" -> unwrap(name, input); else -> throw Invalid() }
            val ciphered = SystemClock.elapsedRealtimeNanos()
            val text = Base64.encodeToString(output, Base64.NO_WRAP)
            val encoded = SystemClock.elapsedRealtimeNanos()
            reply.put("t", JSONObject().put("queue", ms(received, started)).put("parse", ms(started, parsed)).put("decode", ms(parsed, decoded))
                .put("cipher", ms(decoded, ciphered)).put("encode", ms(ciphered, encoded)))
            reply.put("ok", true).put("data", text).toString()
        } catch (_: AEADBadTagException) { reply.put("ok", false).put("error", "tampered").toString()
        } catch (_: Invalid) { reply.put("ok", false).put("error", "invalid").toString()
        } catch (_: IllegalArgumentException) { reply.put("ok", false).put("error", "invalid").toString()
        } catch (_: Exception) { reply.put("ok", false).put("error", "failed").toString() }
    }

    /** Called once from MainActivity.onCreate, before the page loads. */
    fun register(web: WebView, origin: String, activity: Activity) {
        val binary = WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_ARRAY_BUFFER)
        // Read by shell.js at call time (this script runs right after the shell, before any page script). `debug` enables the
        // transport switch for on-device benchmarks only (shell.js __SILO_NATIVE_VAULT_TRANSPORT__).
        WebViewCompat.addDocumentStartJavaScript(web, "Object.defineProperty(globalThis,'__SILO_VAULT_TRANSPORT__',{value:Object.freeze({version:1,binary:$binary,debug:${BuildConfig.DEBUG}}),writable:false,configurable:false,enumerable:false});", setOf(origin))
        WebViewCompat.addWebMessageListener(web, "SiloVaultNative", setOf(origin)) { _, message, _, isMainFrame, replyProxy ->
            if (!isMainFrame) return@addWebMessageListener
            val received = SystemClock.elapsedRealtimeNanos()
            // The message type decides how it is read; nothing is read before it.
            when (message.type) {
                WebMessageCompat.TYPE_ARRAY_BUFFER -> {
                    if (!binary) return@addWebMessageListener
                    // Bounded admission, decided BEFORE the frame's bytes are copied out of the message: each document has at most one
                    // frame out, so two admitted frames cover a reload or recreation while the old document's frame is still being
                    // ciphered (the new one waits its turn on the worker). Beyond that, an explicit "busy" answer at once, never a drop.
                    if (!admission.enter()) { try { replyProxy.postMessage(VaultFrame.busy()) } catch (_: Exception) { }; return@addWebMessageListener }
                    val frame = try { message.arrayBuffer } catch (_: Exception) { admission.leave(); return@addWebMessageListener }
                    worker.execute {
                        val response = try { VaultFrame.handle(frame, received, SystemClock::elapsedRealtimeNanos) { op, name, data, offset, length -> if (op == VaultFrame.WRAP) wrap(name, data, offset, length) else unwrap(name, data, offset, length) } } catch (_: Throwable) { null }
                        activity.runOnUiThread {
                            try { if (response != null && !activity.isDestroyed) replyProxy.postMessage(response) } catch (_: Exception) { } finally { admission.leave() }
                        }
                    }
                }
                WebMessageCompat.TYPE_STRING -> {
                    val raw = message.data ?: return@addWebMessageListener
                    worker.execute {
                        val response = handle(raw, received)
                        activity.runOnUiThread { if (!activity.isDestroyed) try { replyProxy.postMessage(response) } catch (_: Exception) { } }
                    }
                }
                else -> return@addWebMessageListener
            }
        }
    }
}

/** Process-wide admission of binary frames (no Android here): at most `limit` frames held at once, counted before any is copied. */
internal class VaultAdmission(private val limit: Int = 2) {
    private val held = AtomicInteger(0)
    fun enter(): Boolean { while (true) { val now = held.get(); if (now >= limit) return false; if (held.compareAndSet(now, now + 1)) return true } }
    fun leave() { held.updateAndGet { if (it > 0) it - 1 else 0 } }
    fun held() = held.get()
}

/**
 * The binary frame (no Android here; JVM tested in src/test, and the same golden bytes are checked against shell.js).
 *
 * Request (page -> native), big-endian:
 *   [0] version 1 | [1] op (1 wrap, 2 unwrap) | [2..17] document token | [18..21] request id | [22..23] name length n (1..256)
 *   | [24..24+n) name (printable ASCII, the authenticated name) | [24+n..28+n) payload length | payload
 * Response (native -> page):
 *   [0] version 1 | [1] op | [2] status (0 ok, 1 invalid, 2 tampered, 3 failed, 4 busy) | [3..18] token | [19..22] id
 *   | [23..42] five u32 timings in ms (queue, parse, decode, cipher, encode) | [43..46] payload length | payload
 * Every length is checked against the frame's exact size before anything is copied. Caps: 4 MiB plaintext per wrap; an unwrap
 * input is at most 4 MiB + 29 (version, IV, tag) and more than 29. A frame too short to carry its id gets no answer at all.
 */
internal object VaultFrame {
    const val VERSION: Byte = 1
    const val WRAP: Byte = 1
    const val UNWRAP: Byte = 2
    const val OK = 0
    const val INVALID = 1
    const val TAMPERED = 2
    const val FAILED = 3
    const val REQUEST_HEAD = 28
    const val RESPONSE_HEAD = 47
    const val MAX_PLAIN = 4 * 1024 * 1024
    const val OVERHEAD = 29
    private val NAME = Regex("^[A-Za-z0-9._:/+=#-]{1,256}$")

    class Malformed : IllegalArgumentException()
    class Request(val op: Byte, val name: String, val offset: Int, val length: Int)

    private fun u16(b: ByteArray, at: Int) = ((b[at].toInt() and 0xff) shl 8) or (b[at + 1].toInt() and 0xff)
    private fun u32(b: ByteArray, at: Int): Long = ((b[at].toLong() and 0xff) shl 24) or ((b[at + 1].toLong() and 0xff) shl 16) or ((b[at + 2].toLong() and 0xff) shl 8) or (b[at + 3].toLong() and 0xff)
    private fun put32(b: ByteArray, at: Int, v: Long) { b[at] = (v ushr 24).toByte(); b[at + 1] = (v ushr 16).toByte(); b[at + 2] = (v ushr 8).toByte(); b[at + 3] = v.toByte() }

    const val BUSY = 4

    /** The explicit "busy" answer, sent without reading the refused frame: op 0, status 4, no token or id, no payload. */
    fun busy(): ByteArray = ByteArray(RESPONSE_HEAD).also { it[0] = VERSION; it[2] = BUSY.toByte() }

    fun parse(frame: ByteArray): Request {
        if (frame.size < REQUEST_HEAD + 2 || frame.size > REQUEST_HEAD + 256 + MAX_PLAIN + OVERHEAD) throw Malformed()
        if (frame[0] != VERSION) throw Malformed()
        val op = frame[1]; if (op != WRAP && op != UNWRAP) throw Malformed()
        val n = u16(frame, 22); if (n < 1 || n > 256) throw Malformed()
        val lengthAt = 24 + n; if (frame.size < lengthAt + 4) throw Malformed()
        val length = u32(frame, lengthAt); val offset = lengthAt + 4
        if (length != (frame.size - offset).toLong()) throw Malformed()
        if (op == WRAP && (length < 1 || length > MAX_PLAIN)) throw Malformed()
        if (op == UNWRAP && (length <= OVERHEAD || length > MAX_PLAIN + OVERHEAD)) throw Malformed()
        for (i in 24 until lengthAt) { val c = frame[i].toInt() and 0xff; if (c < 0x21 || c > 0x7e) throw Malformed() }
        val name = String(frame, 24, n, Charsets.US_ASCII); if (!NAME.matches(name)) throw Malformed()
        return Request(op, name, offset, length.toInt())
    }

    /** The response frame for `frame`, or null when it is too short to carry an id to answer. `seal` is the keystore operation. */
    fun handle(frame: ByteArray, received: Long, clock: () -> Long, seal: (Byte, String, ByteArray, Int, Int) -> ByteArray): ByteArray? {
        if (frame.size < 22) return null
        val started = clock()
        var status = OK; var output: ByteArray? = null
        val times = LongArray(5)
        try {
            val request = parse(frame)
            val parsed = clock()
            output = seal(request.op, request.name, frame, request.offset, request.length)
            val ciphered = clock()
            times[0] = (started - received) / 1_000_000; times[1] = (parsed - started) / 1_000_000; times[3] = (ciphered - parsed) / 1_000_000
            val expected = if (request.op == WRAP) request.length + OVERHEAD else request.length - OVERHEAD
            if (output.size != expected) { output = null; status = FAILED }
        } catch (_: AEADBadTagException) { status = TAMPERED
        } catch (_: IllegalArgumentException) { status = INVALID
        } catch (_: Exception) { status = FAILED }
        val payload = if (status == OK) output!! else ByteArray(0)
        return ByteArray(RESPONSE_HEAD + payload.size).also { out ->
            out[0] = VERSION; out[1] = frame[1]; out[2] = status.toByte()
            System.arraycopy(frame, 2, out, 3, 16); System.arraycopy(frame, 18, out, 19, 4)
            for (i in 0 until 5) put32(out, 23 + 4 * i, times[i].coerceIn(0, 0xffffffffL))
            put32(out, 43, payload.size.toLong()); System.arraycopy(payload, 0, out, RESPONSE_HEAD, payload.size)
        }
    }
}
