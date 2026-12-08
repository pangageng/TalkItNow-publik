package id.talkitnow.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.annotation.NonNull;

import com.google.android.gms.nearby.Nearby;
import com.google.android.gms.nearby.connection.AdvertisingOptions;
import com.google.android.gms.nearby.connection.BandwidthInfo;
import com.google.android.gms.nearby.connection.ConnectionInfo;
import com.google.android.gms.nearby.connection.ConnectionLifecycleCallback;
import com.google.android.gms.nearby.connection.ConnectionResolution;
import com.google.android.gms.nearby.connection.ConnectionsClient;
import com.google.android.gms.nearby.connection.DiscoveredEndpointInfo;
import com.google.android.gms.nearby.connection.DiscoveryOptions;
import com.google.android.gms.nearby.connection.EndpointDiscoveryCallback;
import com.google.android.gms.nearby.connection.Payload;
import com.google.android.gms.nearby.connection.PayloadCallback;
import com.google.android.gms.nearby.connection.PayloadTransferUpdate;
import com.google.android.gms.nearby.connection.Strategy;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;

/**
 * Jaringan rombongan tanpa internet (Bluetooth + Wi-Fi) memakai Google Nearby Connections.
 * Setiap ponsel mengiklankan diri dan mencari sekaligus; pesan disebar ke semua ponsel tersambung
 * dan diteruskan (mesh). Isi pesan sudah disandikan oleh halaman (kunci rombongan dari kode QR),
 * jadi bagian ini hanya meneruskan baris "id|gid|isi" tanpa bisa membacanya.
 */
public class Mesh {
    static final String SVC = "id.talkitnow.mesh";
    static final int HIST = 400, MAXB = 30000;

    /** v77: satu jaringan untuk seluruh aplikasi — tetap hidup di layanan latar walau halaman ditutup */
    static volatile Mesh inst;
    volatile Activity act;
    volatile WebView web;
    final android.content.Context app;
    final ConnectionsClient cc;
    final Handler ui = new Handler(Looper.getMainLooper());
    final Set<String> peers = ConcurrentHashMap.newKeySet();
    final Set<String> pending = ConcurrentHashMap.newKeySet();
    final Map<String, String> hist = new LinkedHashMap<String, String>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, String> e) { return size() > HIST; }
    };
    String gid = "", pid = "", name = "";
    /** semua grup saya (6 huruf awal tiap kode grup) + mode terbuka (tab Sekitar / minta bantuan) */
    final Set<String> mine = ConcurrentHashMap.newKeySet();
    boolean open = false;
    final Map<String, String> peerName = new ConcurrentHashMap<>();
    boolean on = false, lowPow = false;
    final Map<String, Integer> quality = new ConcurrentHashMap<>();

    Mesh(Activity a, WebView w) { act = a; web = w; app = a.getApplicationContext(); cc = Nearby.getConnectionsClient(app); }
    /** halaman (dibuka lagi) memakai jaringan yang sama bila masih hidup di latar */
    static synchronized Mesh attach(Activity a, WebView w) {
        Mesh m = inst;
        if (m == null) { m = new Mesh(a, w); inst = m; return m; }
        m.act = a; m.web = w; if (m.on) m.ui.post(m::peersChanged);
        return m;
    }
    /** halaman ditutup: tetap berjalan bila layanan latar menyala & diizinkan, selain itu berhenti */
    void detach(Activity a) {
        if (act != a) return;
        act = null; web = null;
        if (!(on && Siaga.inst != null && Siaga.cfg(app).optBoolean("meshBg", true))) { halt(); inst = null; }
    }
    /** dipakai layanan latar untuk mengirim baris (gerbang / estafet) */
    void sendLine(String line) { ui.post(() -> send(line)); }

    String me() {
        StringBuilder t = new StringBuilder();
        for (String g : mine) { if (t.length() + 7 > 100) break; if (t.length() > 0) t.append(','); t.append(g); }
        return pid + "|" + t + "|" + (open ? "o" : "");
    }
    static String tag(String g) { return g.length() > 6 ? g.substring(0, 6) : g; }
    static Set<String> tagsOf(String n) {
        Set<String> s = new java.util.HashSet<>();
        String[] f = n == null ? new String[0] : n.split("\\|", -1);
        if (f.length >= 2) for (String x : f[1].split(",")) if (!x.isEmpty()) s.add(x);
        return s;
    }
    static boolean openOf(String n) { return n != null && n.endsWith("|o"); }

    // ---------------- dipanggil dari halaman ----------------
    @JavascriptInterface public boolean available() { return true; }

    @JavascriptInterface public void start(String g, String p, String n) { start(g, p, n, false); }

    /** low = hemat baterai: hanya Bluetooth hemat daya, jangkauan lebih pendek. */
    @JavascriptInterface public void start(String g, String p, String n, boolean low) {
        ui.post(() -> {
            lowPow = low;
            if (on) halt();
            // g = "gid1,gid2;1"  (1 = terbuka untuk sekitar)
            String[] gs = g.split(";", 2);
            mine.clear();
            for (String x : gs[0].split(",")) if (!x.isEmpty()) mine.add(tag(x));
            open = gs.length > 1 && gs[1].equals("1");
            gid = gs[0]; pid = p; name = n;
            if (mine.isEmpty() && !open) return;
            List<String> need = new ArrayList<>();
            for (String x : perms()) if (app.checkSelfPermission(x) != PackageManager.PERMISSION_GRANTED) need.add(x);
            Activity a = act;
            if (need.isEmpty()) begin();
            else if (a != null) a.requestPermissions(need.toArray(new String[0]), MainActivity.RQ_MESH);
        });
    }

    @JavascriptInterface public void stop() { ui.post(this::halt); }

    @JavascriptInterface public void send(String line) {
        remember(line);
        String[] f = line.split("\\|", 3);
        sendTo(f.length < 3 ? new ArrayList<>(peers) : routes(f[1], line.length(), ""), line);
    }

    @JavascriptInterface public int peers() { return peers.size(); }

    @JavascriptInterface public void notify(String title, String text) { notify(title, text, false); }

    /** v98: kabar tumpangan (order baru, tawaran, order diterima) — saluran sendiri yang penting: bersuara & bergetar */
    @JavascriptInterface public void notifyRide(String title, String text) { Siaga.postRide(app, title, text); }

    @JavascriptInterface public void notify(String title, String text, boolean alert) {
        NotificationManager nm = (NotificationManager) app.getSystemService(Activity.NOTIFICATION_SERVICE);
        String ch = alert ? "alert" : "chat";
        Notification.Builder b;
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(ch, alert ? "Peringatan rombongan" : "Obrolan rombongan",
                    alert ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
            if (alert) c.setVibrationPattern(new long[]{0, 500, 200, 500, 200, 900});
            nm.createNotificationChannel(c);
            b = new Notification.Builder(app, ch);
        } else b = new Notification.Builder(app);
        Intent open = new Intent(app, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(app, 0, open, PendingIntent.FLAG_IMMUTABLE);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text)
                .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26 && alert) b.setPriority(Notification.PRIORITY_MAX).setVibrate(new long[]{0, 500, 200, 500, 200, 900});
        try { nm.notify((int) (System.currentTimeMillis() % 100000), b.build()); } catch (SecurityException e) { }
    }

    // ---------------- izin ----------------
    String[] perms() {
        List<String> p = new ArrayList<>();
        p.add(Manifest.permission.ACCESS_FINE_LOCATION);
        if (Build.VERSION.SDK_INT >= 31) {
            p.add(Manifest.permission.BLUETOOTH_SCAN);
            p.add(Manifest.permission.BLUETOOTH_ADVERTISE);
            p.add(Manifest.permission.BLUETOOTH_CONNECT);
        }
        if (Build.VERSION.SDK_INT >= 33) {
            p.add(Manifest.permission.NEARBY_WIFI_DEVICES);
            p.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        return p.toArray(new String[0]);
    }

    void afterPermissions() {
        for (String x : perms()) {
            if (x.equals(Manifest.permission.POST_NOTIFICATIONS)) continue;
            if (app.checkSelfPermission(x) != PackageManager.PERMISSION_GRANTED) { js("meshErr", ""); return; }
        }
        begin();
    }

    // ---------------- jaringan ----------------
    void begin() {
        on = true;
        cc.startAdvertising(me(), SVC, life, new AdvertisingOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(lowPow).build())
                .addOnFailureListener(e -> js("meshErr", e.getMessage()));
        cc.startDiscovery(SVC, disc, new DiscoveryOptions.Builder().setStrategy(Strategy.P2P_CLUSTER).setLowPower(lowPow).build())
                .addOnFailureListener(e -> js("meshErr", e.getMessage()));
        peersChanged();
    }

    void halt() {
        on = false;
        try { cc.stopAdvertising(); cc.stopDiscovery(); cc.stopAllEndpoints(); } catch (Exception e) { }
        peers.clear(); pending.clear(); quality.clear(); peerName.clear();
        peersChanged();
    }

    boolean sameGroup(String n) {
        if (n == null || n.startsWith(pid + "|")) return false;
        if (open && openOf(n)) return true;
        for (String t : tagsOf(n)) if (mine.contains(t)) return true;
        return false;
    }

    final EndpointDiscoveryCallback disc = new EndpointDiscoveryCallback() {
        @Override public void onEndpointFound(@NonNull String id, @NonNull DiscoveredEndpointInfo info) {
            String n = info.getEndpointName();
            if (!on || !sameGroup(n) || peers.contains(id) || pending.contains(id)) return;
            String other = n.substring(0, n.indexOf('|'));
            // yang id-nya lebih kecil meminta lebih dulu; yang lain menyusul bila belum tersambung
            long wait = pid.compareTo(other) < 0 ? 0 : 8000;
            ui.postDelayed(() -> {
                if (!on || peers.contains(id) || pending.contains(id)) return;
                pending.add(id);
                cc.requestConnection(me(), id, life).addOnFailureListener(e -> pending.remove(id));
            }, wait);
        }
        @Override public void onEndpointLost(@NonNull String id) { }
    };

    final ConnectionLifecycleCallback life = new ConnectionLifecycleCallback() {
        @Override public void onConnectionInitiated(@NonNull String id, @NonNull ConnectionInfo info) {
            if (on && sameGroup(info.getEndpointName())) { peerName.put(id, info.getEndpointName()); cc.acceptConnection(id, pay); }
            else cc.rejectConnection(id);
        }
        @Override public void onConnectionResult(@NonNull String id, @NonNull ConnectionResolution r) {
            pending.remove(id);
            if (r.getStatus().isSuccess()) { peers.add(id); sendHistory(id); }
            peersChanged();
        }
        @Override public void onDisconnected(@NonNull String id) { peers.remove(id); quality.remove(id); peerName.remove(id); peersChanged(); }
        @Override public void onBandwidthChanged(@NonNull String id, @NonNull BandwidthInfo b) { quality.put(id, b.getQuality()); peersChanged(); }
    };

    final PayloadCallback pay = new PayloadCallback() {
        @Override public void onPayloadReceived(@NonNull String from, @NonNull Payload p) {
            if (p.getType() != Payload.Type.BYTES || p.asBytes() == null) return;
            for (String line : new String(p.asBytes(), StandardCharsets.UTF_8).split("\n")) handle(line, from);
        }
        @Override public void onPayloadTransferUpdate(@NonNull String s, @NonNull PayloadTransferUpdate u) { }
    };

    void handle(String line, String from) {
        String[] f = line.split("\\|", 3);
        if (f.length < 3) return;
        boolean pub = f[1].equals("pub"), my = mine.contains(tag(f[1]));
        // baris grup lain hanya diteruskan (estafet) bila kedua HP terbuka & barisnya kecil
        if (!pub && !my && !(open && line.length() < 4000)) return;
        synchronized (hist) { if (hist.containsKey(f[0])) return; }
        remember(line);
        if (pub || my) js("meshIn", line);
        sendTo(routes(f[1], line.length(), from), line);
    }

    /** ke siapa baris ini diteruskan */
    List<String> routes(String g, int len, String from) {
        List<String> to = new ArrayList<>();
        boolean pub = g.equals("pub");
        for (String id : peers) {
            if (id.equals(from)) continue;
            String n = peerName.get(id);
            if (n == null || pub || tagsOf(n).contains(tag(g)) || (openOf(n) && len < 4000)) to.add(id);
        }
        return to;
    }

    void remember(String line) {
        int i = line.indexOf('|');
        if (i > 0) synchronized (hist) { hist.put(line.substring(0, i), line); }
    }

    /** Ponsel yang baru tersambung menerima pesan-pesan terakhir, supaya yang tertinggal ikut terbarui. */
    void sendHistory(String id) {
        List<String> all;
        synchronized (hist) { all = new ArrayList<>(hist.values()); }
        StringBuilder sb = new StringBuilder();
        String pn = peerName.get(id);
        for (String l : all) {
            String[] f = l.split("\\|", 3);
            if (f.length < 3 || !(f[1].equals("pub") || pn == null || tagsOf(pn).contains(tag(f[1])))) continue;
            if (sb.length() + l.length() + 1 > MAXB && sb.length() > 0) { sendTo(java.util.Collections.singletonList(id), sb.toString()); sb.setLength(0); }
            if (sb.length() > 0) sb.append('\n');
            sb.append(l);
        }
        if (sb.length() > 0) sendTo(java.util.Collections.singletonList(id), sb.toString());
    }

    void sendTo(List<String> ids, String data) {
        if (ids.isEmpty()) return;
        byte[] b = data.getBytes(StandardCharsets.UTF_8);
        if (b.length > 32000) return;
        cc.sendPayload(ids, Payload.fromBytes(b));
    }

    void peersChanged() {
        boolean wifi = false;
        for (String id : peers) { Integer q = quality.get(id); if (q != null && q >= BandwidthInfo.Quality.MEDIUM) wifi = true; }
        js("meshPeers", peers.size() + "|" + (peers.isEmpty() ? "" : wifi ? "wifi" : "bt"));
    }

    void js(String fn, String arg) {
        WebView w = web;
        if (w == null) {   // v77: halaman tertutup → layanan latar yang menangani (estafet, gerbang, pesan untuk HP ini)
            if ("meshIn".equals(fn) && arg != null) { Siaga s = Siaga.inst; if (s != null) s.meshLine(arg); }
            return;
        }
        ui.post(() -> { try { w.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(arg == null ? "" : arg) + ")", null); } catch (Exception e) { } });
    }
}
