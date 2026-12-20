package com.headunit.app

import android.annotation.SuppressLint
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import android.provider.Settings
import android.util.Log

/** Opens the head unit when the car's Bluetooth (or a Carsifi adapter) connects. */
class CarConnectReceiver : BroadcastReceiver() {

    @SuppressLint("MissingPermission")
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != BluetoothDevice.ACTION_ACL_CONNECTED) return
        val prefs = Prefs(context)
        if (!prefs.autoLaunch) return

        val device: BluetoothDevice? = if (Build.VERSION.SDK_INT >= 33) {
            intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
        } else {
            @Suppress("DEPRECATION") intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
        }
        val name = try { device?.name } catch (e: SecurityException) { null }
        if (!prefs.isCarDevice(device?.address, name)) return

        // Android 10+ blocks apps from opening screens from the background unless
        // "Display over other apps" is allowed for this app.
        if (Build.VERSION.SDK_INT >= 29 && !Settings.canDrawOverlays(context)) {
            Log.w("HeadUnit", "Car connected but 'Display over other apps' is off; not launching")
            return
        }
        if (prefs.launchAndroidAuto && AndroidAuto.isInstalled(context)) {
            AndroidAuto.open(context)
            return
        }
        context.startActivity(
            Intent(context, MainActivity::class.java)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_REORDER_TO_FRONT)
        )
    }
}
