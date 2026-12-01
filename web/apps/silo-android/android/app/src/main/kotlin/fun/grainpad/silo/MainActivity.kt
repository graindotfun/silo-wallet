package `fun`.grainpad.silo

import android.annotation.SuppressLint
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Base64
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.webkit.CookieManager
import android.webkit.MimeTypeMap
import android.webkit.RenderProcessGoneDetail
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.FrameLayout
import androidx.activity.ComponentActivity
import androidx.activity.OnBackPressedCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowCompat
import android.os.Handler
import android.os.Looper
import androidx.webkit.ServiceWorkerClientCompat
import androidx.webkit.ServiceWorkerControllerCompat
import androidx.webkit.WebSettingsCompat
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/**
 * Hosts the Silo web wallet from the APK. The wallet page and all its code are bundled assets served for the wallet's own
 * origin (https://silo.trading), so the code that handles keys is fixed at build time and matches APP_ASSET_MANIFEST.json.
 * Only data requests (the wallet API, the Monero node, Solana RPC) leave the device; no page, script or style is ever
 * loaded from the network. Any navigation away from the bundled page opens in the system browser.
 */
class MainActivity : ComponentActivity() {
    private lateinit var web: WebView
    // Origin, bundled paths and CSP come from SHELL_POLICY.json, written by web/build.mjs from the build profile (prod: the
    // wallet's own https://silo.trading; test: http://localhost:5173 on test networks only) and covered by the asset manifest.
    private lateinit var policy: JSONObject
    private lateinit var originUri: Uri
    private val origin get() = policy.getString("walletOrigin")
    private val entry get() = "$origin/app"
    private fun list(key: String) = policy.getJSONArray(key).let { a -> List(a.length()) { a.getString(it) } }
    private val bundledPrefixes by lazy { list("bundledPrefixes") }
    private val bundledFiles by lazy { list("bundledFiles").toSet() }
    // The wallet page, and the opt-in "own Monero node" page: the same bundled document, as on the web (lib/silo/own-node-flag.mjs).
    private val documents by lazy { list("documents").toSet() }
    // Scripts and workers only from the bundled paths (never 'self' as a whole), so nothing under /api/ can run (profiles.mjs).
    private fun csp(ownNode: Boolean) = policy.getString(if (ownNode) "cspOwnNode" else "csp")
    private fun sameOrigin(url: Uri) = url.scheme == originUri.scheme && url.host == originUri.host && url.port == originUri.port
    private var fileCallback: ValueCallback<Array<Uri>>? = null
    // ---- BEGIN silo-save-ack (SiloFileSave.kt: per-operation saved/cancelled/failed result, survives recreation) ----
    private val fileSave = SiloFileSave(this)
    override fun onSaveInstanceState(outState: Bundle) { super.onSaveInstanceState(outState); fileSave.saveState(outState) }
    // ---- END silo-save-ack ----
    private val openDocument = registerForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        fileCallback?.onReceiveValue(if (uri != null) arrayOf(uri) else null); fileCallback = null
    }

    private fun bundled(path: String) = path in documents || path in bundledFiles || bundledPrefixes.any { path.startsWith(it) }

    private fun serve(path: String): WebResourceResponse {
        val file = if (path in documents) "index.html" else path.removePrefix("/")
        val headers = mutableMapOf(
            "Cross-Origin-Opener-Policy" to "same-origin", "Cross-Origin-Embedder-Policy" to "require-corp",
            "Cross-Origin-Resource-Policy" to "same-origin", "X-Content-Type-Options" to "nosniff", "Referrer-Policy" to "no-referrer",
            "Cache-Control" to "no-store", "Content-Security-Policy" to csp(path == "/app/node"),
            "Permissions-Policy" to "camera=(), microphone=(), geolocation=(), payment=(), usb=()")
        // A path that is not in the bundle is refused here, never fetched from the network: no remote code on this origin.
        if (file.contains("..")) return WebResourceResponse("text/plain", "utf-8", 404, "Not found", headers, "".byteInputStream())
        val stream = try { assets.open("www/$file") } catch (_: Exception) { return WebResourceResponse("text/plain", "utf-8", 404, "Not found", headers, "".byteInputStream()) }
        val ext = file.substringAfterLast('.', "")
        val mime = when (ext) { "js", "mjs" -> "text/javascript"; "css" -> "text/css"; "html" -> "text/html"; "json" -> "application/json"; "svg" -> "image/svg+xml"; "wasm" -> "application/wasm"; "woff2" -> "font/woff2"; "txt" -> "text/plain"
            else -> MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext) ?: "application/octet-stream" }
        return WebResourceResponse(mime, if (mime.startsWith("text/") || mime == "application/json" || mime == "image/svg+xml") "utf-8" else null, 200, "OK", headers, stream)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // ---- BEGIN silo-save-ack ----
        fileSave.restore(savedInstanceState)
        // ---- END silo-save-ack ----
        policy = JSONObject(assets.open("www/SHELL_POLICY.json").bufferedReader().readText())
        originUri = Uri.parse(policy.getString("walletOrigin"))
        check(policy.getInt("format") == 1 && policy.getString("profile") == BuildConfig.SILO_PROFILE) { "Bundle profile does not match this build." }
        // FLAG_SECURE keeps the wallet out of screenshots and the recents screen. Only a debug build started with the explicit
        // extra may opt out, so an emulator run can capture screenshots as evidence.
        val testScreenshots = BuildConfig.DEBUG && intent.getBooleanExtra("silo_test_screenshots", false)
        if (!testScreenshots) window.setFlags(WindowManager.LayoutParams.FLAG_SECURE, WindowManager.LayoutParams.FLAG_SECURE)
        check(WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER) && WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) { "This WebView is too old for the wallet." }
        web = WebView(this).apply {
            setBackgroundColor(0xFFFFFFFF.toInt())
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true           // the wallet's own passphrase-sealed vault and journals, as on the web
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            settings.setGeolocationEnabled(false)
            settings.mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            settings.javaScriptCanOpenWindowsAutomatically = false
            settings.setSupportMultipleWindows(false)
            settings.textZoom = 100
            WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
            // Passphrases and keys are typed into this WebView, and it exposes field text to accessibility services. On Android 14+ only
            // services declared as accessibility tools (screen readers such as TalkBack) may read it; other services are refused.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) setAccessibilityDataSensitive(View.ACCESSIBILITY_DATA_SENSITIVE_YES)
            webViewClient = object : WebViewClient() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                    val url = request.url
                    if (url.host != originUri.host) return null
                    // The path exactly as sent (not decoded), so /app%2Fnode can never be taken for the own-node page.
                    val path = url.encodedPath ?: "/"
                    // On the wallet host only the data API may reach the network, and never as a page. Everything else is
                    // answered from the bundle or refused here, so no remote document, script, style or worker can load.
                    if (!sameOrigin(url)) return serve("/__refused__")
                    if (bundled(path)) return serve(path)
                    if (path.startsWith("/api/") && !request.isForMainFrame) return null
                    return serve("/__refused__")
                }
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    val url = request.url
                    if (sameOrigin(url) && url.encodedPath in documents) return false
                    if (url.scheme == "https" || url.scheme == "mailto") try { startActivity(Intent(Intent.ACTION_VIEW, url)) } catch (_: Exception) { }
                    return true
                }
                override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean { recreate(); return true }
            }
            webChromeClient = object : WebChromeClient() {
                override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
                    fileCallback?.onReceiveValue(null); fileCallback = callback
                    openDocument.launch(arrayOf("*/*"))
                    return true
                }
            }
        }
        // No service worker exists in the bundle; if one were ever registered its requests would skip the checks above, so all are refused.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SERVICE_WORKER_BASIC_USAGE)) ServiceWorkerControllerCompat.getInstance().setServiceWorkerClient(object : ServiceWorkerClientCompat() {
            override fun shouldInterceptRequest(request: WebResourceRequest): WebResourceResponse? = WebResourceResponse("text/plain", "utf-8", 404, "Not found", emptyMap(), "".byteInputStream())
        })
        // Safe Browsing would send URL hash lookups to Google; the only page this view ever loads is the bundled one.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.SAFE_BROWSING_ENABLE)) WebSettingsCompat.setSafeBrowsingEnabled(web.settings, false)
        CookieManager.getInstance().setAcceptCookie(true)
        CookieManager.getInstance().setAcceptThirdPartyCookies(web, false)
        val info = JSONObject().put("platform", "android").put("profile", BuildConfig.SILO_PROFILE).put("version", BuildConfig.VERSION_NAME).put("debug", BuildConfig.DEBUG)
        val script = assets.open("shell.js").bufferedReader().readText().replace("__SILO_INFO__", info.toString())
        WebViewCompat.addDocumentStartJavaScript(web, script, setOf(origin))
        WebViewCompat.addWebMessageListener(web, "SiloAndroid", setOf(origin)) { _, message, _, isMainFrame, replyProxy ->
            if (!isMainFrame) return@addWebMessageListener
            val request = try { JSONObject(message.data ?: return@addWebMessageListener) } catch (_: Exception) { return@addWebMessageListener }
            when (request.optString("method")) {
                // ---- BEGIN silo-save-ack ----
                // The file arrives in acknowledged 512 KiB chunks (never one huge message); the page gets save-result for its id only.
                "save-begin", "save-chunk", "save-end", "save-hello" -> fileSave.request(request, replyProxy)
                // ---- END silo-save-ack ----
                "share" -> {
                    val text = request.optString("text").take(4000)
                    if (text.isNotEmpty()) startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text), null))
                }
            }
        }
        // ---- BEGIN silo-vault-wrap (SiloVaultWrap.kt, docs/silo-android/VAULT_WRAP.md) ----
        SiloVaultWrap.register(web, origin, this)
        // ---- END silo-vault-wrap ----
        // ---- BEGIN silo-clipboard (SiloClipboard.kt: gesture-bound, foreground-only Paste) ----
        SiloClipboard.register(web, origin, this)
        // ---- END silo-clipboard ----
        val frame = FrameLayout(this).apply { setBackgroundColor(0xFFFFFFFF.toInt()); addView(web, ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)) }
        setContentView(frame)
        chromeFrame = frame
        // System bars, the display cutout and the keyboard shorten the page area, so no control sits under them.
        ViewCompat.setOnApplyWindowInsetsListener(frame) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            val keyboard = insets.getInsets(WindowInsetsCompat.Type.ime()).bottom
            view.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, keyboard))
            WindowInsetsCompat.CONSUMED
        }
        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() { if (web.canGoBack()) web.goBack() else { isEnabled = false; onBackPressedDispatcher.onBackPressed() } }
        })
        web.loadUrl(entry)
    }

    // Write cookies to disk when the app leaves the screen, so the server's entry proof survives the app being closed.
    // --- system bars follow the page (native chrome only, no page change) ---
    // The status and navigation bar areas show the frame behind the page. While the app is on screen, the frame takes the
    // page's own background colour once a second, and the bar icons turn light on a dark page and dark on a light one.
    private var chromeFrame: FrameLayout? = null
    private val chromeHandler = Handler(Looper.getMainLooper())
    private var chromeColor = 0xFFFFFFFF.toInt()
    private val chromeTick = object : Runnable { override fun run() { syncChrome(); chromeHandler.postDelayed(this, 1000) } }
    private fun syncChrome() {
        if (!::web.isInitialized) return
        web.evaluateJavascript("(()=>{const ok=c=>c&&!/rgba\\([^)]*,\\s*0\\)$/.test(c)&&c!=='transparent';const shell=document.querySelector('.silo-shell,main,#root>*');for(const e of [shell,document.body,document.documentElement]){if(!e)continue;const c=getComputedStyle(e).backgroundColor;if(ok(c))return c;}return ''})()") { value ->
            val m = Regex("rgba?\\((\\d+),\\s*(\\d+),\\s*(\\d+)").find(value ?: "") ?: return@evaluateJavascript
            val (r, g, b) = m.destructured.toList().map { it.toInt().coerceIn(0, 255) }
            val color = (0xFF shl 24) or (r shl 16) or (g shl 8) or b
            if (color == chromeColor) return@evaluateJavascript
            chromeColor = color
            chromeFrame?.setBackgroundColor(color)
            val light = (0.299 * r + 0.587 * g + 0.114 * b) > 150
            WindowCompat.getInsetsController(window, window.decorView).apply { isAppearanceLightStatusBars = light; isAppearanceLightNavigationBars = light }
        }
    }
    // --- end system bars ---

    // --- lifecycle: secret views (mobile review, 24 Nov 2026) ---
    // Leaving the screen tells the page at once (lib/silo/secret-view-fence.mjs) before Chromium's own visibility change,
    // so a revealed recovery phrase or key is cleared and any reveal in flight is fenced; FLAG_SECURE already keeps it out
    // of the recents thumbnail. web.onPause/onResume let the page see a real visibilitychange.
    override fun onPause() {
        super.onPause()
        chromeHandler.removeCallbacks(chromeTick)
        if (::web.isInitialized) { web.evaluateJavascript("dispatchEvent(new Event('silo-native-hide'))", null); web.onPause() }
        CookieManager.getInstance().flush()
    }
    override fun onResume() { super.onResume(); if (::web.isInitialized) web.onResume(); chromeHandler.post(chromeTick) }
    // --- end lifecycle ---
    override fun onDestroy() { web.destroy(); super.onDestroy() }
}
