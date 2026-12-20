package com.headunit.app

import android.Manifest
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaController
import android.media.session.MediaSessionManager
import android.media.session.PlaybackState
import android.net.Uri
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.KeyEvent
import android.view.LayoutInflater
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.view.WindowManager
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import android.widget.Toast
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.roundToInt

class MainActivity : Activity() {

    private lateinit var prefs: Prefs
    private val handler = Handler(Looper.getMainLooper())

    private lateinit var clock: TextView
    private lateinit var date: TextView
    private lateinit var speed: TextView
    private lateinit var speedUnit: TextView
    private lateinit var heading: TextView
    private lateinit var trackTitle: TextView
    private lateinit var trackArtist: TextView
    private lateinit var mediaHint: TextView
    private lateinit var albumArt: ImageView
    private lateinit var playBtn: ImageButton

    private var locationManager: LocationManager? = null
    private var lastFixAt = 0L
    private var sessionManager: MediaSessionManager? = null
    private var controller: MediaController? = null
    private lateinit var mapPanel: MapPanel

    // ---------- lifecycle ----------

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        prefs = Prefs(this)
        setContentView(R.layout.activity_main)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        clock = findViewById(R.id.clock)
        date = findViewById(R.id.date)
        speed = findViewById(R.id.speed)
        speedUnit = findViewById(R.id.speedUnit)
        heading = findViewById(R.id.heading)
        trackTitle = findViewById(R.id.trackTitle)
        trackArtist = findViewById(R.id.trackArtist)
        mediaHint = findViewById(R.id.mediaHint)
        albumArt = findViewById(R.id.albumArt)
        playBtn = findViewById(R.id.playBtn)
        trackTitle.isSelected = true // start marquee
        findViewById<View>(R.id.mapCard).clipToOutline = true
        mapPanel = MapPanel(this, findViewById<FrameLayout>(R.id.mapContainer), findViewById(R.id.recenterBtn))

        findViewById<View>(R.id.settingsBtn).setOnClickListener {
            startActivity(Intent(this, SettingsActivity::class.java))
        }
        speed.setOnClickListener { prefs.useKmh = !prefs.useKmh; speed.text = "--"; updateUnitLabel() }
        findViewById<View>(R.id.speedPanel).setOnClickListener { speed.performClick() }

        findViewById<View>(R.id.prevBtn).setOnClickListener { mediaCommand(KeyEvent.KEYCODE_MEDIA_PREVIOUS) }
        findViewById<View>(R.id.nextBtn).setOnClickListener { mediaCommand(KeyEvent.KEYCODE_MEDIA_NEXT) }
        playBtn.setOnClickListener { mediaCommand(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE) }
        findViewById<View>(R.id.mediaCard).setOnClickListener {
            if (!hasNotificationAccess()) {
                startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))
            } else {
                controller?.packageName?.let { launchPackage(it) }
            }
        }

        askForFirstRunPermissions()
    }

    override fun onResume() {
        super.onResume()
        goImmersive()
        updateUnitLabel()
        buildTiles()
        handler.post(clockTick)
        startLocation()
        mapPanel.onResume(prefs, checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED)
        connectMedia()
    }

    override fun onPause() {
        super.onPause()
        handler.removeCallbacks(clockTick)
        locationManager?.removeUpdates(locationListener)
        mapPanel.onPause()
        disconnectMedia()
    }

    override fun onWindowFocusChanged(hasFocus: Boolean) {
        super.onWindowFocusChanged(hasFocus)
        if (hasFocus) goImmersive()
    }

    @Deprecated("Back on the home screen does nothing")
    override fun onBackPressed() { /* stay on the head unit */ }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        startLocation()
    }

    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode in 0 until Prefs.EDITABLE_TILES && resultCode == RESULT_OK) {
            val pkg = data?.getStringExtra(AppsActivity.EXTRA_PACKAGE) ?: return
            prefs.setTile(requestCode, if (pkg.startsWith("builtin:") || pkg.isEmpty()) pkg else "app:$pkg")
            buildTiles()
        }
    }

    private fun goImmersive() {
        window.insetsController?.let {
            it.hide(WindowInsets.Type.statusBars() or WindowInsets.Type.navigationBars())
            it.systemBarsBehavior = WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
        } ?: run {
            @Suppress("DEPRECATION")
            window.decorView.systemUiVisibility = (View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                or View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                or View.SYSTEM_UI_FLAG_LAYOUT_STABLE)
        }
    }

    private fun askForFirstRunPermissions() {
        val wanted = mutableListOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
        if (android.os.Build.VERSION.SDK_INT >= 31) wanted += Manifest.permission.BLUETOOTH_CONNECT
        val missing = wanted.filter { checkSelfPermission(it) != PackageManager.PERMISSION_GRANTED }
        if (missing.isNotEmpty()) requestPermissions(missing.toTypedArray(), 1)
    }

    // ---------- clock ----------

    private val clockTick = object : Runnable {
        override fun run() {
            val now = Date()
            val is24 = android.text.format.DateFormat.is24HourFormat(this@MainActivity)
            clock.text = SimpleDateFormat(if (is24) "HH:mm" else "h:mm", Locale.getDefault()).format(now)
            date.text = SimpleDateFormat("EEE, MMM d", Locale.getDefault()).format(now)
            // No GPS fix for a while: don't keep showing a stale speed
            if (lastFixAt != 0L && SystemClock.elapsedRealtime() - lastFixAt > 5000) {
                speed.text = "--"; heading.text = "Waiting for GPS"
            }
            handler.postDelayed(this, 1000)
        }
    }

    // ---------- speed ----------

    private fun updateUnitLabel() { speedUnit.text = if (prefs.useKmh) "KM/H" else "MPH" }

    private val locationListener = LocationListener { loc: Location ->
        lastFixAt = SystemClock.elapsedRealtime()
        val mps = if (loc.hasSpeed()) loc.speed else 0f
        val value = if (prefs.useKmh) mps * 3.6f else mps * 2.23694f
        speed.text = if (value < 1f) "0" else value.roundToInt().toString()
        heading.text = if (loc.hasBearing() && mps > 1f) compass(loc.bearing) else ""
    }

    private fun compass(b: Float): String {
        val dirs = arrayOf("N", "NE", "E", "SE", "S", "SW", "W", "NW")
        return "Heading " + dirs[((b + 22.5f) / 45f).toInt() % 8]
    }

    private fun startLocation() {
        if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) {
            heading.text = "Allow location"
            heading.setOnClickListener { askForFirstRunPermissions() }
            return
        }
        heading.setOnClickListener(null)
        val lm = getSystemService(LocationManager::class.java) ?: return
        locationManager = lm
        try {
            lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 1000L, 0f, locationListener, Looper.getMainLooper())
        } catch (e: Exception) {
            heading.text = "GPS unavailable"
        }
    }

    // ---------- media ----------

    private fun hasNotificationAccess(): Boolean {
        val enabled = Settings.Secure.getString(contentResolver, "enabled_notification_listeners") ?: return false
        return enabled.contains(packageName)
    }

    private val sessionsListener = MediaSessionManager.OnActiveSessionsChangedListener { list ->
        attachController(list?.firstOrNull())
    }

    private val controllerCallback = object : MediaController.Callback() {
        override fun onMetadataChanged(metadata: MediaMetadata?) = showMedia()
        override fun onPlaybackStateChanged(state: PlaybackState?) = showMedia()
        override fun onSessionDestroyed() = attachController(null)
    }

    private fun connectMedia() {
        if (!hasNotificationAccess()) {
            mediaHint.visibility = View.VISIBLE
            return
        }
        mediaHint.visibility = View.GONE
        val msm = getSystemService(MediaSessionManager::class.java) ?: return
        sessionManager = msm
        val cn = ComponentName(this, MediaListenerService::class.java)
        try {
            msm.addOnActiveSessionsChangedListener(sessionsListener, cn)
            attachController(msm.getActiveSessions(cn).firstOrNull())
        } catch (e: SecurityException) {
            mediaHint.visibility = View.VISIBLE
        }
    }

    private fun disconnectMedia() {
        sessionManager?.removeOnActiveSessionsChangedListener(sessionsListener)
        controller?.unregisterCallback(controllerCallback)
        controller = null
    }

    private fun attachController(c: MediaController?) {
        controller?.unregisterCallback(controllerCallback)
        controller = c
        c?.registerCallback(controllerCallback, handler)
        showMedia()
    }

    private fun showMedia() {
        val c = controller
        val md = c?.metadata
        if (c == null || md == null) {
            trackTitle.text = "Nothing playing"
            trackArtist.text = ""
            albumArt.setImageResource(R.drawable.ic_music)
            playBtn.setImageResource(R.drawable.ic_play)
            return
        }
        trackTitle.text = md.getString(MediaMetadata.METADATA_KEY_TITLE) ?: appName(c.packageName)
        trackArtist.text = md.getString(MediaMetadata.METADATA_KEY_ARTIST)
            ?: md.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST) ?: appName(c.packageName)
        val art: Bitmap? = md.getBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART)
            ?: md.getBitmap(MediaMetadata.METADATA_KEY_ART)
        if (art != null) { albumArt.setPadding(0, 0, 0, 0); albumArt.setImageBitmap(art) }
        else { albumArt.setPadding(16, 16, 16, 16); albumArt.setImageResource(R.drawable.ic_music) }
        val playing = c.playbackState?.state == PlaybackState.STATE_PLAYING
        playBtn.setImageResource(if (playing) R.drawable.ic_pause else R.drawable.ic_play)
    }

    private fun mediaCommand(keyCode: Int) {
        val c = controller
        if (c != null) {
            val t = c.transportControls
            when (keyCode) {
                KeyEvent.KEYCODE_MEDIA_NEXT -> t.skipToNext()
                KeyEvent.KEYCODE_MEDIA_PREVIOUS -> t.skipToPrevious()
                else -> if (c.playbackState?.state == PlaybackState.STATE_PLAYING) t.pause() else t.play()
            }
            return
        }
        // No access to the session: send a media button like a Bluetooth remote would
        val am = getSystemService(AudioManager::class.java)
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
        am.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
    }

    // ---------- tiles ----------

    private fun buildTiles() {
        val rows = listOf(findViewById<LinearLayout>(R.id.row1), findViewById<LinearLayout>(R.id.row2))
        rows.forEach { it.removeAllViews() }
        for (slot in 0 until 8) {
            val view = LayoutInflater.from(this).inflate(R.layout.tile, rows[slot / 4], false)
            val icon = view.findViewById<ImageView>(R.id.tileIcon)
            val label = view.findViewById<TextView>(R.id.tileLabel)
            val action = if (slot == 7) "builtin:apps" else prefs.tile(slot)
            describe(action, icon, label)
            view.setOnClickListener { runTile(action, slot) }
            if (slot < Prefs.EDITABLE_TILES) {
                view.setOnLongClickListener {
                    startActivityForResult(
                        Intent(this, AppsActivity::class.java).putExtra(AppsActivity.EXTRA_PICK, true),
                        slot
                    )
                    true
                }
            }
            rows[slot / 4].addView(view)
        }
    }

    private fun describe(action: String, icon: ImageView, label: TextView) {
        when (action) {
            "builtin:nav" -> { icon.setImageResource(R.drawable.ic_nav); label.text = "Navigate" }
            "builtin:music" -> { icon.setImageResource(R.drawable.ic_music); label.text = "Music" }
            "builtin:phone" -> { icon.setImageResource(R.drawable.ic_phone); label.text = "Phone" }
            "builtin:messages" -> { icon.setImageResource(R.drawable.ic_message); label.text = "Messages" }
            "builtin:voice" -> { icon.setImageResource(R.drawable.ic_mic); label.text = "Assistant" }
            "builtin:home" -> { icon.setImageResource(R.drawable.ic_home); label.text = "Go home" }
            "builtin:aa" -> { icon.setImageResource(R.drawable.ic_car); label.text = "Android Auto" }
            "builtin:apps" -> { icon.setImageResource(R.drawable.ic_apps); label.text = "All apps" }
            "" -> { icon.setImageResource(R.drawable.ic_add); label.text = "Hold to set" }
            else -> {
                val pkg = action.removePrefix("app:")
                try {
                    icon.setImageDrawable(packageManager.getApplicationIcon(pkg))
                    label.text = appName(pkg)
                } catch (e: PackageManager.NameNotFoundException) {
                    icon.setImageResource(R.drawable.ic_add); label.text = "App removed"
                }
            }
        }
    }

    private fun runTile(action: String, slot: Int) {
        try {
            when (action) {
                "builtin:nav" -> if (!launchPackage("com.google.android.apps.maps", quiet = true) &&
                    !launchPackage("com.waze", quiet = true)) {
                    startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=")))
                }
                "builtin:music" -> startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MUSIC)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                "builtin:phone" -> startActivity(Intent(Intent.ACTION_DIAL))
                "builtin:messages" -> startActivity(Intent.makeMainSelectorActivity(Intent.ACTION_MAIN, Intent.CATEGORY_APP_MESSAGING)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                "builtin:voice" -> startActivity(Intent(Intent.ACTION_VOICE_COMMAND).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                "builtin:home" -> navigateHome()
                "builtin:aa" -> if (!AndroidAuto.open(this)) {
                    toast("Install Open Headunit to show Android Auto from your other phone")
                }
                "builtin:apps" -> startActivity(Intent(this, AppsActivity::class.java))
                "" -> startActivityForResult(Intent(this, AppsActivity::class.java).putExtra(AppsActivity.EXTRA_PICK, true), slot)
                else -> launchPackage(action.removePrefix("app:"))
            }
        } catch (e: ActivityNotFoundException) {
            toast("No app on this phone can do that. Hold the tile to pick a different app.")
        }
    }

    private fun navigateHome() {
        val address = prefs.homeAddress
        if (address.isBlank()) {
            toast("Set your home address in settings first")
            startActivity(Intent(this, SettingsActivity::class.java))
            return
        }
        val q = Uri.encode(address)
        try {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=$q"))
                .setPackage("com.google.android.apps.maps"))
        } catch (e: ActivityNotFoundException) {
            startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=$q")))
        }
    }

    private fun launchPackage(pkg: String, quiet: Boolean = false): Boolean {
        val intent = packageManager.getLaunchIntentForPackage(pkg)
        if (intent == null) {
            if (!quiet) toast("App not installed")
            return false
        }
        startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        return true
    }

    private fun appName(pkg: String): String = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(pkg, 0)).toString()
    } catch (e: PackageManager.NameNotFoundException) { pkg }

    private fun toast(msg: String) = Toast.makeText(this, msg, Toast.LENGTH_LONG).show()
}
