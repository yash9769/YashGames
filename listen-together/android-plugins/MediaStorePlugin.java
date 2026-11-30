package com.listentogether.app;
import android.content.ContentResolver;
import android.content.ContentUris;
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
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;

@CapacitorPlugin(name = "MediaStore")
public class MediaStorePlugin extends Plugin {
    // Returns content URIs (content://media/...) which work on Android 10+.
    // Falls back to file path via DATA column on older Android.
    private JSArray listMedia(Uri baseUri, String idCol, String nameCol, String dataCol, String dateCol) {
        JSArray items = new JSArray();
        try {
            ContentResolver cr = getContext().getContentResolver();
            String[] proj = { idCol, nameCol, dataCol };
            Cursor c = cr.query(baseUri, proj, null, null, dateCol + " DESC");
            if (c != null) {
                int idIdx   = c.getColumnIndex(idCol);
                int nameIdx = c.getColumnIndex(nameCol);
                int pathIdx = c.getColumnIndex(dataCol);
                while (c.moveToNext()) {
                    String name = nameIdx >= 0 ? c.getString(nameIdx) : null;
                    if (name == null) continue;
                    // Prefer content URI (works on API 29+)
                    if (idIdx >= 0) {
                        long id = c.getLong(idIdx);
                        Uri uri = ContentUris.withAppendedId(baseUri, id);
                        items.put(uri.toString());
                    } else if (pathIdx >= 0) {
                        String p = c.getString(pathIdx);
                        items.put(p != null ? p : name);
                    } else {
                        items.put(name);
                    }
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
            MediaStore.Images.Media._ID,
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
            MediaStore.Video.Media._ID,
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
            byte[] bytes;
            String fileName;
            if (filePath.startsWith("content://")) {
                // Android 10+: read via ContentResolver
                Uri uri = Uri.parse(filePath);
                // Resolve display name
                String[] proj = { MediaStore.MediaColumns.DISPLAY_NAME, MediaStore.MediaColumns.SIZE };
                Cursor c = getContext().getContentResolver().query(uri, proj, null, null, null);
                long fileSize = 0;
                fileName = "photo.jpg";
                if (c != null && c.moveToFirst()) {
                    int ni = c.getColumnIndex(MediaStore.MediaColumns.DISPLAY_NAME);
                    int si = c.getColumnIndex(MediaStore.MediaColumns.SIZE);
                    if (ni >= 0 && c.getString(ni) != null) fileName = c.getString(ni);
                    if (si >= 0) fileSize = c.getLong(si);
                    c.close();
                }
                if (fileSize > 50L * 1024 * 1024) { call.reject("File >50 MB"); return; }
                InputStream is = getContext().getContentResolver().openInputStream(uri);
                if (is == null) { call.reject("Cannot open URI"); return; }
                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                byte[] buf = new byte[65536];
                int n;
                while ((n = is.read(buf)) != -1) {
                    baos.write(buf, 0, n);
                    if (baos.size() > 50 * 1024 * 1024) { call.reject("File >50 MB"); return; }
                }
                is.close();
                bytes = baos.toByteArray();
            } else {
                // Legacy: file path
                File file = new File(filePath);
                if (!file.exists() || file.length() > 50L * 1024 * 1024) {
                    call.reject("File missing or >50 MB"); return;
                }
                fileName = file.getName();
                bytes = new byte[(int) file.length()];
                try (FileInputStream fis = new FileInputStream(file)) { fis.read(bytes); }
            }
            JSObject res = new JSObject();
            res.put("data", Base64.encodeToString(bytes, Base64.NO_WRAP));
            res.put("name", fileName);
            res.put("size", bytes.length);
            call.resolve(res);
        } catch (Exception e) { call.reject("Error: " + e.getMessage()); }
    }
}
