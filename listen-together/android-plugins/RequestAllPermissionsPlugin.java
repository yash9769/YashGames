package com.listentogether.app;
import android.Manifest;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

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
        // Use Capacitor's permission system so the JS promise resolves AFTER the user responds
        requestAllPermissions(call, "permissionsResult");
    }

    @PermissionCallback
    private void permissionsResult(PluginCall call) {
        call.resolve();
    }
}
