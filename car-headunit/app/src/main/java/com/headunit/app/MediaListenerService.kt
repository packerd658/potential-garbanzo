package com.headunit.app

import android.service.notification.NotificationListenerService

/**
 * Empty on purpose. Android only lets an app read what other apps are playing
 * (song title, album art, play state) if it has notification access, and this
 * service is what the user grants that access to.
 */
class MediaListenerService : NotificationListenerService()
