package com.yash.rampalarm

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** All alarms live as one JSON array in SharedPreferences. */
object AlarmStore {
    private const val PREFS = "ramp_alarms"
    private const val KEY = "list"
    const val TEST_ID = 9999

    private fun toJson(a: RampAlarm): JSONObject = JSONObject()
        .put("id", a.id)
        .put("hour", a.hour)
        .put("minute", a.minute)
        .put("lead", a.leadMinutes)
        .put("interval", a.intervalMinutes)
        .put("profile", a.profile.name)
        .put("days", a.days)
        .put("enabled", a.enabled)
        .put("task", a.task.name)
        .put("level", a.taskLevel)
        .put("escalate", a.escalate)
        .put("bedtime", a.bedtime)
        .put("skip", a.skipTargetMs)
        .put("disabled", a.disabledOffsets.joinToString(","))

    private fun fromJson(o: JSONObject): RampAlarm = RampAlarm(
        id = o.getInt("id"),
        hour = o.getInt("hour"),
        minute = o.getInt("minute"),
        leadMinutes = o.optInt("lead", 30),
        intervalMinutes = o.optInt("interval", 5),
        profile = runCatching { Profile.valueOf(o.optString("profile", "HOME")) }.getOrDefault(Profile.HOME),
        // v1 stored "repeat": true/false
        days = if (o.has("days")) o.optInt("days", ALL_DAYS) else if (o.optBoolean("repeat", true)) ALL_DAYS else 0,
        enabled = o.optBoolean("enabled", true),
        task = runCatching { WakeTask.valueOf(o.optString("task", "NONE")) }.getOrDefault(WakeTask.NONE),
        taskLevel = o.optInt("level", 2),
        escalate = o.optBoolean("escalate", true),
        bedtime = o.optBoolean("bedtime", false),
        skipTargetMs = o.optLong("skip", 0L),
        disabledOffsets = o.optString("disabled", "").split(",").mapNotNull { it.trim().toIntOrNull() }.toSet(),
    )

    private fun parse(raw: String): List<RampAlarm> {
        val arr = JSONArray(raw)
        return (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
    }

    fun load(ctx: Context): List<RampAlarm> {
        val raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, null) ?: return emptyList()
        return try {
            parse(raw)
        } catch (e: Exception) {
            emptyList()
        }
    }

    fun save(ctx: Context, list: List<RampAlarm>) {
        val arr = JSONArray()
        list.forEach { arr.put(toJson(it)) }
        ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, arr.toString()).apply()
    }

    /** Looks an alarm up by id. [TEST_ID] is a built-in alarm used by the "Test ring" button. */
    fun get(ctx: Context, id: Int): RampAlarm? {
        if (id == TEST_ID) {
            val s = SettingsStore.load(ctx)
            return RampAlarm(
                id = TEST_ID, hour = 0, minute = 0, leadMinutes = 0, profile = Profile.HOME,
                days = 0, task = s.lastTask, taskLevel = 2, escalate = false,
            )
        }
        return load(ctx).firstOrNull { it.id == id }
    }

    fun upsert(ctx: Context, alarm: RampAlarm) {
        if (alarm.id == TEST_ID) return
        val list = load(ctx).toMutableList()
        val i = list.indexOfFirst { it.id == alarm.id }
        if (i >= 0) list[i] = alarm else list.add(alarm)
        save(ctx, list)
    }

    fun nextId(list: List<RampAlarm>): Int = (list.maxOfOrNull { it.id } ?: 0) + 1

    /** Backup: alarms and settings as one JSON document. */
    fun exportJson(ctx: Context): String {
        val arr = JSONArray()
        load(ctx).forEach { arr.put(toJson(it)) }
        return JSONObject()
            .put("app", "rampalarm")
            .put("version", 2)
            .put("alarms", arr)
            .put("settings", SettingsStore.toJson(SettingsStore.load(ctx)))
            .toString(2)
    }

    /** Restore: replaces everything. Returns the number of alarms restored. */
    fun importJson(ctx: Context, raw: String): Int {
        val root = JSONObject(raw)
        val arr = root.getJSONArray("alarms")
        val alarms = (0 until arr.length()).map { fromJson(arr.getJSONObject(it)) }
        load(ctx).forEach { Scheduler.cancelAll(ctx, it.id) }
        save(ctx, alarms)
        root.optJSONObject("settings")?.let { SettingsStore.save(ctx, SettingsStore.fromJson(it)) }
        Scheduler.rescheduleEverything(ctx)
        return alarms.size
    }
}
