package com.rocky.deskbot

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import org.json.JSONArray
import org.json.JSONObject

/**
 * Accelerometer for "Rocky got knocked off his stand". The page does the
 * detecting (js/drop.js); this only forwards readings as
 * {kind:"motion", s:[t, x, y, z, t, x, y, z, ...]} (t in ms, m/s²).
 *
 * To keep the WebView quiet, a batch is sent every 100 ms only while the phone
 * is moving; when it sits still, one reading a second is enough to know which
 * way up it is.
 */
class RockyMotion(context: Context, private val send: (JSONObject) -> Unit) : SensorEventListener {

    private val sm = context.getSystemService(Context.SENSOR_SERVICE) as SensorManager
    private val accel: Sensor? = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
    private val batch = ArrayList<Double>(64)
    private var batchStart = 0L
    private var batchLively = false
    private var lastSent = 0L
    private var wanted = false
    private var running = false

    val available get() = accel != null

    fun start() { wanted = true; register() }
    fun stop() { wanted = false; unregister() }
    fun suspend() = unregister()
    fun resume() { if (wanted) register() }

    private fun register() {
        if (running || accel == null) return
        running = sm.registerListener(this, accel, SensorManager.SENSOR_DELAY_GAME)
    }

    private fun unregister() {
        if (!running) return
        sm.unregisterListener(this)
        running = false
        batch.clear()
    }

    override fun onSensorChanged(e: SensorEvent) {
        val now = SystemClock.elapsedRealtime()
        val (x, y, z) = Triple(e.values[0].toDouble(), e.values[1].toDouble(), e.values[2].toDouble())
        val mag = Math.sqrt(x * x + y * y + z * z)
        if (batch.isEmpty()) { batchStart = now; batchLively = false }
        batch.add(now.toDouble()); batch.add(x); batch.add(y); batch.add(z)
        if (Math.abs(mag - SensorManager.GRAVITY_EARTH) > 2.0) batchLively = true
        if (now - batchStart < 100) return
        if (batchLively || now - lastSent >= 1000) {
            val s = JSONArray()
            if (batchLively) batch.forEach { s.put(Math.round(it * 100) / 100.0) }
            else batch.takeLast(4).forEach { s.put(Math.round(it * 100) / 100.0) }
            send(JSONObject().put("kind", "motion").put("s", s))
            lastSent = now
        }
        batch.clear()
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) {}
}
