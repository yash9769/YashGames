package com.yash.rampalarm

import java.time.Instant
import java.time.LocalTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

enum class Profile(val label: String) {
    HOME("Home"),
    WORK("Work"),
}

/** What you must do before a ring can be silenced. */
enum class WakeTask(val label: String, val blurb: String) {
    NONE("None", "Just buttons"),
    MATH("Math", "Solve 3 sums"),
    TYPING("Typing", "Type a random phrase"),
    SHAKE("Shake", "Shake the phone 30 times"),
}

val DAY_NAMES = listOf("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
const val ALL_DAYS = 127 // bit0 = Mon ... bit6 = Sun
const val WEEKDAYS = 31
const val WEEKENDS = 96

/**
 * One "ramp": a target wake-up time plus a series of earlier rings.
 * Example: target 10:00 PM, lead 30, interval 5 -> 9:30, 9:35 ... 9:55, 10:00.
 */
data class RampAlarm(
    val id: Int,
    val hour: Int,
    val minute: Int,
    val leadMinutes: Int = 30,
    val intervalMinutes: Int = 5,
    val profile: Profile = Profile.HOME,
    val days: Int = ALL_DAYS, // 0 = ring once
    val enabled: Boolean = true,
    val task: WakeTask = WakeTask.NONE,
    val taskLevel: Int = 2, // 1 easy .. 3 hard (math)
    val escalate: Boolean = true, // each ring louder than the last
    val bedtime: Boolean = false,
    val skipTargetMs: Long = 0L, // any wake-up time <= this is skipped
    val disabledOffsets: Set<Int> = emptySet(),
) {
    val repeating: Boolean get() = days != 0

    /** Minutes before the target for each ring, earliest first, always ending with 0. */
    fun offsets(): List<Int> {
        val step = intervalMinutes.coerceAtLeast(1)
        val list = mutableListOf<Int>()
        var o = leadMinutes.coerceIn(0, MAX_LEAD)
        while (o > 0) {
            list.add(o)
            o -= step
        }
        list.add(0)
        return list
    }

    fun activeOffsets(): List<Int> = offsets().filter { it !in disabledOffsets }

    /** The last ring of the ramp that is switched on (smallest offset). */
    fun finalOffset(): Int = activeOffsets().minOrNull() ?: 0

    fun ringLabel(offset: Int): String = formatMinuteOfDay(hour * 60 + minute - offset)

    fun ringLabels(): List<String> = activeOffsets().map { ringLabel(it) }

    fun targetLabel(): String = formatMinuteOfDay(hour * 60 + minute)

    fun daysLabel(): String = when {
        days == 0 -> "Once"
        days == ALL_DAYS -> "Every day"
        days == WEEKDAYS -> "Mon–Fri"
        days == WEEKENDS -> "Sat & Sun"
        else -> DAY_NAMES.filterIndexed { i, _ -> ((days shr i) and 1) == 1 }.joinToString(" ")
    }

    fun summary(): String {
        val offs = activeOffsets()
        if (offs.isEmpty()) return "All rings switched off"
        return if (offs.size == 1) {
            "Single alarm"
        } else {
            "${ringLabel(offs.first())} – ${ringLabel(offs.last())} · every $intervalMinutes min · ${offs.size} alarms"
        }
    }

    companion object {
        const val MAX_LEAD = 90
    }
}

private val timeFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("h:mm a")
private val dateTimeFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("EEE h:mm a")
private val dayFormat: DateTimeFormatter = DateTimeFormatter.ofPattern("EEE d MMM")

fun formatMinuteOfDay(raw: Int): String {
    val m = ((raw % 1440) + 1440) % 1440
    return LocalTime.of(m / 60, m % 60).format(timeFormat)
}

fun formatDateTime(ms: Long): String =
    Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).format(dateTimeFormat)

fun formatDay(ms: Long): String =
    Instant.ofEpochMilli(ms).atZone(ZoneId.systemDefault()).format(dayFormat)

fun formatDuration(ms: Long): String {
    val mins = (ms / 60_000L).coerceAtLeast(0)
    val h = mins / 60
    val m = mins % 60
    return if (h > 0) "${h}h ${m}m" else "${m}m"
}
