package com.rocky.deskbot

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebChromeClient
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.webkit.WebViewAssetLoader
import java.net.HttpURLConnection
import java.net.URL

class MainActivity : Activity() {

    private lateinit var web: WebView
    private lateinit var bridge: RockyBridge

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.attributes.layoutInDisplayCutoutMode =
                WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
        }

        if (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0) {
            WebView.setWebContentsDebuggingEnabled(true) // chrome://inspect
        }

        web = WebView(this)
        web.setBackgroundColor(0xFF14110F.toInt())
        setContentView(web)

        // Serve the bundled web app from a stable http origin so ES modules and
        // localStorage work, and plain ws:// to Home Assistant isn't mixed content.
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
            override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? {
                val u = request.url
                if (u.host == HOST && u.encodedPath?.startsWith("/ha/") == true) return proxyHa(u)
                return assets.shouldInterceptRequest(u)
            }

            override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                if (request.url.host == HOST) return false
                // anything else (docs links etc.) opens in the browser
                runCatching { startActivity(Intent(Intent.ACTION_VIEW, request.url)) }
                return true
            }
        }

        bridge = RockyBridge(this, web)
        web.addJavascriptInterface(bridge, "RockyAndroid")

        if (savedInstanceState != null) web.restoreState(savedInstanceState)
        else web.loadUrl("http://$HOST/assets/rocky/index.html")
    }

    /**
     * GET http://appassets…/ha/<path> is fetched from Home Assistant natively and
     * returned same-origin, so the page can read HA audio (TTS) without CORS.
     */
    private fun proxyHa(u: android.net.Uri): WebResourceResponse? {
        val base = haBase ?: return null
        val target = base.trimEnd('/') + u.encodedPath!!.removePrefix("/ha") + (u.encodedQuery?.let { "?$it" } ?: "")
        if (!target.startsWith(base.trimEnd('/') + "/api/")) return null // only HA API paths
        return try {
            val c = URL(target).openConnection() as HttpURLConnection
            c.connectTimeout = 10000
            c.readTimeout = 30000
            val code = c.responseCode
            val stream = if (code < 400) c.inputStream else c.errorStream
            val mime = c.contentType?.substringBefore(';')?.trim() ?: "application/octet-stream"
            WebResourceResponse(mime, null, code, c.responseMessage ?: "OK",
                mapOf("Access-Control-Allow-Origin" to "*"), stream)
        } catch (e: Exception) {
            WebResourceResponse("text/plain", "utf-8", 502, "Bad Gateway", emptyMap(), "proxy error".byteInputStream())
        }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        web.saveState(outState)
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) hideSystemBars()
    }

    @Suppress("DEPRECATION")
    private fun hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false)
            window.insetsController?.let {
                it.hide(WindowInsets.Type.systemBars())
                it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
            }
        } else {
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN
                or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN)
        }
    }

    // Back button opens/closes the settings panel instead of leaving the app.
    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        web.evaluateJavascript("window.rockyBack && window.rockyBack()", null)
    }

    override fun onResume() {
        super.onResume()
        web.onResume()
    }

    override fun onPause() {
        web.onPause()
        super.onPause()
    }

    override fun onDestroy() {
        bridge.shutdown()
        web.destroy()
        super.onDestroy()
    }

    fun requestMic() {
        requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO), REQ_MIC)
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQ_MIC) {
            bridge.onMicPermission(grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
        }
    }

    companion object {
        const val HOST = "appassets.androidplatform.net"
        @Volatile var haBase: String? = null
        private const val REQ_MIC = 42
    }
}
