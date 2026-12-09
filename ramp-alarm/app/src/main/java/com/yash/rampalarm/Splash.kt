package com.yash.rampalarm

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

// Timeline, in seconds.
private const val INTRO_END = 1.1f      // clock spins/fades in
private const val NAME_IN_START = 0.8f
private const val NAME_FULL = 1.5f      // name fully visible from here ...
private const val NAME_OUT_START = 4.5f // ... until here: exactly 3 seconds to read it
private const val NAME_OUT_END = 4.9f
private const val ZOOM_END = 5.7f       // camera flies into the clock face
private const val FADE_START = 5.1f
private const val TOTAL = 5.8f

private val Light = Color(0xFFFFB48C)
private val Orange = Color(0xFFFF7A45)
private val Dark = Color(0xFFC4491A)
private val Deep = Color(0xFF7A2A0C)
private val Face = Color(0xFF0F1115) // same as the app background, so zooming in melts into the app

private fun seg(t: Float, a: Float, b: Float) = ((t - a) / (b - a)).coerceIn(0f, 1f)
private fun smooth(x: Float) = x * x * (3f - 2f * x)

/** Full-screen intro. Draws over the app, then fades away to reveal it. Calls [onDone] at the end. */
@Composable
fun SplashOverlay(onDone: () -> Unit) {
    val progress = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        progress.animateTo(1f, tween(durationMillis = (TOTAL * 1000).toInt(), easing = LinearEasing))
        onDone()
    }
    val s = progress.value * TOTAL

    val intro = smooth(seg(s, 0f, INTRO_END))
    val nameIn = smooth(seg(s, NAME_IN_START, NAME_FULL))
    val nameOut = 1f - smooth(seg(s, NAME_OUT_START, NAME_OUT_END))
    val zoom = seg(s, NAME_OUT_START, ZOOM_END).let { it * it * it } // ease-in: starts slow, rushes in
    val overlayAlpha = 1f - smooth(seg(s, FADE_START, TOTAL))
    val sway = 14f * sin(s * 2f * PI.toFloat() / 3.2f) * smooth(seg(s, 1.0f, 1.8f)) * (1f - seg(s, NAME_OUT_START, 5.0f))
    val rotY = (1f - intro) * 75f + sway
    val scale = (0.7f + 0.3f * intro) * (1f + 13f * zoom)

    Box(
        Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = overlayAlpha }
            .background(Brush.radialGradient(listOf(Color(0xFF2B1A12), Face), radius = 1100f))
            // swallow touches so the app underneath can't be tapped during the intro
            .pointerInput(Unit) {
                awaitPointerEventScope {
                    while (true) awaitPointerEvent().changes.forEach { it.consume() }
                }
            },
        contentAlignment = Alignment.Center,
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.Center) {
            ClockLogo(
                s = s,
                modifier = Modifier
                    .size(280.dp)
                    .graphicsLayer {
                        rotationY = rotY
                        cameraDistance = 16f * density
                        scaleX = scale
                        scaleY = scale
                        alpha = intro
                    },
            )
            Spacer(Modifier.height(20.dp))
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.graphicsLayer { alpha = nameIn * nameOut },
            ) {
                Text("RAMP ALARM", fontSize = 22.sp, fontWeight = FontWeight.Bold, letterSpacing = 5.sp, color = Color(0xFFECEEF2))
                Spacer(Modifier.height(18.dp))
                Text("Created by", fontSize = 13.sp, color = Color(0xFFA6ACB8), textAlign = TextAlign.Center)
                Spacer(Modifier.height(4.dp))
                Text("Yashodhan Rajapkar", fontSize = 26.sp, fontWeight = FontWeight.SemiBold, color = Light, textAlign = TextAlign.Center)
            }
        }
    }
}

/** The logo: a shaded, extruded alarm clock. The minute hand sweeps up to 10:00 while the ramp dots light up. */
@Composable
private fun ClockLogo(s: Float, modifier: Modifier) {
    val sweep = smooth(seg(s, 0.6f, 4.4f))
    Canvas(modifier) {
        val cx = size.width / 2f
        val cy = size.height * 0.52f
        val r = size.width * 0.34f

        // soft ground shadow
        for (i in 0..3) {
            val k = 1f - i * 0.14f
            drawOval(
                color = Color.Black.copy(alpha = 0.12f),
                topLeft = Offset(cx - r * k, cy + r * 1.12f),
                size = Size(2f * r * k, r * 0.2f * k),
            )
        }

        // bells (behind the body)
        for (sign in listOf(-1f, 1f)) {
            val a = (if (sign < 0) -135f else -45f) * PI.toFloat() / 180f
            val bc = Offset(cx + cos(a) * r * 1.0f, cy + sin(a) * r * 1.0f)
            val br = r * 0.34f
            drawCircle(
                brush = Brush.radialGradient(listOf(Light, Orange, Dark), center = bc - Offset(br * 0.3f, br * 0.35f), radius = br * 1.5f),
                radius = br,
                center = bc,
            )
        }
        // hammer
        drawLine(Dark, Offset(cx, cy - r * 1.02f), Offset(cx, cy - r * 1.24f), strokeWidth = r * 0.08f, cap = StrokeCap.Round)
        drawCircle(Orange, r * 0.09f, Offset(cx, cy - r * 1.26f))
        // legs
        for (sign in listOf(-1f, 1f)) {
            drawLine(Dark, Offset(cx + sign * r * 0.6f, cy + r * 0.82f), Offset(cx + sign * r * 0.82f, cy + r * 1.12f), strokeWidth = r * 0.11f, cap = StrokeCap.Round)
        }

        // thickness: stacked darker discs offset down-right
        val d = r * 0.012f
        for (i in 12 downTo 1) {
            drawCircle(lerp(Dark, Deep, i / 12f), r, Offset(cx + i * d, cy + i * d * 1.2f))
        }
        // front of the case
        drawCircle(
            brush = Brush.radialGradient(listOf(Light, Orange, Dark), center = Offset(cx - r * 0.35f, cy - r * 0.4f), radius = r * 1.55f),
            radius = r,
            center = Offset(cx, cy),
        )
        // bezel groove + dial
        drawCircle(Deep.copy(alpha = 0.55f), r * 0.86f, Offset(cx, cy))
        drawCircle(Face, r * 0.82f, Offset(cx, cy))
        drawCircle(
            brush = Brush.radialGradient(listOf(Color.White.copy(alpha = 0.16f), Color.Transparent), center = Offset(cx - r * 0.3f, cy - r * 0.4f), radius = r * 0.85f),
            radius = r * 0.82f,
            center = Offset(cx, cy),
        )

        // hour ticks
        for (i in 0 until 12) {
            val a = (i * 30f) * PI.toFloat() / 180f
            val long = i % 3 == 0
            val r1 = r * (if (long) 0.64f else 0.70f)
            val r2 = r * 0.76f
            drawLine(
                Color(0xFFECEEF2).copy(alpha = if (long) 0.9f else 0.45f),
                Offset(cx + cos(a) * r1, cy + sin(a) * r1), Offset(cx + cos(a) * r2, cy + sin(a) * r2),
                strokeWidth = r * (if (long) 0.035f else 0.02f), cap = StrokeCap.Round,
            )
        }

        // ramp dots, 9 o'clock -> 12, growing = "each ring louder"; they light up as the hand passes
        for (i in 0..6) {
            val a = (180f + 15f * i) * PI.toFloat() / 180f
            val lit = sweep >= i / 6f - 0.02f
            drawCircle(
                color = if (lit) lerp(Orange, Light, i / 6f) else Color(0xFF3A3E48),
                radius = r * (0.026f + 0.011f * i),
                center = Offset(cx + cos(a) * r * 0.5f, cy + sin(a) * r * 0.5f),
            )
        }

        // hands: hour fixed at 10, minute sweeps from 6 up to 12  => 10:00
        val hourA = 210f * PI.toFloat() / 180f
        drawLine(Color(0xFFECEEF2), Offset(cx, cy), Offset(cx + cos(hourA) * r * 0.36f, cy + sin(hourA) * r * 0.36f), strokeWidth = r * 0.075f, cap = StrokeCap.Round)
        val minA = (90f + 180f * sweep) * PI.toFloat() / 180f
        drawLine(Light, Offset(cx, cy), Offset(cx + cos(minA) * r * 0.58f, cy + sin(minA) * r * 0.58f), strokeWidth = r * 0.05f, cap = StrokeCap.Round)
        drawCircle(Orange, r * 0.07f, Offset(cx, cy))
        drawCircle(Face, r * 0.025f, Offset(cx, cy))
    }
}
