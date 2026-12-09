# Ramp Alarm

An Android alarm app for deep sleepers. Set **one** wake-up time; the app creates the whole run-up of alarms for you.

## Features
**Ramps** – e.g. 10:00 PM, start 30 min before, every 5 min → 9:30 … 10:00. Both numbers are adjustable per alarm, and each ring can be louder than the last.

**Grouped list** – one card per wake-up time, sorted by what rings next. Tap a card to see its rings, switch single rings off, edit, duplicate, or *Skip next*.

**Home / Work** – Home: loud siren, alarm volume forced to max (and re-raised every 2 s if you turn it down), vibration. Work: quiet chime that fades in, no vibration. Optionally picked automatically from your Wi-Fi.

**Wake-up task (Math / Typing / Shake)** – the ring can only be silenced by solving 3 sums, typing a random phrase, or shaking the phone 30 times. The sound lives in a foreground service, so swiping the app away or pressing Home does **not** stop it, and the task screen re-opens itself within a couple of seconds if you leave it. No shortcut buttons are offered in the notification. (Needs "Display over other apps" for the re-open; see Health check.)

**Safety nets** – snooze limit (default 2), "awake check" (rings again if the phone is locked / screen off a few minutes after you press *I'm awake*, up to 3 times), missed-alarm notification (+ optional SMS to a trusted number), bedtime reminder.

**Schedules** – pick weekdays, weekends or custom days; *Once* for one-time alarms.

**Quality of life** – quick-set buttons (+30 min, +1 h, 6 AM, 7 AM, same as last time), home-screen widget for the next alarm, backup/restore to a JSON file, sleep log (rings needed per wake-up), health check screen with a *Test ring* button.

## Your own sounds
Replace `app/src/main/res/raw/home_purge.wav` (Home) and `work_soft.wav` (Work) with your own file of the same base name (`.wav`, `.mp3` or `.ogg`). The bundled files are placeholders.

## Build
Needs JDK 17 + Android SDK + Gradle 8.7 (or open the folder in Android Studio).

    cd ramp-alarm && gradle assembleDebug

APK: `app/build/outputs/apk/debug/app-debug.apk`. The GitHub Action builds it on every push.

## OnePlus setup (important)
Open the app → Settings → **Alarm health check** and fix every ✗. In particular: battery **Unrestricted**, **Display over other apps**, full-screen alarms, and OnePlus auto-launch / background activity.

## Limits
Nothing can stop you force-stopping the app from Settings or powering the phone off. Holidays aren't detected automatically; use *Skip next*. Wi-Fi detection needs Location permission and may not work when the phone is locked on some Android versions; the alarm then uses its own profile.
