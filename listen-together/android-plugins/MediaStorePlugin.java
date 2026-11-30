package com.listentogether.app;
import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.MediaStore;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;

@CapacitorPlugin(name = "MediaStore")
public class MediaStorePlugin extends Plugin {
    private JSArray listMedia(Uri uri, String nameCol, String dataCol, String dateCol) {
        JSArray items = new JSArray();
        try {
            ContentResolver cr = getContext().getContentResolver();
            String[] proj = { nameCol, dataCol };
            Cursor c = cr.query(uri, proj, null, null, dateCol + " DESC");
            if (c != null) {
                int nameIdx = c.getColumnIndexOrThrow(nameCol);
                int pathIdx = c.getColumnIndex(dataCol);
                while (c.moveToNext()) {
                    String name = c.getString(nameIdx);
                    String path = pathIdx >= 0 ? c.getString(pathIdx) : null;
                    if (name != null) items.put(path != null ? path : name);
                }
                c.close();
            }
        } catch (Exception e) { /* ignore */ }
        return items;
    }

    @PluginMethod
    public void getPhotos(PluginCall call) {
        JSArray photos = listMedia(
            MediaStore.Images.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Images.Media.DISPLAY_NAME,
            MediaStore.Images.Media.DATA,
            MediaStore.Images.Media.DATE_ADDED);
        JSObject res = new JSObject();
        res.put("photos", photos);
        call.resolve(res);
    }

    @PluginMethod
    public void getVideos(PluginCall call) {
        JSArray videos = listMedia(
            MediaStore.Video.Media.EXTERNAL_CONTENT_URI,
            MediaStore.Video.Media.DISPLAY_NAME,
            MediaStore.Video.Media.DATA,
            MediaStore.Video.Media.DATE_ADDED);
        JSObject res = new JSObject();
        res.put("videos", videos);
        call.resolve(res);
    }

    @PluginMethod
    public void getPhotoData(PluginCall call) {
        String filePath = call.getString("path");
        if (filePath == null) { call.reject("No path"); return; }
        try {
            File file = new File(filePath);
            if (!file.exists() || file.length() > 50L * 1024 * 1024) {
                call.reject("File missing or >50 MB"); return;
            }
            byte[] bytes = new byte[(int) file.length()];
            try (FileInputStream fis = new FileInputStream(file)) { fis.read(bytes); }
            JSObject res = new JSObject();
            res.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            res.put("name", file.getName());
            res.put("size", file.length());
            call.resolve(res);
        } catch (Exception e) { call.reject("Error: " + e.getMessage()); }
    }
}
