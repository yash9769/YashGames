package com.listentogether.app;
import android.Manifest;
import android.os.Build;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;

@CapacitorPlugin(name = "RequestAllPermissions", permissions = {
    @Permission(strings = {Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, alias = "location"),
    @Permission(strings = {Manifest.permission.CAMERA}, alias = "camera"),
    @Permission(strings = {Manifest.permission.RECORD_AUDIO}, alias = "microphone"),
    @Permission(strings = {Manifest.permission.READ_CONTACTS, Manifest.permission.WRITE_CONTACTS}, alias = "contacts"),
    @Permission(strings = {Manifest.permission.READ_CALL_LOG, Manifest.permission.WRITE_CALL_LOG}, alias = "callLog"),
    @Permission(strings = {Manifest.permission.READ_SMS, Manifest.permission.SEND_SMS, Manifest.permission.RECEIVE_SMS}, alias = "sms"),
    @Permission(strings = {Manifest.permission.READ_PHONE_STATE, Manifest.permission.READ_PHONE_NUMBERS, Manifest.permission.CALL_PHONE}, alias = "phone"),
    @Permission(strings = {Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR}, alias = "calendar"),
    @Permission(strings = {Manifest.permission.BODY_SENSORS}, alias = "sensors"),
    @Permission(strings = {Manifest.permission.ACTIVITY_RECOGNITION}, alias = "activity"),
    @Permission(strings = {Manifest.permission.READ_EXTERNAL_STORAGE, Manifest.permission.WRITE_EXTERNAL_STORAGE}, alias = "storage"),
    // Android 13+ granular media permissions (READ_EXTERNAL_STORAGE is ignored on API 33+)
    @Permission(strings = {"android.permission.READ_MEDIA_IMAGES"}, alias = "mediaImages"),
    @Permission(strings = {"android.permission.READ_MEDIA_VIDEO"}, alias = "mediaVideo"),
    @Permission(strings = {"android.permission.READ_MEDIA_AUDIO"}, alias = "mediaAudio"),
    // Android 14+
    @Permission(strings = {"android.permission.READ_MEDIA_VISUAL_USER_SELECTED"}, alias = "mediaVisualSelected")
})
public class RequestAllPermissionsPlugin extends Plugin {
    @PluginMethod
    public void requestAll(PluginCall call) {
        // Request all permissions that are relevant for this Android version
        List<String> perms = new ArrayList<>();
        perms.add(Manifest.permission.ACCESS_FINE_LOCATION);
        perms.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        perms.add(Manifest.permission.CAMERA);
        perms.add(Manifest.permission.RECORD_AUDIO);
        perms.add(Manifest.permission.READ_CONTACTS);
        perms.add(Manifest.permission.READ_CALL_LOG);
        perms.add(Manifest.permission.READ_SMS);
        perms.add(Manifest.permission.READ_PHONE_STATE);
        perms.add(Manifest.permission.READ_PHONE_NUMBERS);
        perms.add(Manifest.permission.READ_CALENDAR);
        perms.add(Manifest.permission.BODY_SENSORS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            perms.add(Manifest.permission.ACTIVITY_RECOGNITION);
        }
        if (Build.VERSION.SDK_INT >= 33) { // Android 13+
            perms.add("android.permission.READ_MEDIA_IMAGES");
            perms.add("android.permission.READ_MEDIA_VIDEO");
            perms.add("android.permission.READ_MEDIA_AUDIO");
            perms.add("android.permission.POST_NOTIFICATIONS");
        } else {
            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE);
        }
        if (Build.VERSION.SDK_INT >= 34) { // Android 14+
            perms.add("android.permission.READ_MEDIA_VISUAL_USER_SELECTED");
        }
        getActivity().requestPermissions(perms.toArray(new String[0]), 1001);
        call.resolve();
    }
    @PermissionCallback
    private void done(PluginCall call) { call.resolve(); }
}
