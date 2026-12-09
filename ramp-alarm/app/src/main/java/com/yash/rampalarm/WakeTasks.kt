package com.yash.rampalarm

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.os.SystemClock
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.sqrt
import kotlin.random.Random

private const val MATH_COUNT = 3
private const val SHAKE_TARGET = 30

private val WORDS = listOf(
    "granite", "lantern", "velvet", "orchard", "copper", "meadow", "harbor", "thunder", "pepper", "marble",
    "falcon", "ribbon", "canyon", "walnut", "saddle", "puzzle", "anchor", "jungle", "silver", "bridge",
    "candle", "forest", "rocket", "summit", "tunnel", "violet", "window", "yellow", "zipper", "basket",
    "cactus", "dragon", "engine", "feather", "garden", "hammer", "island", "jacket", "kettle", "ladder",
)

class MathProblem(val text: String, val answer: Int)

fun makeProblem(level: Int): MathProblem = when (level) {
    1 -> {
        val a = Random.nextInt(10, 60)
        val b = Random.nextInt(10, 60)
        MathProblem("$a + $b", a + b)
    }
    2 -> if (Random.nextBoolean()) {
        val a = Random.nextInt(6, 20)
        val b = Random.nextInt(3, 10)
        MathProblem("$a × $b", a * b)
    } else {
        val a = Random.nextInt(60, 160)
        val b = Random.nextInt(20, 59)
        MathProblem("$a − $b", a - b)
    }
    else -> {
        val a = Random.nextInt(12, 30)
        val b = Random.nextInt(6, 13)
        val c = Random.nextInt(10, 99)
        MathProblem("$a × $b + $c", a * b + c)
    }
}

/** The "prove you're awake" challenge. Calls [onSolved] exactly once. */
@Composable
fun WakeTaskPanel(task: WakeTask, level: Int, onSolved: () -> Unit) {
    when (task) {
        WakeTask.MATH -> MathTask(level, onSolved)
        WakeTask.TYPING -> TypingTask(onSolved)
        WakeTask.SHAKE -> ShakeTask(onSolved)
        WakeTask.NONE -> {}
    }
}

@Composable
private fun MathTask(level: Int, onSolved: () -> Unit) {
    var solved by remember { mutableIntStateOf(0) }
    var problem by remember { mutableStateOf(makeProblem(level)) }
    var input by remember { mutableStateOf("") }
    var wrong by remember { mutableStateOf(false) }

    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Solve ${MATH_COUNT - solved} more to stop the alarm", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(problem.text, fontSize = 44.sp, fontWeight = FontWeight.Bold)
        OutlinedTextField(
            value = input,
            onValueChange = { input = it.filter { c -> c.isDigit() || c == '-' }; wrong = false },
            singleLine = true,
            isError = wrong,
            label = { Text(if (wrong) "Wrong – try again" else "Answer") },
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
        )
        Button(
            onClick = {
                if (input.trim().toIntOrNull() == problem.answer) {
                    solved++
                    if (solved >= MATH_COUNT) {
                        onSolved()
                    } else {
                        problem = makeProblem(level)
                        input = ""
                    }
                } else {
                    wrong = true
                    input = ""
                }
            },
            modifier = Modifier.fillMaxWidth(),
        ) { Text("Check") }
    }
}

@Composable
private fun TypingTask(onSolved: () -> Unit) {
    val phrase = remember { List(4) { WORDS.random() }.joinToString(" ") }
    var input by remember { mutableStateOf("") }
    var done by remember { mutableStateOf(false) }

    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Type this exactly to stop the alarm", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(phrase, fontSize = 26.sp, fontWeight = FontWeight.Bold)
        OutlinedTextField(
            value = input,
            onValueChange = {
                input = it
                if (!done && it.trim().equals(phrase, ignoreCase = true)) {
                    done = true
                    onSolved()
                }
            },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
            label = { Text("Type here") },
        )
    }
}

@Composable
private fun ShakeTask(onSolved: () -> Unit) {
    val ctx = LocalContext.current
    var count by remember { mutableIntStateOf(0) }
    var done by remember { mutableStateOf(false) }
    val hasSensor = remember {
        (ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager).getDefaultSensor(Sensor.TYPE_ACCELEROMETER) != null
    }

    DisposableEffect(Unit) {
        val sm = ctx.getSystemService(Context.SENSOR_SERVICE) as SensorManager
        val sensor = sm.getDefaultSensor(Sensor.TYPE_ACCELEROMETER)
        var last = 0L
        val listener = object : SensorEventListener {
            override fun onSensorChanged(e: SensorEvent) {
                val g = sqrt(e.values[0] * e.values[0] + e.values[1] * e.values[1] + e.values[2] * e.values[2])
                val now = SystemClock.elapsedRealtime()
                if (g > 20f && now - last > 300) {
                    last = now
                    count++
                    if (count >= SHAKE_TARGET && !done) {
                        done = true
                        onSolved()
                    }
                }
            }

            override fun onAccuracyChanged(s: Sensor?, accuracy: Int) {}
        }
        if (sensor != null) sm.registerListener(listener, sensor, SensorManager.SENSOR_DELAY_GAME)
        onDispose { sm.unregisterListener(listener) }
    }

    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text("Shake the phone hard to stop the alarm", color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text("$count / $SHAKE_TARGET", fontSize = 44.sp, fontWeight = FontWeight.Bold)
        LinearProgressIndicator(progress = { (count / SHAKE_TARGET.toFloat()).coerceIn(0f, 1f) }, modifier = Modifier.fillMaxWidth())
        if (!hasSensor) {
            Spacer(Modifier.height(8.dp))
            Text("No motion sensor found – tap instead", color = MaterialTheme.colorScheme.onSurfaceVariant)
            Button(
                onClick = {
                    count += 2
                    if (count >= SHAKE_TARGET && !done) {
                        done = true
                        onSolved()
                    }
                },
                modifier = Modifier.fillMaxWidth().padding(top = 4.dp),
            ) { Text("Tap") }
        }
    }
}
