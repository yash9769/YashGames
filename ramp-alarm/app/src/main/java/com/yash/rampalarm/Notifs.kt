package com.yash.rampalarm

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.wifi.WifiManager
import android.telephony.SmsManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.content.ContextCompat

object Notifs {
    const val CH_RING = "ramp_alarm_ring"
    const val CH_BED = "ramp_bedtime"
    const val CH_MISSED = "ramp_missed"
    private const val ID_BED = 43
    private const val ID_MISSED = 44

    fun ensureChannels(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CH_RING) == null) {
            val ch = NotificationChannel(CH_RING, "Ringing alarms", NotificationManager.IMPORTANCE_HIGH)
            ch.setSound(null, null) // the service plays the sound itself
            ch.enableVibration(false)
            ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
            nm.createNotificationChannel(ch)
        }
        if (nm.getNotificationChannel(CH_BED) == null) {
            nm.createNotificationChannel(NotificationChannel(CH_BED, "Bedtime reminders", NotificationManager.IMPORTANCE_DEFAULT))
        }
        if (nm.getNotificationChannel(CH_MISSED) == null) {
            nm.createNotificationChannel(NotificationChannel(CH_MISSED, "Missed alarms", NotificationManager.IMPORTANCE_HIGH))
        }
    }

    private fun open(ctx: Context): PendingIntent =
        PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    private fun post(ctx: Context, id: Int, n: Notification) {
        try {
            ctx.getSystemService(NotificationManager::class.java).notify(id, n)
        } catch (_: Exception) {
        }
    }

    fun bedtime(ctx: Context, alarm: RampAlarm, sleepBy: String) {
        ensureChannels(ctx)
        post(
            ctx, ID_BED + alarm.id * 10,
            NotificationCompat.Builder(ctx, CH_BED)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Wind down – bedtime soon")
                .setContentText("Be asleep by $sleepBy to get enough rest before your ${alarm.targetLabel()} wake-up.")
                .setContentIntent(open(ctx))
                .setAutoCancel(true)
                .build()
        )
    }

    fun missed(ctx: Context, alarm: RampAlarm) {
        ensureChannels(ctx)
        post(
            ctx, ID_MISSED,
            NotificationCompat.Builder(ctx, CH_MISSED)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("Missed alarm")
                .setContentText("The ${alarm.targetLabel()} alarm rang and was never dismissed.")
                .setContentIntent(open(ctx))
                .setAutoCancel(true)
                .build()
        )
    }

    fun sendMissedSms(ctx: Context, alarm: RampAlarm) {
        val phone = SettingsStore.load(ctx).trustedPhone.trim()
        if (phone.isEmpty()) return
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) return
        try {
            val sm = smsManager(ctx)
            sm.sendTextMessage(phone, null, "Ramp Alarm: the ${alarm.targetLabel()} alarm rang and wasn't dismissed. Please check on me.", null, null)
        } catch (_: Exception) {
        }
    }

    @Suppress("DEPRECATION")
    private fun smsManager(ctx: Context): SmsManager =
        if (Build.VERSION.SDK_INT >= 31) ctx.getSystemService(SmsManager::class.java) else SmsManager.getDefault()
}

/** Picks Home/Work from the Wi-Fi you're connected to (falls back to the alarm's own profile). */
object ProfileResolver {
    @Suppress("DEPRECATION")
    fun currentSsid(ctx: Context): String? {
        return try {
            val wm = ctx.applicationContext.getSystemService(Context.WIFI_SERVICE) as WifiManager
            val ssid = wm.connectionInfo?.ssid ?: return null
            if (ssid == "<unknown ssid>" || ssid == "0x" || ssid.isBlank()) null else ssid.trim('"')
        } catch (_: Exception) {
            null
        }
    }

    fun resolve(ctx: Context, alarm: RampAlarm): Profile {
        val s = SettingsStore.load(ctx)
        if (s.workSsid.isBlank() && s.homeSsid.isBlank()) return alarm.profile
        val ssid = currentSsid(ctx) ?: return alarm.profile
        if (s.workSsid.isNotBlank() && ssid.equals(s.workSsid.trim(), ignoreCase = true)) return Profile.WORK
        if (s.homeSsid.isNotBlank() && ssid.equals(s.homeSsid.trim(), ignoreCase = true)) return Profile.HOME
        return alarm.profile
    }
}
