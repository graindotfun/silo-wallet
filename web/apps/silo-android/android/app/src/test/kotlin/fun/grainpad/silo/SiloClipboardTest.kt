package `fun`.grainpad.silo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

/** The device-side admission of a Paste (SiloClipboard.kt): PasteNative, the class the listener runs every message through
 * (frame and size before parsing, exact schema, the first capability registered for a document wins, a read must carry it), and
 * PasteGate (foreground, one read per interval, plain text of at most 256 characters without control characters, else refused). */
class SiloClipboardTest {
    private var reads = 0
    private fun clip(text: CharSequence?): () -> CharSequence? = { reads++; text }
    private val shellCap = "a".repeat(64)
    private val otherCap = "b".repeat(64)
    private val boot = "9".repeat(64)
    private val helloNonce = "fedcba9876543210fedcba9876543210"
    private fun hello(cap: String, withBoot: String = boot) = "{\"op\":\"hello\",\"boot\":\"$withBoot\",\"cap\":\"$cap\",\"nonce\":\"$helloNonce\"}"
    private val nonce = "0123456789abcdef0123456789abcdef"
    private fun read(id: String, cap: String) = "{\"op\":\"read\",\"id\":\"$id\",\"cap\":\"$cap\",\"nonce\":\"$nonce\"}"

    @Test fun missingShellFirstANonShellClaimantWithoutTheBootstrapGetsZeroReadsWithNoSecondHelloNeeded() {
        val native = PasteNative(boot); val document = Any()
        // The shell hello never arrived. The first caller claims the document with a guessed bootstrap, then tries to read.
        assertEquals(PasteNative.Answer.Hello(false, helloNonce), native.handle(document, true, hello(otherCap, withBoot = "0".repeat(64)), true, 0, clip("x")))
        assertEquals(PasteNative.Answer.Read("p1", nonce, null, "capability"), native.handle(document, true, read("p1", otherCap), true, 10_000, clip("x")))
        assertEquals(PasteNative.Answer.Read("p2", nonce, null, "capability"), native.handle(document, true, read("p2", shellCap), true, 20_000, clip("x")))
        assertEquals("zero clipboard reads", 0, reads)
    }

    @Test fun theBootstrapRegistersTheShellCapabilityAndAReloadOnTheSameProxyReRegistersIt() {
        val native = PasteNative(boot); val document = Any()
        assertEquals(PasteNative.Answer.Hello(true, helloNonce), native.handle(document, true, hello(shellCap), true, 0, clip("x")))
        assertEquals(PasteNative.Answer.Read("p1", nonce, null, "capability"), native.handle(document, true, read("p1", otherCap), true, 10_000, clip("x")))
        assertEquals(PasteNative.Answer.Read("p2", nonce, "addr", null), native.handle(document, true, read("p2", shellCap), true, 10_000, clip("addr")))
        // Page code without the bootstrap cannot replace it.
        assertEquals(PasteNative.Answer.Hello(false, helloNonce), native.handle(document, true, hello(otherCap, withBoot = "e".repeat(64)), true, 20_000, clip("x")))
        assertEquals(PasteNative.Answer.Read("p3", nonce, "addr", null), native.handle(document, true, read("p3", shellCap), true, 20_000, clip("addr")))
        // A new document's script on a reused reply proxy registers its own capability; the old one stops working.
        assertEquals(PasteNative.Answer.Hello(true, helloNonce), native.handle(document, true, hello(otherCap), true, 30_000, clip("x")))
        assertEquals(PasteNative.Answer.Read("p1", nonce, null, "capability"), native.handle(document, true, read("p1", shellCap), true, 30_000, clip("x")))
        assertEquals(PasteNative.Answer.Read("p2", nonce, "addr", null), native.handle(document, true, read("p2", otherCap), true, 40_000, clip("addr")))
        assertEquals(3, reads)
    }

    @Test fun aWrongFrameAnOversizedMessageOrAnythingButTheExactSchemaGetsNoAnswerAndNoRead() {
        val native = PasteNative(boot); val document = Any()
        native.handle(document, true, hello(shellCap), true, 0, clip("x"))
        val refused = listOf(
            read("p1", shellCap) + " ",                                              // trailing data
            "{\"op\":\"read\",\"cap\":\"$shellCap\",\"id\":\"p1\",\"nonce\":\"$nonce\"}", // other key order
            "{\"op\":\"read\",\"id\":\"p1\",\"cap\":\"$shellCap\"}",               // no nonce
            "{\"op\":\"read\",\"id\":\"p1\",\"cap\":\"$shellCap\",\"nonce\":\"abc\"}", // short nonce
            "{\"op\":\"read\",\"id\":\"p1\",\"cap\":\"$shellCap\",\"x\":1}",       // extra key
            "{\"op\":\"read\",\"id\":1,\"cap\":\"$shellCap\"}",                    // wrong type
            "{\"op\":\"read\",\"id\":\"p0\",\"cap\":\"$shellCap\"}",               // not a shell id
            "{\"op\":\"read\",\"id\":\"p1\",\"cap\":\"${shellCap.uppercase()}\"}", // wrong format
            "{\"op\":\"write\",\"id\":\"p1\",\"cap\":\"$shellCap\"}",              // unknown op
            "x".repeat(10_000_000),                                                  // oversized: refused on length, never matched
        )
        for (raw in refused) assertNull(raw.take(60), native.handle(document, true, raw, true, 10_000, clip("x")))
        assertNull("a subframe gets no answer, even with the right capability", native.handle(document, false, read("p1", shellCap), true, 10_000, clip("x")))
        assertNull(native.handle(Any(), false, hello(otherCap), true, 10_000, clip("x")))
        assertEquals(0, reads)
    }

    @Test fun aBackgroundAppOrARepeatWithinTheIntervalNeverReads() {
        val native = PasteNative(boot, PasteGate(minIntervalMs = 500)); val document = Any()
        native.handle(document, true, hello(shellCap), true, 0, clip("x"))
        assertEquals(PasteNative.Answer.Read("p1", nonce, null, "background"), native.handle(document, true, read("p1", shellCap), false, 10_000, clip("x")))
        assertEquals(0, reads)
        assertEquals("addr", (native.handle(document, true, read("p2", shellCap), true, 10_000, clip("addr")) as PasteNative.Answer.Read).text)
        assertEquals(PasteNative.Answer.Read("p3", nonce, null, "busy"), native.handle(document, true, read("p3", shellCap), true, 10_200, clip("addr")))
        assertEquals(1, reads)
    }

    @Test fun theAnswerIsBoundedPlainTextOrRefused() {
        val address = "4" + "A".repeat(105)
        assertEquals(address, PasteGate().decide(true, true, 0, clip("  $address\n")).text)
        assertEquals(256, PasteGate().decide(true, true, 0, clip("x".repeat(256))).text!!.length)
        assertEquals(PasteGate.Outcome(null, "too-long"), PasteGate().decide(true, true, 0, clip("x".repeat(257))))
        assertEquals(PasteGate.Outcome(null, "too-long"), PasteGate().decide(true, true, 0, clip("x".repeat(1_000_000))))
        assertEquals(PasteGate.Outcome(null, "invalid"), PasteGate().decide(true, true, 0, clip("abc\u0000def")))
        assertEquals(PasteGate.Outcome(null, "invalid"), PasteGate().decide(true, true, 0, clip("line one\nline two")))
        assertEquals(PasteGate.Outcome(null, "empty"), PasteGate().decide(true, true, 0, clip("   ")))
        assertEquals(PasteGate.Outcome(null, "empty"), PasteGate().decide(true, true, 0, clip(null)))
        assertEquals(PasteGate.Outcome(null, "unavailable"), PasteGate().decide(true, true, 0) { throw SecurityException() })
    }
}
