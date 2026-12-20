package com.rocky.deskbot

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Starts Rocky after the phone boots (or the app is updated) when
 * "Start Rocky when the phone boots" is ticked in Settings.
 * Works on Android 9 and older (the Galaxy S8+). Android 10+ blocks
 * activity starts from the background, so there it's best-effort.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val action = intent.action ?: return
        if (action != Intent.ACTION_BOOT_COMPLETED && action != Intent.ACTION_MY_PACKAGE_REPLACED) return
        val prefs = context.getSharedPreferences(RockyBridge.PREFS, Context.MODE_PRIVATE)
        if (!prefs.getBoolean(RockyBridge.KEY_BOOT, false)) return
        context.startActivity(
            Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }
}
