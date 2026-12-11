package com.rocky.chat

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.view.View
import android.view.WindowInsets
import android.webkit.JavascriptInterface
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import org.json.JSONObject

/**
 * Rocky Chat: shows rocky/chat.html (bundled) in a WebView.
 * window.RockyChat gives the page Android speech recognition; results come
 * back through window.__rockyNative({kind: "listen", ...}) like the desk app.
 */
class ChatActivity : Activity() {

    private lateinit var web: WebView
    private val main = Handler(Looper.getMainLooper())
    private var recognizer: SpeechRecognizer? = null
    private var pendingLang: String? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) WebView.setWebContentsDebuggingEnabled(true)

        web = WebView(this)
        web.setBackgroundColor(0xFF000000.toInt())
        setContentView(web)

        // Android 15 draws apps edge to edge: keep the page clear of the status
        // bar, the navigation bar and the keyboard.
        web.setOnApplyWindowInsetsListener { v, insets ->
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                val bars = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout())
                val ime = insets.getInsets(WindowInsets.Type.ime())
                v.setPadding(bars.left, bars.top, bars.right, maxOf(bars.bottom, ime.bottom))
            }
            insets
        }

        val assets = WebViewAssetLoader.Builder()
            .setDomain(HOST)
            .setHttpAllowed(true)
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        web.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            mixedContentMode = WebSettings.MIXED_CONTENT_ALWAYS_ALLOW
            allowFileAccess = false
        }
        web.webChromeClient = WebChromeClient()
        web.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                assets.shouldInterceptRequest(request.url)

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }
        }
        web.addJavascriptInterface(Bridge(), "RockyChat")

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("http://$HOST/assets/rocky/chat.html")
    }

    inner class Bridge {
        @JavascriptInterface
        fun listen(lang: String) = main.post {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                pendingLang = lang
                requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
            } else startRecognizer(lang)
        }

        @JavascriptInterface
        fun stopListening() = main.post { recognizer?.stopListening() }
    }

    private fun startRecognizer(lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            emit("type" to "error", "text" to "no recognizer")
            emit("type" to "end")
            return
        }
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(this)
        recognizer = rec
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = emit("type" to "ready")
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}
            override fun onPartialResults(partial: Bundle) { best(partial)?.let { emit("type" to "partial", "text" to it) } }
            override fun onResults(results: Bundle) {
                best(results)?.let { emit("type" to "final", "text" to it) }
                emit("type" to "end")
            }
            override fun onError(error: Int) {
                emit("type" to "error", "code" to error)
                emit("type" to "end")
            }
        })
        rec.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        })
    }

    private fun best(b: Bundle): String? =
        b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }

    private fun emit(vararg pairs: Pair<String, Any>) {
        val json = JSONObject().put("kind", "listen")
        pairs.forEach { (k, v) -> json.put(k, v) }
        main.post { web.evaluateJavascript("window.__rockyNative && window.__rockyNative($json)", null) }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode != REQ_MIC) return
        val lang = pendingLang ?: return
        pendingLang = null
        if (grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) startRecognizer(lang)
        else { emit("type" to "denied"); emit("type" to "end") }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    // Back closes the settings dialog first, then leaves the app.
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript("window.rockyBack && window.rockyBack()") { handled ->
            @Suppress("DEPRECATION")
            if (handled != "true") super.onBackPressed()
        }
    }

    override fun onResume() { super.onResume(); web.onResume() }
    override fun onPause() { recognizer?.stopListening(); web.onPause(); super.onPause() }
    override fun onDestroy() { recognizer?.destroy(); web.destroy(); super.onDestroy() }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        private const val REQ_MIC = 42
    }
}
