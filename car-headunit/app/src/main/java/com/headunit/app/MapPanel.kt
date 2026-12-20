package com.headunit.app

import android.app.Activity
import android.app.AlertDialog
import android.content.ActivityNotFoundException
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.net.Uri
import android.widget.FrameLayout
import android.widget.ImageButton
import org.osmdroid.config.Configuration
import org.osmdroid.events.MapEventsReceiver
import org.osmdroid.tileprovider.tilesource.OnlineTileSourceBase
import org.osmdroid.tileprovider.tilesource.TileSourceFactory
import org.osmdroid.tileprovider.tilesource.XYTileSource
import org.osmdroid.util.GeoPoint
import org.osmdroid.views.CustomZoomButtonsController
import org.osmdroid.views.MapView
import org.osmdroid.views.overlay.CopyrightOverlay
import org.osmdroid.views.overlay.MapEventsOverlay
import org.osmdroid.views.overlay.mylocation.GpsMyLocationProvider
import org.osmdroid.views.overlay.mylocation.MyLocationNewOverlay
import java.io.File
import java.util.Locale

/**
 * The live map on the home screen. Uses OpenStreetMap data, so no API key is needed.
 * It follows the car; drag to look around, tap the target button to come back.
 * Hold a spot to get turn-by-turn directions there in Google Maps.
 */
class MapPanel(private val activity: Activity, container: FrameLayout, recenterBtn: ImageButton) {

    private val map: MapView
    private val myLocation: MyLocationNewOverlay
    private var currentDark: Boolean? = null

    init {
        Configuration.getInstance().apply {
            userAgentValue = "${activity.packageName}/${BuildConfigCompat.version(activity)}"
            osmdroidBasePath = File(activity.filesDir, "osmdroid")
            osmdroidTileCache = File(activity.cacheDir, "osmdroid-tiles")
        }
        map = MapView(activity).apply {
            setMultiTouchControls(true)
            zoomController.setVisibility(CustomZoomButtonsController.Visibility.NEVER)
            minZoomLevel = 4.0
            maxZoomLevel = 19.0
            controller.setZoom(16.0)
            isTilesScaledToDpi = true
        }
        container.addView(map)

        myLocation = MyLocationNewOverlay(GpsMyLocationProvider(activity), map).apply {
            val arrow = bitmapOf(R.drawable.map_arrow)
            setDirectionArrow(arrow, arrow)
            setPersonAnchor(0.5f, 0.5f)
            setDirectionAnchor(0.5f, 0.5f)
            isDrawAccuracyEnabled = true
            // Jump to the first GPS fix as soon as there is one
            runOnFirstFix { activity.runOnUiThread { map.controller.animateTo(myLocation) } }
        }
        map.overlays.add(myLocation)
        map.overlays.add(MapEventsOverlay(object : MapEventsReceiver {
            override fun singleTapConfirmedHelper(p: GeoPoint?) = false
            override fun longPressHelper(p: GeoPoint?): Boolean { p?.let { askToNavigate(it) }; return true }
        }))
        map.overlays.add(CopyrightOverlay(activity).apply { setTextColor(Color.GRAY) })

        recenterBtn.setOnClickListener {
            myLocation.enableFollowLocation()
            myLocation.myLocation?.let { map.controller.animateTo(it) }
            map.controller.setZoom(16.0)
        }
    }

    fun onResume(prefs: Prefs, hasLocationPermission: Boolean) {
        if (currentDark != prefs.darkMap) {
            currentDark = prefs.darkMap
            map.setTileSource(if (prefs.darkMap) CARTO_DARK else TileSourceFactory.MAPNIK)
        }
        map.onResume()
        if (hasLocationPermission) {
            myLocation.enableMyLocation()
            myLocation.enableFollowLocation()
        }
    }

    fun onPause() {
        myLocation.disableMyLocation()
        map.onPause()
    }

    private fun askToNavigate(p: GeoPoint) {
        AlertDialog.Builder(activity)
            .setTitle("Get directions to this spot?")
            .setPositiveButton("Go") { _, _ ->
                val ll = String.format(Locale.US, "%.6f,%.6f", p.latitude, p.longitude)
                try {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("google.navigation:q=$ll"))
                        .setPackage("com.google.android.apps.maps"))
                } catch (e: ActivityNotFoundException) {
                    activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("geo:$ll?q=$ll")))
                }
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun bitmapOf(res: Int): Bitmap {
        val d = activity.getDrawable(res)!!
        val b = Bitmap.createBitmap(d.intrinsicWidth, d.intrinsicHeight, Bitmap.Config.ARGB_8888)
        d.setBounds(0, 0, b.width, b.height)
        d.draw(Canvas(b))
        return b
    }

    companion object {
        /** Dark map style from CARTO, built on OpenStreetMap data. */
        val CARTO_DARK: OnlineTileSourceBase = XYTileSource(
            "CartoDarkMatter", 1, 19, 256, ".png",
            arrayOf(
                "https://a.basemaps.cartocdn.com/dark_all/",
                "https://b.basemaps.cartocdn.com/dark_all/",
                "https://c.basemaps.cartocdn.com/dark_all/",
                "https://d.basemaps.cartocdn.com/dark_all/",
            ),
            "© OpenStreetMap contributors © CARTO"
        )
    }
}

/** App version for the map's User-Agent (tile servers ask apps to identify themselves). */
private object BuildConfigCompat {
    fun version(a: Activity): String = try {
        a.packageManager.getPackageInfo(a.packageName, 0).versionName ?: "1"
    } catch (e: Exception) { "1" }
}
