package com.headunit.app

import android.content.Context
import android.content.SharedPreferences

/** All user settings in one place. */
class Prefs(context: Context) {
    private val sp: SharedPreferences =
        context.getSharedPreferences("headunit", Context.MODE_PRIVATE)

    var useKmh: Boolean
        get() = sp.getBoolean("use_kmh", false)
        set(v) = sp.edit().putBoolean("use_kmh", v).apply()

    var autoLaunch: Boolean
        get() = sp.getBoolean("auto_launch", true)
        set(v) = sp.edit().putBoolean("auto_launch", v).apply()

    /** MAC addresses of paired Bluetooth devices that count as "the car". */
    var carDevices: Set<String>
        get() = sp.getStringSet("car_devices", emptySet()) ?: emptySet()
        set(v) = sp.edit().putStringSet("car_devices", v).apply()

    /**
     * Any Bluetooth device whose name contains one of these words (comma separated)
     * also counts as the car. "carsifi" is there by default so a Carsifi adapter is
     * recognised without picking it from the list.
     */
    var carKeywords: String
        get() = sp.getString("car_keywords", "carsifi") ?: "carsifi"
        set(v) = sp.edit().putString("car_keywords", v).apply()

    var darkMap: Boolean
        get() = sp.getBoolean("dark_map", true)
        set(v) = sp.edit().putBoolean("dark_map", v).apply()

    /** When the car connects, open Android Auto (Open Headunit) instead of the dashboard. */
    var launchAndroidAuto: Boolean
        get() = sp.getBoolean("launch_aa", false)
        set(v) = sp.edit().putBoolean("launch_aa", v).apply()

    var homeAddress: String
        get() = sp.getString("home_address", "") ?: ""
        set(v) = sp.edit().putString("home_address", v).apply()

    fun tile(slot: Int): String = sp.getString("tile_$slot", DEFAULT_TILES.getOrElse(slot) { "" }) ?: ""
    fun setTile(slot: Int, value: String) = sp.edit().putString("tile_$slot", value).apply()

    fun isCarDevice(address: String?, name: String?): Boolean {
        if (address != null && address in carDevices) return true
        if (name.isNullOrBlank()) return false
        return carKeywords.split(',').map { it.trim() }.filter { it.isNotEmpty() }
            .any { name.contains(it, ignoreCase = true) }
    }

    companion object {
        /** Tiles 0-6 are user-changeable (long press). Tile 7 is always the app drawer. */
        val DEFAULT_TILES = listOf(
            "builtin:nav", "builtin:music", "builtin:phone", "builtin:messages",
            "builtin:home", "builtin:voice", "builtin:aa"
        )
        const val EDITABLE_TILES = 7
    }
}
