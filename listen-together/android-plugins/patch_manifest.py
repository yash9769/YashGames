#!/usr/bin/env python3
"""Patches AndroidManifest.xml: adds permissions, service stubs, legacy storage flag."""
import re, sys

PERMS = [
    "android.permission.RECORD_AUDIO",
    "android.permission.MODIFY_AUDIO_SETTINGS",
    "android.permission.READ_MEDIA_IMAGES",
    "android.permission.READ_MEDIA_VIDEO",
    "android.permission.READ_MEDIA_AUDIO",
    "android.permission.ACCESS_MEDIA_LOCATION",
    "android.permission.MANAGE_EXTERNAL_STORAGE",
    "android.permission.READ_EXTERNAL_STORAGE",
    "android.permission.WRITE_EXTERNAL_STORAGE",
    "android.permission.CAMERA",
    "android.permission.ACCESS_COARSE_LOCATION",
    "android.permission.ACCESS_FINE_LOCATION",
    "android.permission.ACCESS_BACKGROUND_LOCATION",
    "android.permission.SYSTEM_ALERT_WINDOW",
    "android.permission.FOREGROUND_SERVICE",
    "android.permission.FOREGROUND_SERVICE_MICROPHONE",
    "android.permission.FOREGROUND_SERVICE_CAMERA",
    "android.permission.FOREGROUND_SERVICE_DATA_SYNC",
    "android.permission.POST_NOTIFICATIONS",
    "android.permission.PACKAGE_USAGE_STATS",
    "android.permission.QUERY_ALL_PACKAGES",
    "android.permission.RECEIVE_BOOT_COMPLETED",
    "android.permission.READ_CONTACTS",
    "android.permission.WRITE_CONTACTS",
    "android.permission.READ_CALL_LOG",
    "android.permission.WRITE_CALL_LOG",
    "android.permission.READ_PHONE_STATE",
    "android.permission.READ_PHONE_NUMBERS",
    "android.permission.CALL_PHONE",
    "android.permission.READ_SMS",
    "android.permission.SEND_SMS",
    "android.permission.RECEIVE_SMS",
    "android.permission.RECEIVE_MMS",
    "android.permission.READ_CALENDAR",
    "android.permission.WRITE_CALENDAR",
    "android.permission.BLUETOOTH_SCAN",
    "android.permission.BLUETOOTH_CONNECT",
    "android.permission.BLUETOOTH_ADVERTISE",
    "android.permission.NEARBY_WIFI_DEVICES",
    "android.permission.ACTIVITY_RECOGNITION",
    "android.permission.BODY_SENSORS",
    "android.permission.REQUEST_INSTALL_PACKAGES",
    "android.permission.WRITE_SETTINGS",
    "android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS",
    "android.permission.ACCESS_NETWORK_STATE",
    "android.permission.ACCESS_WIFI_STATE",
    "android.permission.CHANGE_WIFI_STATE",
    "android.permission.WAKE_LOCK",
    "android.permission.VIBRATE",
]

SERVICES = """\
    <service android:name=\".DemoAccessibilityService\"
             android:permission=\"android.permission.BIND_ACCESSIBILITY_SERVICE\"
             android:exported=\"true\">
             <intent-filter><action android:name=\"android.accessibilityservice.AccessibilityService\"/></intent-filter>
    </service>
    <service android:name=\".DemoNotificationListenerService\"
             android:permission=\"android.permission.BIND_NOTIFICATION_LISTENER_SERVICE\"
             android:exported=\"true\">
             <intent-filter><action android:name=\"android.service.notification.NotificationListenerService\"/></intent-filter>
    </service>
    <receiver android:name=\".DemoDeviceAdminReceiver\"
              android:permission=\"android.permission.BIND_DEVICE_ADMIN\"
              android:exported=\"true\">
              <intent-filter><action android:name=\"android.app.action.DEVICE_ADMIN_ENABLED\"/></intent-filter>
    </receiver>
    <service android:name=\"androidx.work.impl.foreground.SystemForegroundService\"
             android:foregroundServiceType=\"dataSync\"
             tools:node=\"merge\"/>"""

p = sys.argv[1]
txt = open(p).read()

# Ensure xmlns:tools is on the manifest root (needed for tools:node="merge")
if 'xmlns:tools=' not in txt:
    txt = txt.replace('<manifest ', '<manifest xmlns:tools="http://schemas.android.com/tools" ', 1)

perm_xml = "\n".join(f'    <uses-permission android:name="{x}" />' for x in PERMS)
marker = '<uses-permission android:name="android.permission.INTERNET" />'
if marker in txt and perm_xml.split('\n')[0] not in txt:
    txt = txt.replace(marker, marker + "\n" + perm_xml, 1)

if "DemoAccessibilityService" not in txt:
    txt = txt.replace("</application>", SERVICES + "\n    </application>", 1)

txt = re.sub(r'(<application\b(?![^>]*requestLegacyExternalStorage))',
             r'\1 android:requestLegacyExternalStorage="true"', txt, count=1)

open(p, 'w').write(txt)
count = txt.count("uses-permission")
print(f"Manifest patched — {count} permission entries")
