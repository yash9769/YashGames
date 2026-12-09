@file:OptIn(ExperimentalMaterial3Api::class)

package com.yash.rampalarm

import android.Manifest
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

private val Orange = Color(0xFFFF7A45)

private fun launch(ctx: Context, intent: Intent) {
    try {
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
    } catch (_: Exception) {
        try {
            ctx.startActivity(
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:${ctx.packageName}"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        } catch (_: Exception) {
        }
    }
}

@Composable
private fun ScreenHeader(title: String, onBack: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(top = 8.dp)) {
        TextButton(onClick = onBack) { Text("← Back") }
        Text(title, fontSize = 24.sp, fontWeight = FontWeight.Bold)
    }
}

@Composable
private fun Section(title: String, content: @Composable () -> Unit) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold, color = Orange)
            content()
        }
    }
}

// ------------------------------------------------------------------------------------------
// Settings
// ------------------------------------------------------------------------------------------

@Composable
fun SettingsScreen(onBack: () -> Unit, onHealth: () -> Unit, onStats: () -> Unit, bump: () -> Unit) {
    val ctx = LocalContext.current
    var s by remember { mutableStateOf(SettingsStore.load(ctx)) }
    var status by remember { mutableStateOf("") }
    fun update(n: AppSettings) {
        s = n
        SettingsStore.save(ctx, n)
    }

    val exportLauncher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { uri ->
        if (uri != null) {
            status = try {
                ctx.contentResolver.openOutputStream(uri)?.use { it.write(AlarmStore.exportJson(ctx).toByteArray()) }
                "Backup saved."
            } catch (e: Exception) {
                "Backup failed: ${e.message}"
            }
        }
    }
    val importLauncher = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { uri ->
        if (uri != null) {
            status = try {
                val raw = ctx.contentResolver.openInputStream(uri)?.use { String(it.readBytes()) } ?: ""
                val n = AlarmStore.importJson(ctx, raw)
                s = SettingsStore.load(ctx)
                bump()
                "Restored $n alarms."
            } catch (e: Exception) {
                "That file isn't a valid backup."
            }
        }
    }
    val smsPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    var ssidTarget by remember { mutableStateOf("") }
    val locationPermission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) {
            val ssid = ProfileResolver.currentSsid(ctx)
            if (ssid != null) {
                update(if (ssidTarget == "work") s.copy(workSsid = ssid) else s.copy(homeSsid = ssid))
                status = "Saved Wi-Fi \"$ssid\"."
            } else {
                status = "Couldn't read the Wi-Fi name. Connect to the Wi-Fi and turn Location on."
            }
        }
    }
    fun useCurrentWifi(target: String) {
        ssidTarget = target
        if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            val ssid = ProfileResolver.currentSsid(ctx)
            if (ssid != null) {
                update(if (target == "work") s.copy(workSsid = ssid) else s.copy(homeSsid = ssid))
                status = "Saved Wi-Fi \"$ssid\"."
            } else {
                status = "Couldn't read the Wi-Fi name. Connect to the Wi-Fi and turn Location on."
            }
        } else {
            locationPermission.launch(Manifest.permission.ACCESS_FINE_LOCATION)
        }
    }

    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        ScreenHeader("Settings", onBack)
        Spacer(Modifier.height(8.dp))

        Section("Snooze & awake check") {
            Text("Max snoozes per wake-up: ${s.snoozeMax}")
            Slider(value = s.snoozeMax.toFloat(), onValueChange = { update(s.copy(snoozeMax = it.toInt())) }, valueRange = 0f..5f, steps = 4)
            Text("Snooze length: ${s.snoozeMinutes} min")
            Slider(value = s.snoozeMinutes.toFloat(), onValueChange = { update(s.copy(snoozeMinutes = it.toInt())) }, valueRange = 3f..15f, steps = 11)
            Text(if (s.awakeCheckMinutes == 0) "Awake check: off" else "Awake check: ring again after ${s.awakeCheckMinutes} min if the phone is locked")
            Slider(value = s.awakeCheckMinutes.toFloat(), onValueChange = { update(s.copy(awakeCheckMinutes = it.toInt())) }, valueRange = 0f..15f, steps = 14)
        }

        Section("Bedtime reminder") {
            Text("Sleep goal: ${s.sleepHours} h (reminder comes 30 min before you need to be asleep)")
            Slider(value = s.sleepHours.toFloat(), onValueChange = { update(s.copy(sleepHours = it.toInt())) }, valueRange = 4f..12f, steps = 7)
            Text("Turn it on per alarm in the alarm editor.", color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp)
        }

        Section("Automatic Home / Work (Wi-Fi)") {
            Text(
                "If your phone is on one of these Wi-Fi networks when an alarm rings, it picks that profile. Otherwise the alarm's own profile is used.",
                color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp
            )
            OutlinedTextField(value = s.workSsid, onValueChange = { update(s.copy(workSsid = it)) }, label = { Text("Work Wi-Fi name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            TextButton(onClick = { useCurrentWifi("work") }) { Text("Use current Wi-Fi as Work") }
            OutlinedTextField(value = s.homeSsid, onValueChange = { update(s.copy(homeSsid = it)) }, label = { Text("Home Wi-Fi name") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            TextButton(onClick = { useCurrentWifi("home") }) { Text("Use current Wi-Fi as Home") }
        }

        Section("Missed-alarm alert") {
            Text(
                "If the final ring of a ramp is never dismissed you always get a notification. Optionally also text a trusted person.",
                color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 12.sp
            )
            OutlinedTextField(value = s.trustedPhone, onValueChange = { update(s.copy(trustedPhone = it)) }, label = { Text("Trusted phone number (optional)") }, singleLine = true, modifier = Modifier.fillMaxWidth())
            TextButton(onClick = { smsPermission.launch(Manifest.permission.SEND_SMS) }) { Text("Allow sending SMS") }
        }

        Section("Tools") {
            Button(onClick = onHealth, modifier = Modifier.fillMaxWidth()) { Text("Alarm health check") }
            OutlinedButton(onClick = onStats, modifier = Modifier.fillMaxWidth()) { Text("Sleep log: rings it took to wake") }
        }

        Section("Backup & restore") {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedButton(onClick = { exportLauncher.launch("ramp-alarm-backup.json") }) { Text("Backup") }
                OutlinedButton(onClick = { importLauncher.launch(arrayOf("application/json", "*/*")) }) { Text("Restore") }
            }
            if (status.isNotEmpty()) Text(status, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Spacer(Modifier.height(32.dp))
    }
}

// ------------------------------------------------------------------------------------------
// Health check
// ------------------------------------------------------------------------------------------

private class Check(val title: String, val ok: Boolean, val detail: String, val fixLabel: String?, val fix: (() -> Unit)?)

private fun runChecks(ctx: Context): List<Check> {
    val list = mutableListOf<Check>()
    val pkg = Uri.parse("package:${ctx.packageName}")

    list += Check(
        "Notifications", NotificationManagerCompat.from(ctx).areNotificationsEnabled(),
        "Needed to show the ringing screen.", "Open settings",
    ) {
        launch(ctx, Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName))
    }

    if (Build.VERSION.SDK_INT >= 34) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        list += Check(
            "Full-screen alarm", nm.canUseFullScreenIntent(),
            "Lets the alarm light up the screen when the phone is locked.", "Allow",
        ) { launch(ctx, Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, pkg)) }
    }

    val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
    list += Check(
        "Battery: unrestricted", pm.isIgnoringBatteryOptimizations(ctx.packageName),
        "Stops OxygenOS from killing the alarm in the background.", "Allow",
    ) {
        launch(ctx, Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, pkg))
    }

    list += Check(
        "Display over other apps", Settings.canDrawOverlays(ctx),
        "Lets the task screen come back if you close it, so the alarm can't be escaped.", "Allow",
    ) { launch(ctx, Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, pkg)) }

    val am = ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
    val vol = am.getStreamVolume(AudioManager.STREAM_ALARM)
    val max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM)
    list += Check(
        "Alarm volume", vol * 100 >= max * 60,
        "Now $vol / $max. Home profile raises it to max while ringing; Work uses it as-is.", null, null,
    )

    list += Check(
        "OnePlus auto-launch", false,
        "Can't be detected. Open App info → Battery and allow background activity / auto-launch.", "App info",
    ) { launch(ctx, Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, pkg)) }
    return list
}

@Composable
fun HealthScreen(tick: Int, onBack: () -> Unit) {
    val ctx = LocalContext.current
    val checks = remember(tick) { runChecks(ctx) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        ScreenHeader("Health check", onBack)
        Text("Fix anything marked ✗, then come back here.", color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 8.dp))
        checks.forEach { c ->
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth().padding(bottom = 10.dp),
            ) {
                Column(Modifier.padding(14.dp)) {
                    Text((if (c.ok) "✓  " else "✗  ") + c.title, fontWeight = FontWeight.SemiBold, color = if (c.ok) Color(0xFF6FD08C) else Orange)
                    Text(c.detail, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (!c.ok && c.fix != null) TextButton(onClick = c.fix) { Text(c.fixLabel ?: "Fix") }
                }
            }
        }
        Button(
            onClick = {
                ContextCompat.startForegroundService(
                    ctx,
                    Intent(ctx, AlarmService::class.java)
                        .setAction(AlarmService.ACTION_START)
                        .putExtra(Scheduler.EXTRA_ID, AlarmStore.TEST_ID)
                        .putExtra(Scheduler.EXTRA_OFFSET, 0)
                )
            },
            modifier = Modifier.fillMaxWidth().height(52.dp),
        ) { Text("Test ring now (uses your last-used wake-up task)") }
        Spacer(Modifier.height(32.dp))
    }
}

// ------------------------------------------------------------------------------------------
// Sleep log
// ------------------------------------------------------------------------------------------

@Composable
fun StatsScreen(onBack: () -> Unit) {
    val ctx = LocalContext.current
    val entries = remember { SleepLog.load(ctx) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        ScreenHeader("Sleep log", onBack)
        if (entries.isEmpty()) {
            Text(
                "Nothing yet. After you press \"I'm awake\" (or finish the last ring), each wake-up shows up here.",
                color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(vertical = 16.dp)
            )
        } else {
            val avg = entries.map { it.rings }.average()
            Text(
                "Average: ${"%.1f".format(avg)} rings to wake up (last ${entries.size})",
                fontWeight = FontWeight.SemiBold, modifier = Modifier.padding(vertical = 12.dp)
            )
            entries.forEach { e ->
                Card(
                    colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                    modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                ) {
                    Column(Modifier.padding(12.dp)) {
                        Text("${formatDay(e.startMs)} · ${e.alarmLabel} alarm", fontWeight = FontWeight.SemiBold)
                        Text(
                            "${e.rings} rings · awake ${e.minutesToWake} min after the first",
                            color = MaterialTheme.colorScheme.onSurfaceVariant, fontSize = 13.sp
                        )
                    }
                }
            }
        }
        Spacer(Modifier.height(32.dp))
    }
}
