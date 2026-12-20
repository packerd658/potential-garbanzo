package com.headunit.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlertDialog
import android.bluetooth.BluetoothManager
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.InputType
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.Switch
import android.widget.TextView

/** Settings screen, built in code to keep the project small. */
class SettingsActivity : Activity() {

    private lateinit var prefs: Prefs
    private lateinit var root: LinearLayout
    private lateinit var homeField: EditText
    private lateinit var keywordField: EditText
    private lateinit var devicesStatus: TextView
    private lateinit var overlayBtn: Button
    private lateinit var notifBtn: Button
    private lateinit var aaBtn: Button

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        val pad = dp(20)
        root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(pad, pad, pad, pad) }
        setContentView(ScrollView(this).apply { setBackgroundColor(getColor(R.color.bg)); addView(root) })

        header("Driving")
        switch("Show speed in km/h", prefs.useKmh) { prefs.useKmh = it }
        switch("Dark map (easier on the eyes at night)", prefs.darkMap) { prefs.darkMap = it }
        homeField = field("Home address (for the Go home tile)", prefs.homeAddress, InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_POSTAL_ADDRESS)

        header("Open automatically in the car")
        note("When the phone connects to your car's Bluetooth (or a Carsifi adapter), the head unit opens by itself.")
        switch("Open when the car connects", prefs.autoLaunch) { prefs.autoLaunch = it }
        switch("Open Android Auto instead of this dashboard", prefs.launchAndroidAuto) { prefs.launchAndroidAuto = it }
        button("Choose car Bluetooth devices") { pickDevices() }
        devicesStatus = note("")
        keywordField = field("Also treat devices whose name contains (comma separated)", prefs.carKeywords, InputType.TYPE_CLASS_TEXT)
        overlayBtn = button("") {
            startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:$packageName")))
        }
        note("Android needs \"Display over other apps\" before an app may open itself in the background.")

        header("Android Auto")
        note("Shows Android Auto from your other phone (like a Pixel 9) on this screen, using the free Open Headunit app.")
        aaBtn = button("") { AndroidAuto.open(this) }
        header("Song info and controls")
        notifBtn = button("") { startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)) }
        note("Notification access lets the head unit show the song, album art and play state from Spotify, YouTube Music and other players.")

        header("Tips")
        note("• Hold a spot on the map to get directions there.\n" +
            "• Hold any tile on the home screen to change which app it opens.\n" +
            "• Tap the speed to switch between MPH and KM/H.\n" +
            "• Swipe from the screen edge to bring back Android's own buttons.")
    }

    override fun onResume() {
        super.onResume()
        val overlayOk = Build.VERSION.SDK_INT < 29 || Settings.canDrawOverlays(this)
        overlayBtn.text = if (overlayOk) "✓ Display over other apps: allowed" else "Allow \"Display over other apps\""
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: ""
        notifBtn.text = if (enabled.contains(packageName)) "✓ Notification access: allowed" else "Allow notification access"
        aaBtn.text = if (AndroidAuto.isInstalled(this)) "✓ Open Headunit installed: open it" else "Get Open Headunit (Play Store)"
        showDevices()
    }

    override fun onPause() {
        super.onPause()
        prefs.homeAddress = homeField.text.toString().trim()
        prefs.carKeywords = keywordField.text.toString()
    }

    @SuppressLint("MissingPermission")
    private fun pickDevices() {
        if (Build.VERSION.SDK_INT >= 31 &&
            checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(arrayOf(Manifest.permission.BLUETOOTH_CONNECT), 2)
            return
        }
        val adapter = getSystemService(BluetoothManager::class.java)?.adapter
        val bonded = adapter?.bondedDevices?.toList().orEmpty().sortedBy { it.name ?: "" }
        if (bonded.isEmpty()) {
            AlertDialog.Builder(this).setMessage("No paired Bluetooth devices. Pair the phone with your car (or Carsifi) first, in Android's Bluetooth settings.")
                .setPositiveButton("OK", null).show()
            return
        }
        val chosen = prefs.carDevices.toMutableSet()
        val names = bonded.map { it.name ?: it.address }.toTypedArray()
        val checked = bonded.map { it.address in chosen }.toBooleanArray()
        AlertDialog.Builder(this)
            .setTitle("Which devices are your car?")
            .setMultiChoiceItems(names, checked) { _, i, on ->
                if (on) chosen += bonded[i].address else chosen -= bonded[i].address
            }
            .setPositiveButton("Save") { _, _ -> prefs.carDevices = chosen; showDevices() }
            .setNegativeButton("Cancel", null)
            .show()
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == 2 && grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED) pickDevices()
    }

    private fun showDevices() {
        val n = prefs.carDevices.size
        devicesStatus.text = if (n == 0) "No devices chosen (name keywords still apply)." else "$n device(s) chosen."
    }

    // ---------- tiny view helpers ----------

    private fun dp(v: Int) = (v * resources.displayMetrics.density).toInt()

    private fun header(text: String) = root.addView(TextView(this).apply {
        this.text = text; textSize = 20f; setTextColor(getColor(R.color.accent)); setPadding(0, dp(18), 0, dp(6))
    })

    private fun note(text: String): TextView = TextView(this).apply {
        this.text = text; textSize = 14f; setTextColor(getColor(R.color.text_dim)); setPadding(0, dp(4), 0, dp(8))
    }.also { root.addView(it) }

    private fun switch(label: String, value: Boolean, onChange: (Boolean) -> Unit) = root.addView(Switch(this).apply {
        text = label; textSize = 17f; isChecked = value; setPadding(0, dp(10), 0, dp(10))
        setOnCheckedChangeListener { _, on -> onChange(on) }
    })

    private fun button(label: String, onClick: () -> Unit): Button = Button(this).apply {
        text = label; isAllCaps = false; textSize = 16f; gravity = Gravity.START or Gravity.CENTER_VERTICAL
        setOnClickListener { onClick() }
    }.also { root.addView(it) }

    private fun field(hint: String, value: String, type: Int): EditText {
        root.addView(TextView(this).apply { text = hint; textSize = 15f; setPadding(0, dp(10), 0, 0) })
        return EditText(this).apply { setText(value); inputType = type; isSingleLine = true }
            .also { root.addView(it) }
    }
}
