package com.yash.rampalarm

import android.app.Notification
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.SystemClock
import android.os.VibrationEffect
import android.os.Vibrator
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat

/**
 * Foreground service that actually makes the noise. It lives independently of any screen, so
 * swiping the app away or pressing Home never stops the sound. If a wake-up task is required,
 * it keeps the sound going until the task is solved and re-opens the task screen if you leave it.
 */
class AlarmService : Service() {

    private var player: MediaPlayer? = null
    private val handler = Handler(Looper.getMainLooper())
    private var savedAlarmVolume: Int? = null
    private var vibrator: Vibrator? = null

    private var alarm: RampAlarm? = null
    private var offset = 0
    private var profile = Profile.HOME
    private var ringing = false
    private var startedAt = 0L

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val id = intent?.getIntExtra(Scheduler.EXTRA_ID, -1) ?: -1
        when (intent?.action) {
            ACTION_STOP -> handleStop(id)
            ACTION_STOP_ALL -> handleStopAll(id)
            ACTION_SNOOZE -> handleSnooze(id)
            else -> startRinging(intent)
        }
        return START_NOT_STICKY
    }

    // ---- commands -----------------------------------------------------------------------

    private fun resolve(id: Int): RampAlarm? = alarm?.takeIf { it.id == id } ?: AlarmStore.get(this, id)

    /** Silence the current ring. Finishing the last ring of a ramp counts as being awake. */
    private fun handleStop(id: Int) {
        val a = resolve(id)
        val wasFinal = a != null && ringing && offset == a.finalOffset()
        stopRinging()
        if (a != null && wasFinal) onAwake(a)
    }

    /** "I'm awake": cancel the rest of this ramp and start the awake-check timer. */
    private fun handleStopAll(id: Int) {
        resolve(id)?.let {
            Scheduler.skipRestOfToday(this, it)
            onAwake(it)
        }
        stopRinging()
    }

    private fun handleSnooze(id: Int) {
        val a = resolve(id) ?: return
        if (SnoozeState.left(this, id) <= 0) return
        SnoozeState.use(this, id)
        val minutes = SettingsStore.load(this).snoozeMinutes
        Scheduler.scheduleExtra(this, a, Scheduler.IDX_SNOOZE, offset, System.currentTimeMillis() + minutes * 60_000L)
        stopRinging()
    }

    private fun onAwake(a: RampAlarm) {
        if (a.id == AlarmStore.TEST_ID) return
        SleepLog.onAwake(this, a)
        val mins = SettingsStore.load(this).awakeCheckMinutes
        if (mins > 0) {
            Scheduler.scheduleExtra(this, a, Scheduler.IDX_RECHECK, a.finalOffset(), System.currentTimeMillis() + mins * 60_000L)
        }
    }

    // ---- ringing ------------------------------------------------------------------------

    private fun startRinging(intent: Intent?) {
        val id = intent?.getIntExtra(Scheduler.EXTRA_ID, -1) ?: -1
        val ringOffset = intent?.getIntExtra(Scheduler.EXTRA_OFFSET, 0) ?: 0
        val a = AlarmStore.get(this, id)
        if (a == null) {
            // Must still call startForeground (we were started as a foreground service), then quit.
            Notifs.ensureChannels(this)
            startForeground(
                NOTIFICATION_ID,
                NotificationCompat.Builder(this, Notifs.CH_RING)
                    .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                    .setContentTitle("Alarm")
                    .build()
            )
            stopForeground(STOP_FOREGROUND_REMOVE)
            stopSelf()
            return
        }
        alarm = a
        offset = ringOffset
        profile = ProfileResolver.resolve(this, a)
        if (id != AlarmStore.TEST_ID) SleepLog.onRing(this, id)

        Notifs.ensureChannels(this)
        val notification = buildNotification(a, ringOffset)
        if (Build.VERSION.SDK_INT >= 29) {
            ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
        } else {
            startForeground(NOTIFICATION_ID, notification)
        }

        // A newer ring replaces whatever is still ringing from the previous one.
        releaseSound()
        handler.removeCallbacksAndMessages(null)
        playSound(a, ringOffset)
        ringing = true
        startedAt = SystemClock.elapsedRealtime()

        // Tell an already-open ringing screen that a new ring started.
        sendBroadcast(
            Intent(ACTION_RING_UPDATE).setPackage(packageName)
                .putExtra(Scheduler.EXTRA_ID, a.id).putExtra(Scheduler.EXTRA_OFFSET, ringOffset)
        )

        handler.postDelayed(tick, TICK_MS)
        val timeout = if (a.task == WakeTask.NONE) AUTO_STOP_MS else TASK_TIMEOUT_MS
        handler.postDelayed({ onTimeout() }, timeout)
    }

    private fun volumeFor(a: RampAlarm, ringOffset: Int): Float {
        val list = a.activeOffsets()
        val rank = list.indexOf(ringOffset).coerceAtLeast(0)
        val frac = if (a.escalate && list.size > 1) 0.35f + 0.65f * rank / (list.size - 1) else 1f
        return if (profile == Profile.WORK) frac * 0.6f else frac
    }

    private fun playSound(a: RampAlarm, ringOffset: Int) {
        val home = profile == Profile.HOME
        val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (home) {
            // Home = loud: push the alarm stream to max, restore it afterwards.
            try {
                if (savedAlarmVolume == null) savedAlarmVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
                forceMaxVolume()
            } catch (_: Exception) {
            }
        }

        val target = volumeFor(a, ringOffset)
        try {
            val mp = MediaPlayer()
            mp.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            val res = if (home) R.raw.home_purge else R.raw.work_soft
            resources.openRawResourceFd(res).use { afd ->
                mp.setDataSource(afd.fileDescriptor, afd.startOffset, afd.length)
            }
            mp.isLooping = true
            val startVol = if (home) target else (target * 0.25f)
            mp.setVolume(startVol, startVol)
            mp.prepare()
            mp.start()
            player = mp
            if (!home) fadeIn(startVol, target)
        } catch (_: Exception) {
        }

        if (home) {
            @Suppress("DEPRECATION")
            vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 700, 400), 0))
        }
    }

    /** Work profile: start quiet and creep up so it never blasts in the office. */
    private fun fadeIn(from: Float, to: Float) {
        var v = from
        val step = object : Runnable {
            override fun run() {
                v = (v + 0.03f).coerceAtMost(to)
                player?.setVolume(v, v)
                if (v < to) handler.postDelayed(this, 1000)
            }
        }
        handler.postDelayed(step, 1000)
    }

    private fun forceMaxVolume() {
        try {
            val am = getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            if (am.getStreamVolume(AudioManager.STREAM_ALARM) < max) {
                am.setStreamVolume(AudioManager.STREAM_ALARM, max, 0)
            }
        } catch (_: Exception) {
        }
    }

    /**
     * Every 2 s while ringing: (Home) put the volume back to max if someone turned it down, and
     * (task alarms) bring the task screen back if it was closed, swiped away or hidden.
     */
    private val tick = object : Runnable {
        override fun run() {
            if (!ringing) return
            if (profile == Profile.HOME) forceMaxVolume()
            val a = alarm
            if (a != null && a.task != WakeTask.NONE && !AlarmActivity.visible &&
                SystemClock.elapsedRealtime() - startedAt > 4000
            ) {
                try {
                    startActivity(activityIntent(a, offset))
                } catch (_: Exception) {
                }
            }
            handler.postDelayed(this, TICK_MS)
        }
    }

    private fun onTimeout() {
        val a = alarm
        if (a != null && a.id != AlarmStore.TEST_ID && offset == a.finalOffset()) {
            Notifs.missed(this, a)
            Notifs.sendMissedSms(this, a)
        }
        stopRinging()
    }

    private fun releaseSound() {
        try {
            player?.stop()
        } catch (_: Exception) {
        }
        player?.release()
        player = null
        vibrator?.cancel()
        vibrator = null
    }

    private fun stopRinging() {
        ringing = false
        handler.removeCallbacksAndMessages(null)
        releaseSound()
        savedAlarmVolume?.let {
            try {
                (getSystemService(Context.AUDIO_SERVICE) as AudioManager)
                    .setStreamVolume(AudioManager.STREAM_ALARM, it, 0)
            } catch (_: Exception) {
            }
        }
        savedAlarmVolume = null
        sendBroadcast(Intent(ACTION_STOPPED).setPackage(packageName))
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        ringing = false
        handler.removeCallbacksAndMessages(null)
        releaseSound()
        super.onDestroy()
    }

    // ---- notification -------------------------------------------------------------------

    private fun activityIntent(a: RampAlarm, ringOffset: Int): Intent =
        Intent(this, AlarmActivity::class.java)
            .putExtra(Scheduler.EXTRA_ID, a.id)
            .putExtra(Scheduler.EXTRA_OFFSET, ringOffset)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP)

    private fun serviceIntent(action: String, a: RampAlarm, code: Int): PendingIntent =
        PendingIntent.getService(
            this, code,
            Intent(this, AlarmService::class.java).setAction(action)
                .putExtra(Scheduler.EXTRA_ID, a.id).putExtra(Scheduler.EXTRA_OFFSET, offset),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )

    private fun buildNotification(a: RampAlarm, ringOffset: Int): Notification {
        val full = PendingIntent.getActivity(
            this, a.id, activityIntent(a, ringOffset),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        )
        val b = NotificationCompat.Builder(this, Notifs.CH_RING)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("Wake up! ${a.profile.label} alarm")
            .setContentText(
                if (a.task == WakeTask.NONE) "Ramp for ${a.targetLabel()}"
                else "Ramp for ${a.targetLabel()} · tap to ${a.task.blurb.lowercase()}"
            )
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setOngoing(true)
            .setFullScreenIntent(full, true)
            .setContentIntent(full)
        // With a wake-up task there are deliberately no shortcut buttons to skip it.
        if (a.task == WakeTask.NONE) {
            b.addAction(0, "Dismiss", serviceIntent(ACTION_STOP, a, 1))
            b.addAction(0, "I'm awake – stop all", serviceIntent(ACTION_STOP_ALL, a, 2))
        }
        return b.build()
    }

    companion object {
        const val ACTION_START = "com.yash.rampalarm.START"
        const val ACTION_STOP = "com.yash.rampalarm.STOP"
        const val ACTION_STOP_ALL = "com.yash.rampalarm.STOP_ALL"
        const val ACTION_SNOOZE = "com.yash.rampalarm.SNOOZE_NOW"
        const val ACTION_STOPPED = "com.yash.rampalarm.STOPPED"
        const val ACTION_RING_UPDATE = "com.yash.rampalarm.RING_UPDATE"
        private const val NOTIFICATION_ID = 42
        private const val TICK_MS = 2000L
        private const val AUTO_STOP_MS = 90_000L
        private const val TASK_TIMEOUT_MS = 30L * 60 * 1000
    }
}
