package com.yash.rampalarm

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import java.util.Calendar

/**
 * Schedules every ring of every ramp with AlarmManager.setAlarmClock, the same mechanism the
 * stock clock uses: exact, survives Doze, wakes the phone.
 */
object Scheduler {
    const val ACTION_RING = "com.yash.rampalarm.RING"
    const val ACTION_RECHECK = "com.yash.rampalarm.RECHECK"
    const val ACTION_SNOOZE = "com.yash.rampalarm.SNOOZE"
    const val ACTION_BEDTIME = "com.yash.rampalarm.BEDTIME"
    const val EXTRA_ID = "alarm_id"
    const val EXTRA_OFFSET = "offset"

    private const val MIN = 60_000L
    private const val SLOTS = 100
    private const val IDX_BED = 96
    const val IDX_SNOOZE = 97
    const val IDX_RECHECK = 98

    private fun actionFor(index: Int) = when (index) {
        IDX_BED -> ACTION_BEDTIME
        IDX_SNOOZE -> ACTION_SNOOZE
        IDX_RECHECK -> ACTION_RECHECK
        else -> ACTION_RING
    }

    private fun pending(ctx: Context, alarmId: Int, index: Int, offset: Int, create: Boolean): PendingIntent? {
        val action = actionFor(index)
        val intent = Intent(ctx, AlarmReceiver::class.java)
            .setAction(action)
            .setData(Uri.parse("rampalarm://alarm/$alarmId/$index"))
            .putExtra(EXTRA_ID, alarmId)
            .putExtra(EXTRA_OFFSET, offset)
        val flags = PendingIntent.FLAG_IMMUTABLE or
            (if (create) PendingIntent.FLAG_UPDATE_CURRENT else PendingIntent.FLAG_NO_CREATE)
        return PendingIntent.getBroadcast(ctx, alarmId * SLOTS + index, intent, flags)
    }

    private fun alarmManager(ctx: Context) = ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager

    private fun cancelRange(ctx: Context, alarmId: Int, indices: IntRange) {
        val am = alarmManager(ctx)
        for (i in indices) {
            pending(ctx, alarmId, i, 0, create = false)?.let {
                am.cancel(it)
                it.cancel()
            }
        }
    }

    /** Cancels everything for an alarm: rings, bedtime reminder, snooze and awake-check. */
    fun cancelAll(ctx: Context, alarmId: Int) = cancelRange(ctx, alarmId, 0..IDX_RECHECK)

    // ---- time maths ---------------------------------------------------------------------

    private fun dayIndex(cal: Calendar): Int = (cal.get(Calendar.DAY_OF_WEEK) + 5) % 7 // Mon = 0

    /** Earliest wake-up time >= [minTarget] that falls on an allowed day and isn't skipped. */
    private fun findTarget(alarm: RampAlarm, minTarget: Long, ignoreSkip: Boolean): Long? {
        val cal = Calendar.getInstance().apply {
            timeInMillis = minTarget
            set(Calendar.HOUR_OF_DAY, alarm.hour)
            set(Calendar.MINUTE, alarm.minute)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        if (cal.timeInMillis < minTarget) cal.add(Calendar.DAY_OF_YEAR, 1)
        repeat(15) {
            val t = cal.timeInMillis
            val dayOk = alarm.days == 0 || ((alarm.days shr dayIndex(cal)) and 1) == 1
            if (dayOk && (ignoreSkip || t > alarm.skipTargetMs)) return t
            cal.add(Calendar.DAY_OF_YEAR, 1)
        }
        return null
    }

    /** The wake-up time of the ramp that is running now or coming next. */
    fun upcomingTarget(alarm: RampAlarm, now: Long): Long? = findTarget(alarm, now - 2 * MIN, false)

    /** When this ring should next fire, or null if a one-time ring has already passed. */
    fun ringTime(alarm: RampAlarm, offset: Int, now: Long): Long? {
        val off = offset * MIN
        if (!alarm.repeating) {
            val t = findTarget(alarm, now, false) ?: return null
            val r = t - off
            return if (r > now) r else null
        }
        val t = findTarget(alarm, now + off + 1, false) ?: return null
        return t - off
    }

    /** Soonest upcoming ring across the whole ramp. */
    fun nextRing(alarm: RampAlarm, now: Long): Long? =
        if (!alarm.enabled) null else alarm.activeOffsets().mapNotNull { ringTime(alarm, it, now) }.minOrNull()

    // ---- scheduling ---------------------------------------------------------------------

    private fun showIntent(ctx: Context) =
        PendingIntent.getActivity(ctx, 0, Intent(ctx, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)

    private fun setRing(ctx: Context, alarm: RampAlarm, index: Int, offset: Int, at: Long) {
        val pi = pending(ctx, alarm.id, index, offset, create = true) ?: return
        alarmManager(ctx).setAlarmClock(AlarmManager.AlarmClockInfo(at, showIntent(ctx)), pi)
    }

    /** One-off extra ring (snooze or "are you really awake?" check). */
    fun scheduleExtra(ctx: Context, alarm: RampAlarm, index: Int, offset: Int, at: Long) {
        if (alarm.id == AlarmStore.TEST_ID) return
        setRing(ctx, alarm, index, offset, at)
    }

    fun scheduleAll(ctx: Context, alarm: RampAlarm) {
        cancelRange(ctx, alarm.id, 0..IDX_BED)
        if (alarm.enabled) {
            val now = System.currentTimeMillis()
            alarm.offsets().forEachIndexed { i, o ->
                if (o !in alarm.disabledOffsets) ringTime(alarm, o, now)?.let { setRing(ctx, alarm, i, o, it) }
            }
            scheduleBedtime(ctx, alarm, now)
        }
        NextAlarmWidget.refresh(ctx)
    }

    private fun scheduleBedtime(ctx: Context, alarm: RampAlarm, now: Long) {
        if (!alarm.bedtime) return
        val target = upcomingTarget(alarm, now) ?: return
        val firstOffset = alarm.activeOffsets().maxOrNull() ?: return
        val rampStart = target - firstOffset * MIN
        val sleepHours = SettingsStore.load(ctx).sleepHours
        val at = rampStart - (sleepHours * 60L + 30L) * MIN
        if (at <= now + MIN) return
        val pi = pending(ctx, alarm.id, IDX_BED, 0, create = true) ?: return
        alarmManager(ctx).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi)
    }

    /** Called right after a ring fires so a repeating alarm is armed again. */
    fun rescheduleRing(ctx: Context, alarm: RampAlarm, offset: Int) {
        if (!alarm.repeating) return
        val index = alarm.offsets().indexOf(offset)
        if (index < 0) return
        ringTime(alarm, offset, System.currentTimeMillis())?.let { setRing(ctx, alarm, index, offset, it) }
        NextAlarmWidget.refresh(ctx)
    }

    fun rescheduleEverything(ctx: Context) {
        AlarmStore.load(ctx).forEach { scheduleAll(ctx, it) }
        NextAlarmWidget.refresh(ctx)
    }

    /** "I'm awake": drop the rest of this ramp. Repeating alarms resume at the next allowed day. */
    fun skipRestOfToday(ctx: Context, alarm: RampAlarm) {
        if (alarm.id == AlarmStore.TEST_ID) return
        val now = System.currentTimeMillis()
        if (!alarm.repeating) {
            cancelRange(ctx, alarm.id, 0..IDX_BED)
            AlarmStore.upsert(ctx, alarm.copy(enabled = false))
            NextAlarmWidget.refresh(ctx)
            return
        }
        val current = findTarget(alarm, now - 2 * MIN, true) ?: return
        // Only skip if that wake-up is the ramp in progress, not tomorrow's.
        if (current - now > (alarm.leadMinutes + 2) * MIN) return
        val updated = alarm.copy(skipTargetMs = current)
        AlarmStore.upsert(ctx, updated)
        scheduleAll(ctx, updated)
    }
}
