package com.yash.rampalarm

import android.app.KeyguardManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.content.ContextCompat

class AlarmReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val id = intent.getIntExtra(Scheduler.EXTRA_ID, -1)
        val offset = intent.getIntExtra(Scheduler.EXTRA_OFFSET, 0)
        val alarm = AlarmStore.get(context, id) ?: return

        when (intent.action) {
            Scheduler.ACTION_RING -> {
                if (!alarm.enabled) return
                startRing(context, id, offset)
                if (alarm.repeating) {
                    Scheduler.rescheduleRing(context, alarm, offset)
                } else if (offset == alarm.finalOffset()) {
                    // Last ring of a one-time alarm: switch it off.
                    AlarmStore.upsert(context, alarm.copy(enabled = false))
                }
            }

            Scheduler.ACTION_SNOOZE -> startRing(context, id, offset)

            Scheduler.ACTION_RECHECK -> {
                // Ring again if you pressed "I'm awake" but the phone is locked / screen is off.
                if (userLooksAwake(context)) {
                    SnoozeState.resetRechecks(context, id)
                } else if (SnoozeState.rechecks(context, id) < MAX_RECHECKS) {
                    SnoozeState.addRecheck(context, id)
                    startRing(context, id, alarm.finalOffset())
                }
            }

            Scheduler.ACTION_BEDTIME -> {
                val target = Scheduler.upcomingTarget(alarm, System.currentTimeMillis())
                if (target != null) {
                    val start = target - (alarm.activeOffsets().maxOrNull() ?: 0) * 60_000L
                    val sleepBy = start - SettingsStore.load(context).sleepHours * 3_600_000L
                    Notifs.bedtime(context, alarm, formatDateTime(sleepBy))
                }
                Scheduler.scheduleAll(context, alarm)
            }
        }
    }

    private fun startRing(context: Context, id: Int, offset: Int) {
        ContextCompat.startForegroundService(
            context,
            Intent(context, AlarmService::class.java)
                .setAction(AlarmService.ACTION_START)
                .putExtra(Scheduler.EXTRA_ID, id)
                .putExtra(Scheduler.EXTRA_OFFSET, offset)
        )
    }

    private fun userLooksAwake(context: Context): Boolean {
        val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val km = context.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        return pm.isInteractive && !km.isKeyguardLocked
    }

    companion object {
        private const val MAX_RECHECKS = 3
    }
}

class BootReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Scheduler.rescheduleEverything(context)
    }
}
