package com.headunit.app

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.Gravity
import android.view.LayoutInflater
import android.widget.FrameLayout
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
        // Real map tiles need the internet, so the preview draws a stand-in street map
        val map = root.findViewById<FrameLayout>(R.id.mapContainer)
        map.addView(ImageView(paparazzi.context).apply { setImageBitmap(fakeMap()); scaleType = ImageView.ScaleType.CENTER_CROP })
        map.addView(ImageView(paparazzi.context).apply {
            setImageResource(R.drawable.map_arrow)
            layoutParams = FrameLayout.LayoutParams(FrameLayout.LayoutParams.WRAP_CONTENT, FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER)
        })
        val tiles = listOf(
            R.drawable.ic_nav to "Navigate", R.drawable.ic_music to "Music",
            R.drawable.ic_phone to "Phone", R.drawable.ic_message to "Messages",
            R.drawable.ic_home to "Go home", R.drawable.ic_mic to "Assistant",
            R.drawable.ic_car to "Android Auto", R.drawable.ic_apps to "All apps",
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

    private fun fakeMap(): Bitmap {
        val w = 1400; val h = 1100
        val b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888)
        val c = Canvas(b)
        c.drawColor(Color.rgb(38, 41, 46))
        val park = Paint().apply { color = Color.rgb(34, 48, 40) }
        c.drawRect(120f, 140f, 430f, 380f, park)
        c.drawRect(900f, 700f, 1250f, 980f, park)
        val water = Paint().apply { color = Color.rgb(24, 32, 46) }
        c.drawRect(1050f, 0f, 1400f, 260f, water)
        val small = Paint().apply { color = Color.rgb(62, 66, 72); strokeWidth = 10f }
        for (x in 60 until w step 150) c.drawLine(x.toFloat(), 0f, (x + 40).toFloat(), h.toFloat(), small)
        for (y in 40 until h step 130) c.drawLine(0f, y.toFloat(), w.toFloat(), (y - 30).toFloat(), small)
        val main = Paint().apply { color = Color.rgb(96, 100, 108); strokeWidth = 22f; style = Paint.Style.STROKE; isAntiAlias = true }
        c.drawPath(Path().apply { moveTo(0f, 900f); cubicTo(400f, 760f, 600f, 560f, 700f, 550f); cubicTo(900f, 530f, 1100f, 300f, 1400f, 120f) }, main)
        c.drawLine(690f, 0f, 715f, 1100f, main)
        return b
    }

    @Test fun driving() = paparazzi.snapshot(home(playing = true))
    @Test fun parked() = paparazzi.snapshot(home(playing = false))
}
