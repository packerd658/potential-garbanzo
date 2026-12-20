package com.headunit.app

import android.view.LayoutInflater
import android.view.View
import android.widget.ImageButton
import android.widget.ImageView
import android.widget.LinearLayout
import android.widget.TextView
import app.cash.paparazzi.DeviceConfig
import app.cash.paparazzi.Paparazzi
import com.android.resources.Density
import com.android.resources.ScreenOrientation
import org.junit.Rule
import org.junit.Test

/** Renders the real layouts with sample data. Run: ./gradlew recordPaparazziDebug */
class PreviewTest {
    @get:Rule
    val paparazzi = Paparazzi(
        deviceConfig = DeviceConfig(
            screenWidth = 2340, screenHeight = 1080, xdpi = 396, ydpi = 396,
            density = Density.create(420), orientation = ScreenOrientation.LANDSCAPE,
            softButtons = false,
        ),
        theme = "HeadUnitTheme",
        showSystemUi = false,
    )

    private fun home(playing: Boolean): View {
        val inflater = LayoutInflater.from(paparazzi.context)
        val root = inflater.inflate(R.layout.activity_main, null)
        root.findViewById<TextView>(R.id.clock).text = "4:27"
        root.findViewById<TextView>(R.id.date).text = "Sun, Dec 20"
        root.findViewById<TextView>(R.id.speed).text = if (playing) "47" else "0"
        root.findViewById<TextView>(R.id.heading).text = if (playing) "Heading NE" else ""
        if (playing) {
            root.findViewById<TextView>(R.id.trackTitle).text = "Highway Song"
            root.findViewById<TextView>(R.id.trackArtist).text = "The Road Band"
            root.findViewById<ImageButton>(R.id.playBtn).setImageResource(R.drawable.ic_pause)
        } else {
            root.findViewById<TextView>(R.id.mediaHint).visibility = View.VISIBLE
        }
        val tiles = listOf(
            R.drawable.ic_nav to "Navigate", R.drawable.ic_music to "Music",
            R.drawable.ic_phone to "Phone", R.drawable.ic_message to "Messages",
            R.drawable.ic_home to "Go home", R.drawable.ic_mic to "Assistant",
            R.drawable.ic_add to "Hold to set", R.drawable.ic_apps to "All apps",
        )
        val rows = listOf(root.findViewById<LinearLayout>(R.id.row1), root.findViewById<LinearLayout>(R.id.row2))
        tiles.forEachIndexed { i, (icon, label) ->
            val t = inflater.inflate(R.layout.tile, rows[i / 4], false)
            t.findViewById<ImageView>(R.id.tileIcon).setImageResource(icon)
            t.findViewById<TextView>(R.id.tileLabel).text = label
            rows[i / 4].addView(t)
        }
        return root
    }

    @Test fun driving() = paparazzi.snapshot(home(playing = true))
    @Test fun parked() = paparazzi.snapshot(home(playing = false))
}
