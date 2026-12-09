package com.yash.rampalarm

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Bundle
import android.view.WindowManager
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import java.time.LocalTime
import java.time.format.DateTimeFormatter

private enum class Phase { RINGING, CHOICE, DONE }

/** Full-screen "alarm is ringing" screen shown over the lock screen. */
class AlarmActivity : ComponentActivity() {

    private val alarmId = mutableIntStateOf(-1)
    private val offset = mutableIntStateOf(0)
    private val ringKey = mutableIntStateOf(0)
    private var phase by mutableStateOf(Phase.RINGING)

    private val receiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                AlarmService.ACTION_STOPPED -> if (phase == Phase.RINGING) finish()
                AlarmService.ACTION_RING_UPDATE -> {
                    alarmId.intValue = intent.getIntExtra(Scheduler.EXTRA_ID, alarmId.intValue)
                    offset.intValue = intent.getIntExtra(Scheduler.EXTRA_OFFSET, offset.intValue)
                    ringKey.intValue++
                    phase = Phase.RINGING
                }
            }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setShowWhenLocked(true)
        setTurnScreenOn(true)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        alarmId.intValue = intent.getIntExtra(Scheduler.EXTRA_ID, -1)
        offset.intValue = intent.getIntExtra(Scheduler.EXTRA_OFFSET, 0)

        val filter = IntentFilter().apply {
            addAction(AlarmService.ACTION_STOPPED)
            addAction(AlarmService.ACTION_RING_UPDATE)
        }
        ContextCompat.registerReceiver(this, receiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED)

        setContent {
            RampTheme {
                Surface(modifier = Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    val ctx = LocalContext.current
                    val id = alarmId.intValue
                    val key = ringKey.intValue
                    val alarm = remember(id, key) { AlarmStore.get(ctx, id) }
                    val isFinal = alarm == null || offset.intValue == alarm.finalOffset()
                    val task = alarm?.task ?: WakeTask.NONE
                    val currentPhase = phase

                    // A wake-up task can't be escaped with the back button.
                    BackHandler(enabled = task != WakeTask.NONE && currentPhase == Phase.RINGING) {}

                    RingingScreen(
                        alarm = alarm,
                        phase = currentPhase,
                        ringKey = key,
                        snoozeLeft = if (alarm != null) SnoozeState.left(ctx, alarm.id) else 0,
                        awakeCheckMinutes = SettingsStore.load(ctx).awakeCheckMinutes,
                        onSolved = {
                            sendToService(AlarmService.ACTION_STOP) // silence now
                            phase = if (isFinal) Phase.DONE else Phase.CHOICE
                        },
                        onDismissThis = {
                            sendToService(AlarmService.ACTION_STOP)
                            finish()
                        },
                        onStopAll = {
                            sendToService(AlarmService.ACTION_STOP_ALL)
                            finish()
                        },
                        onSnooze = {
                            sendToService(AlarmService.ACTION_SNOOZE)
                            finish()
                        },
                        onClose = { finish() },
                    )
                }
            }
        }
    }

    private fun sendToService(action: String) {
        startService(
            Intent(this, AlarmService::class.java).setAction(action)
                .putExtra(Scheduler.EXTRA_ID, alarmId.intValue)
                .putExtra(Scheduler.EXTRA_OFFSET, offset.intValue)
        )
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        alarmId.intValue = intent.getIntExtra(Scheduler.EXTRA_ID, alarmId.intValue)
        offset.intValue = intent.getIntExtra(Scheduler.EXTRA_OFFSET, offset.intValue)
        ringKey.intValue++
        phase = Phase.RINGING
    }

    override fun onStart() {
        super.onStart()
        visible = true
    }

    override fun onStop() {
        visible = false
        super.onStop()
    }

    override fun onDestroy() {
        visible = false
        unregisterReceiver(receiver)
        super.onDestroy()
    }

    companion object {
        /** True while the ringing screen is on screen; the service watches this to bring it back. */
        @Volatile
        var visible = false
    }
}

@Composable
private fun RingingScreen(
    alarm: RampAlarm?,
    phase: Phase,
    ringKey: Int,
    snoozeLeft: Int,
    awakeCheckMinutes: Int,
    onSolved: () -> Unit,
    onDismissThis: () -> Unit,
    onStopAll: () -> Unit,
    onSnooze: () -> Unit,
    onClose: () -> Unit,
) {
    val now = LocalTime.now().format(DateTimeFormatter.ofPattern("h:mm a"))
    val task = alarm?.task ?: WakeTask.NONE
    Column(
        modifier = Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center,
    ) {
        Text(now, fontSize = 60.sp, fontWeight = FontWeight.Bold)
        Text(alarm?.let { "${it.profile.label} alarm" } ?: "Alarm", fontSize = 22.sp)
        Text(alarm?.let { "Ramp for ${it.targetLabel()}" } ?: "", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Spacer(Modifier.height(32.dp))

        when (phase) {
            Phase.RINGING -> {
                if (task != WakeTask.NONE && alarm != null) {
                    // key() via remember(ringKey) restarts the challenge for every new ring
                    androidx.compose.runtime.key(ringKey) {
                        WakeTaskPanel(task = task, level = alarm.taskLevel, onSolved = onSolved)
                    }
                } else {
                    Button(onClick = onStopAll, modifier = Modifier.fillMaxWidth().height(64.dp)) {
                        Text("I'm awake – stop all", fontSize = 18.sp)
                    }
                    Spacer(Modifier.height(16.dp))
                    OutlinedButton(onClick = onDismissThis, modifier = Modifier.fillMaxWidth().height(56.dp)) {
                        Text("Dismiss this one", fontSize = 16.sp)
                    }
                }
                if (snoozeLeft > 0) {
                    Spacer(Modifier.height(16.dp))
                    OutlinedButton(onClick = onSnooze, modifier = Modifier.fillMaxWidth()) {
                        Text("Snooze ($snoozeLeft left)")
                    }
                }
            }

            Phase.CHOICE -> {
                Text("Nice. This ring is silenced.", fontSize = 18.sp, fontWeight = FontWeight.SemiBold)
                Spacer(Modifier.height(16.dp))
                Button(onClick = onStopAll, modifier = Modifier.fillMaxWidth().height(60.dp)) {
                    Text("I'm awake – stop the rest")
                }
                Spacer(Modifier.height(12.dp))
                OutlinedButton(onClick = onClose, modifier = Modifier.fillMaxWidth().height(52.dp)) {
                    Text("Just this ring (next one still comes)")
                }
            }

            Phase.DONE -> {
                Text("Good morning!", fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
                if (awakeCheckMinutes > 0) {
                    Text(
                        "If your phone is locked or the screen is off in $awakeCheckMinutes min, the alarm rings again.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp, bottom = 16.dp),
                    )
                }
                Button(onClick = onClose, modifier = Modifier.fillMaxWidth().height(56.dp)) { Text("Done") }
            }
        }
    }
}
