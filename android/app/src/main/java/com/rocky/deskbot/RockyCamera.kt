package com.rocky.deskbot

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Bitmap
import android.graphics.ImageFormat
import android.graphics.PointF
import android.graphics.Rect
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.CaptureResult
import android.hardware.camera2.TotalCaptureResult
import android.media.FaceDetector
import android.media.ImageReader
import android.os.Handler
import android.os.HandlerThread
import android.os.SystemClock
import android.view.Surface
import org.json.JSONArray
import org.json.JSONObject
import java.nio.ByteBuffer
import java.nio.ByteOrder
import kotlin.math.abs

/**
 * Front camera "eyes" for Rocky.
 *
 * Finds faces on the phone itself and reports only where they are (never
 * pictures) through [send] as {kind:"faces", faces:[{x, y, size, score}], ...}.
 * x/y are 0..1 across the screen as you see it (like a mirror), so x < 0.5
 * means the person is on the left side of the screen.
 *
 * Two face finders:
 *  - "chip": the camera's own face detection (Camera2 STATISTICS_FACES), very cheap
 *    but unreliable on the S8+.
 *  - "software": Android's built-in android.media.FaceDetector on a small
 *    grey picture a few times a second. Works on any phone, no Google needed.
 *    This is what "auto" uses.
 */
@SuppressLint("MissingPermission")
class RockyCamera(private val activity: Activity, private val send: (JSONObject) -> Unit) {

    private val thread = HandlerThread("rocky-cam").apply { start() }
    private val handler = Handler(thread.looper)

    @Volatile private var wanted = false
    private var suspended = false
    private var requestedMode = "auto"
    private var device: CameraDevice? = null
    private var session: CameraCaptureSession? = null
    private var reader: ImageReader? = null
    private var opening = false
    private var retries = 0

    private var activeMode = ""
    private var sensorOrientation = 270
    private var activeArray: Rect? = null
    private var hwFaceMode = CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF
    private var frameSize = ""
    private var startedMsg: JSONObject? = null

    private var frames = 0
    private var fpsT0 = 0L
    private var fps = 0.0
    private var light = -1.0
    private var lastLight = 0L
    private var lastEmit = 0L
    private var lastSw = 0L
    private var swFaces = JSONArray()
    private var rotation = 0
    private var rotationAt = 0L

    // ---------- control (any thread) ----------

    fun start(mode: String) = handler.post {
        requestedMode = mode
        if (wanted && device != null && modeFor(mode) == activeMode) {
            // already running (e.g. the page reloaded): tell the page again
            startedMsg?.let { send(JSONObject(it.toString())) }
            return@post
        }
        wanted = true
        retries = 0
        closeNow()
        if (!suspended) open()
    }

    fun stop() = handler.post {
        wanted = false
        closeNow()
        status("stopped")
    }

    /** Activity went to the background: let go of the camera, but remember we want it. */
    fun suspend() = handler.post { suspended = true; closeNow() }

    fun resume() = handler.post {
        suspended = false
        if (wanted && device == null) open()
    }

    fun shutdown() {
        handler.post { wanted = false; closeNow(); thread.quitSafely() }
    }

    /**
     * Live preview for aiming the phone (Settings → "Show what Rocky sees").
     * Small grey pictures go to Rocky's own page on the phone, nowhere else,
     * and only while this is on. Switches itself off after 2 minutes.
     */
    fun preview(on: Boolean) = handler.post {
        previewOn = on
        handler.removeCallbacks(previewOff)
        if (on) handler.postDelayed(previewOff, 120_000)
    }
    @Volatile private var previewOn = false
    private var lastPreview = 0L
    private val previewOff = Runnable { previewOn = false }

    // ---------- opening ----------

    private fun manager() = activity.getSystemService(Context.CAMERA_SERVICE) as CameraManager

    private fun frontId(m: CameraManager): String? = m.cameraIdList.firstOrNull {
        m.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == CameraCharacteristics.LENS_FACING_FRONT
    }

    // "auto" = software: on the S8+ the camera chip found a face in only ~11% of
    // frames versus ~71% for Android's FaceDetector, at the same desk position.
    private fun modeFor(mode: String): String = when {
        mode == "chip" && hwFaceMode != CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF -> "chip"
        else -> "software"
    }

    private fun open() {
        if (opening || device != null || !wanted || suspended) return
        val m = manager()
        val id = try { frontId(m) } catch (e: Exception) { null }
        if (id == null) { error("this phone has no front camera"); return }
        val ch = m.getCameraCharacteristics(id)
        sensorOrientation = ch.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 270
        activeArray = ch.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE)
        val modes = ch.get(CameraCharacteristics.STATISTICS_INFO_AVAILABLE_FACE_DETECT_MODES) ?: intArrayOf()
        val maxFaces = ch.get(CameraCharacteristics.STATISTICS_INFO_MAX_FACE_COUNT) ?: 0
        hwFaceMode = when {
            maxFaces <= 0 -> CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF
            CaptureRequest.STATISTICS_FACE_DETECT_MODE_SIMPLE in modes -> CaptureRequest.STATISTICS_FACE_DETECT_MODE_SIMPLE
            CaptureRequest.STATISTICS_FACE_DETECT_MODE_FULL in modes -> CaptureRequest.STATISTICS_FACE_DETECT_MODE_FULL
            else -> CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF
        }
        activeMode = modeFor(requestedMode)

        // a small 4:3 picture is plenty for finding a face at desk distance
        val map = ch.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
        val size = map?.getOutputSizes(ImageFormat.YUV_420_888)
            ?.filter { it.width in 240..1280 }
            ?.minByOrNull { abs(it.width * it.height - 640 * 480) + if (it.width * 3 == it.height * 4) 0 else 200_000 }
        if (size == null) { error("camera has no usable picture size"); return }
        frameSize = "${size.width}x${size.height}"

        // the slowest frame rate that still reaches 10 fps keeps the phone cool
        val fpsRange = ch.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)
            ?.filter { it.upper >= 10 }
            ?.minByOrNull { it.upper * 100 + it.lower }

        val r = ImageReader.newInstance(size.width, size.height, ImageFormat.YUV_420_888, 2)
        r.setOnImageAvailableListener({ onImage(it) }, handler)
        reader = r
        opening = true
        try {
            m.openCamera(id, object : CameraDevice.StateCallback() {
                override fun onOpened(cam: CameraDevice) {
                    opening = false
                    device = cam
                    if (!wanted || suspended) { closeNow(); return }
                    startSession(cam, r, fpsRange)
                }
                override fun onDisconnected(cam: CameraDevice) {
                    opening = false
                    cam.close()
                    if (device === cam) device = null
                    closeNow()
                    status("busy", "text" to "another app is using the camera")
                    retryLater()
                }
                override fun onError(cam: CameraDevice, err: Int) {
                    opening = false
                    cam.close()
                    if (device === cam) device = null
                    closeNow()
                    error(when (err) {
                        CameraDevice.StateCallback.ERROR_CAMERA_IN_USE, CameraDevice.StateCallback.ERROR_MAX_CAMERAS_IN_USE -> "camera is busy (another app is using it)"
                        CameraDevice.StateCallback.ERROR_CAMERA_DISABLED -> "camera is turned off by a phone policy"
                        else -> "camera stopped working (code $err)"
                    })
                    retryLater()
                }
            }, handler)
        } catch (e: SecurityException) {
            opening = false
            closeNow()
            send(JSONObject().put("kind", "camera").put("type", "denied"))
        } catch (e: Exception) {
            opening = false
            closeNow()
            error(e.message ?: "camera would not open")
            retryLater()
        }
    }

    @Suppress("DEPRECATION")
    private fun startSession(cam: CameraDevice, r: ImageReader, fpsRange: android.util.Range<Int>?) {
        try {
            cam.createCaptureSession(listOf(r.surface), object : CameraCaptureSession.StateCallback() {
                override fun onConfigured(s: CameraCaptureSession) {
                    if (device !== cam) { s.close(); return }
                    session = s
                    try {
                        val req = cam.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW).apply {
                            addTarget(r.surface)
                            set(CaptureRequest.CONTROL_MODE, CaptureRequest.CONTROL_MODE_AUTO)
                            fpsRange?.let { set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, it) }
                            if (activeMode == "chip") set(CaptureRequest.STATISTICS_FACE_DETECT_MODE, hwFaceMode)
                        }.build()
                        s.setRepeatingRequest(req, captureCallback, handler)
                        retries = 0
                        frames = 0; fpsT0 = SystemClock.elapsedRealtime()
                        startedMsg = JSONObject().put("kind", "camera").put("type", "started")
                            .put("mode", activeMode).put("size", frameSize)
                            .put("fpsRange", fpsRange?.toString() ?: "default")
                            .put("chipFaces", hwFaceMode != CaptureRequest.STATISTICS_FACE_DETECT_MODE_OFF)
                        send(JSONObject(startedMsg.toString()))
                    } catch (e: Exception) {
                        error(e.message ?: "camera would not start")
                        closeNow(); retryLater()
                    }
                }
                override fun onConfigureFailed(s: CameraCaptureSession) {
                    error("camera would not start a session")
                    closeNow(); retryLater()
                }
            }, handler)
        } catch (e: Exception) {
            error(e.message ?: "camera would not start")
            closeNow(); retryLater()
        }
    }

    private fun retryLater() {
        if (!wanted || retries >= 20) return
        val delay = (10_000L * (1 shl minOf(retries, 4))).coerceAtMost(120_000L)
        retries++
        handler.postDelayed({ if (wanted && !suspended && device == null) open() }, delay)
    }

    private fun closeNow() {
        runCatching { session?.close() }
        runCatching { device?.close() }
        runCatching { reader?.close() }
        session = null; device = null; reader = null; startedMsg = null
        swFaces = JSONArray()
        previewOn = false
    }

    // ---------- frames ----------

    private val captureCallback = object : CameraCaptureSession.CaptureCallback() {
        override fun onCaptureCompleted(s: CameraCaptureSession, req: CaptureRequest, result: TotalCaptureResult) {
            val now = SystemClock.elapsedRealtime()
            frames++
            if (now - fpsT0 >= 2000) { fps = frames * 1000.0 / (now - fpsT0); frames = 0; fpsT0 = now }
            if (now - lastEmit < 200) return
            val faces = if (activeMode == "chip") chipFaces(result) else swFaces
            lastEmit = now
            send(JSONObject().put("kind", "faces").put("faces", faces).put("mode", activeMode)
                .put("fps", Math.round(fps * 10) / 10.0).put("light", if (light < 0) JSONObject.NULL else light))
        }
    }

    private fun chipFaces(result: TotalCaptureResult): JSONArray {
        val out = JSONArray()
        val arr = activeArray ?: return out
        val faces = result.get(CaptureResult.STATISTICS_FACES) ?: return out
        val r = rotationNeeded()
        for (f in faces) {
            if (f.score < 1) continue
            val b = f.bounds
            val u = (b.exactCenterX() - arr.left) / arr.width().toDouble()
            val v = (b.exactCenterY() - arr.top) / arr.height().toDouble()
            val (x, y) = toScreen(u, v, r)
            val size = maxOf(b.width() / arr.width().toDouble(), b.height() / arr.height().toDouble())
            out.put(face(x, y, size, f.score / 100.0))
        }
        return out
    }

    private fun onImage(r: ImageReader) {
        val img = try { r.acquireLatestImage() } catch (e: Exception) { null } ?: return
        try {
            val now = SystemClock.elapsedRealtime()
            val plane = img.planes[0]
            val buf = plane.buffer
            val w = img.width; val h = img.height
            val rowStride = plane.rowStride; val pixStride = plane.pixelStride
            if (now - lastLight >= 1000) {
                lastLight = now
                var sum = 0L; var n = 0
                var yy = 0
                while (yy < h) { var xx = 0; while (xx < w) { sum += buf.get(yy * rowStride + xx * pixStride).toInt() and 0xFF; n++; xx += 16 }; yy += 16 }
                light = if (n > 0) Math.round(sum * 100.0 / n / 255.0) / 100.0 else -1.0
            }
            if (previewOn && now - lastPreview >= 500) {
                lastPreview = now
                val bmp = uprightGray(buf, w, h, rowStride, pixStride, 240)
                val out = java.io.ByteArrayOutputStream()
                bmp.compress(Bitmap.CompressFormat.JPEG, 60, out)
                bmp.recycle()
                send(JSONObject().put("kind", "preview")
                    .put("data", "data:image/jpeg;base64," + android.util.Base64.encodeToString(out.toByteArray(), android.util.Base64.NO_WRAP)))
            }
            if (activeMode == "software" && now - lastSw >= 350) {
                lastSw = now
                swFaces = softwareFaces(buf, w, h, rowStride, pixStride)
            }
        } catch (e: Exception) {
            // a dropped frame doesn't matter
        } finally {
            img.close()
        }
    }

    /** Small upright grey copy of the picture, as you'd see it in a mirror. */
    private fun uprightGray(buf: ByteBuffer, w: Int, h: Int, rowStride: Int, pixStride: Int, longSide: Int): Bitmap {
        val r = rotationNeeded()
        val swap = r == 90 || r == 270
        val scale = longSide.toDouble() / maxOf(w, h)
        var ow = ((if (swap) h else w) * scale).toInt()
        val oh = ((if (swap) w else h) * scale).toInt()
        if (ow % 2 == 1) ow-- // FaceDetector needs an even width
        val px = ShortArray(ow * oh)
        for (oy in 0 until oh) {
            val y = (oy + 0.5) / oh
            for (ox in 0 until ow) {
                val (u, v) = toSensor((ox + 0.5) / ow, y, r)
                val sx = (u * w).toInt().coerceIn(0, w - 1)
                val sy = (v * h).toInt().coerceIn(0, h - 1)
                val g = buf.get(sy * rowStride + sx * pixStride).toInt() and 0xFF
                px[oy * ow + ox] = (((g shr 3) shl 11) or ((g shr 2) shl 5) or (g shr 3)).toShort()
            }
        }
        val bmp = Bitmap.createBitmap(ow, oh, Bitmap.Config.RGB_565)
        val bb = ByteBuffer.allocateDirect(px.size * 2).order(ByteOrder.nativeOrder())
        bb.asShortBuffer().put(px)
        bmp.copyPixelsFromBuffer(bb)
        return bmp
    }

    /** Runs android.media.FaceDetector on a small upright grey copy of the picture. */
    private fun softwareFaces(buf: ByteBuffer, w: Int, h: Int, rowStride: Int, pixStride: Int): JSONArray {
        val bmp = uprightGray(buf, w, h, rowStride, pixStride, 320)
        val ow = bmp.width; val oh = bmp.height
        val found = arrayOfNulls<FaceDetector.Face>(3)
        val n = try { FaceDetector(ow, oh, found.size).findFaces(bmp, found) } catch (e: Exception) { 0 }
        bmp.recycle()
        val out = JSONArray()
        val mid = PointF()
        for (i in 0 until n) {
            val f = found[i] ?: continue
            f.getMidPoint(mid)
            val eyes = f.eyesDistance().toDouble()
            // the mid point is between the eyes; the face's centre is a little lower
            out.put(face(mid.x / ow.toDouble(), (mid.y + eyes * 0.4) / oh, eyes * 2.4 / ow, f.confidence().toDouble()))
        }
        return out
    }

    // ---------- geometry ----------

    /**
     * How far the mirrored camera picture must turn clockwise to match the
     * screen (same rule Android uses for front camera previews).
     */
    @Suppress("DEPRECATION")
    private fun rotationNeeded(): Int {
        val now = SystemClock.elapsedRealtime()
        if (now - rotationAt > 1000) {
            rotationAt = now
            rotation = when (activity.windowManager.defaultDisplay.rotation) {
                Surface.ROTATION_90 -> 90
                Surface.ROTATION_180 -> 180
                Surface.ROTATION_270 -> 270
                else -> 0
            }
        }
        return (360 - (sensorOrientation + rotation) % 360) % 360
    }

    /** Camera sensor position (0..1) → screen position as in a mirror (0..1). */
    private fun toScreen(u: Double, v: Double, r: Int): Pair<Double, Double> {
        val a = 1 - u; val b = v // mirror
        return when (r) {
            90 -> Pair(1 - b, a)
            180 -> Pair(1 - a, 1 - b)
            270 -> Pair(b, 1 - a)
            else -> Pair(a, b)
        }
    }

    /** Inverse of [toScreen]. */
    private fun toSensor(x: Double, y: Double, r: Int): Pair<Double, Double> {
        val (a, b) = when (r) {
            90 -> Pair(y, 1 - x)
            180 -> Pair(1 - x, 1 - y)
            270 -> Pair(1 - y, x)
            else -> Pair(x, y)
        }
        return Pair(1 - a, b)
    }

    private fun face(x: Double, y: Double, size: Double, score: Double) = JSONObject()
        .put("x", round3(x)).put("y", round3(y)).put("size", round3(size)).put("score", round3(score))

    private fun round3(d: Double) = Math.round(d.coerceIn(0.0, 1.0) * 1000) / 1000.0

    private fun status(type: String, vararg extra: Pair<String, Any>) {
        val j = JSONObject().put("kind", "camera").put("type", type)
        extra.forEach { (k, v) -> j.put(k, v) }
        send(j)
    }

    private fun error(text: String) = status("error", "text" to text)
}
