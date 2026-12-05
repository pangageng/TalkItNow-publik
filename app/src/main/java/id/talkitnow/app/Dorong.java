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
    @Override public void onMessageReceived(RemoteMessage m) { bangunkan(this); }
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
