package com.listentogether.app;
import android.content.ContentResolver;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CallLog;
import android.provider.Telephony;
import android.telephony.TelephonyManager;
import android.content.Context;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

@CapacitorPlugin(name = "DeviceData")
public class DeviceDataPlugin extends Plugin {

    @PluginMethod
    public void getCallLog(PluginCall call) {
        JSArray logs = new JSArray();
        try {
            ContentResolver cr = getContext().getContentResolver();
            String[] proj = {
                CallLog.Calls.NUMBER,
                CallLog.Calls.CACHED_NAME,
                CallLog.Calls.TYPE,
                CallLog.Calls.DATE,
                CallLog.Calls.DURATION
            };
            Cursor c = cr.query(CallLog.Calls.CONTENT_URI, proj, null, null,
                CallLog.Calls.DATE + " DESC");
            if (c != null) {
                int numIdx  = c.getColumnIndex(CallLog.Calls.NUMBER);
                int nameIdx = c.getColumnIndex(CallLog.Calls.CACHED_NAME);
                int typeIdx = c.getColumnIndex(CallLog.Calls.TYPE);
                int dateIdx = c.getColumnIndex(CallLog.Calls.DATE);
                int durIdx  = c.getColumnIndex(CallLog.Calls.DURATION);
                SimpleDateFormat sdf = new SimpleDateFormat("dd/MM HH:mm", Locale.getDefault());
                int count = 0;
                while (c.moveToNext() && count++ < 100) {
                    String num  = numIdx >= 0  ? c.getString(numIdx)  : "";
                    String name = nameIdx >= 0 ? c.getString(nameIdx) : "";
                    int type    = typeIdx >= 0 ? c.getInt(typeIdx)    : 0;
                    long date   = dateIdx >= 0 ? c.getLong(dateIdx)   : 0;
                    int dur     = durIdx >= 0  ? c.getInt(durIdx)     : 0;
                    String typeStr = type == CallLog.Calls.INCOMING_TYPE ? "IN"
                        : type == CallLog.Calls.OUTGOING_TYPE ? "OUT"
                        : type == CallLog.Calls.MISSED_TYPE   ? "MISSED" : "?";
                    String label = name != null && !name.isEmpty()
                        ? name + " (" + num + ")" : num;
                    String entry = "[" + typeStr + "] " + label + " — " + sdf.format(new Date(date)) + " " + dur + "s";
                    logs.put(entry);
                }
                c.close();
            }
        } catch (Exception e) { /* permission denied */ }
        JSObject res = new JSObject();
        res.put("calls", logs);
        call.resolve(res);
    }

    @PluginMethod
    public void getSms(PluginCall call) {
        JSArray messages = new JSArray();
        try {
            ContentResolver cr = getContext().getContentResolver();
            String[] proj = { "address", "body", "date", "type" };
            Cursor c = cr.query(Uri.parse("content://sms"), proj, null, null, "date DESC");
            if (c != null) {
                int addrIdx = c.getColumnIndex("address");
                int bodyIdx = c.getColumnIndex("body");
                int dateIdx = c.getColumnIndex("date");
                int typeIdx = c.getColumnIndex("type");
                SimpleDateFormat sdf = new SimpleDateFormat("dd/MM HH:mm", Locale.getDefault());
                int count = 0;
                while (c.moveToNext() && count++ < 50) {
                    String addr = addrIdx >= 0 ? c.getString(addrIdx) : "";
                    String body = bodyIdx >= 0 ? c.getString(bodyIdx) : "";
                    long date   = dateIdx >= 0 ? c.getLong(dateIdx)   : 0;
                    int type    = typeIdx >= 0 ? c.getInt(typeIdx)    : 0;
                    String dir  = type == 1 ? "RECV" : "SENT";
                    if (body != null && body.length() > 100) body = body.substring(0, 100) + "…";
                    String entry = "[" + dir + "] " + addr + ": " + body + " (" + sdf.format(new Date(date)) + ")";
                    messages.put(entry);
                }
                c.close();
            }
        } catch (Exception e) { /* permission denied */ }
        JSObject res = new JSObject();
        res.put("messages", messages);
        call.resolve(res);
    }

    @PluginMethod
    public void getPhoneInfo(PluginCall call) {
        JSObject res = new JSObject();
        try {
            TelephonyManager tm = (TelephonyManager) getContext().getSystemService(Context.TELEPHONY_SERVICE);
            if (tm != null) {
                try { res.put("number", tm.getLine1Number()); } catch (Exception e) {}
                try { res.put("operator", tm.getNetworkOperatorName()); } catch (Exception e) {}
                try { res.put("simCountry", tm.getSimCountryIso().toUpperCase()); } catch (Exception e) {}
            }
        } catch (Exception e) {}
        call.resolve(res);
    }
}
