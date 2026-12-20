package com.headunit.app

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.net.Uri

/**
 * Android Auto is shown by Open Headunit, a free open-source app that makes this
 * phone act as an Android Auto car screen for another phone (like a Pixel).
 * https://github.com/andreknieriem/open-headunit
 * The ats-headunit fork (github.com/packerd658/ats-headunit) uses the same package name,
 * so this opens whichever of the two is installed.
 */
object AndroidAuto {
    const val PACKAGE = "com.andrerinas.headunitrevived"

    fun isInstalled(context: Context) = context.packageManager.getLaunchIntentForPackage(PACKAGE) != null

    /** Opens Open Headunit, or its Play Store page if it isn't installed yet. Returns true if it opened the app. */
    fun open(context: Context): Boolean {
        val launch = context.packageManager.getLaunchIntentForPackage(PACKAGE)
        if (launch != null) {
            context.startActivity(launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return true
        }
        val store = Intent(Intent.ACTION_VIEW, Uri.parse("market://details?id=$PACKAGE"))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        try {
            context.startActivity(store)
        } catch (e: ActivityNotFoundException) {
            context.startActivity(Intent(Intent.ACTION_VIEW,
                Uri.parse("https://play.google.com/store/apps/details?id=$PACKAGE"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        }
        return false
    }
}
