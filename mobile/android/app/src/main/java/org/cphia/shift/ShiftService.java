package org.cphia.shift;

import android.app.*;
import android.content.Intent;
import android.location.*;
import android.os.*;
import androidx.core.app.NotificationCompat;
import org.json.JSONObject;
import javax.net.ssl.HttpsURLConnection;
import java.io.*;
import java.net.URL;
import java.util.concurrent.*;

public class ShiftService extends Service implements LocationListener {
    static volatile boolean active;
    static volatile String message = "Sharing is off";
    private static final String CHANNEL = "shift-location";
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private LocationManager gps;
    private String token, url;
    private long end, expires, due;
    private volatile boolean stopped;
    private boolean uploading;
    private final Runnable expiry = new Runnable() {
        public void run() {
            if (System.currentTimeMillis() >= expires) finish("Shift or connection expired");
            else main.postDelayed(this,1000);
        }
    };

    @Override public IBinder onBind(Intent intent) { return null; }
    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        if (intent == null || "stop".equals(intent.getAction())) {
            finish("Sharing is off"); return START_NOT_STICKY;
        }
        if (active) return START_NOT_STICKY;
        end = intent.getLongExtra("end",0);
        token = intent.getStringExtra("token");
        url = intent.getStringExtra("url");
        expires = Math.min(end,System.currentTimeMillis()+300000);
        if (Build.VERSION.SDK_INT >= 26) getSystemService(NotificationManager.class)
            .createNotificationChannel(new NotificationChannel(CHANNEL,"Shift location",NotificationManager.IMPORTANCE_LOW));
        PendingIntent stop = PendingIntent.getService(this,1,new Intent(this,ShiftService.class).setAction("stop"),
            PendingIntent.FLAG_IMMUTABLE);
        PendingIntent open = PendingIntent.getActivity(this,0,new Intent(this,MainActivity.class),PendingIntent.FLAG_IMMUTABLE);
        Notification notification = new NotificationCompat.Builder(this,CHANNEL)
            .setSmallIcon(android.R.drawable.ic_menu_mylocation).setOngoing(true)
            .setContentTitle("CPHIA Shift · Location enabled").setContentIntent(open)
            .setContentText("Your assigned leads can see your last position.")
            .addAction(android.R.drawable.ic_media_pause,"Stop sharing",stop).build();
        try {
            startForeground(41,notification);
            active = true;
            message = "Waiting for GPS…";
            gps = getSystemService(LocationManager.class);
            boolean listening = false;
            for (String provider : new String[]{LocationManager.GPS_PROVIDER,LocationManager.NETWORK_PROVIDER}) {
                if (!gps.isProviderEnabled(provider)) continue;
                gps.requestLocationUpdates(provider,10000L,0,this,Looper.getMainLooper());
                listening = true;
            }
            if (!listening) finish("Enable device location and pair again");
            else main.post(expiry);
        } catch (RuntimeException ex) { finish("Location permission unavailable"); }
        return START_NOT_STICKY;
    }

    @Override public void onLocationChanged(Location loc) {
        long now = System.currentTimeMillis();
        if (stopped || uploading || now < due || now >= expires ||
            loc.getAccuracy() <= 0 || Math.abs(now-loc.getTime()) > 30000) return;
        uploading = true;
        due = now+15000;
        io.execute(() -> {
            if (stopped) return;
            int interval = post(loc);
            main.post(() -> {
                if (stopped) return;
                uploading = false;
                if (interval < 0) { finish("Sharing ended · check your shift and pair again"); return; }
                if (interval == 0) { message = "Connection interrupted · retrying"; return; }
                long stamp = System.currentTimeMillis();
                due = stamp + interval*1000L;
                expires = Math.min(end,stamp+Math.max(300000L,interval*3000L));
                message = "Sharing · last sync " + java.text.DateFormat.getTimeInstance().format(new java.util.Date());
            });
        });
    }
    private int post(Location loc) {
        HttpsURLConnection conn = null;
        try {
            JSONObject body = new JSONObject().put("action",loc == null ? "stop" : "share");
            if (loc != null) body.put("consent",true).put("fix",new JSONObject()
                .put("lat",loc.getLatitude()).put("lng",loc.getLongitude())
                .put("accuracy",loc.getAccuracy()).put("captured",loc.getTime()));
            conn = (HttpsURLConnection)new URL(url).openConnection();
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("POST");
            conn.setRequestProperty("Content-Type","application/json");
            conn.setRequestProperty("Authorization","Bearer "+token);
            conn.setDoOutput(true);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(body.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            if (code >= 400 && code < 500 && code != 429) return -1;
            if (code != 200 || loc == null) return 0;
            try (BufferedReader in = new BufferedReader(new InputStreamReader(conn.getInputStream()))) {
                return new JSONObject(in.readLine()).getInt("interval");
            }
        } catch (Exception ex) { return 0; }
        finally { if (conn != null) conn.disconnect(); }
    }
    private void finish(String reason) {
        stopped = true;
        message = reason;
        stopSelf();
    }
    @Override public void onDestroy() {
        if (!stopped) message = "Sharing is off";
        stopped = true;
        active = false;
        main.removeCallbacksAndMessages(null);
        if (gps != null) gps.removeUpdates(this);
        if (token != null) io.execute(() -> post(null));
        io.shutdown();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public void onStatusChanged(String provider,int status,Bundle extras) {}
    @Override public void onProviderEnabled(String provider) {}
    @Override public void onProviderDisabled(String provider) {
        if (gps != null && !gps.isProviderEnabled(LocationManager.GPS_PROVIDER) &&
            !gps.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) finish("Location turned off");
    }
}
