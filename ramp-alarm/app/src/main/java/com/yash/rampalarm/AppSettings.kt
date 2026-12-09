package com.yash.rampalarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

data class AppSettings(
    val snoozeMax: Int = 2,
    val snoozeMinutes: Int = 5,
    val awakeCheckMinutes: Int = 5, // 0 = off
    val sleepHours: Int = 8,
    val workSsid: String = "",
    val homeSsid: String = "",
    val trustedPhone: String = "",
    // "Same as last time" quick-set
    val lastLead: Int = 30,
    val lastInterval: Int = 5,
    val lastProfile: Profile = Profile.HOME,
    val lastTask: WakeTask = WakeTask.NONE,
    val lastDays: Int = ALL_DAYS,
)

object SettingsStore {
    private const val PREFS = "ramp_settings"
    private const val KEY = "json"

    fun toJson(s: AppSettings): JSONObject = JSONObject()
        .put("snoozeMax", s.snoozeMax)
        .put("snoozeMinutes", s.snoozeMinutes)
        .put("awakeCheckMinutes", s.awakeCheckMinutes)
        .put("sleepHours", s.sleepHours)
        .put("workSsid", s.workSsid)
        .put("homeSsid", s.homeSsid)
        .put("trustedPhone", s.trustedPhone)
        .put("lastLead", s.lastLead)
        .put("lastInterval", s.lastInterval)
        .put("lastProfile", s.lastProfile.name)
        .put("lastTask", s.lastTask.name)
        .put("lastDays", s.lastDays)

    fun fromJson(o: JSONObject): AppSettings {
        val d = AppSettings()
        return AppSettings(
            snoozeMax = o.optInt("snoozeMax", d.snoozeMax),
            snoozeMinutes = o.optInt("snoozeMinutes", d.snoozeMinutes),
            awakeCheckMinutes = o.optInt("awakeCheckMinutes", d.awakeCheckMinutes),
            sleepHours = o.optInt("sleepHours", d.sleepHours),
            workSsid = o.optString("workSsid", ""),
            homeSsid = o.optString("homeSsid", ""),
            trustedPhone = o.optString("trustedPhone", ""),
            lastLead = o.optInt("lastLead", d.lastLead),
            lastInterval = o.optInt("lastInterval", d.lastInterval),
            lastProfile = runCatching { Profile.valueOf(o.optString("lastProfile", "HOME")) }.getOrDefault(Profile.HOME),
            lastTask = runCatching { WakeTask.valueOf(o.optString("lastTask", "NONE")) }.getOrDefault(WakeTask.NONE),
            lastDays = o.optInt("lastDays", d.lastDays),
        )
    }

    fun load(ctx: Context): AppSettings {
        val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return AppSettings()
        return try {
            fromJson(JSONObject(raw))
        } catch (e: Exception) {
            AppSettings()
        }
    }

    fun save(ctx: Context, s: AppSettings) {
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, toJson(s).toString()).apply()
    }
}

/** Snooze budget and "are you really awake?" re-check budget, per alarm. */
object SnoozeState {
    private const val PREFS = "ramp_snooze"
    private const val RESET_AFTER_MS = 3L * 60 * 60 * 1000

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun used(ctx: Context, id: Int): Int {
        val p = prefs(ctx)
        if (System.currentTimeMillis() - p.getLong("ts_$id", 0L) > RESET_AFTER_MS) return 0
        return p.getInt("n_$id", 0)
    }

    fun left(ctx: Context, id: Int): Int =
        (SettingsStore.load(ctx).snoozeMax - used(ctx, id)).coerceAtLeast(0)

    fun use(ctx: Context, id: Int) {
        prefs(ctx).edit().putInt("n_$id", used(ctx, id) + 1).putLong("ts_$id", System.currentTimeMillis()).apply()
    }

    fun rechecks(ctx: Context, id: Int): Int {
        val p = prefs(ctx)
        if (System.currentTimeMillis() - p.getLong("rts_$id", 0L) > RESET_AFTER_MS) return 0
        return p.getInt("rn_$id", 0)
    }

    fun addRecheck(ctx: Context, id: Int) {
        prefs(ctx).edit().putInt("rn_$id", rechecks(ctx, id) + 1).putLong("rts_$id", System.currentTimeMillis()).apply()
    }

    fun resetRechecks(ctx: Context, id: Int) {
        prefs(ctx).edit().remove("rn_$id").remove("rts_$id").apply()
    }
}

data class SleepEntry(val alarmLabel: String, val startMs: Long, val rings: Int, val minutesToWake: Int)

/** Records how many rings it took to wake you each time. */
object SleepLog {
    private const val PREFS = "ramp_sleeplog"
    private const val GAP_MS = 3L * 60 * 60 * 1000

    private fun prefs(ctx: Context) = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun onRing(ctx: Context, id: Int) {
        val p = prefs(ctx)
        val now = System.currentTimeMillis()
        val e = p.edit()
        var n = p.getInt("n_$id", 0)
        if (now - p.getLong("last_$id", 0L) > GAP_MS) {
            n = 0
            e.putLong("first_$id", now)
        }
        e.putInt("n_$id", n + 1).putLong("last_$id", now).apply()
    }

    fun onAwake(ctx: Context, alarm: RampAlarm) {
        val p = prefs(ctx)
        val n = p.getInt("n_${alarm.id}", 0)
        if (n == 0) return
        val now = System.currentTimeMillis()
        val first = p.getLong("first_${alarm.id}", now)
        val list = load(ctx).toMutableList()
        list.add(0, SleepEntry(alarm.targetLabel(), first, n, ((now - first) / 60_000L).toInt()))
        val arr = JSONArray()
        list.take(60).forEach {
            arr.put(JSONObject().put("l", it.alarmLabel).put("s", it.startMs).put("r", it.rings).put("m", it.minutesToWake))
        }
        p.edit().putString("entries", arr.toString()).remove("n_${alarm.id}").remove("first_${alarm.id}").remove("last_${alarm.id}").apply()
    }

    fun load(ctx: Context): List<SleepEntry> {
        val raw = prefs(ctx).getString("entries", null) ?: return emptyList()
        return try {
            val arr = JSONArray(raw)
            (0 until arr.length()).map {
                val o = arr.getJSONObject(it)
                SleepEntry(o.getString("l"), o.getLong("s"), o.getInt("r"), o.getInt("m"))
            }
        } catch (e: Exception) {
            emptyList()
        }
    }
}
