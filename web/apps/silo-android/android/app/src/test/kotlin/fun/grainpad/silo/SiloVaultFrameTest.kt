package `fun`.grainpad.silo

import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assert.fail
import org.junit.Test
import java.security.SecureRandom
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.spec.GCMParameterSpec

/** The binary frame of the vault bridge (VaultFrame in SiloVaultWrap.kt): the same golden request bytes shell.js produces
 * (tests/silo-android-vault-binary.test.mjs), every length checked before a copy, statuses, and a round trip with the same
 * AES-GCM format and authenticated name the keystore uses (a software key here: the JVM has no AndroidKeyStore). */
class SiloVaultFrameTest {
    private val golden = hex("0101000102030405060708090a0b0c0d0e0f000000010008612362" + "3a306f6631" + "00000003010203")
    private val key = KeyGenerator.getInstance("AES").apply { init(256) }.generateKey()
    private var sealCalls = 0

    private fun hex(text: String) = ByteArray(text.length / 2) { text.substring(it * 2, it * 2 + 2).toInt(16).toByte() }
    private fun aad(name: String) = "silo-vault-wrap-v1\u0000$name".toByteArray(Charsets.UTF_8)
    private val seal: (Byte, String, ByteArray, Int, Int) -> ByteArray = { op, name, data, offset, length ->
        sealCalls++
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        if (op == VaultFrame.WRAP) {
            val iv = ByteArray(12).also { SecureRandom().nextBytes(it) }
            cipher.init(Cipher.ENCRYPT_MODE, key, GCMParameterSpec(128, iv)); cipher.updateAAD(aad(name))
            val sealed = cipher.doFinal(data, offset, length)
            byteArrayOf(1) + iv + sealed
        } else {
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, data, offset + 1, 12)); cipher.updateAAD(aad(name))
            cipher.doFinal(data, offset + 13, length - 13)
        }
    }
    private fun u32(b: ByteArray, at: Int) = ((b[at].toLong() and 0xff) shl 24) or ((b[at + 1].toLong() and 0xff) shl 16) or ((b[at + 2].toLong() and 0xff) shl 8) or (b[at + 3].toLong() and 0xff)
    private fun request(op: Byte, id: Int, name: String, payload: ByteArray): ByteArray {
        val n = name.length; val out = ByteArray(28 + n + payload.size)
        out[0] = 1; out[1] = op; for (i in 0 until 16) out[2 + i] = (0xa0 + i).toByte()
        out[18] = (id ushr 24).toByte(); out[19] = (id ushr 16).toByte(); out[20] = (id ushr 8).toByte(); out[21] = id.toByte()
        out[22] = (n ushr 8).toByte(); out[23] = n.toByte(); name.toByteArray(Charsets.US_ASCII).copyInto(out, 24)
        val l = payload.size; out[24 + n] = (l ushr 24).toByte(); out[25 + n] = (l ushr 16).toByte(); out[26 + n] = (l ushr 8).toByte(); out[27 + n] = l.toByte()
        payload.copyInto(out, 28 + n); return out
    }
    private fun answer(frame: ByteArray) = VaultFrame.handle(frame, 0L, { 0L }, seal)!!

    @Test fun theGoldenRequestParses() {
        val r = VaultFrame.parse(golden)
        assertEquals(VaultFrame.WRAP, r.op); assertEquals("a#b:0of1", r.name); assertEquals(36, r.offset); assertEquals(3, r.length)
    }

    @Test fun everyMalformedFrameIsRefusedBeforeAnyCopy() {
        val cases = mapOf(
            "version" to golden.copyOf().also { it[0] = 2 },
            "op" to golden.copyOf().also { it[1] = 3 },
            "no name" to request(VaultFrame.WRAP, 1, "", byteArrayOf(1)),
            "payload shorter than declared" to golden.copyOf(golden.size - 1),
            "payload longer than declared" to golden + byteArrayOf(0),
            "space in name" to request(VaultFrame.WRAP, 1, "a b", byteArrayOf(1)),
            "name byte not ASCII" to golden.copyOf().also { it[25] = 0xc3.toByte() },
            "empty wrap" to request(VaultFrame.WRAP, 1, "a", ByteArray(0)),
            "wrap over 4 MiB" to request(VaultFrame.WRAP, 1, "a", ByteArray(VaultFrame.MAX_PLAIN + 1)),
            "unwrap of 29 bytes" to request(VaultFrame.UNWRAP, 1, "a", ByteArray(29)),
            "unwrap over 4 MiB + 29" to request(VaultFrame.UNWRAP, 1, "a", ByteArray(VaultFrame.MAX_PLAIN + 30)),
        )
        for ((label, frame) in cases) {
            try { VaultFrame.parse(frame); fail(label) } catch (_: VaultFrame.Malformed) { }
            val reply = answer(frame)
            assertEquals(label, VaultFrame.INVALID, reply[2].toInt()); assertEquals(label, 47, reply.size)
        }
        assertEquals("nothing reached the cipher", 0, sealCalls)
        assertNull("too short to carry an id: no answer", VaultFrame.handle(ByteArray(21), 0L, { 0L }, seal))
    }

    @Test fun wrapThenUnwrapRoundTripsWithEchoedTokenIdAndExactLengths() {
        val name = "grain-silo-research-v1/envelopes/xmr:stagenet#0123456789abcdef0123456789abcdef:1of3"
        val plain = ByteArray(VaultFrame.MAX_PLAIN) { (it * 7).toByte() }
        val wrapped = answer(request(VaultFrame.WRAP, 41, name, plain))
        assertEquals(VaultFrame.OK, wrapped[2].toInt()); assertEquals(VaultFrame.WRAP, wrapped[1])
        for (i in 0 until 16) assertEquals((0xa0 + i).toByte(), wrapped[3 + i])
        assertEquals(41L, u32(wrapped, 19)); assertEquals((plain.size + 29).toLong(), u32(wrapped, 43)); assertEquals(47 + plain.size + 29, wrapped.size)
        val sealed = wrapped.copyOfRange(47, wrapped.size)
        val opened = answer(request(VaultFrame.UNWRAP, 42, name, sealed))
        assertEquals(VaultFrame.OK, opened[2].toInt()); assertEquals(plain.size.toLong(), u32(opened, 43))
        assertArrayEquals(plain, opened.copyOfRange(47, opened.size))
        // Tampered, or opened under another generation or part index: TAMPERED, no payload.
        val flipped = sealed.copyOf().also { it[100] = (it[100].toInt() xor 1).toByte() }
        assertEquals(VaultFrame.TAMPERED, answer(request(VaultFrame.UNWRAP, 43, name, flipped))[2].toInt())
        assertEquals(VaultFrame.TAMPERED, answer(request(VaultFrame.UNWRAP, 44, name.replace(":1of3", ":2of3"), sealed))[2].toInt())
        val other = answer(request(VaultFrame.UNWRAP, 45, name.replace("#0123", "#f123"), sealed)); assertEquals(VaultFrame.TAMPERED, other[2].toInt()); assertEquals(47, other.size)
    }

    // Lifecycle finding 2: the old document's frame still holds its admission when the new document's occupancy probe arrives.
    @Test fun aNewDocumentFrameIsAdmittedWhileTheOldOneIsStillHeldAndOverflowGetsAnExplicitBusy() {
        val admission = VaultAdmission()
        val name = "grain-silo-research-v1/envelopes/xmr:stagenet#0123456789abcdef0123456789abcdef:0of1"
        val sealed = answer(request(VaultFrame.WRAP, 1, name, byteArrayOf(0x7b, 0x7d))).let { it.copyOfRange(47, it.size) }
        assertTrue("old document's frame", admission.enter())                       // its cipher has not finished
        assertTrue("new document's probe is admitted, not dropped", admission.enter())
        val probe = request(VaultFrame.UNWRAP, 1, name, sealed).also { for (i in 0 until 16) it[2 + i] = (0x50 + i).toByte() }   // the new document's token
        admission.leave()                                                           // the old cipher ends; the worker takes the probe
        val answered = answer(probe); admission.leave()
        assertEquals(VaultFrame.OK, answered[2].toInt()); for (i in 0 until 16) assertEquals((0x50 + i).toByte(), answered[3 + i])
        assertArrayEquals(byteArrayOf(0x7b, 0x7d), answered.copyOfRange(47, answered.size))
        // Beyond the bound: refused at once with the explicit busy frame (status 4, no token, id or payload), never a silent drop.
        assertTrue(admission.enter()); assertTrue(admission.enter()); assertTrue("third is refused", !admission.enter())
        val busy = VaultFrame.busy()
        assertEquals(47, busy.size); assertEquals(1, busy[0].toInt()); assertEquals(0, busy[1].toInt()); assertEquals(VaultFrame.BUSY, busy[2].toInt())
        assertTrue(busy.copyOfRange(3, 47).all { it == 0.toByte() })
        admission.leave(); assertTrue(admission.enter()); admission.leave(); admission.leave(); admission.leave()
        assertEquals("never below zero", 0, admission.held())
    }

    @Test fun aSealOfTheWrongSizeIsAFailureNotAnAnswer() {
        val reply = VaultFrame.handle(golden, 0L, { 0L }) { _, _, _, _, _ -> ByteArray(5) }!!
        assertEquals(VaultFrame.FAILED, reply[2].toInt()); assertEquals(47, reply.size)
        val thrown = VaultFrame.handle(golden, 0L, { 0L }) { _, _, _, _, _ -> throw IllegalStateException() }!!
        assertEquals(VaultFrame.FAILED, thrown[2].toInt())
        assertTrue(VaultFrame.handle(golden, 0L, { 0L }, seal)!!.size == 47 + 3 + 29)
    }
}
