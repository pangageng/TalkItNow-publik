package id.talkitnow.app;

import android.content.Context;
import android.content.Intent;
import android.os.Build;

import com.google.firebase.FirebaseApp;
import com.google.firebase.FirebaseOptions;
import com.google.firebase.messaging.FirebaseMessaging;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import org.json.JSONObject;

/**
 * v71 — Layanan dorong Google (FCM), cara yang sama dengan WhatsApp.
 * Server hanya mengirim tanda "ada pesan baru" (tanpa isi, tanpa pengirim). HP dibangunkan, layanan latar
 * tersambung lagi lalu mengambil pesan yang masih terkunci dari perantara. Isi pesan tidak pernah lewat Google.
 * Pengaturan proyek Firebase diambil dari server (/fcm/cfg); selama pemilik belum memasangnya, bagian ini diam.
 */
public class Dorong extends FirebaseMessagingService {
    @Override public void onMessageReceived(RemoteMessage m) {
        Siaga.sp(this).edit().putLong("fcmGot", System.currentTimeMillis()).apply();
        if ("1".equals(m.getData().get("u"))) { uji(this); return; }   // v72: uji layanan dorong dari Pengaturan
        bangunkan(this);
    }
    /** v72: tanda bahwa uji layanan dorong sampai ke HP (walau aplikasi ditutup) */
    static void uji(Context c) {
        try {
            android.app.NotificationManager nm = (android.app.NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new android.app.NotificationChannel("chat", "Obrolan rombongan", android.app.NotificationManager.IMPORTANCE_DEFAULT));
            String t = Siaga.sp(c).getString("fcmUjiT", "📶 Uji layanan dorong berhasil");
            String d = Siaga.sp(c).getString("fcmUjiD", "HP ini bisa dibangunkan saat ada pesan baru, walau aplikasi ditutup.");
            androidx.core.app.NotificationCompat.Builder b = new androidx.core.app.NotificationCompat.Builder(c, "chat")
                .setSmallIcon(R.drawable.ic_stat).setContentTitle(t).setContentText(d).setAutoCancel(true)
                .setStyle(new androidx.core.app.NotificationCompat.BigTextStyle().bigText(d));
            nm.notify(7272, b.build());
        } catch (Exception e) { }
    }
    @Override public void onNewToken(String t) { simpan(this, t); }

    static void bangunkan(Context c) {
        if (!Siaga.cfg(c).optBoolean("on", false)) return;
        if (Siaga.inst != null) { Siaga.bangun(); return; }
        try {   // pesan FCM prioritas tinggi memberi izin sementara menyalakan layanan latar
            Intent i = new Intent(c, Siaga.class);
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { }
    }
    static void simpan(Context c, String t) {
        if (t == null || t.isEmpty()) return;
        Siaga.sp(c).edit().putString("fcmTok", t).apply();
        Siaga.fcmUbah();
    }
    /** pasang Firebase dari pengaturan server (apiKey, appId, projectId, senderId) lalu ambil token */
    static boolean init(Context c, String json) {
        try {
            JSONObject o = new JSONObject(json == null || json.isEmpty() ? "{}" : json);
            if (o.optString("projectId").isEmpty() || o.optString("appId").isEmpty() || o.optString("apiKey").isEmpty()) return false;
            Siaga.sp(c).edit().putString("fcmCfg", o.toString()).apply();
            if (FirebaseApp.getApps(c).isEmpty()) {
                FirebaseApp.initializeApp(c, new FirebaseOptions.Builder()
                    .setApiKey(o.optString("apiKey")).setApplicationId(o.optString("appId"))
                    .setProjectId(o.optString("projectId")).setGcmSenderId(o.optString("senderId")).build());
            }
            FirebaseMessaging.getInstance().getToken().addOnSuccessListener(t -> simpan(c, t));
            return true;
        } catch (Throwable e) { return false; }
    }
}
