@file:OptIn(ExperimentalMaterial3Api::class)

package com.yash.rampalarm

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TimePicker
import androidx.compose.material3.TimePickerState
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.rememberTimePickerState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import java.util.Calendar

private val Orange = Color(0xFFFF7A45)

@Composable
fun RampTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = darkColorScheme(
            primary = Orange,
            onPrimary = Color(0xFF1A0E08),
            background = Color(0xFF0F1115),
            surface = Color(0xFF181B21),
            surfaceVariant = Color(0xFF232730),
            onSurface = Color(0xFFECEEF2),
            onSurfaceVariant = Color(0xFFA6ACB8),
            onBackground = Color(0xFFECEEF2),
        ),
    ) {
        // Gives every screen a dark background AND light default text colour.
        Surface(
            modifier = Modifier.fillMaxSize(),
            color = MaterialTheme.colorScheme.background,
            contentColor = MaterialTheme.colorScheme.onBackground,
            content = content,
        )
    }
}

class MainActivity : ComponentActivity() {
    private val tick = mutableIntStateOf(0)

    private val notifPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { tick.intValue++ }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (Build.VERSION.SDK_INT >= 33) notifPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
        val showSplash = savedInstanceState == null // only on a fresh launch, not after rotation
        setContent {
            RampTheme {
                var splash by remember { mutableStateOf(showSplash) }
                Box(Modifier.fillMaxSize()) {
                    AlarmApp(tick.intValue) { tick.intValue++ }
                    if (splash) SplashOverlay { splash = false }
                }
            }
        }
    }

    override fun onResume() {
        super.onResume()
        tick.intValue++
        NextAlarmWidget.refresh(this)
    }
}

private enum class Screen { LIST, SETTINGS, HEALTH, STATS }

@Composable
fun AlarmApp(tick: Int, bump: () -> Unit) {
    val ctx = LocalContext.current
    val alarms = remember { mutableStateListOf<RampAlarm>() }
    var screen by remember { mutableStateOf(Screen.LIST) }
    var editing by remember { mutableStateOf<RampAlarm?>(null) }
    var editingIsNew by remember { mutableStateOf(false) }
    var expandedId by remember { mutableIntStateOf(-1) }

    // Reload whenever the app comes back to the front (a one-time alarm may have switched itself off).
    LaunchedEffect(tick) {
        alarms.clear()
        alarms.addAll(AlarmStore.load(ctx))
    }

    fun persist(a: RampAlarm) {
        val i = alarms.indexOfFirst { it.id == a.id }
        if (i >= 0) alarms[i] = a else alarms.add(a)
        AlarmStore.save(ctx, alarms.toList())
        Scheduler.scheduleAll(ctx, a)
    }

    fun remove(a: RampAlarm) {
        Scheduler.cancelAll(ctx, a.id)
        alarms.removeAll { it.id == a.id }
        AlarmStore.save(ctx, alarms.toList())
        NextAlarmWidget.refresh(ctx)
    }

    val current = editing
    if (current != null) {
        BackHandler { editing = null }
        EditorScreen(
            initial = current,
            isNew = editingIsNew,
            onSave = { persist(it); editing = null },
            onDelete = { remove(current); editing = null },
            onCancel = { editing = null },
        )
        return
    }

    if (screen != Screen.LIST) {
        BackHandler { screen = Screen.LIST }
        val back = { screen = Screen.LIST }
        when (screen) {
            Screen.SETTINGS -> SettingsScreen(
                onBack = back,
                onHealth = { screen = Screen.HEALTH },
                onStats = { screen = Screen.STATS },
                bump = bump,
            )
            Screen.HEALTH -> HealthScreen(tick, onBack = { screen = Screen.SETTINGS })
            Screen.STATS -> StatsScreen(onBack = { screen = Screen.SETTINGS })
            Screen.LIST -> {}
        }
        return
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        floatingActionButton = {
            FloatingActionButton(
                onClick = {
                    val cal = Calendar.getInstance()
                    val s = SettingsStore.load(ctx)
                    editingIsNew = true
                    editing = RampAlarm(
                        id = AlarmStore.nextId(alarms.toList()),
                        hour = (cal.get(Calendar.HOUR_OF_DAY) + 1) % 24,
                        minute = 0,
                        leadMinutes = s.lastLead,
                        intervalMinutes = s.lastInterval,
                        profile = s.lastProfile,
                        task = s.lastTask,
                        days = s.lastDays,
                    )
                },
                containerColor = Orange,
                contentColor = Color(0xFF1A0E08),
            ) { Icon(Icons.Default.Add, contentDescription = "New alarm") }
        },
    ) { pad ->
        val now = System.currentTimeMillis()
        // Soonest-ringing first, so what you need next is always at the top instead of "12 AM first".
        val sorted = alarms.sortedBy { Scheduler.nextRing(it, now) ?: Long.MAX_VALUE }

        LazyColumn(
            modifier = Modifier.fillMaxSize().padding(pad).padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item {
                Row(Modifier.fillMaxWidth().padding(top = 24.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text("Alarms", fontSize = 32.sp, fontWeight = FontWeight.Bold, modifier = Modifier.weight(1f))
                    TextButton(onClick = { screen = Screen.SETTINGS }) { Text("Settings") }
                }
            }
            item { SetupBanner(tick) { screen = Screen.HEALTH } }
            if (sorted.isEmpty()) {
                item {
                    Text(
                        "No alarms yet. Tap + and set the time you must be awake — the app adds the earlier rings for you.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 24.dp),
                    )
                }
            }
            items(sorted, key = { it.id }) { a ->
                AlarmCard(
                    alarm = a,
                    now = now,
                    expanded = expandedId == a.id,
                    onToggleExpand = { expandedId = if (expandedId == a.id) -1 else a.id },
                    onToggleEnabled = { persist(a.copy(enabled = it)) },
                    onToggleRing = { offset, on ->
                        persist(a.copy(disabledOffsets = if (on) a.disabledOffsets - offset else a.disabledOffsets + offset))
                    },
                    onEdit = { editingIsNew = false; editing = a },
                    onDuplicate = {
                        editingIsNew = true
                        editing = a.copy(id = AlarmStore.nextId(alarms.toList()), skipTargetMs = 0L)
                    },
                    onSkipNext = {
                        if (!a.repeating) persist(a.copy(enabled = false))
                        else persist(a.copy(skipTargetMs = Scheduler.upcomingTarget(a, now) ?: 0L))
                    },
                    onUndoSkip = { persist(a.copy(skipTargetMs = 0L)) },
                )
            }
            item { Spacer(Modifier.height(96.dp)) }
        }
    }
}

@Composable
private fun AlarmCard(
    alarm: RampAlarm,
    now: Long,
    expanded: Boolean,
    onToggleExpand: () -> Unit,
    onToggleEnabled: (Boolean) -> Unit,
    onToggleRing: (Int, Boolean) -> Unit,
    onEdit: () -> Unit,
    onDuplicate: () -> Unit,
    onSkipNext: () -> Unit,
    onUndoSkip: () -> Unit,
) {
    val dim = if (alarm.enabled) 1f else 0.5f
    val skipping = alarm.repeating && alarm.skipTargetMs > now
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(Modifier.padding(16.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).clickable(onClick = onToggleExpand)) {
                    Text(
                        alarm.targetLabel(),
                        fontSize = 34.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface.copy(alpha = dim),
                    )
                    Text(alarm.summary(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
                    val extra = if (alarm.task != WakeTask.NONE) " · ${alarm.task.label} to dismiss" else ""
                    Text(
                        "${alarm.profile.label} · ${alarm.daysLabel()}$extra",
                        color = Orange.copy(alpha = dim),
                        fontSize = 13.sp,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                    if (skipping) {
                        Text("Skipping ${formatDateTime(alarm.skipTargetMs)}", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
                    }
                }
                Switch(checked = alarm.enabled, onCheckedChange = onToggleEnabled)
            }
            AnimatedVisibility(expanded) {
                Column(Modifier.padding(top = 12.dp)) {
                    alarm.offsets().forEach { offset ->
                        val on = offset !in alarm.disabledOffsets
                        val last = offset == 0
                        Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.fillMaxWidth()) {
                            Text(
                                (if (last) "● " else "○ ") + alarm.ringLabel(offset) + if (last) "  (wake-up time)" else "",
                                color = if (!on) MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f)
                                else if (last) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            Switch(checked = on, onCheckedChange = { onToggleRing(offset, it) })
                        }
                    }
                    Row {
                        TextButton(onClick = onEdit) { Text("Edit") }
                        TextButton(onClick = onDuplicate) { Text("Duplicate") }
                        if (skipping) TextButton(onClick = onUndoSkip) { Text("Undo skip") }
                        else TextButton(onClick = onSkipNext) { Text(if (alarm.repeating) "Skip next" else "Cancel") }
                    }
                }
            }
        }
    }
}

@Composable
private fun SetupBanner(tick: Int, onOpen: () -> Unit) {
    val ctx = LocalContext.current
    val problem = remember(tick) {
        val nm = androidx.core.app.NotificationManagerCompat.from(ctx)
        when {
            !nm.areNotificationsEnabled() -> "Notifications are off"
            Build.VERSION.SDK_INT >= 34 && !ctx.getSystemService(android.app.NotificationManager::class.java).canUseFullScreenIntent() ->
                "Full-screen alarms are off"
            !android.provider.Settings.canDrawOverlays(ctx) -> "Task screen can't re-open itself"
            else -> null
        }
    } ?: return
    Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
        Column(Modifier.padding(16.dp)) {
            Text(problem, fontWeight = FontWeight.SemiBold)
            Text("Open the health check to fix this so alarms ring reliably.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            TextButton(onClick = onOpen) { Text("Open health check") }
        }
    }
}

@Composable
private fun EditorScreen(
    initial: RampAlarm,
    isNew: Boolean,
    onSave: (RampAlarm) -> Unit,
    onDelete: () -> Unit,
    onCancel: () -> Unit,
) {
    val ctx = LocalContext.current
    var pickH by remember { mutableIntStateOf(initial.hour) }
    var pickM by remember { mutableIntStateOf(initial.minute) }
    var pickKey by remember { mutableIntStateOf(0) }
    var timeState by remember { mutableStateOf<TimePickerState?>(null) }

    var lead by remember { mutableFloatStateOf(initial.leadMinutes.toFloat()) }
    var interval by remember { mutableFloatStateOf(initial.intervalMinutes.toFloat()) }
    var profile by remember { mutableStateOf(initial.profile) }
    var days by remember { mutableIntStateOf(initial.days) }
    var task by remember { mutableStateOf(initial.task) }
    var level by remember { mutableIntStateOf(initial.taskLevel) }
    var escalate by remember { mutableStateOf(initial.escalate) }
    var bedtime by remember { mutableStateOf(initial.bedtime) }

    fun setTime(h: Int, m: Int) {
        pickH = h
        pickM = m
        pickKey++
    }

    fun plusMinutes(min: Int) {
        val cal = Calendar.getInstance().apply { add(Calendar.MINUTE, min) }
        setTime(cal.get(Calendar.HOUR_OF_DAY), cal.get(Calendar.MINUTE))
    }

    val sameRamp = lead.toInt() == initial.leadMinutes && interval.toInt() == initial.intervalMinutes
    val draft = initial.copy(
        hour = timeState?.hour ?: pickH,
        minute = timeState?.minute ?: pickM,
        leadMinutes = lead.toInt(),
        intervalMinutes = interval.toInt().coerceAtLeast(1),
        profile = profile,
        days = days,
        task = task,
        taskLevel = level,
        escalate = escalate,
        bedtime = bedtime,
        enabled = true,
        skipTargetMs = 0L,
        disabledOffsets = if (sameRamp) initial.disabledOffsets else emptySet(),
    )

    Column(
        Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
    ) {
        Text(if (isNew) "New alarm" else "Edit alarm", fontSize = 28.sp, fontWeight = FontWeight.Bold)
        Text("Pick the time you MUST be awake.", color = MaterialTheme.colorScheme.onSurfaceVariant)

        // Quick-set shortcuts
        Row(Modifier.padding(top = 8.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            OutlinedButton(onClick = { plusMinutes(30) }) { Text("+30 min", fontSize = 12.sp) }
            OutlinedButton(onClick = { plusMinutes(60) }) { Text("+1 h", fontSize = 12.sp) }
            OutlinedButton(onClick = { setTime(6, 0) }) { Text("6 AM", fontSize = 12.sp) }
            OutlinedButton(onClick = { setTime(7, 0) }) { Text("7 AM", fontSize = 12.sp) }
        }
        TextButton(onClick = {
            val s = SettingsStore.load(ctx)
            lead = s.lastLead.toFloat()
            interval = s.lastInterval.toFloat()
            profile = s.lastProfile
            task = s.lastTask
            days = s.lastDays
        }) { Text("Same settings as last time") }

        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
            key(pickKey) {
                val ts = rememberTimePickerState(pickH, pickM, is24Hour = false)
                SideEffect { timeState = ts }
                TimePicker(state = ts)
            }
        }

        Spacer(Modifier.height(12.dp))
        Text("Start ringing ${if (lead.toInt() == 0) "at the time only" else "${lead.toInt()} min before"}", fontWeight = FontWeight.SemiBold)
        Slider(value = lead, onValueChange = { lead = it }, valueRange = 0f..RampAlarm.MAX_LEAD.toFloat(), steps = 17)

        Text("Ring every ${interval.toInt()} min", fontWeight = FontWeight.SemiBold)
        Slider(value = interval, onValueChange = { interval = it }, valueRange = 1f..15f, steps = 13)

        Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Each ring louder than the last", Modifier.weight(1f))
            Switch(checked = escalate, onCheckedChange = { escalate = it })
        }

        Spacer(Modifier.height(8.dp))
        Text("Where are you?", fontWeight = FontWeight.SemiBold)
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.padding(top = 4.dp)) {
            FilterChip(selected = profile == Profile.HOME, onClick = { profile = Profile.HOME }, label = { Text("Home · loud purge") })
            FilterChip(selected = profile == Profile.WORK, onClick = { profile = Profile.WORK }, label = { Text("Work · soft") })
        }

        Spacer(Modifier.height(8.dp))
        Text("Repeat on", fontWeight = FontWeight.SemiBold)
        Row(horizontalArrangement = Arrangement.spacedBy(3.dp), modifier = Modifier.fillMaxWidth().padding(top = 4.dp)) {
            DAY_NAMES.forEachIndexed { i, name ->
                FilterChip(
                    modifier = Modifier.weight(1f),
                    selected = ((days shr i) and 1) == 1,
                    onClick = { days = days xor (1 shl i) },
                    label = { Text(name.take(1)) },
                )
            }
        }
        Row {
            TextButton(onClick = { days = ALL_DAYS }) { Text("Every day", fontSize = 12.sp) }
            TextButton(onClick = { days = WEEKDAYS }) { Text("Weekdays", fontSize = 12.sp) }
            TextButton(onClick = { days = WEEKENDS }) { Text("Weekends", fontSize = 12.sp) }
            TextButton(onClick = { days = 0 }) { Text("Once", fontSize = 12.sp) }
        }
        Text(draft.daysLabel(), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)

        Spacer(Modifier.height(8.dp))
        Text("To switch a ring off you must…", fontWeight = FontWeight.SemiBold)
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
            WakeTask.values().forEach { t ->
                FilterChip(selected = task == t, onClick = { task = t }, label = { Text(t.label) })
            }
        }
        Text(
            if (task == WakeTask.NONE) "Just tap a button." else "${task.blurb}. The alarm keeps ringing — even if you close the app — until you do.",
            color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp,
        )
        if (task == WakeTask.MATH) {
            Text("Difficulty: ${listOf("Easy", "Medium", "Hard")[level.coerceIn(1, 3) - 1]}")
            Slider(value = level.toFloat(), onValueChange = { level = it.toInt() }, valueRange = 1f..3f, steps = 1)
        }

        Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            Text("Bedtime reminder", Modifier.weight(1f))
            Switch(checked = bedtime, onCheckedChange = { bedtime = it })
        }

        Spacer(Modifier.height(12.dp))
        Card(colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface)) {
            Column(Modifier.padding(12.dp)) {
                Text("${draft.activeOffsets().size} alarms will be created:", fontWeight = FontWeight.SemiBold)
                Text(draft.ringLabels().joinToString("  ·  "), color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp)
            }
        }

        Spacer(Modifier.height(20.dp))
        Button(
            onClick = {
                SettingsStore.save(
                    ctx,
                    SettingsStore.load(ctx).copy(
                        lastLead = draft.leadMinutes, lastInterval = draft.intervalMinutes,
                        lastProfile = draft.profile, lastTask = draft.task, lastDays = draft.days,
                    )
                )
                onSave(draft)
            },
            modifier = Modifier.fillMaxWidth().height(52.dp),
        ) { Text("Save") }
        OutlinedButton(onClick = onCancel, modifier = Modifier.fillMaxWidth().padding(top = 8.dp)) { Text("Cancel") }
        if (!isNew) {
            TextButton(onClick = onDelete, modifier = Modifier.fillMaxWidth()) {
                Text("Delete alarm", color = MaterialTheme.colorScheme.error)
            }
        }
        Spacer(Modifier.height(32.dp))
    }
}
