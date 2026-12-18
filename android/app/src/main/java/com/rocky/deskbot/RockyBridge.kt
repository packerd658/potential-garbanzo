package com.rocky.deskbot

import android.Manifest
import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.BatteryManager
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.util.Base64
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.webkit.JavascriptInterface
import android.webkit.WebView
import org.json.JSONObject
import java.util.Locale

/**
 * Exposed to the page as window.RockyAndroid.
 * Results go back to JS through window.__rockyNative({kind, ...}).
 */
class RockyBridge(private val activity: MainActivity, private val web: WebView) {

    private val main = Handler(Looper.getMainLooper())
    private val prefs = activity.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private var recognizer: SpeechRecognizer? = null
    private var pendingListenLang: String? = null
    private var pendingMic = false

    @Volatile private var micThread: Thread? = null
    @Volatile private var micOn = false

    private val camera = RockyCamera(activity) { json -> sendJson(json) }
    private val motion = RockyMotion(activity) { json -> sendJson(json) }
    private var pendingCamMode: String? = null

    private var tts: TextToSpeech? = null
    private var ttsReady = false
    private val ttsQueue = mutableListOf<() -> Unit>()

    init {
        tts = TextToSpeech(activity) { status ->
            main.post {
                ttsReady = status == TextToSpeech.SUCCESS
                ttsQueue.forEach { it() }
                ttsQueue.clear()
            }
        }
        tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
            override fun onStart(id: String) {}
            override fun onDone(id: String) = emit("ttsDone", "id" to id)
            @Deprecated("Deprecated in Java")
            override fun onError(id: String) = emit("ttsDone", "id" to id, "error" to "speech failed")
            override fun onError(id: String, errorCode: Int) = emit("ttsDone", "id" to id, "error" to "speech failed (code $errorCode)")
        })
    }

    // ---------- speech in ----------

    @JavascriptInterface
    fun listen(lang: String) = main.post {
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingListenLang = lang
            activity.requestMic()
            return@post
        }
        startRecognizer(lang)
    }

    fun onMicPermission(granted: Boolean) {
        if (pendingMic) {
            pendingMic = false
            if (granted) startMicNow() else emit("mic", "type" to "denied")
        }
        val lang = pendingListenLang ?: return
        pendingListenLang = null
        if (granted) startRecognizer(lang)
        else {
            emit("listen", "type" to "denied")
            emit("listen", "type" to "end")
        }
    }

    private fun startRecognizer(lang: String) {
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            emit("listen", "type" to "error", "text" to "no recognizer")
            emit("listen", "type" to "end")
            return
        }
        recognizer?.destroy()
        val rec = SpeechRecognizer.createSpeechRecognizer(activity)
        recognizer = rec
        rec.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) = emit("listen", "type" to "ready")
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() {}
            override fun onEvent(eventType: Int, params: Bundle?) {}

            override fun onPartialResults(partial: Bundle) {
                best(partial)?.let { emit("listen", "type" to "partial", "text" to it) }
            }

            override fun onResults(results: Bundle) {
                best(results)?.let { emit("listen", "type" to "final", "text" to it) }
                emit("listen", "type" to "end")
            }

            override fun onError(error: Int) {
                emit("listen", "type" to "error", "code" to error)
                emit("listen", "type" to "end")
            }
        })
        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
        }
        rec.startListening(intent)
    }

    private fun best(b: Bundle): String? =
        b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.takeIf { it.isNotBlank() }

    @JavascriptInterface
    fun stopListening() = main.post { recognizer?.stopListening() }

    // ---------- raw microphone stream (for the HA wake word pipeline) ----------

    /** Streams 16 kHz mono 16-bit PCM to window.__rockyMic(base64) in ~100 ms chunks. */
    @JavascriptInterface
    fun startMic() = main.post {
        if (micOn) return@post
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pendingMic = true
            activity.requestMic()
            return@post
        }
        startMicNow()
    }

    @SuppressLint("MissingPermission")
    private fun startMicNow() {
        if (micOn) return
        val rate = 16000
        val minBuf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try {
            AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate, AudioFormat.CHANNEL_IN_MONO,
                AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, rate * 2))
        } catch (e: Exception) { null }
        if (rec == null || rec.state != AudioRecord.STATE_INITIALIZED) {
            rec?.release()
            emit("mic", "type" to "error", "text" to "microphone busy or unavailable")
            return
        }
        micOn = true
        emit("mic", "type" to "started")
        micThread = Thread {
            val chunk = ByteArray(3200) // 100 ms
            try {
                rec.startRecording()
                while (micOn) {
                    var got = 0
                    while (got < chunk.size && micOn) {
                        val n = rec.read(chunk, got, chunk.size - got)
                        if (n <= 0) break
                        got += n
                    }
                    if (got == 0) continue
                    val b64 = Base64.encodeToString(chunk, 0, got, Base64.NO_WRAP)
                    main.post { web.evaluateJavascript("window.__rockyMic&&window.__rockyMic('$b64')", null) }
                }
            } catch (e: Exception) {
                emit("mic", "type" to "error", "text" to (e.message ?: "mic error"))
            } finally {
                runCatching { rec.stop() }
                rec.release()
                micOn = false
            }
        }.apply { name = "rocky-mic"; start() }
    }

    @JavascriptInterface
    fun stopMic() {
        micOn = false
        micThread = null
    }

    // ---------- front camera (face finding, on the phone only) ----------

    /** mode: "auto" | "chip" | "software". Results arrive as {kind:"faces"} / {kind:"camera"}. */
    @JavascriptInterface
    fun startCamera(mode: String) = main.post {
        if (activity.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            pendingCamMode = mode
            activity.requestCamera()
            return@post
        }
        camera.start(mode)
    }

    @JavascriptInterface
    fun stopCamera() = main.post {
        pendingCamMode = null
        camera.stop()
    }

    /** Settings → "Show what Rocky sees": small live grey pictures for aiming the phone. */
    @JavascriptInterface
    fun cameraPreview(on: Boolean) { camera.preview(on) }

    fun onCameraPermission(granted: Boolean) {
        val mode = pendingCamMode ?: return
        pendingCamMode = null
        if (granted) camera.start(mode) else emit("camera", "type" to "denied")
    }

    fun onPause() { camera.suspend(); motion.suspend() }
    fun onResume() { camera.resume(); motion.resume() }

    // ---------- motion (knocked off the stand) ----------

    /** Starts sending accelerometer readings as {kind:"motion"}; false if the phone has none. */
    @JavascriptInterface
    fun startMotion(): Boolean { main.post { motion.start() }; return motion.available }

    @JavascriptInterface
    fun stopMotion() { main.post { motion.stop() } }

    // ---------- speech out ----------

    @JavascriptInterface
    fun speak(text: String, lang: String, pitch: Float, rate: Float, id: String) = main.post {
        val job: () -> Unit = {
            val engine = tts
            if (!ttsReady || engine == null) emit("ttsDone", "id" to id, "error" to "no text-to-speech engine on this phone")
            else {
                // try the exact language, then a common variant, else keep the engine default
                val wanted = Locale.forLanguageTag(lang)
                val fallbacks = listOf(wanted, Locale.US, Locale.UK, Locale.getDefault())
                for (loc in fallbacks) {
                    val r = engine.setLanguage(loc)
                    if (r != TextToSpeech.LANG_MISSING_DATA && r != TextToSpeech.LANG_NOT_SUPPORTED) break
                }
                engine.setPitch(pitch)
                engine.setSpeechRate(rate)
                if (engine.speak(text, TextToSpeech.QUEUE_ADD, null, id) == TextToSpeech.ERROR) {
                    emit("ttsDone", "id" to id, "error" to "engine refused to speak")
                }
                Unit
            }
        }
        if (tts != null && !ttsReady && ttsQueue.size < 10) ttsQueue.add(job) else job()
    }

    /** Which TTS engine the phone has, for the Settings diagnostics. */
    @JavascriptInterface
    fun ttsInfo(): String {
        val e = tts
        val json = JSONObject().put("ready", ttsReady)
        if (e != null) {
            runCatching { json.put("engine", e.defaultEngine ?: "") }
            runCatching { json.put("engines", org.json.JSONArray(e.engines.map { it.label ?: it.name })) }
        }
        return json.toString()
    }

    @JavascriptInterface
    fun stopSpeaking() = main.post { tts?.stop() }

    // ---------- device ----------

    /** 0..1 dims the screen (night mode); negative restores the system brightness. */
    @JavascriptInterface
    fun setBrightness(level: Float) = main.post {
        val lp = activity.window.attributes
        lp.screenBrightness = if (level < 0) -1f else level.coerceIn(0.01f, 1f)
        activity.window.attributes = lp
    }

    /** HA base URL for the /ha/ audio proxy in MainActivity. */
    @JavascriptInterface
    fun setHaBase(url: String) { MainActivity.haBase = url.takeIf { it.startsWith("http") } }

    @JavascriptInterface
    fun getLaunchOnBoot(): Boolean = prefs.getBoolean(KEY_BOOT, false)

    @JavascriptInterface
    fun setLaunchOnBoot(on: Boolean) = prefs.edit().putBoolean(KEY_BOOT, on).apply()

    /** Phone battery: level %, temperature °C, charging, plug type and health, as JSON. */
    @JavascriptInterface
    fun battery(): String {
        val i = activity.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED)) ?: return "{}"
        val level = i.getIntExtra(BatteryManager.EXTRA_LEVEL, -1)
        val scale = i.getIntExtra(BatteryManager.EXTRA_SCALE, 100).coerceAtLeast(1)
        val tenths = i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
        val status = i.getIntExtra(BatteryManager.EXTRA_STATUS, -1)
        val plugged = i.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0)
        val health = when (i.getIntExtra(BatteryManager.EXTRA_HEALTH, 0)) {
            BatteryManager.BATTERY_HEALTH_GOOD -> "good"
            BatteryManager.BATTERY_HEALTH_OVERHEAT -> "overheat"
            BatteryManager.BATTERY_HEALTH_DEAD -> "dead"
            BatteryManager.BATTERY_HEALTH_OVER_VOLTAGE -> "over voltage"
            BatteryManager.BATTERY_HEALTH_UNSPECIFIED_FAILURE -> "failure"
            BatteryManager.BATTERY_HEALTH_COLD -> "cold"
            else -> "unknown"
        }
        return JSONObject()
            .put("level", if (level >= 0) Math.round(level * 100f / scale) else JSONObject.NULL)
            .put("temperature", if (tenths != Int.MIN_VALUE) tenths / 10.0 else JSONObject.NULL)
            .put("charging", status == BatteryManager.BATTERY_STATUS_CHARGING)
            .put("full", status == BatteryManager.BATTERY_STATUS_FULL)
            .put("plugged", when (plugged) {
                BatteryManager.BATTERY_PLUGGED_AC -> "charger"
                BatteryManager.BATTERY_PLUGGED_USB -> "usb"
                BatteryManager.BATTERY_PLUGGED_WIRELESS -> "wireless"
                else -> "unplugged"
            })
            .put("health", health)
            .put("voltage", i.getIntExtra(BatteryManager.EXTRA_VOLTAGE, 0) / 1000.0)
            .toString()
    }

    @JavascriptInterface
    fun version(): String = activity.packageManager.getPackageInfo(activity.packageName, 0).versionName ?: ""

    // ---------- plumbing ----------

    private fun emit(kind: String, vararg pairs: Pair<String, Any>) {
        val json = JSONObject().put("kind", kind)
        pairs.forEach { (k, v) -> json.put(k, v) }
        sendJson(json)
    }

    private fun sendJson(json: JSONObject) {
        main.post { web.evaluateJavascript("window.__rockyNative && window.__rockyNative($json)", null) }
    }

    fun shutdown() {
        stopMic()
        camera.shutdown()
        motion.stop()
        recognizer?.destroy()
        tts?.shutdown()
    }

    companion object {
        const val PREFS = "rocky"
        const val KEY_BOOT = "launch_on_boot"
    }
}
