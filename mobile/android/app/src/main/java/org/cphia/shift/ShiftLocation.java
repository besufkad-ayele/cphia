package org.cphia.shift;

import android.Manifest;
import android.content.Intent;
import android.os.Build;
import androidx.core.content.ContextCompat;
import com.getcapacitor.*;
import com.getcapacitor.annotation.*;

@CapacitorPlugin(name="ShiftLocation", permissions={
    @Permission(alias="gps",strings={Manifest.permission.ACCESS_COARSE_LOCATION, Manifest.permission.ACCESS_FINE_LOCATION}),
    @Permission(alias="notices",strings={Manifest.permission.POST_NOTIFICATIONS})
})
public class ShiftLocation extends Plugin {
    @PluginMethod public void start(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED) {
            requestPermissionForAlias("notices",call,"notifications");
        } else notifications(call);
    }
    @PermissionCallback private void notifications(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notices") != PermissionState.GRANTED) {
            call.reject("Allow the ongoing sharing notification");
        } else if (getPermissionState("gps") != PermissionState.GRANTED) {
            requestPermissionForAlias("gps",call,"begin");
        } else begin(call);
    }
    @PermissionCallback private void begin(PluginCall call) {
        String url = call.getString("url","");
        String token = call.getString("token","");
        long end = call.getLong("end",0L);
        if (getPermissionState("gps") != PermissionState.GRANTED || !url.startsWith("https://") ||
            !token.matches("[a-f0-9]{64}") || end <= System.currentTimeMillis() || ShiftService.active) {
            call.reject("Cannot start location"); return;
        }
        try {
            Intent intent = new Intent(getContext(),ShiftService.class)
                .putExtra("url",url).putExtra("token",token).putExtra("end",end);
            ContextCompat.startForegroundService(getContext(),intent);
            call.resolve();
        } catch (RuntimeException ex) { call.reject("Open the app and allow location"); }
    }
    @PluginMethod public void stop(PluginCall call) {
        getContext().stopService(new Intent(getContext(),ShiftService.class));
        call.resolve();
    }
    @PluginMethod public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("active",ShiftService.active);
        result.put("message",ShiftService.message);
        call.resolve(result);
    }
}
