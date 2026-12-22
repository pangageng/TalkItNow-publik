package id.talkitnow.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Base64;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;

/**
 * Siaga rombongan di latar belakang (seperti WhatsApp): layanan latar depan yang tetap tersambung ke perantara internet
 * walau aplikasi ditutup. Pesan grup dibuka dengan kunci grup di HP ini saja, lalu ditampilkan sebagai pemberitahuan;
 * panggilan masuk membuat HP berdering dan membuka layar jawab.
 */
public class Siaga extends Service {
    static final String CH = "siaga";
    static volatile boolean netAlive = false;
    static Siaga inst;
    static final List<Integer> posted = new ArrayList<>();
    static final Pattern PART = Pattern.compile("^(\\w+)~(\\d+)~(\\d+)$");

    Handler h;
    OkHttpClient http;
    /** satu sambungan per ruang: grup aktif, grup lain, dan kotak masuk pribadi */
    final Map<String, WebSocket> socks = new HashMap<>();
    final Map<String, JSONObject> rooms = new HashMap<>();
    boolean stopping;
    final Map<String, Boolean> seen = new LinkedHashMap<String, Boolean>() {
        @Override protected boolean removeEldestEntry(Map.Entry<String, Boolean> e) { return size() > 500; }
    };
    final Map<String, String[]> parts = new HashMap<>();
    Ringtone ring;
    String ringCid = "";
    android.speech.tts.TextToSpeech tts; boolean ttsOk = false;
    String ringName = "";
    final Runnable ringTimeout = () -> { if (!ringCid.isEmpty()) { String n = ringName; boolean b = ringCid.equals("bunyi"); stopRinging(); if (!b) missed(n); } };

    static SharedPreferences sp(Context c) { return c.getSharedPreferences("siaga", MODE_PRIVATE); }

    /** Dipanggil halaman: simpan pengaturan (ruang, kunci grup, nama) lalu sambungkan ulang bila berubah. */
    static void configure(Context c, String json) {
        sp(c).edit().putString("cfg", json).apply();
        Siaga s = inst;
        if (s != null) s.h.post(s::connect);
    }

    static JSONObject cfg(Context c) {
        try { return new JSONObject(sp(c).getString("cfg", "{}")); } catch (Exception e) { return new JSONObject(); }
    }

    /** Aplikasi kembali tampil: hentikan dering dari layanan dan bersihkan pemberitahuan obrolan. */
    static void uiVisible(Context c) {
        Siaga s = inst;
        if (s != null) s.h.post(s::stopRinging);
        NotificationManager nm = (NotificationManager) c.getSystemService(NOTIFICATION_SERVICE);
        synchronized (posted) { for (int id : posted) nm.cancel("tin", id); posted.clear(); }
        convs.clear();
    }

    @Override public void onCreate() {
        super.onCreate();
        inst = this;
        h = new Handler(Looper.getMainLooper());
        http = new OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).retryOnConnectionFailure(true).build();
        try { Dorong.init(this, sp(this).getString("fcmCfg", "")); } catch (Throwable x) { }   // v71: token dorong tetap segar walau halaman tak dibuka
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CH, "Siaga rombongan", NotificationManager.IMPORTANCE_MIN));
        PendingIntent pi = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle("TalkItNow")
         .setContentText("Siaga: pesan dan telepon rombongan tetap masuk.")
         .setOngoing(true).setContentIntent(pi);
        Notification n = b.build();
        // jenis layanan: pesan jarak jauh/sambungan + (bila izinnya ada) lokasi, kamera, mikrofon untuk pantauan darurat
        if (Build.VERSION.SDK_INT >= 29) {
            int base;
            if (Build.VERSION.SDK_INT >= 34) base = ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING;
            else {
                boolean bt = Build.VERSION.SDK_INT < 31 || ok(android.Manifest.permission.BLUETOOTH_CONNECT);
                base = bt ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC;
            }
            int full = base;
            if (Build.VERSION.SDK_INT >= 31 && ok(android.Manifest.permission.BLUETOOTH_CONNECT)) full |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE;
            if (ok(android.Manifest.permission.ACCESS_FINE_LOCATION)) full |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
            if (Build.VERSION.SDK_INT >= 30 && ok(android.Manifest.permission.CAMERA)) full |= ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA;
            if (Build.VERSION.SDK_INT >= 30 && ok(android.Manifest.permission.RECORD_AUDIO)) full |= ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE;
            try { startForeground(7, n, full); }
            catch (Exception e) { try { startForeground(7, n, base); } catch (Exception e2) { stopSelf(); return START_NOT_STICKY; } }
        } else {
            try { startForeground(7, n); } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }
        }
        h.post(this::connect);
        return START_STICKY;
    }

    boolean ok(String p) { return checkSelfPermission(p) == android.content.pm.PackageManager.PERMISSION_GRANTED; }

    // ---------------- sambungan ke perantara ----------------
    void connect() {
        JSONObject c = cfg(this);
        String site = c.optString("site");
        Map<String, JSONObject> want = new HashMap<>();
        if (c.optBoolean("on", false) && !site.isEmpty()) {
            try {
                if (!c.optString("room").isEmpty() && !c.optString("k").isEmpty())
                    want.put(c.optString("room"), new JSONObject().put("room", c.optString("room")).put("k", c.optString("k")).put("gid", c.optString("gid")).put("grp", c.optString("grp", "TalkItNow")).put("mute", c.optBoolean("mute", false) ? 1 : 0));
                org.json.JSONArray ra = c.optJSONArray("rooms");
                if (ra != null) for (int i = 0; i < ra.length() && i < 30; i++) { JSONObject r = ra.optJSONObject(i); if (r != null && !r.optString("room").isEmpty() && !r.optString("k").isEmpty()) want.put(r.optString("room"), r); }
                if (!c.optString("inbox").isEmpty()) want.put(c.optString("inbox"), new JSONObject().put("room", c.optString("inbox")).put("inbox", 1));
                org.json.JSONArray ca = c.optJSONArray("cells");   // v98: petak sekitar untuk order baru
                if (ca != null) for (int i = 0; i < ca.length() && i < 9; i++) { String r = ca.optString(i); if (!r.isEmpty() && !want.containsKey(r)) want.put(r, new JSONObject().put("room", r).put("cell", 1)); }
            } catch (Exception e) { }
        }
        for (String r : new ArrayList<>(socks.keySet())) if (!want.containsKey(r)) closeWs(r);
        rooms.clear(); rooms.putAll(want);
        if (want.isEmpty()) return;
        h.postDelayed(this::fcmDaftar, 1500);
        if (sp(this).getLong("last", 0) == 0) sp(this).edit().putLong("last", System.currentTimeMillis()).apply();
        for (String r : want.keySet()) {
            if (socks.containsKey(r)) continue;
            final String room = r;
            Request q = new Request.Builder().url(site.replaceFirst("^http", "ws") + "/relay?r=" + room).build();
            WebSocket w = http.newWebSocket(q, new WebSocketListener() {
                @Override public void onOpen(WebSocket w, Response resp) { netAlive = true; }
                @Override public void onMessage(WebSocket w, String text) {
                    JSONObject e = rooms.get(room); if (e == null) return;
                    for (String l : text.split("\n")) if (!l.isEmpty()) try { if (e.optInt("inbox") == 1) inboxLine(l); else if (e.optInt("cell") == 1) cellLine(l); else line(l, e); } catch (Exception x) { }
                }
                @Override public void onClosed(WebSocket w, int code, String why) { lost(room, w); }
                @Override public void onFailure(WebSocket w, Throwable t, Response resp) { lost(room, w); }
            });
            socks.put(room, w);
        }
    }

    void lost(String room, WebSocket w) {
        h.post(() -> {
            if (socks.get(room) != w) return;
            socks.remove(room); netAlive = !socks.isEmpty();
            if (!stopping) h.postDelayed(this::connect, 10000);
        });
    }

    void closeWs(String room) {
        WebSocket w = socks.remove(room);
        if (w != null) try { w.close(1000, null); } catch (Exception e) { }
        netAlive = !socks.isEmpty();
    }

    void closeAll() { for (String r : new ArrayList<>(socks.keySet())) closeWs(r); netAlive = false; }

    // ---------------- v77: Bluetooth/Wi-Fi di latar — estafet, gerbang internet, pesan untuk HP ini ----------------
    /** baris dari HP sekitar saat halaman aplikasi tertutup (dipanggil Mesh) */
    void meshLine(String l) {
        h.post(() -> { try { meshLine0(l); } catch (Exception x) { } });
    }
    void meshLine0(String l) throws Exception {
        String[] p = l.split("\\|", 3); if (p.length < 3) return;
        JSONObject c = cfg(this); boolean gate = c.optBoolean("gw", true) && netAlive;
        if (!p[1].equals("pub")) {   // baris grup saya: beri tahu seperti dari perantara; bila ada internet teruskan ke perantara
            for (Map.Entry<String, JSONObject> en : rooms.entrySet()) {
                JSONObject e = en.getValue();
                if (e.optInt("inbox") == 1 || !p[1].equals(e.optString("gid"))) continue;
                WebSocket w = socks.get(en.getKey()); if (w != null) try { w.send(l); } catch (Exception x) { }
                line(l, e); return;
            }
            return;
        }
        int dot = p[2].indexOf('.'); if (dot < 0) return;
        String type = p[2].substring(0, dot), b = p[2].substring(dot + 1);
        if (!type.equals("pm") && !type.equals("gw") && !type.equals("gws") && !type.equals("gwl")) return;
        if (gwSeen.containsKey(type + p[0])) return; gwSeen.put(type + p[0], true);
        JSONObject x = new JSONObject(new String(ub(b), StandardCharsets.UTF_8));
        long age = System.currentTimeMillis() - x.optLong("ts");
        if (age > (type.equals("pm") ? 86400000L : 600000L)) return;
        if (type.equals("pm")) {
            if (c.optString("me").equals(x.optString("to"))) { inboxLine("pm|" + p[0] + "|" + b); return; }
            if (gate && !x.optString("to").isEmpty() && gwBudget(b.length())) gwUp(roomOf("user|" + x.optString("to")), "pm|" + p[0] + "|" + b);
            return;
        }
        if (type.equals("gwl")) { if (!netAlive && !x.optString("l").isEmpty()) meshLine0(x.optString("l")); return; }
        if (type.equals("gw")) {
            String r = x.optString("r"), ln = x.optString("l");
            if (gate && r.matches("[A-Za-z0-9_-]{16,64}") && !rooms.containsKey(r) && !ln.isEmpty() && gwBudget(ln.length())) gwUp(r, ln);
            return;
        }
        if (type.equals("gws") && gate && !x.optString("p").equals(c.optString("me"))) {
            org.json.JSONArray ra = x.optJSONArray("r"); if (ra == null) return;
            for (int i = 0; i < ra.length() && i < 8; i++) { String r = ra.optString(i); if (r.matches("[A-Za-z0-9_-]{16,64}")) gwListen(r, r.equals(x.optString("ib"))); }
        }
    }
    final Map<String, Boolean> gwSeen = new java.util.LinkedHashMap<String, Boolean>() { @Override protected boolean removeEldestEntry(Map.Entry<String, Boolean> e) { return size() > 2000; } };
    final Map<String, WebSocket> gwSocks = new java.util.concurrent.ConcurrentHashMap<>();
    final Map<String, Long> gwTs = new java.util.concurrent.ConcurrentHashMap<>();
    static String roomOf(String s) { try { return b64u(java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8))).substring(0, 32); } catch (Exception e) { return ""; } }
    /** batas gerbang per hari mengikuti pilihan pengguna (5/20/100/500 MB, 0 = tanpa batas) + pilihan hanya Wi-Fi — sama dengan halaman */
    boolean gwBudget(int n) {
        JSONObject c = cfg(this);
        if (c.optBoolean("gwWifi", false)) { try { android.net.ConnectivityManager cm = (android.net.ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE); if (cm == null || cm.isActiveNetworkMetered()) return false; } catch (Exception x) { return false; } }
        long lim = c.has("gwMb") ? c.optLong("gwMb", 5) * 1_000_000L : 5_000_000L;
        String d = new java.text.SimpleDateFormat("yyyyMMdd", java.util.Locale.US).format(new java.util.Date());
        SharedPreferences s = sp(this); long b = d.equals(s.getString("gwD", "")) ? s.getLong("gwB", 0) : 0;
        if (lim > 0 && b + n > lim) return false;
        s.edit().putString("gwD", d).putLong("gwB", b + n).putLong("gwN", (d.equals(s.getString("gwD", "")) ? s.getLong("gwN", 0) : 0) + 1).apply();
        return true;
    }
    /** naik: kirim satu baris ke ruang perantara lalu tutup */
    void gwUp(String room, String line) {
        String site = cfg(this).optString("site"); if (site.isEmpty() || room.isEmpty()) return;
        try {
            http.newWebSocket(new Request.Builder().url(site.replaceFirst("^http", "ws") + "/relay?r=" + room).build(), new WebSocketListener() {
                @Override public void onOpen(WebSocket w, Response r) { w.send(line); h.postDelayed(() -> { try { w.close(1000, null); } catch (Exception x) { } }, 8000); }
            });
        } catch (Exception x) { }
    }
    /** turun: dengarkan ruang HP tanpa internet selama 3 menit, teruskan pesan lewat Bluetooth/Wi-Fi */
    void gwListen(String room, boolean inbox) {
        gwTs.put(room, System.currentTimeMillis());
        if (gwSocks.containsKey(room) || gwSocks.size() >= 24) return;
        String site = cfg(this).optString("site"); if (site.isEmpty()) return;
        final int[] burst = {0};
        WebSocket w = http.newWebSocket(new Request.Builder().url(site.replaceFirst("^http", "ws") + "/relay?r=" + room).build(), new WebSocketListener() {
            @Override public void onMessage(WebSocket w, String text) {
                Mesh m = Mesh.inst; if (m == null || !m.on || !cfg(Siaga.this).optBoolean("gw", true)) return;
                for (String l : text.split("\n")) {
                    if (l.isEmpty()) continue;
                    if (inbox) { String[] q = l.split("\\|", 3); if (q.length == 3 && q[0].equals("pm") && gwBudget(l.length())) m.sendLine(q[1] + "|pub|pm." + q[2]); continue; }
                    if (l.length() > 4000 || ++burst[0] > 80 || !gwBudget(l.length())) continue;
                    try { String body = b64u(new JSONObject().put("l", l).put("ts", System.currentTimeMillis()).toString().getBytes(StandardCharsets.UTF_8));
                      m.sendLine(Long.toString(System.nanoTime(), 36) + "|pub|gwl." + body); } catch (Exception x) { }
                }
            }
            @Override public void onFailure(WebSocket w, Throwable t, Response r) { gwSocks.remove(room); }
            @Override public void onClosed(WebSocket w, int code, String why) { gwSocks.remove(room); }
        });
        gwSocks.put(room, w);
        h.postDelayed(new Runnable() { @Override public void run() {
            Long t = gwTs.get(room); if (t == null) return;
            if (System.currentTimeMillis() - t >= 180000) gwClose(room); else h.postDelayed(this, 30000);
        } }, 30000);
    }
    void gwClose(String room) { WebSocket w = gwSocks.remove(room); gwTs.remove(room); if (w != null) try { w.close(1000, null); } catch (Exception x) { } }

    /** kotak masuk pribadi: isinya terkunci khusus untuk HP ini; layanan hanya memberi tahu ada pesan pribadi */
    synchronized void inboxLine(String l) throws Exception {
        String[] p = l.split("\\|", 3);
        if (p.length < 3 || !p[0].equals("pm") || seen.containsKey(p[1])) return;
        seen.put(p[1], true);
        JSONObject env = new JSONObject(new String(ub(p[2]), StandardCharsets.UTF_8));
        JSONObject c = cfg(this);
        if (!c.optString("me").equals(env.optString("to")) || MainActivity.visible) return;
        long ts = env.optLong("ts"), last = sp(this).getLong("lastpm", 0);
        if (ts <= last || System.currentTimeMillis() - ts > 3 * 86400000L) return;
        sp(this).edit().putLong("lastpm", ts).apply();
        /* v92: sinyal latar (posisi perjalanan, tanda sampai, status) tidak pernah dijadikan pemberitahuan "pesan" */
        JSONObject in0 = null; try { in0 = new JSONObject(dmOpen(c.optJSONObject("dk"), env.optString("pk"), env.optString("iv"), env.optString("c"))); } catch (Exception x) { }
        int kind = pmKind(in0, env.optString("k"));
        if (kind == 0) return;
        if (kind == 2) { postInfo(c, env.optString("n", "TalkItNow"), in0, env.optString("k")); return; }
        notifyPm(c, env);
        if (pendTrust(c, env.optString("f"))) { pendDm(c, env.optString("f"), env.optString("n", "TalkItNow"), env.optString("pk"), env.optString("iv"), env.optString("c"), null); return; }
        speakDm(c, env.optString("n", "TalkItNow"), env.optString("pk"), env.optString("iv"), env.optString("c"));
    }

    /** buka isi pesan pribadi di HP ini (ECDH P-256 + AES-GCM, sama dengan halaman) lalu bacakan */
    void speakDm(JSONObject c, String name, String pk, String iv, String ct) {
        String head = lbl1(c, "spkDm", "{p}").replace("{p}", name);
        String body = "";
        try { JSONObject in = new JSONObject(dmOpen(c.optJSONObject("dk"), pk, iv, ct));
            if ("voice".equals(in.optString("t")) && in.optString("d").startsWith("data:audio") && spkAllowed(c)) { Item it = new Item(); it.say = ""; it.voice = in.optString("d"); it.ask = false; enqueue(it); return; }   /* v114: pola HT */
            body = innerText(c, in); } catch (Exception x) { }
        speakMsg(c, body.isEmpty() ? head : head + ". " + body, "");
    }
    String innerText(JSONObject c, JSONObject in) {
        JSONObject lbl = c.optJSONObject("lbl"); if (lbl == null) lbl = new JSONObject();
        switch (in.optString("t")) {
            case "msg": return in.optString("d");
            case "img": return lbl.optString("img", "");
            case "voice": return lbl.optString("voice", "");
            case "loc": return lbl.optString("loc", "");
            case "file": return lbl.optString("file", "");
            default: return "";
        }
    }
    static String dmOpen(JSONObject jwk, String pkB64, String ivB64, String cB64) throws Exception {
        if (jwk == null) throw new Exception("tanpa kunci");
        java.security.AlgorithmParameters ap = java.security.AlgorithmParameters.getInstance("EC");
        ap.init(new java.security.spec.ECGenParameterSpec("secp256r1"));
        java.security.spec.ECParameterSpec ps = ap.getParameterSpec(java.security.spec.ECParameterSpec.class);
        java.security.KeyFactory kf = java.security.KeyFactory.getInstance("EC");
        java.security.PrivateKey priv = kf.generatePrivate(new java.security.spec.ECPrivateKeySpec(new java.math.BigInteger(1, ub(jwk.getString("d"))), ps));
        byte[] raw = ub(pkB64);
        if (raw.length != 65 || raw[0] != 4) throw new Exception("kunci tidak sah");
        java.math.BigInteger x = new java.math.BigInteger(1, java.util.Arrays.copyOfRange(raw, 1, 33)), y = new java.math.BigInteger(1, java.util.Arrays.copyOfRange(raw, 33, 65));
        java.security.PublicKey pub = kf.generatePublic(new java.security.spec.ECPublicKeySpec(new java.security.spec.ECPoint(x, y), ps));
        javax.crypto.KeyAgreement ka = javax.crypto.KeyAgreement.getInstance("ECDH");
        ka.init(priv); ka.doPhase(pub, true);
        byte[] sec = ka.generateSecret();
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(sec, 0, 32, "AES"), new GCMParameterSpec(128, ub(ivB64)));
        return new String(ci.doFinal(ub(cB64)), StandardCharsets.UTF_8);
    }

    // ---------------- penerimaan ----------------
    synchronized void line(String l, JSONObject e) throws Exception {
        String[] p = l.split("\\|", 3);
        if (p.length < 3) return;
        JSONObject c = cfg(this);
        if (!p[1].equals(e.optString("gid"))) return;
        String id = p[0], body = p[2];
        Matcher m = PART.matcher(id);
        if (m.matches()) {
            String base = m.group(1);
            int k = Integer.parseInt(m.group(2)), n = Integer.parseInt(m.group(3));
            if (n > 80 || k >= n || seen.containsKey(base)) return;
            String[] arr = parts.get(base);
            if (arr == null || arr.length != n) { if (parts.size() > 12) parts.clear(); arr = new String[n]; parts.put(base, arr); }
            arr[k] = body;
            for (String s : arr) if (s == null) return;
            StringBuilder sb = new StringBuilder(); for (String s : arr) sb.append(s);
            body = sb.toString(); parts.remove(base); id = base;
        }
        if (seen.containsKey(id)) return;
        seen.put(id, true);
        JSONObject o = new JSONObject(dec(body, e.optString("k")));
        handle(c, e, o, id + "|" + p[1] + "|" + body);
    }

    void handle(JSONObject c, JSONObject e, JSONObject o, String raw) {
        String me = c.optString("me"), f = o.optString("f"), t = o.optString("t"), n = o.optString("n", "");
        if (f.isEmpty() || f.equals(me)) return;
        if (n.isEmpty()) n = "TalkItNow";
        long ts = o.optLong("ts");
        JSONObject lbl = c.optJSONObject("lbl"); if (lbl == null) lbl = new JSONObject();
        final String name = n;
        if (t.equals("mon")) {   // v65: pantauan darurat — dijawab di sini hanya bila halaman aplikasi tidak tampil
            if (!MainActivity.visible) { final JSONObject fc = c, fe = e, fo = o; final long fts = ts; h.post(() -> monIn(fc, fe, fo, fts)); }
            return;
        }
        if (t.equals("call")) {
            JSONObject d = o.optJSONObject("d");
            if (d == null || !me.equals(d.optString("to"))) return;
            String k = d.optString("k"), cid = d.optString("cid");
            if (k.equals("offer")) {
                if (MainActivity.alive || System.currentTimeMillis() - ts > 40000) return;
                sp(this).edit().putString("pend", raw).putLong("pendT", System.currentTimeMillis()).apply();
                sendCall(c, e, f, cid, "ringing");
                h.post(() -> startRinging(name, cid, lbl1(c, "call", "📞 {p}").replace("{p}", name)));
            } else if ((k.equals("end") || k.equals("decline")) && cid.equals(ringCid)) {
                h.post(() -> { stopRinging(); missed(name); });
            }
            return;
        }
        if (t.equals("gcall") || t.equals("gce")) {
            JSONObject d = o.optJSONObject("d"); if (d == null) return;
            String cid = d.optString("cid");
            if (t.equals("gce")) { if (cid.equals(ringCid)) h.post(() -> { String rn = ringName; stopRinging(); missed(rn); }); return; }
            Object to = d.opt("to");
            boolean mine = "all".equals(to) || (to instanceof org.json.JSONArray && to.toString().contains("\"" + me + "\""));
            if (!mine || MainActivity.alive || System.currentTimeMillis() - ts > 40000) return;
            sp(this).edit().putString("pend", raw).putLong("pendT", System.currentTimeMillis()).apply();
            final String title = "👥 " + d.optString("t", "TalkItNow");
            h.post(() -> startRinging(title, cid, lbl1(c, "call", "📞 {p}").replace("{p}", name)));
            return;
        }
        String mid = raw.split("\\|", 2)[0];
        if (!MainActivity.alive && o.optInt("auto") != 1 && (t.equals("msg") || t.equals("img") || t.equals("voice") || t.equals("loc") || t.equals("file"))) sendRcp(c, e, mid);
        if (MainActivity.visible || o.optInt("auto") == 1) return;
        String lk = "last_" + e.optString("gid");
        long last = sp(this).getLong(lk, sp(this).getLong("last", 0));
        if (ts <= last - 5000) return;          // riwayat lama yang diputar ulang perantara
        sp(this).edit().putLong(lk, Math.max(last, ts)).apply();
        String txt; boolean alert = false;
        switch (t) {
            case "msg": txt = o.optString("d"); break;
            case "img": txt = lbl.optString("img", "📷"); break;
            case "voice": txt = lbl.optString("voice", "🎙️"); break;
            case "loc": txt = lbl.optString("loc", "📍"); break;
            case "file": { JSONObject d = o.optJSONObject("d"); txt = (d != null && "video".equals(d.optString("kind")) ? lbl.optString("video", "🎬") : lbl.optString("file", "📎")) + (d != null ? " " + d.optString("name") : ""); break; }
            case "alert": txt = "📢 " + o.optString("d"); alert = true; break;
            case "gf": {   // v60: anggota keluar/masuk area (geofence) — hanya untuk ketua/admin grup ini
                JSONObject d = o.optJSONObject("d"); org.json.JSONArray bo = c.optJSONArray("bo"); boolean boss = false;
                if (bo != null) for (int i = 0; i < bo.length(); i++) if (e.optString("gid").equals(bo.optString(i))) boss = true;
                if (d == null || !boss) return;
                String an = ""; org.json.JSONObject gfn = c.optJSONObject("gfn"); if (gfn != null) an = gfn.optString(d.optString("id"), "");
                txt = lbl.optString(d.optInt("o") == 1 ? "gfOut" : "gfIn", "⚠️ {p} · {a}").replace("{p}", name).replace("{a}", an).replace("{d}", d.optInt("d") + " m");
                alert = d.optInt("o") == 1; gfAdd(txt); break;
            }
            case "lreq": { JSONObject d = o.optJSONObject("d"); if (d == null || !("*".equals(d.optString("to")) || me.equals(d.optString("to")))) return; txt = lbl.optString("lreq", "📍 {p}").replace("{p}", name); break; }
            case "st":
                if (!"lost".equals(o.optString("d"))) return;
                txt = lbl.optString("lost", "🔴 {p}").replace("{p}", name); alert = true; break;
            case "dm": {
                JSONObject d = o.optJSONObject("d");
                if (d == null || !me.equals(d.optString("to"))) return;
                txt = lbl.optString("dm", "🔒"); break;
            }
            default: return;
        }
        boolean owBoss = o.optInt("ow") == 1 && isBoss(c, e.optString("gid"), f);
        if (pendOn(c) && (pendTrust(c, f) || owBoss) && !t.equals("st")) {
            notifyChat(c, e, o, f, name, txt, alert);
            if (t.equals("dm")) { JSONObject d = o.optJSONObject("d"); if (pendTrust(c, f)) pendDm(c, f, name, d.optString("pk"), d.optString("iv"), d.optString("c"), e); else speakDm(c, name, d.optString("pk"), d.optString("iv"), d.optString("c")); }
            else {
                Item it = new Item(); it.lg = o.optString("lg"); it.ask = o.optInt("ow") != 1 && !t.equals("alert");
                if (t.equals("voice")) { it.say = ""; it.voice = o.optString("d"); }   /* v114: pola HT — langsung rekamannya, tanpa pengantar */
                else it.say = name + ". " + txt;
                it.kind = "g"; it.room = e.optString("room"); it.gid = e.optString("gid"); it.k = e.optString("k"); it.to = f;
                enqueue(it);
            }
            return;
        }
        if (e.optInt("mute") == 1 && !alert && !t.equals("dm")) return;
        notifyChat(c, e, o, f, name, txt, alert);
        if (t.equals("voice") && spkAllowed(c)) { Item it = new Item(); it.say = ""; it.voice = o.optString("d"); it.ask = false; enqueue(it); return; }   /* v114: pola HT — semua pesan suara grup diputar langsung (dulu hanya dari ketua; selain itu hanya dibacakan "nama. Pesan suara") */
        if (t.equals("dm")) { JSONObject d = o.optJSONObject("d"); speakDm(c, name, d.optString("pk"), d.optString("iv"), d.optString("c")); }
        else speakMsg(c, name + ". " + txt, o.optString("lg"));
    }

    /** bacakan pesan masuk saat aplikasi tidak di layar (layar mati / aplikasi lain): mode "hs" = hanya bila headset tersambung, "all" = selalu */
    boolean spkAllowed(JSONObject c) { String m = c.optString("spk", "off"); return m.equals("all") || (m.equals("hs") && Tools.headsetOn(this)); }
    void speakMsg(JSONObject c, String text, String lg) {
        if (!spkAllowed(c)) return;
        final String say = text.length() > 1000 ? text.substring(0, 1000) : text;
        h.post(() -> {
            if (tts == null) {
                tts = new android.speech.tts.TextToSpeech(getApplicationContext(), st -> { ttsOk = st == android.speech.tts.TextToSpeech.SUCCESS; if (ttsOk) { ttsListen(); speakNow(say, lg); } });
                return;
            }
            if (ttsOk) speakNow(say, lg);
        });
    }
    android.media.AudioFocusRequest afr;
    void focusOn(AudioAttributes aa) {
        try {
            AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) { if (afr == null) afr = new android.media.AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK).setAudioAttributes(aa).build(); am.requestAudioFocus(afr); }
            else am.requestAudioFocus(null, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK);
            ttsListen();
        } catch (Exception x) { }
    }
    void focusOff() {
        try { if ((tts != null && tts.isSpeaking()) || busy) return; AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE); if (Build.VERSION.SDK_INT >= 26 && afr != null) am.abandonAudioFocusRequest(afr); else am.abandonAudioFocus(null); } catch (Exception x) { }
    }
    void speakNow(String text, String lg) {
        try {
            if (lg != null && !lg.isEmpty()) { java.util.Locale l = java.util.Locale.forLanguageTag(lg); if (tts.isLanguageAvailable(l) >= android.speech.tts.TextToSpeech.LANG_AVAILABLE) tts.setLanguage(l); }
            AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            tts.setAudioAttributes(aa);
            focusOn(aa);
            tts.speak(text, android.speech.tts.TextToSpeech.QUEUE_ADD, null, "tin" + System.nanoTime());
        } catch (Exception x) { }
    }
    /** tanda pesan sudah sampai di HP ini (sama dengan halaman: t "rcp", k "d") */
    void sendRcp(JSONObject c, JSONObject e, String mid) {
        try {
            JSONObject d = new JSONObject().put("ids", new org.json.JSONArray().put(mid)).put("k", "d");
            JSONObject o = new JSONObject().put("f", c.optString("me")).put("n", c.optString("name")).put("ts", System.currentTimeMillis()).put("t", "rcp").put("d", d).put("lg", "");
            byte[] rb = new byte[8]; new SecureRandom().nextBytes(rb);
            String id = "E_" + Base64.encodeToString(rb, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).replaceAll("[^A-Za-z0-9]", "x");
            WebSocket w = socks.get(e.optString("room"));
            if (w != null) w.send(id + "|" + e.optString("gid") + "|" + enc(o.toString(), e.optString("k")));
        } catch (Exception x) { }
    }

    String lbl1(JSONObject c, String k, String def) { JSONObject l = c.optJSONObject("lbl"); return l == null ? def : l.optString(k, def); }

    void post(String title, String text, boolean alert, String sub) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        String ch = alert ? "alert" : "chat";
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel(ch, alert ? "Peringatan rombongan" : "Obrolan rombongan",
                    alert ? NotificationManager.IMPORTANCE_HIGH : NotificationManager.IMPORTANCE_DEFAULT);
            if (alert) c.setVibrationPattern(new long[]{0, 500, 200, 500, 200, 900});
            nm.createNotificationChannel(c);
        }
        Intent open = new Intent(this, MainActivity.class).setData(Uri.parse("talkitnow://buka/chat")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 3, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, ch) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setSubText(sub)
         .setStyle(new Notification.BigTextStyle().bigText(text)).setAutoCancel(true).setContentIntent(pi);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(alert ? Notification.PRIORITY_MAX : Notification.PRIORITY_DEFAULT).setDefaults(Notification.DEFAULT_ALL);
        int nid = (int) (System.currentTimeMillis() % 1000000);
        try { nm.notify("tin", nid, b.build()); synchronized (posted) { posted.add(nid); } } catch (SecurityException e) { }
    }

    // ---------------- v82: 🔔 bunyikan paksa (hanya dari lawan perjalanan aktif / kontak yang diizinkan) ----------------
    final Map<String, Long> bunyiTs = new java.util.concurrent.ConcurrentHashMap<>();
    void bunyiMasuk(JSONObject c, String f, String name) {
        org.json.JSONArray ok = c.optJSONArray("ringOk"); boolean boleh = false;
        if (ok != null) for (int i = 0; i < ok.length(); i++) if (ok.optString(i).equals(f)) boleh = true;
        if (!boleh || f.isEmpty()) return;
        Long last = bunyiTs.get(f); long now = System.currentTimeMillis(); if (last != null && now - last < 110000) return; bunyiTs.put(f, now);
        String text = lbl1(c, "ringIn", "🔔 {p} membunyikan HP Anda").replace("{p}", name);
        h.post(() -> bunyiPaksa(name, text));
    }
    void bunyiPaksa(String name, String text) {
        stopRinging();
        ringCid = "bunyi"; ringName = name;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel ch = new NotificationChannel("bunyi", "Bunyikan paksa (tumpangan & kontak)", NotificationManager.IMPORTANCE_HIGH);
            ch.setSound(null, null); try { ch.setBypassDnd(true); } catch (Exception e) { }
            nm.createNotificationChannel(ch);
        }
        Intent o = new Intent(this, MainActivity.class).setData(Uri.parse("talkitnow://buka/ride")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 11, o, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "bunyi") : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(text).setContentText(name)
         .setCategory(Notification.CATEGORY_ALARM).setAutoCancel(true).setContentIntent(pi).setFullScreenIntent(pi, true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_MAX);
        try { nm.notify(9, b.build()); } catch (SecurityException e) { }
        try {
            ring = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM));
            if (ring == null) ring = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
            if (ring != null) {
                if (Build.VERSION.SDK_INT >= 21) ring.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build());
                if (Build.VERSION.SDK_INT >= 28) ring.setLooping(true);
                ring.play();
            }
        } catch (Exception e) { }
        try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (v != null) { if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(new long[]{0, 900, 500}, 0)); else v.vibrate(new long[]{0, 900, 500}, 0); } } catch (Exception e) { }
        h.postDelayed(ringTimeout, 45000);
    }

    // ---------------- panggilan masuk saat aplikasi tertutup ----------------
    void startRinging(String name, String cid, String text) {
        stopRinging();
        ringCid = cid; ringName = name;
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel c = new NotificationChannel("panggilan", "Panggilan rombongan", NotificationManager.IMPORTANCE_HIGH);
            c.setSound(null, null);
            nm.createNotificationChannel(c);
        }
        Intent o = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("panggilan", true);
        PendingIntent pi = PendingIntent.getActivity(this, 2, o, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "panggilan") : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle(name).setContentText(text)
         .setCategory(Notification.CATEGORY_CALL).setOngoing(true).setAutoCancel(true).setContentIntent(pi).setFullScreenIntent(pi, true);
        if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_MAX);
        try { nm.notify(9, b.build()); } catch (SecurityException e) { }
        try {
            ring = RingtoneManager.getRingtone(this, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
            if (ring != null) {
                if (Build.VERSION.SDK_INT >= 21) ring.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build());
                if (Build.VERSION.SDK_INT >= 28) ring.setLooping(true);
                ring.play();
            }
        } catch (Exception e) { }
        try {
            Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE);
            if (v != null) { if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(new long[]{0, 800, 1200}, 0)); else v.vibrate(new long[]{0, 800, 1200}, 0); }
        } catch (Exception e) { }
        h.postDelayed(ringTimeout, 45000);
    }

    void stopRinging() {
        h.removeCallbacks(ringTimeout);
        if (ring != null) try { ring.stop(); } catch (Exception e) { }
        ring = null;
        try { Vibrator v = (Vibrator) getSystemService(VIBRATOR_SERVICE); if (v != null) v.cancel(); } catch (Exception e) { }
        if (!ringCid.isEmpty()) try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel(9); } catch (Exception e) { }
        ringCid = ""; ringName = "";
    }

    void missed(String name) {
        if (name == null || name.isEmpty()) return;
        JSONObject c = cfg(this);
        post(name, lbl1(c, "missed", "📞 {p}").replace("{p}", name), false, c.optString("grp", "TalkItNow"));
        sp(this).edit().remove("pend").apply();
    }

    /** Kabari penelepon bahwa HP ini benar-benar berdering (status "Berdering"). */
    void sendCall(JSONObject c, JSONObject e, String to, String cid, String k) {
        try {
            JSONObject d = new JSONObject().put("to", to).put("cid", cid).put("k", k);
            JSONObject o = new JSONObject().put("f", c.optString("me")).put("n", c.optString("name")).put("ts", System.currentTimeMillis()).put("t", "call").put("d", d).put("lg", "");
            byte[] rb = new byte[8]; new SecureRandom().nextBytes(rb);
            String id = Base64.encodeToString(rb, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).replaceAll("[^A-Za-z0-9]", "x");
            WebSocket w = socks.get(e.optString("room"));
            if (w != null) w.send(id + "|" + e.optString("gid") + "|" + enc(o.toString(), e.optString("k")));
        } catch (Exception x) { }
    }

    // ---------------- sandi grup (sama persis dengan halaman: AES-GCM, iv 12 bita di depan) ----------------
    static byte[] ub(String s) { return Base64.decode(s, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }

    static String dec(String b, String k) throws Exception {
        byte[] all = ub(b);
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.DECRYPT_MODE, new SecretKeySpec(ub(k), "AES"), new GCMParameterSpec(128, all, 0, 12));
        return new String(ci.doFinal(all, 12, all.length - 12), StandardCharsets.UTF_8);
    }

    static String enc(String json, String k) throws Exception {
        byte[] iv = new byte[12]; new SecureRandom().nextBytes(iv);
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(ub(k), "AES"), new GCMParameterSpec(128, iv));
        byte[] ct = ci.doFinal(json.getBytes(StandardCharsets.UTF_8));
        byte[] all = new byte[12 + ct.length];
        System.arraycopy(iv, 0, all, 0, 12); System.arraycopy(ct, 0, all, 12, ct.length);
        return Base64.encodeToString(all, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING);
    }

    @Override public void onDestroy() {
        stopping = true;
        inst = null;
        try { Mesh m = Mesh.inst; if (m != null && m.web == null){ m.halt(); Mesh.inst = null; } } catch (Exception x) { }   // v77
        for (String r : new ArrayList<>(gwSocks.keySet())) gwClose(r);
        stopRinging();
        closeAll();
        try { if (tts != null) tts.shutdown(); } catch (Exception x) { }
        pendStop();
        super.onDestroy();
    }


    // ---------------- Mode Pendamping: dengar & jawab tanpa menyentuh HP (usulan 18–19) ----------------
    /** satu pesan yang diputar/dibacakan; balasan (bila ada) dikirim ke obrolan asalnya */
    /* ===== v65: pantauan darurat saat aplikasi di latar / layar mati =====
       Hanya untuk grup yang pantauannya disetujui anggota ini (cfg "mo") dan hanya dari ketua/wakil grup itu (cfg "mb").
       Lokasi: dari layanan lokasi HP. Suara: rekaman ≤ 10 dtk. Foto: kamera depan/belakang tanpa layar (Camera2).
       Anggota selalu diberi tahu lewat pemberitahuan senyap, kecuali memilih "tanpa pemberitahuan" (cfg "mq"). */
    final Map<String, Runnable> monJobs = new java.util.concurrent.ConcurrentHashMap<>();
    android.media.MediaRecorder monMr;
    static boolean inArr(org.json.JSONArray a, String v) { if (a != null) for (int i = 0; i < a.length(); i++) if (v.equals(a.optString(i))) return true; return false; }
    boolean monBoss(JSONObject c, String gid, String from) { JSONObject mb = c.optJSONObject("mb"); return mb != null && inArr(mb.optJSONArray(gid), from); }
    void monIn(JSONObject c, JSONObject e, JSONObject o, long ts) {
        try {
            JSONObject d = o.optJSONObject("d"); if (d == null) return;
            String me = c.optString("me"), from = o.optString("f"), gid = e.optString("gid"), to = d.optString("to");
            if (!("all".equals(to) || me.equals(to))) return;
            if (System.currentTimeMillis() - ts > 120000) return;
            if (!monBoss(c, gid, from)) return;
            final String key = gid + ":" + from;
            Runnable prev = monJobs.remove(key); if (prev != null) h.removeCallbacks(prev);
            if ("stop".equals(d.optString("k"))) return;
            if (!inArr(c.optJSONArray("mo"), gid)) { monSend(e, new JSONObject().put("to", from).put("k", "deny")); return; }
            final java.util.List<String> kinds = new java.util.ArrayList<>(); org.json.JSONArray ka = d.optJSONArray("kinds");
            if (ka != null) for (int i = 0; i < ka.length(); i++) { String k = ka.optString(i); if (k.equals("live") || k.equals("front") || k.equals("back") || k.equals("aud")) kinds.add(k); }
            if (kinds.isEmpty()) return;
            final int len = Math.max(5, Math.min(10, d.optInt("len", 10)));
            int every = d.optInt("every", 0);
            double dur = d.isNull("dur") || !d.has("dur") ? 15 : d.optDouble("dur", 15);
            final long until = dur > 0 ? System.currentTimeMillis() + (long) (dur * 60000) : 0;
            if (every == 0) { monRun(e, from, kinds, len); return; }
            boolean other = false; for (String k : kinds) if (!k.equals("live")) other = true;
            final long period = every > 0 ? every * 1000L : (other ? 60000L : 30000L);
            final Runnable[] self = new Runnable[1];
            self[0] = () -> {
                if (monJobs.get(key) != self[0]) return;
                if (until > 0 && System.currentTimeMillis() > until) { monJobs.remove(key); return; }
                if (!inArr(cfg(this).optJSONArray("mo"), gid)) { monJobs.remove(key); return; }
                monRun(e, from, kinds, len);
                h.postDelayed(self[0], period);
            };
            monJobs.put(key, self[0]); h.post(self[0]);
        } catch (Exception x) { }
    }
    void monRun(JSONObject e, String from, java.util.List<String> kinds, int len) {
        for (String k : kinds) {
            try {
                if (k.equals("live")) monLoc(l -> { try {
                    if (l == null) { monSend(e, new JSONObject().put("to", from).put("k", "err").put("d", "live")); return; }
                    org.json.JSONArray p = new org.json.JSONArray().put(Math.round(l.getLatitude() * 1e6) / 1e6).put(Math.round(l.getLongitude() * 1e6) / 1e6).put(Math.round(l.getAccuracy()));
                    monSend(e, new JSONObject().put("to", from).put("k", "loc").put("d", p));
                    monSendT(e, "pos", p); monNote("wLoc");
                } catch (Exception x) { } });
                else if (k.equals("aud")) monClip(len, b -> { try {
                    if (b == null) { monSend(e, new JSONObject().put("to", from).put("k", "err").put("d", "aud")); return; }
                    monSend(e, new JSONObject().put("to", from).put("k", "aud").put("sec", len).put("d", "data:audio/mp4;base64," + Base64.encodeToString(b, Base64.NO_WRAP))); monNote("wAud");
                } catch (Exception x) { } });
                else { final String face = k; monSnap(face, b -> { try {
                    if (b == null) { monSend(e, new JSONObject().put("to", from).put("k", "err").put("d", face)); return; }
                    monSend(e, new JSONObject().put("to", from).put("k", "img").put("face", face).put("d", "data:image/jpeg;base64," + Base64.encodeToString(b, Base64.NO_WRAP))); monNote("wPhoto");
                } catch (Exception x) { } }); }
            } catch (Exception x) { }
        }
    }
    void monSend(JSONObject e, JSONObject d) { monSendT(e, "monr", d); }
    void monSendT(JSONObject e, String t, Object d) {
        try {
            JSONObject c = cfg(this);
            JSONObject o = new JSONObject().put("f", c.optString("me")).put("n", c.optString("name")).put("ts", System.currentTimeMillis()).put("t", t).put("d", d).put("lg", "");
            WebSocket w = socks.get(e.optString("room"));
            if (w != null) sendGroup(w, e.optString("gid"), (t.equals("pos") || t.equals("monr") ? "E_" : "") + rid(), enc(o.toString(), e.optString("k")));
        } catch (Exception x) { }
    }
    void monNote(String what) {
        try {
            JSONObject c = cfg(this); if (c.optInt("mq") == 1) return;
            JSONObject l = c.optJSONObject("lbl"); String w = l == null ? "" : l.optString(what, ""), t = l == null ? "🛡️" : l.optString("monDid", "🛡️ {w}");
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("pantau", "Pantauan darurat", NotificationManager.IMPORTANCE_LOW));
            Intent it = new Intent(this, MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            PendingIntent pi = PendingIntent.getActivity(this, 8, it, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, "pantau") : new Notification.Builder(this);
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle("TalkItNow").setContentText(t.replace("{w}", w)).setAutoCancel(true).setContentIntent(pi);
            nm.notify(8, b.build());
        } catch (Exception x) { }
    }
    void monLoc(java.util.function.Consumer<android.location.Location> cb) {
        final java.util.concurrent.atomic.AtomicBoolean done = new java.util.concurrent.atomic.AtomicBoolean(false);
        final android.location.LocationManager lm = (android.location.LocationManager) getSystemService(LOCATION_SERVICE);
        final java.util.function.Consumer<android.location.Location> fin = l -> { if (done.getAndSet(true)) return; h.post(() -> cb.accept(l)); };
        if (lm == null || (!ok(android.Manifest.permission.ACCESS_FINE_LOCATION) && !ok(android.Manifest.permission.ACCESS_COARSE_LOCATION))) { fin.accept(null); return; }
        final java.util.function.Supplier<android.location.Location> last = () -> {
            android.location.Location best = null;
            try { for (String pv : lm.getProviders(true)) { android.location.Location l = lm.getLastKnownLocation(pv); if (l != null && (best == null || l.getTime() > best.getTime())) best = l; } } catch (SecurityException x) { }
            return best;
        };
        try {
            String pv = lm.isProviderEnabled(android.location.LocationManager.GPS_PROVIDER) && ok(android.Manifest.permission.ACCESS_FINE_LOCATION) ? android.location.LocationManager.GPS_PROVIDER : android.location.LocationManager.NETWORK_PROVIDER;
            h.postDelayed(() -> fin.accept(last.get()), 25000);
            if (Build.VERSION.SDK_INT >= 30) lm.getCurrentLocation(pv, null, getMainExecutor(), l -> fin.accept(l != null ? l : last.get()));
            else lm.requestSingleUpdate(pv, new android.location.LocationListener() {
                public void onLocationChanged(android.location.Location l) { fin.accept(l); }
                public void onStatusChanged(String p, int s, android.os.Bundle b) { }
                public void onProviderEnabled(String p) { }
                public void onProviderDisabled(String p) { fin.accept(last.get()); }
            }, android.os.Looper.getMainLooper());
        } catch (Exception x) { fin.accept(last.get()); }
    }
    void monClip(int sec, java.util.function.Consumer<byte[]> cb) {
        if (mr != null || monMr != null || !ok(android.Manifest.permission.RECORD_AUDIO)) { cb.accept(null); return; }
        final java.io.File f = new java.io.File(getCacheDir(), "pantau.m4a");
        try {
            android.media.MediaRecorder r = Build.VERSION.SDK_INT >= 31 ? new android.media.MediaRecorder(this) : new android.media.MediaRecorder();
            r.setAudioSource(android.media.MediaRecorder.AudioSource.MIC);
            r.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4);
            r.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC);
            r.setAudioChannels(1); r.setAudioSamplingRate(16000); r.setAudioEncodingBitRate(16000);
            r.setOutputFile(f.getAbsolutePath()); r.prepare(); r.start(); monMr = r;
            h.postDelayed(() -> {
                byte[] b = null;
                try { r.stop(); } catch (Exception x) { }
                try { r.release(); } catch (Exception x) { }
                monMr = null;
                try (java.io.FileInputStream in = new java.io.FileInputStream(f)) { java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream(); byte[] buf = new byte[8192]; int k; while ((k = in.read(buf)) > 0) bo.write(buf, 0, k); b = bo.toByteArray(); } catch (Exception x) { }
                f.delete();
                cb.accept(b != null && b.length > 200 ? b : null);
            }, sec * 1000L);
        } catch (Exception x) { monMr = null; cb.accept(null); }
    }
    void monSnap(String face, java.util.function.Consumer<byte[]> cb) {
        final java.util.concurrent.atomic.AtomicBoolean done = new java.util.concurrent.atomic.AtomicBoolean(false);
        if (!ok(android.Manifest.permission.CAMERA)) { cb.accept(null); return; }
        final android.os.HandlerThread ht = new android.os.HandlerThread("pantauKamera"); ht.start();
        final Handler ch = new Handler(ht.getLooper());
        final android.hardware.camera2.CameraDevice[] dev = new android.hardware.camera2.CameraDevice[1];
        final android.media.ImageReader[] ir = new android.media.ImageReader[1];
        final java.util.function.Consumer<byte[]> fin = b -> {
            if (done.getAndSet(true)) return;
            try { if (dev[0] != null) dev[0].close(); } catch (Exception x) { }
            try { if (ir[0] != null) ir[0].close(); } catch (Exception x) { }
            ht.quitSafely(); h.post(() -> cb.accept(b));
        };
        try {
            android.hardware.camera2.CameraManager cm = (android.hardware.camera2.CameraManager) getSystemService(CAMERA_SERVICE);
            int want = "front".equals(face) ? android.hardware.camera2.CameraCharacteristics.LENS_FACING_FRONT : android.hardware.camera2.CameraCharacteristics.LENS_FACING_BACK;
            String id = null; int rot = 0; android.util.Size sz = null;
            for (String cid : cm.getCameraIdList()) {
                android.hardware.camera2.CameraCharacteristics cc = cm.getCameraCharacteristics(cid);
                Integer lf = cc.get(android.hardware.camera2.CameraCharacteristics.LENS_FACING);
                if (lf == null || lf != want) continue;
                id = cid; Integer so = cc.get(android.hardware.camera2.CameraCharacteristics.SENSOR_ORIENTATION); rot = so == null ? 0 : so;
                android.hardware.camera2.params.StreamConfigurationMap map = cc.get(android.hardware.camera2.CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                if (map != null) for (android.util.Size s : map.getOutputSizes(android.graphics.ImageFormat.JPEG)) {
                    int lg = Math.max(s.getWidth(), s.getHeight());
                    if (lg >= 960 && (sz == null || lg < Math.max(sz.getWidth(), sz.getHeight()))) sz = s;
                }
                if (sz == null && map != null) sz = map.getOutputSizes(android.graphics.ImageFormat.JPEG)[0];
                break;
            }
            if (id == null || sz == null) { fin.accept(null); return; }
            final int frot = rot; final boolean mirror = "front".equals(face);
            final java.util.concurrent.atomic.AtomicBoolean take = new java.util.concurrent.atomic.AtomicBoolean(false);
            ir[0] = android.media.ImageReader.newInstance(sz.getWidth(), sz.getHeight(), android.graphics.ImageFormat.JPEG, 2);
            ir[0].setOnImageAvailableListener(rd -> {
                android.media.Image im = null;
                try { im = rd.acquireLatestImage(); } catch (Exception x) { }
                if (im == null) return;
                if (!take.get()) { im.close(); return; }
                java.nio.ByteBuffer bb = im.getPlanes()[0].getBuffer(); byte[] b = new byte[bb.remaining()]; bb.get(b); im.close();
                fin.accept(monShrink(b, frot, mirror));
            }, ch);
            cm.openCamera(id, new android.hardware.camera2.CameraDevice.StateCallback() {
                public void onOpened(android.hardware.camera2.CameraDevice d) {
                    dev[0] = d;
                    try {
                        d.createCaptureSession(java.util.Collections.singletonList(ir[0].getSurface()), new android.hardware.camera2.CameraCaptureSession.StateCallback() {
                            public void onConfigured(android.hardware.camera2.CameraCaptureSession s) {
                                try {
                                    android.hardware.camera2.CaptureRequest.Builder pb = d.createCaptureRequest(android.hardware.camera2.CameraDevice.TEMPLATE_PREVIEW);
                                    pb.addTarget(ir[0].getSurface());
                                    pb.set(android.hardware.camera2.CaptureRequest.CONTROL_MODE, android.hardware.camera2.CaptureRequest.CONTROL_MODE_AUTO);
                                    s.setRepeatingRequest(pb.build(), null, ch);
                                    ch.postDelayed(() -> {
                                        try {
                                            s.stopRepeating(); take.set(true);
                                            android.hardware.camera2.CaptureRequest.Builder sb = d.createCaptureRequest(android.hardware.camera2.CameraDevice.TEMPLATE_STILL_CAPTURE);
                                            sb.addTarget(ir[0].getSurface());
                                            sb.set(android.hardware.camera2.CaptureRequest.JPEG_QUALITY, (byte) 80);
                                            s.capture(sb.build(), null, ch);
                                        } catch (Exception x) { fin.accept(null); }
                                    }, 1200);
                                } catch (Exception x) { fin.accept(null); }
                            }
                            public void onConfigureFailed(android.hardware.camera2.CameraCaptureSession s) { fin.accept(null); }
                        }, ch);
                    } catch (Exception x) { fin.accept(null); }
                }
                public void onDisconnected(android.hardware.camera2.CameraDevice d) { fin.accept(null); }
                public void onError(android.hardware.camera2.CameraDevice d, int er) { fin.accept(null); }
            }, ch);
            ch.postDelayed(() -> fin.accept(null), 10000);
        } catch (Exception x) { fin.accept(null); }
    }
    /** perkecil foto (sisi terpanjang 720 px, mutu 55 — sama dengan pantauan dari halaman) & putar tegak */
    static byte[] monShrink(byte[] jpg, int rot, boolean mirror) {
        try {
            android.graphics.BitmapFactory.Options op = new android.graphics.BitmapFactory.Options(); op.inJustDecodeBounds = true;
            android.graphics.BitmapFactory.decodeByteArray(jpg, 0, jpg.length, op);
            int s = 1; while (Math.max(op.outWidth, op.outHeight) / (s * 2) >= 720) s *= 2;
            op = new android.graphics.BitmapFactory.Options(); op.inSampleSize = s;
            android.graphics.Bitmap bm = android.graphics.BitmapFactory.decodeByteArray(jpg, 0, jpg.length, op);
            if (bm == null) return null;
            float k = Math.min(1f, 720f / Math.max(bm.getWidth(), bm.getHeight()));
            android.graphics.Matrix m = new android.graphics.Matrix(); m.postScale(mirror ? -k : k, k); m.postRotate(rot);
            android.graphics.Bitmap out = android.graphics.Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), m, true);
            java.io.ByteArrayOutputStream bo = new java.io.ByteArrayOutputStream();
            out.compress(android.graphics.Bitmap.CompressFormat.JPEG, 55, bo);
            return bo.toByteArray();
        } catch (Throwable x) { return null; }
    }

    static class Item {
        String say = "", voice, lg = "", kind = "", room = "", gid = "", k = "", to = "", pk = "";
        boolean ask = true, test = false;
    }
    final java.util.ArrayDeque<Item> q = new java.util.ArrayDeque<>();
    boolean busy = false;
    final Map<String, Runnable> utt = new HashMap<>();
    android.media.MediaPlayer mp;
    android.media.MediaRecorder mr;
    android.speech.SpeechRecognizer sr;
    final java.util.ArrayDeque<Runnable> ttsWait = new java.util.ArrayDeque<>();

    static boolean pendOn(JSONObject c) { JSONObject p = c.optJSONObject("pend"); return p != null && p.optBoolean("on"); }
    static boolean pendTrust(JSONObject c, String pid) {
        JSONObject p = c.optJSONObject("pend"); if (p == null || !p.optBoolean("on") || pid == null || pid.isEmpty()) return false;
        org.json.JSONArray w = p.optJSONArray("who"); if (w == null) return false;
        for (int i = 0; i < w.length(); i++) if (pid.equals(w.optString(i))) return true;
        return false;
    }
    static boolean isBoss(JSONObject c, String gid, String pid) {
        JSONObject p = c.optJSONObject("pend"); JSONObject b = p == null ? null : p.optJSONObject("boss");
        org.json.JSONArray a = b == null ? null : b.optJSONArray(gid); if (a == null) return false;
        for (int i = 0; i < a.length(); i++) if (pid.equals(a.optString(i))) return true;
        return false;
    }
    String pl(String k, String def) { JSONObject p = cfg(this).optJSONObject("pend"); JSONObject l = p == null ? null : p.optJSONObject("lbl"); return l == null ? def : l.optString(k, def); }

    /** pesan pribadi dari kontak tepercaya (lewat kotak masuk bila e == null, lewat grup bila e ada) */
    void pendDm(JSONObject c, String from, String name, String pk, String iv, String ct, JSONObject e) {
        JSONObject in;
        try { in = new JSONObject(dmOpen(c.optJSONObject("dk"), pk, iv, ct)); } catch (Exception x) { speakMsg(c, lbl1(c, "spkDm", "{p}").replace("{p}", name), ""); return; }
        String t = in.optString("t");
        if (t.equals("rcp") || t.equals("edit") || t.equals("del") || t.equals("pa") || t.equals("gcall")) return;
        Item it = new Item(); it.ask = in.optInt("ow") != 1; it.lg = in.optString("lg");
        if (t.equals("voice")) { it.say = ""; it.voice = in.optString("d"); }   /* v114: pola HT */
        else it.say = name + ". " + innerText(c, in);
        it.to = from; it.pk = pk;
        if (e != null) { it.kind = "dg"; it.room = e.optString("room"); it.gid = e.optString("gid"); it.k = e.optString("k"); }
        else it.kind = "pm";
        enqueue(it);
    }

    /** dipanggil halaman: uji alur di HP sungguhan (tidak mengirim apa pun) */
    static boolean test(String text) {
        Siaga s = inst; if (s == null) return false;
        s.h.post(() -> { Item it = new Item(); it.say = text; it.test = true; it.ask = true; s.enqueue(it); });
        return true;
    }

    void enqueue(Item it) {
        h.post(() -> { if (q.size() > 40) q.poll(); q.add(it); if (!busy) next(); });
    }

    void next() {
        Item it = q.poll();
        if (it == null) { busy = false; focusOff(); return; }
        busy = true;
        if (inCall()) { q.clear(); busy = false; return; }   // sedang menelepon: cukup pemberitahuan
        if ((it.say == null || it.say.isEmpty()) && it.voice != null && !it.voice.isEmpty()) { tone(); h.postDelayed(() -> play(it.voice, () -> after(it)), 260); return; }   /* v114: HT — bunyi "tit" lalu rekaman */
        say(it.say, it.lg, () -> {
            if (it.voice != null && !it.voice.isEmpty()) play(it.voice, () -> after(it));
            else after(it);
        });
    }

    void after(Item it) {
        boolean ask = it.ask && q.isEmpty() && pl("ask", "1").equals("1") && ok(android.Manifest.permission.RECORD_AUDIO)
                && android.speech.SpeechRecognizer.isRecognitionAvailable(this) && (it.test || !it.kind.isEmpty());
        if (!ask) { h.postDelayed(this::next, 350); return; }
        say(pl("askQ", "Apakah kamu ingin menjawab? Katakan ya atau tidak."), "", () -> yesNo(1, yes -> {
            if (yes == null || !yes) { h.postDelayed(this::next, 300); return; }
            say(pl("talk", "Silakan bicara setelah bunyi."), "", () -> { tone(); h.postDelayed(() -> record((path, sec) -> {
                if (path == null) { say(pl("noVoice", "Tidak terdengar. Tidak dikirim."), "", this::next); return; }
                say(pl("sendQ", "Kirim jawaban? Katakan ya atau tidak."), "", () -> yesNo(2, ok2 -> {
                    if (ok2 == null || !ok2) { new java.io.File(path).delete(); say(pl("notSent", "Tidak dikirim."), "", this::next); return; }
                    final WebSocket gw = socks.get(it.room);
                    new Thread(() -> {
                        boolean sent = it.test || sendVoice(it, path, sec, gw);
                        new java.io.File(path).delete();
                        h.post(() -> say(it.test ? pl("testDone", "Uji selesai. Tidak ada yang dikirim.") : sent ? pl("sent", "Terkirim.") : pl("fail", "Belum terkirim, sambungan internet terputus."), "", this::next));
                    }).start();
                }));
            }), 250); });
        }));
    }

    boolean inCall() {
        try { int m = ((AudioManager) getSystemService(AUDIO_SERVICE)).getMode(); return m == AudioManager.MODE_IN_CALL || m == AudioManager.MODE_IN_COMMUNICATION; } catch (Exception x) { return false; }
    }

    // ---- suara: bacakan lalu lanjut ----
    void ttsListen() {
        if (tts == null) return;
        tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
            @Override public void onStart(String id) { }
            @Override public void onDone(String id) { fin(id); }
            @Override public void onError(String id) { fin(id); }
            void fin(String id) { Runnable r; synchronized (utt) { r = utt.remove(id); } if (r != null) h.post(r); else h.post(Siaga.this::focusOff); }
        });
    }
    String uLang() { JSONObject p = cfg(this).optJSONObject("pend"); return p == null ? "id-ID" : p.optString("ul", "id-ID"); }
    void say(String text, String lg, Runnable then) {
        if (text != null) text = text.replaceAll("[\\p{So}\\p{Sk}\\x{FE0F}\\x{200D}]", "").trim();
        if (text == null || text.isEmpty()) { h.post(then); return; }
        final String text0 = text;
        if (tts == null) {
            ttsWait.add(() -> say(text0, lg, then));
            tts = new android.speech.tts.TextToSpeech(getApplicationContext(), st -> h.post(() -> {
                ttsOk = st == android.speech.tts.TextToSpeech.SUCCESS; ttsListen();
                while (!ttsWait.isEmpty()) { Runnable r = ttsWait.poll(); if (ttsOk) r.run(); }
                if (!ttsOk) h.post(then);
            }));
            return;
        }
        if (!ttsOk) { h.post(then); return; }
        try {
            String l = lg == null || lg.isEmpty() ? uLang() : lg;
            java.util.Locale loc = java.util.Locale.forLanguageTag(l);
            if (tts.isLanguageAvailable(loc) >= android.speech.tts.TextToSpeech.LANG_AVAILABLE) tts.setLanguage(loc);
            AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            tts.setAudioAttributes(aa); focusOn(aa);
            String id = "pd" + System.nanoTime();
            synchronized (utt) { utt.put(id, then); }
            tts.speak(text0.length() > 1000 ? text0.substring(0, 1000) : text0, android.speech.tts.TextToSpeech.QUEUE_ADD, null, id);
        } catch (Exception x) { h.post(then); }
    }

    // ---- putar pesan suara (data:audio/...;base64,...) ----
    void play(String dataUrl, Runnable then) {
        try {
            int ci = dataUrl.indexOf(','); String head = dataUrl.substring(0, Math.max(0, ci));
            byte[] b = Base64.decode(dataUrl.substring(ci + 1), Base64.DEFAULT);
            String ext = head.contains("mp4") || head.contains("aac") || head.contains("m4a") ? ".m4a" : head.contains("ogg") ? ".ogg" : ".webm";
            java.io.File f = new java.io.File(getCacheDir(), "pd_in" + ext);
            try (java.io.FileOutputStream o = new java.io.FileOutputStream(f)) { o.write(b); }
            AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build();
            focusOn(aa);
            releaseMp();
            mp = new android.media.MediaPlayer();
            mp.setAudioAttributes(aa);
            mp.setDataSource(f.getAbsolutePath());
            final boolean[] once = {false};
            Runnable done = () -> { if (once[0]) return; once[0] = true; releaseMp(); f.delete(); h.postDelayed(then, 250); };
            mp.setOnCompletionListener(x -> done.run());
            mp.setOnErrorListener((x, a, c) -> { done.run(); return true; });
            mp.prepare(); mp.start();
            h.postDelayed(done, Math.max(4000, mp.getDuration() + 3000));
        } catch (Exception x) { releaseMp(); h.post(then); }
    }
    void releaseMp() { if (mp != null) try { mp.release(); } catch (Exception x) { } mp = null; }

    void tone() { try { new android.media.ToneGenerator(AudioManager.STREAM_MUSIC, 80).startTone(android.media.ToneGenerator.TONE_PROP_BEEP, 180); } catch (Exception x) { } }

    // ---- dengar "ya / tidak" ----
    interface Ans { void got(Boolean yes); }
    static int classify(String said, String yesW, String noW) {
        String s = " " + said.toLowerCase(java.util.Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ") + " ";
        for (String w : noW.split(",")) if (hit(s, w.trim())) return 0;
        for (String w : yesW.split(",")) if (hit(s, w.trim())) return 1;
        return -1;
    }
    static boolean hit(String s, String w) {
        if (w.isEmpty()) return false;
        w = w.toLowerCase(java.util.Locale.ROOT);
        return w.matches(".*\\p{IsHan}.*") ? s.contains(w) : s.contains(" " + w + " ");
    }
    void yesNo(int tries, Ans a) {
        try {
            if (sr != null) { try { sr.destroy(); } catch (Exception x) { } }
            sr = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
            final boolean[] once = {false};
            Runnable timeout = () -> { if (!once[0]) { once[0] = true; try { sr.cancel(); } catch (Exception x) { } a.got(null); } };
            sr.setRecognitionListener(new android.speech.RecognitionListener() {
                public void onReadyForSpeech(android.os.Bundle b) { }
                public void onBeginningOfSpeech() { }
                public void onRmsChanged(float v) { }
                public void onBufferReceived(byte[] b) { }
                public void onEndOfSpeech() { }
                public void onPartialResults(android.os.Bundle b) { }
                public void onEvent(int t, android.os.Bundle b) { }
                public void onError(int err) {
                    if (once[0]) return; once[0] = true; h.removeCallbacks(timeout);
                    if (tries > 1) say(pl("again", "Maaf, ulangi: ya atau tidak?"), "", () -> yesNo(tries - 1, a)); else a.got(null);
                }
                public void onResults(android.os.Bundle b) {
                    if (once[0]) return; once[0] = true; h.removeCallbacks(timeout);
                    java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                    int v = -1; if (r != null) for (String x : r) { v = classify(x, pl("yesW", "ya,iya,yes,ok,oke,boleh,mau,kirim"), pl("noW", "tidak,nggak,gak,enggak,ndak,no,jangan,batal")); if (v >= 0) break; }
                    if (v < 0 && tries > 1) say(pl("again", "Maaf, ulangi: ya atau tidak?"), "", () -> yesNo(tries - 1, a));
                    else a.got(v < 0 ? null : v == 1);
                }
            });
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, uLang())
                .putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 5)
                .putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, true)
                .putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1200L);
            sr.startListening(i);
            h.postDelayed(timeout, 8000);
        } catch (Exception x) { a.got(null); }
    }

    // ---- rekam jawaban: berhenti sendiri saat diam ± 1,8 detik (paling lama 30 detik) ----
    interface Rec { void done(String path, int sec); }
    void record(Rec r) {
        final java.io.File f = new java.io.File(getCacheDir(), "pd_out.m4a");
        try {
            if (Build.VERSION.SDK_INT >= 31) mr = new android.media.MediaRecorder(this); else mr = new android.media.MediaRecorder();
            mr.setAudioSource(android.media.MediaRecorder.AudioSource.MIC);
            mr.setOutputFormat(android.media.MediaRecorder.OutputFormat.MPEG_4);
            mr.setAudioEncoder(android.media.MediaRecorder.AudioEncoder.AAC);
            mr.setAudioChannels(1); mr.setAudioSamplingRate(16000); mr.setAudioEncodingBitRate(24000);
            mr.setOutputFile(f.getAbsolutePath());
            mr.prepare(); mr.start();
        } catch (Exception x) { stopRec(); r.done(null, 0); return; }
        final long t0 = System.currentTimeMillis();
        final long[] lastLoud = {0};
        h.post(new Runnable() { public void run() {
            if (mr == null) return;
            long now = System.currentTimeMillis();
            int amp = 0; try { amp = mr.getMaxAmplitude(); } catch (Exception x) { }
            if (amp > 1800) lastLoud[0] = now;
            boolean spoke = lastLoud[0] > 0;
            if ((!spoke && now - t0 > 6000) || (spoke && now - lastLoud[0] > 1800) || now - t0 > 30000) {
                stopRec();
                int sec = (int) Math.max(1, Math.round((now - t0) / 1000.0));
                if (!spoke || f.length() < 800) { f.delete(); r.done(null, 0); } else r.done(f.getAbsolutePath(), sec);
                return;
            }
            h.postDelayed(this, 150);
        } });
    }
    void stopRec() { if (mr != null) { try { mr.stop(); } catch (Exception x) { } try { mr.release(); } catch (Exception x) { } } mr = null; }

    void pendStop() {
        q.clear(); busy = false; stopRec(); releaseMp();
        if (sr != null) try { sr.destroy(); } catch (Exception x) { }
        sr = null;
    }

    // ---- kirim jawaban (sama persis dengan halaman) ----
    static String b64u(byte[] b) { return Base64.encodeToString(b, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING); }
    static String rid() { byte[] rb = new byte[8]; new SecureRandom().nextBytes(rb); return b64u(rb).replaceAll("[^A-Za-z0-9]", "x").substring(0, 10); }
    static String[] dmSeal(JSONObject jwk, String theirPk, String json) throws Exception {
        java.security.AlgorithmParameters ap = java.security.AlgorithmParameters.getInstance("EC");
        ap.init(new java.security.spec.ECGenParameterSpec("secp256r1"));
        java.security.spec.ECParameterSpec ps = ap.getParameterSpec(java.security.spec.ECParameterSpec.class);
        java.security.KeyFactory kf = java.security.KeyFactory.getInstance("EC");
        java.security.PrivateKey priv = kf.generatePrivate(new java.security.spec.ECPrivateKeySpec(new java.math.BigInteger(1, ub(jwk.getString("d"))), ps));
        byte[] raw = ub(theirPk);
        if (raw.length != 65 || raw[0] != 4) throw new Exception("kunci tidak sah");
        java.security.PublicKey pub = kf.generatePublic(new java.security.spec.ECPublicKeySpec(new java.security.spec.ECPoint(new java.math.BigInteger(1, java.util.Arrays.copyOfRange(raw, 1, 33)), new java.math.BigInteger(1, java.util.Arrays.copyOfRange(raw, 33, 65))), ps));
        javax.crypto.KeyAgreement ka = javax.crypto.KeyAgreement.getInstance("ECDH"); ka.init(priv); ka.doPhase(pub, true);
        byte[] sec = ka.generateSecret(), iv = new byte[12]; new SecureRandom().nextBytes(iv);
        Cipher ci = Cipher.getInstance("AES/GCM/NoPadding");
        ci.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(sec, 0, 32, "AES"), new GCMParameterSpec(128, iv));
        return new String[]{ b64u(iv), b64u(ci.doFinal(json.getBytes(StandardCharsets.UTF_8))) };
    }

    boolean sendVoice(Item it, String path, int sec, WebSocket gw) {
        try {
            byte[] b = java.nio.file.Files.readAllBytes(new java.io.File(path).toPath());
            return sendOut(it, "voice", "data:audio/mp4;base64," + Base64.encodeToString(b, Base64.NO_WRAP), sec, gw);
        } catch (Exception x) { return false; }
    }
    /** kirim pesan (suara / teks) ke obrolan asal — dipakai Mode Pendamping & balasan dari notifikasi / Android Auto */
    boolean sendOut(Item it, String t, Object data, int sec, WebSocket gw) {
        try {
            JSONObject c = cfg(this);
            String me = c.optString("me"), name = c.optString("name"), mid = rid();
            long ts = System.currentTimeMillis();
            JSONObject mine = new JSONObject().put("t", t).put("d", data).put("sec", sec).put("ts", ts).put("id", mid);
            if (it.kind.equals("g")) {
                JSONObject o = new JSONObject().put("f", me).put("n", name).put("ts", ts).put("t", t).put("d", data).put("lg", "");
                if (sec > 0) o.put("sec", sec);
                if (!sendGroup(gw, it.gid, mid, enc(o.toString(), it.k))) return false;
                mine.put("g", it.gid);
            } else {
                JSONObject inner = new JSONObject().put("t", t).put("d", data).put("mid", mid);
                if (sec > 0) inner.put("sec", sec);
                String[] sl = dmSeal(c.optJSONObject("dk"), it.pk, inner.toString());
                String myPk = c.optString("dkp");
                if (it.kind.equals("dg") && c.optString("site").isEmpty()) {
                    JSONObject o = new JSONObject().put("f", me).put("n", name).put("ts", ts).put("t", "dm").put("lg", "")
                        .put("d", new JSONObject().put("to", it.to).put("pk", myPk).put("iv", sl[0]).put("c", sl[1]));
                    if (!sendGroup(gw, it.gid, rid(), enc(o.toString(), it.k))) return false;
                } else {
                    JSONObject env = new JSONObject().put("to", it.to).put("f", me).put("n", name).put("pk", myPk).put("ts", ts).put("iv", sl[0]).put("c", sl[1]);
                    if (!sendInbox(c.optString("site"), it.to, "pm|" + rid() + "|" + b64u(env.toString().getBytes(StandardCharsets.UTF_8)))) return false;
                }
                mine.put("dm", it.to);
            }
            synchronized (Siaga.class) {
                org.json.JSONArray a; try { a = new org.json.JSONArray(sp(this).getString("mine", "[]")); } catch (Exception x) { a = new org.json.JSONArray(); }
                a.put(mine); while (a.length() > 10) a.remove(0);
                sp(this).edit().putString("mine", a.toString()).apply();
            }
            return true;
        } catch (Exception x) { return false; }
    }
    static boolean sendGroup(WebSocket w, String gid, String id, String body) {
        if (w == null) return false;
        final int PART = 18000;
        if (body.length() <= PART) return w.send(id + "|" + gid + "|" + body);
        int n = (body.length() + PART - 1) / PART;
        for (int k = 0; k < n; k++) if (!w.send(id + "~" + k + "~" + n + "|" + gid + "|" + body.substring(k * PART, Math.min(body.length(), (k + 1) * PART)))) return false;
        return true;
    }
    boolean sendInbox(String site, String to, String line) {
        try {
            String room = b64u(java.security.MessageDigest.getInstance("SHA-256").digest(("user|" + to).getBytes(StandardCharsets.UTF_8))).substring(0, 32);
            final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
            final boolean[] okk = {false};
            WebSocket w = http.newWebSocket(new Request.Builder().url(site.replaceFirst("^http", "ws") + "/relay?r=" + room).build(), new WebSocketListener() {
                @Override public void onOpen(WebSocket w, Response r) { okk[0] = w.send(line); done.countDown(); h.postDelayed(() -> { try { w.close(1000, null); } catch (Exception x) { } }, 8000); }
                @Override public void onFailure(WebSocket w, Throwable t, Response r) { done.countDown(); }
            });
            done.await(10, TimeUnit.SECONDS);   // dipanggil dari utas kirim, bukan utas utama
            return okk[0];
        } catch (Exception x) { return false; }
    }


    // ---------------- percakapan di notifikasi: balas langsung & Android Auto (v59) ----------------
    static class Conv { String key, title; boolean grp; final java.util.List<String[]> msgs = new java.util.concurrent.CopyOnWriteArrayList<>(); final Item to = new Item(); }
    static final Map<String, Conv> convs = new java.util.concurrent.ConcurrentHashMap<>();
    static final String ME = "\u0000me";
    Conv conv(String key, String title, boolean grp) {
        Conv cv = convs.get(key);
        if (cv == null) { cv = new Conv(); cv.key = key; convs.put(key, cv); }
        cv.title = title; cv.grp = grp;
        return cv;
    }
    static final java.util.Set<String> CHAT_T = new java.util.HashSet<>(java.util.Arrays.asList("msg", "img", "voice", "loc", "file", "vid", "video", "ring"));
    static final java.util.Set<String> RIDE_T = new java.util.HashSet<>(java.util.Arrays.asList("rdo", "rdc", "rda", "rdr", "rdq", "rdm", "rdintro", "rdd", "tq", "tx"));
    static final java.util.Set<String> RIDE_A = new java.util.HashSet<>(java.util.Arrays.asList("ph", "uji", "jfq", "restq", "brk", "stop", "lost", "struk", "paid", "recv", "re", "near"));
    /** v92: 0 = sinyal (tanpa pemberitahuan), 1 = obrolan, 2 = kabar penting non-obrolan (tumpangan, permintaan kontak/lokasi). */
    static int pmKind(JSONObject in, String k) {
        if ("s".equals(k)) return 0;
        if (in == null) return k == null || k.isEmpty() ? 1 : 2;   // tidak bisa dibuka: ikuti tanda luar (versi lama tanpa tanda = obrolan)
        String t = in.optString("t");
        if (CHAT_T.contains(t)) return 1;
        if (RIDE_T.contains(t) || t.equals("ctreq") || t.equals("lreq")) return 2;
        if (t.equals("rdx")) { JSONObject d = in.optJSONObject("d"); return d != null && RIDE_A.contains(d.optString("a")) ? 2 : 0; }
        return 0;
    }
    void postInfo(JSONObject c, String name, JSONObject in, String k) {
        JSONObject lbl = c.optJSONObject("lbl"); if (lbl == null) lbl = new JSONObject();
        String t = in == null ? "" : in.optString("t"), key = t.equals("ctreq") || "ct".equals(k) ? "ctReq" : t.equals("lreq") || "lq".equals(k) ? "lreq" : "rdUpd";
        String txt = lbl.optString(key, "🚗 {p}").replace("{p}", name);
        if (t.equals("tq") || t.equals("tx")) { postRide(this, "TalkItNow · 🛟", lbl.optString(t, t.equals("tq") ? "☕ {p}" : "⚠️ {p}").replace("{p}", name)); return; }   // v100: titip keselamatan
        if (key.equals("rdUpd")) { postRide(this, "TalkItNow · 🚗", txt); return; }
        post("TalkItNow", txt, false, "TalkItNow");
    }
    /** v98: saluran "Tumpangan" — penting (muncul di atas layar), bunyi bawaan pemberitahuan, getar. Saluran baru agar
        tidak mewarisi saluran obrolan lama yang mungkin sudah dibisukan. */
    static void postRide(Context ctx, String title, String text) {
        try {
            NotificationManager nm = (NotificationManager) ctx.getSystemService(NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel c = new NotificationChannel("tumpangan", "Tumpangan: order, tawaran, order diterima", NotificationManager.IMPORTANCE_HIGH);
                c.setVibrationPattern(new long[]{0, 400, 150, 400}); c.enableVibration(true);
                c.setSound(android.media.RingtoneManager.getDefaultUri(android.media.RingtoneManager.TYPE_NOTIFICATION),
                    new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_NOTIFICATION_EVENT).build());
                c.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
                nm.createNotificationChannel(c);
            }
            Intent open = new Intent(ctx, MainActivity.class).setData(Uri.parse("talkitnow://buka/ride")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
            PendingIntent pi = PendingIntent.getActivity(ctx, 5, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(ctx, "tumpangan") : new Notification.Builder(ctx);
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle(title).setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text))
             .setAutoCancel(true).setContentIntent(pi).setCategory(Notification.CATEGORY_MESSAGE);
            if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_HIGH).setDefaults(Notification.DEFAULT_ALL);
            nm.notify("rd", (int) (System.currentTimeMillis() % 1000000), b.build());
        } catch (Exception e) { }
    }
    /** v98: order baru di petak sekitar saat aplikasi tertutup (hanya bila "Sedang menerima order"/kabar order sekitar menyala) */
    final Map<String, Long> rdSeen = new java.util.concurrent.ConcurrentHashMap<>();
    /** v100: penolong siaga diberi tahu SOS di dekatnya walau aplikasi tertutup */
    void sosCell(String[] p) {
        try {
            rdSeen.put(p[1], System.currentTimeMillis());
            JSONObject c = cfg(this); if (c.optInt("helper") != 1 || MainActivity.visible) return;
            JSONObject x = new JSONObject(new String(ub(p[2]), StandardCharsets.UTF_8));
            if (x.optInt("end") == 1 || x.optString("p").equals(c.optString("me")) || System.currentTimeMillis() - x.optLong("ts") > 10 * 60000L) return;
            String key = "sos:" + x.optString("p"); Long last = rdSeen.get(key); if (last != null && System.currentTimeMillis() - last < 15 * 60000L) return; rdSeen.put(key, System.currentTimeMillis());
            org.json.JSONArray ll = c.optJSONArray("ll");
            if (ll != null) { double la = ll.optDouble(0), lo = ll.optDouble(1), d = 111.2 * Math.hypot(x.optDouble("la") - la, (x.optDouble("lo") - lo) * Math.cos(Math.toRadians(la)));
                if (d > x.optDouble("r", 2000) / 1000.0 + 1.5) return; }
            postRide(this, "TalkItNow · 🆘", lbl1(c, "sosNear", "🆘 {p}").replace("{p}", x.optString("n", "?")));
        } catch (Exception e) { }
    }
    void cellLine(String l) {
        try {
            String[] p = l.split("\\|", 3); if (p.length < 3 || rdSeen.containsKey(p[1])) return;
            if (p[0].equals("sos")) { sosCell(p); return; }
            if (!p[0].equals("rd")) return;
            rdSeen.put(p[1], System.currentTimeMillis()); if (rdSeen.size() > 500) rdSeen.clear();
            if (MainActivity.visible) return;
            JSONObject x = new JSONObject(new String(ub(p[2]), StandardCharsets.UTF_8)), c = cfg(this);
            if (!"need".equals(x.optString("k")) || !"open".equals(x.optString("st")) || x.optString("p").equals(c.optString("me"))) return;
            if (System.currentTimeMillis() - x.optLong("ts") > 10 * 60000L) return;
            String id = x.optString("id"); if (id.isEmpty() || rdSeen.containsKey("id:" + id)) return; rdSeen.put("id:" + id, 1L);
            org.json.JSONArray ll = c.optJSONArray("ll"); JSONObject fr = x.optJSONObject("fr");
            if (ll != null && fr != null && fr.has("la")) {
                double la = ll.optDouble(0), lo = ll.optDouble(1), d = 111.2 * Math.hypot(fr.optDouble("la") - la, (fr.optDouble("lo") - lo) * Math.cos(Math.toRadians(la)));
                if (d > c.optDouble("rdKm", 5) + 1.2) return;     // posisi di pengaturan dibulatkan ± 1 km
            }
            JSONObject to = x.optJSONObject("to");
            String txt = lbl1(c, "rdNear", "{p} → {to}").replace("{p}", x.optString("n", "TalkItNow")).replace("{to}", to == null ? "" : to.optString("t"));
            if (!x.optString("pr").isEmpty()) txt += " · " + x.optString("pr");
            postRide(this, "TalkItNow · 🙋", txt);
        } catch (Exception e) { }
    }
    static boolean silentT(String t) { return t.equals("rcp") || t.equals("edit") || t.equals("del") || t.equals("pa") || t.equals("gcall") || t.equals("ho") || t.equals("hz"); }
    void notifyChat(JSONObject c, JSONObject e, JSONObject o, String f, String name, String txt, boolean alert) {
        if (alert || c.optInt("car", 1) != 1) { post(name, txt, alert, e.optString("grp", "TalkItNow")); return; }
        Conv cv;
        if (o.optString("t").equals("dm")) {
            JSONObject d = o.optJSONObject("d"); String body = txt;
            try { JSONObject in = new JSONObject(dmOpen(c.optJSONObject("dk"), d.optString("pk"), d.optString("iv"), d.optString("c"))); if (silentT(in.optString("t"))) return; int kd = pmKind(in, ""); if (kd == 0) return; if (kd == 2) { postInfo(c, name, in, ""); return; } body = innerText(c, in); } catch (Exception x) { }
            cv = conv("p:" + f, name, false);
            cv.to.kind = "dg"; cv.to.pk = d.optString("pk"); cv.msgs.add(new String[]{name, body, "" + System.currentTimeMillis()});
        } else {
            cv = conv("g:" + e.optString("gid"), e.optString("grp", "TalkItNow"), true);
            cv.to.kind = "g"; cv.msgs.add(new String[]{name, txt, "" + System.currentTimeMillis()});
        }
        cv.to.room = e.optString("room"); cv.to.gid = e.optString("gid"); cv.to.k = e.optString("k"); cv.to.to = f;
        showConv(c, cv);
    }
    void notifyPm(JSONObject c, JSONObject env) {
        String name = env.optString("n", "TalkItNow"), body = c.optString("dmT", "🔒");
        try { JSONObject in = new JSONObject(dmOpen(c.optJSONObject("dk"), env.optString("pk"), env.optString("iv"), env.optString("c")));
            if (in.optString("t").equals("ring")) { bunyiMasuk(c, env.optString("f"), name); return; }
            if (silentT(in.optString("t"))) return; body = innerText(c, in); } catch (Exception x) { }
        if (c.optInt("car", 1) != 1) { post(name, body, false, "TalkItNow"); return; }
        Conv cv = conv("p:" + env.optString("f"), name, false);
        cv.to.kind = "pm"; cv.to.to = env.optString("f"); cv.to.pk = env.optString("pk");
        cv.msgs.add(new String[]{name, body, "" + System.currentTimeMillis()});
        showConv(c, cv);
    }
    void showConv(JSONObject c, Conv cv) {
        while (cv.msgs.size() > 8) cv.msgs.remove(0);
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel("chat", "Obrolan rombongan", NotificationManager.IMPORTANCE_DEFAULT));
        JSONObject lbl = c.optJSONObject("lbl"); if (lbl == null) lbl = new JSONObject();
        androidx.core.app.Person me = new androidx.core.app.Person.Builder().setName(c.optString("name", "Saya").isEmpty() ? "Saya" : c.optString("name")).setKey("me").build();
        androidx.core.app.NotificationCompat.MessagingStyle st = new androidx.core.app.NotificationCompat.MessagingStyle(me);
        if (cv.grp) { st.setConversationTitle(cv.title); st.setGroupConversation(true); }
        boolean mineLast = false;
        for (String[] m : cv.msgs) {
            boolean mine = ME.equals(m[0]); mineLast = mine;
            st.addMessage(m[1], Long.parseLong(m[2]), mine ? null : new androidx.core.app.Person.Builder().setName(m[0]).setKey(m[0]).build());
        }
        int id = 700000 + (cv.key.hashCode() & 0xFFFF);
        int mut = Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0;
        PendingIntent rpi = PendingIntent.getBroadcast(this, id, new Intent(this, Auto.class).setAction(Auto.BALAS).putExtra("k", cv.key), PendingIntent.FLAG_UPDATE_CURRENT | mut);
        PendingIntent mpi = PendingIntent.getBroadcast(this, id + 1, new Intent(this, Auto.class).setAction(Auto.BACA).putExtra("k", cv.key), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        androidx.core.app.RemoteInput rin = new androidx.core.app.RemoteInput.Builder(Auto.KEY).setLabel(lbl.optString("reply", "Balas")).build();
        androidx.core.app.NotificationCompat.Action reply = new androidx.core.app.NotificationCompat.Action.Builder(R.drawable.ic_stat, lbl.optString("reply", "Balas"), rpi)
            .addRemoteInput(rin).setSemanticAction(androidx.core.app.NotificationCompat.Action.SEMANTIC_ACTION_REPLY).setShowsUserInterface(false).setAllowGeneratedReplies(true).build();
        androidx.core.app.NotificationCompat.Action read = new androidx.core.app.NotificationCompat.Action.Builder(R.drawable.ic_stat, lbl.optString("read", "Tandai dibaca"), mpi)
            .setSemanticAction(androidx.core.app.NotificationCompat.Action.SEMANTIC_ACTION_MARK_AS_READ).setShowsUserInterface(false).build();
        Intent open = new Intent(this, MainActivity.class).setData(Uri.parse("talkitnow://buka/chat")).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        PendingIntent pi = PendingIntent.getActivity(this, 3, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        androidx.core.app.NotificationCompat.Builder b = new androidx.core.app.NotificationCompat.Builder(this, "chat")
            .setSmallIcon(R.drawable.ic_stat).setStyle(st).setContentIntent(pi).setAutoCancel(true).addAction(reply).addAction(read)
            .setCategory(androidx.core.app.NotificationCompat.CATEGORY_MESSAGE).setOnlyAlertOnce(mineLast).setSilent(mineLast).setDeleteIntent(mpi);
        if (JURU.equals(cv.key)) {   // v68: tombol di HP untuk juru bahasa (Android Auto hanya memakai Balas & Tandai dibaca)
            PendingIntent jp = PendingIntent.getBroadcast(this, id + 2, new Intent(this, Auto.class).setAction(Auto.JEDA).putExtra("k", cv.key), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            PendingIntent js = PendingIntent.getBroadcast(this, id + 3, new Intent(this, Auto.class).setAction(Auto.HENTI).putExtra("k", cv.key), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.addAction(R.drawable.ic_stat, juruPause ? jLbl.optString("resume", "▶️ Lanjut") : jLbl.optString("pause", "⏸ Jeda"), jp).addAction(R.drawable.ic_stat, jLbl.optString("stop", "⏹ Selesai"), js).setAutoCancel(false).setOngoing(juruOn);
        }
        try { nm.notify("tin", id, b.build()); synchronized (posted) { if (!posted.contains(id)) posted.add(id); } } catch (SecurityException x) { }
    }
    /** balasan dari notifikasi / Android Auto (suara didiktekan jadi teks oleh Android Auto) */
    static void reply(String key, String text) {
        Siaga s = inst; if (s == null || text == null || text.trim().isEmpty()) return;
        if (JURU.equals(key)) { s.h.post(() -> s.juruReply(text.trim())); return; }
        s.h.post(() -> {
            Conv cv = convs.get(key); if (cv == null) return;
            final WebSocket gw = s.socks.get(cv.to.room);
            final String msg = text.trim();
            /* v68: perintah suara "kirim lokasi saya" → kirim lokasi, bukan teks */
            if (isLocCmd(msg)) { s.locTo(cv); return; }
            if (false) {
                s.monLoc(l -> {
                    if (l == null) { cv.msgs.add(new String[]{ME, "⚠️ " + s.pl2("locFail", "Lokasi belum didapat"), "" + System.currentTimeMillis()}); s.showConv(cfg(s), cv); return; }
                    final org.json.JSONArray d = new org.json.JSONArray();
                    try { d.put(Math.round(l.getLatitude() * 1e6) / 1e6).put(Math.round(l.getLongitude() * 1e6) / 1e6).put(Math.round(l.getAccuracy())); } catch (Exception x) { }
                    new Thread(() -> {
                        boolean ok = s.sendOut(cv.to, "loc", d, 0, s.socks.get(cv.to.room));
                        s.h.post(() -> { cv.msgs.add(new String[]{ME, (ok ? "📍 " : "⚠️ 📍 ") + s.pl2("locSent", "Lokasi saya terkirim"), "" + System.currentTimeMillis()}); s.showConv(cfg(s), cv); });
                    }).start();
                });
                return;
            }
            new Thread(() -> {
                boolean ok = s.sendOut(cv.to, "msg", msg, 0, gw);
                s.h.post(() -> { cv.msgs.add(new String[]{ME, ok ? msg : "⚠️ " + msg, "" + System.currentTimeMillis()}); s.showConv(cfg(s), cv); });
            }).start();
        });
    }
    void locTo(Conv cv) {
        monLoc(l -> {
            if (l == null) { cv.msgs.add(new String[]{ME, "⚠️ " + pl2("locFail", "Lokasi belum didapat"), "" + System.currentTimeMillis()}); showConv(cfg(this), cv); return; }
            final org.json.JSONArray d = new org.json.JSONArray();
            try { d.put(Math.round(l.getLatitude() * 1e6) / 1e6).put(Math.round(l.getLongitude() * 1e6) / 1e6).put(Math.round(l.getAccuracy())); } catch (Exception x) { }
            new Thread(() -> {
                boolean ok = sendOut(cv.to, "loc", d, 0, socks.get(cv.to.room));
                h.post(() -> { cv.msgs.add(new String[]{ME, (ok ? "📍 " : "⚠️ 📍 ") + pl2("locSent", "Lokasi saya terkirim"), "" + System.currentTimeMillis()}); showConv(cfg(this), cv); });
            }).start();
        });
    }
    /** layar mobil: daftar percakapan terakhir [kunci, judul] (tanpa juru bahasa) */
    /** v71: peringatan area aman terakhir (anggota keluar/masuk area) — ditampilkan juga di layar Android Auto */
    static final java.util.List<String[]> gfLog = new java.util.ArrayList<>();
    static void gfAdd(String txt) { synchronized (gfLog) { gfLog.add(0, new String[]{txt, "" + System.currentTimeMillis()}); while (gfLog.size() > 8) gfLog.remove(gfLog.size() - 1); } }
    static java.util.List<String[]> gfRecent() { synchronized (gfLog) { return new java.util.ArrayList<>(gfLog); } }
    static java.util.List<String[]> recentConvs() {
        java.util.List<String[]> r = new java.util.ArrayList<>();
        java.util.List<Conv> l = new java.util.ArrayList<>();
        for (Conv c : convs.values()) if (!JURU.equals(c.key) && c.to != null) l.add(c);
        java.util.Collections.sort(l, (x, y) -> Long.compare(lastTs(y), lastTs(x)));
        for (Conv c : l) r.add(new String[]{c.key, c.title});
        return r;
    }
    static long lastTs(Conv c) { try { return c.msgs.isEmpty() ? 0 : Long.parseLong(c.msgs.get(c.msgs.size() - 1)[2]); } catch (Exception x) { return 0; }
    }
    static void locToKey(String key) { Siaga s = inst; if (s == null) return; s.h.post(() -> { Conv cv = convs.get(key); if (cv != null) s.locTo(cv); }); }
    static String juruLastTurn() {
        Siaga s = inst; if (s == null) return "";
        try { org.json.JSONArray a = new org.json.JSONArray(sp(s).getString("juruLog", "[]"));
            for (int i = a.length() - 1; i >= 0; i--) { JSONObject o = a.getJSONObject(i); String w = o.optString("w"); if (w.equals("them") || w.equals("me")) return w + "\n" + o.optString("t") + "\n" + o.optString("tr"); }
        } catch (Exception x) { }
        return "";
    }
    // ================= 📶 Dorong (FCM) — v71 =================
    /** dibangunkan pesan dorong: sambungan yang mungkin sudah mati (mode hemat) dibuka ulang */
    static void bangun() {
        Siaga s = inst; if (s == null) return;
        s.h.post(() -> {
            long now = System.currentTimeMillis();
            if (now - s.lastWake < 8000) return; s.lastWake = now;
            for (String r : new ArrayList<>(s.socks.keySet())) s.closeWs(r);
            s.connect();
        });
    }
    long lastWake = 0;
    static void fcmUbah() { Siaga s = inst; if (s != null) s.h.post(s::fcmDaftar); }
    /** daftarkan token ke semua ruang yang didengar (kotak masuk + grup); diulang bila ruang berubah atau tiap 12 jam */
    void fcmDaftar() {
        try {
            String t = sp(this).getString("fcmTok", ""), site = cfg(this).optString("site");
            if (t.isEmpty() || site.isEmpty() || rooms.isEmpty()) return;
            java.util.List<String> rs = new ArrayList<>(); for (Map.Entry<String, JSONObject> en : rooms.entrySet()) if (en.getValue().optInt("cell") != 1) rs.add(en.getKey()); java.util.Collections.sort(rs);   // petak sekitar tidak didaftarkan ke layanan dorong
            String sig = t + "|" + rs.toString();
            long last = sp(this).getLong("fcmRegT", 0);
            if (sig.equals(sp(this).getString("fcmReg", "")) && System.currentTimeMillis() - last < 12 * 3600 * 1000L) return;
            JSONObject b = new JSONObject().put("t", t).put("rooms", new org.json.JSONArray(rs));
            final String body = b.toString(), fsig = sig;
            new Thread(() -> {
                try {
                    okhttp3.Response r = http.newCall(new Request.Builder().url(site + "/fcm/daftar")
                        .post(okhttp3.RequestBody.create(body, okhttp3.MediaType.parse("application/json"))).build()).execute();
                    if (r.isSuccessful()) sp(this).edit().putString("fcmReg", fsig).putLong("fcmRegT", System.currentTimeMillis()).apply();
                    r.close();
                } catch (Exception x) { }
            }).start();
        } catch (Exception x) { }
    }
    static boolean isLocCmd(String m) {
        String s = " " + m.toLowerCase(java.util.Locale.ROOT).replaceAll("[^\\p{L}\\p{N}]+", " ") + " ";
        return s.matches(".*\\b(kirim|kirimkan|bagikan|bagi|share|send|kasih)\\b.*\\b(lokasi|posisi|location)\\b.*") || s.trim().matches("(lokasi|posisi) (saya|ku|aku)|my location|lokasiku");
    }
    String pl2(String k, String def) { JSONObject l = cfg(this).optJSONObject("lbl"); return l == null ? def : l.optString(k, def); }

    // ================= 🚗 Juru bahasa mobil (v68) =================
    // Dengar bergantian (penumpang ⇄ saya) → terjemahkan di HP (ML Kit, tanpa internet bila modul sudah diunduh)
    // → ucapkan lewat suara mobil. Tiap giliran tampil juga sebagai percakapan di Android Auto; balasan suara
    // dari Android Auto diterjemahkan lalu diucapkan ke penumpang. Suara tidak direkam/disimpan.
    static final String JURU = "juru";
    boolean juruOn = false, juruPause = false; String jMe = "id-ID", jThem = "en-US"; int jTurn = 1, jMiss = 0; JSONObject jLbl = new JSONObject();
    static boolean juru(String json) { Siaga s = inst; if (s == null) return false; s.h.post(() -> s.juruCfg(json)); return true; }
    static String juruState() { Siaga s = inst; return s == null || !s.juruOn ? "off" : s.juruPause ? "pause" : (s.jTurn == 1 ? "them" : "me"); }
    void juruCfg(String json) {
        try {
            JSONObject o = new JSONObject(json);
            String cmd = o.optString("cmd", "on");
            if (cmd.equals("off")) { juruStop(); return; }
            if (cmd.equals("pause")) { juruPause = true; srKill(); juruLog("pause", "", ""); return; }
            if (cmd.equals("swap") || cmd.equals("them") || cmd.equals("me")) {   // v70: pilih siapa bicara sekarang
                jTurn = cmd.equals("swap") ? 1 - jTurn : cmd.equals("them") ? 1 : 0; srKill(); jMiss = 0;
                if (juruOn) { juruPause = false; juruLog("turn", jTurn == 1 ? "them" : "me", ""); h.postDelayed(this::juruNext, 250); }
                return;
            }
            if (cmd.equals("resume")) { if (juruOn && juruPause) { juruPause = false; jMiss = 0; juruLog("resume", "", ""); h.postDelayed(this::juruNext, 300); } return; }
            String oMe = jMe, oThem = jThem;
            jMe = o.optString("me", jMe); jThem = o.optString("them", jThem);
            JSONObject l = o.optJSONObject("lbl"); if (l != null) jLbl = l;
            boolean was = juruOn, lgCh = !oMe.equals(jMe) || !oThem.equals(jThem), wasPause = juruPause; juruOn = true; juruPause = false; jMiss = 0;
            if (was && wasPause) juruPause = true;   // v113: ganti bahasa/label tidak membatalkan jeda
            else if (was && lgCh) { srKill(); juruLog("turn", jTurn == 1 ? "them" : "me", ""); h.postDelayed(this::juruNext, 300); }   // v113: bahasa diganti saat berjalan → dengar ulang dengan bahasa baru
            try { JSONObject keep = new JSONObject(sp(this).getString("juruLast", "{}")).put("me", jMe).put("them", jThem).put("lbl", jLbl); sp(this).edit().putString("juruLast", keep.toString()).apply(); } catch (Exception x) { }
            if (!was) { jTurn = o.optInt("first", 1); sp(this).edit().putString("juruLog", "[]").apply(); juruConv(); h.postDelayed(this::juruNext, 500); }
        } catch (Exception x) { }
    }
    int hearGen = 0;
    void srKill() { hearGen++; if (sr != null) { try { sr.cancel(); sr.destroy(); } catch (Exception x) { } sr = null; } }
    void juruStop() {
        juruOn = false; juruPause = false; srKill();
        convs.remove(JURU);
        try { ((NotificationManager) getSystemService(NOTIFICATION_SERVICE)).cancel("tin", 700000 + (JURU.hashCode() & 0xFFFF)); } catch (Exception x) { }
        juruLog("stop", "", "");
    }
    Conv juruConv() { return conv(JURU, jLbl.optString("title", "🚗 Juru bahasa"), true); }
    void juruNext() {
        if (!juruOn || juruPause) return;
        final boolean them = jTurn == 1; final String lg = them ? jThem : jMe;
        hear(lg, text -> {
            if (!juruOn || juruPause) return;
            if (text != null && text.startsWith("\u0000err:")) {   // pengenal suara bahasa ini tidak tersedia
                juruPause = true; juruLog("err", them ? "them" : "me", text.substring(5));
                juruPost(jLbl.optString("sys", "TalkItNow"), jLbl.optString("noSr", "Pengenal suara untuk bahasa ini belum tersedia di HP. Sambungkan internet atau unduh paket bahasa suara Google, lalu Lanjut."), false);
                return;
            }
            if (text == null || text.trim().isEmpty()) {
                jMiss++;   // v70: diam → tetap giliran yang sama (penumpang tetap diberi kesempatan)
                if (jMiss >= 8) { juruPause = true; juruLog("pause", "", ""); juruPost(jLbl.optString("sys", "TalkItNow"), jLbl.optString("paused", "Juru bahasa dijeda karena tidak ada suara. Balas di sini atau buka aplikasi untuk lanjut."), false); return; }
                h.postDelayed(this::juruNext, 250); return;
            }
            jMiss = 0;
            juruTurn(them, text.trim(), () -> { jTurn = 1 - jTurn; h.postDelayed(this::juruNext, 300); });
        });
    }
    /** satu giliran: terjemahkan, catat, tampilkan di mobil, ucapkan */
    void juruTurn(boolean them, String text, Runnable then) {
        final String src = them ? jThem : jMe, tgt = them ? jMe : jThem;
        juruTr(text, src, tgt, tr -> {
            boolean got = tr != null && !tr.isEmpty();
            juruLog(them ? "them" : "me", text, got ? tr : "");
            juruPost(them ? jLbl.optString("them", "Penumpang") : jLbl.optString("me", "Saya"), text + "\n→ " + (got ? tr : jLbl.optString("noTr", "(belum bisa diterjemahkan)")), !them);
            if (!got) { say(jLbl.optString("noTrSay", "Maaf, terjemahan belum tersedia."), jMe, then); return; }
            say(tr, tgt, then);
        });
    }
    void juruReply(String text) {
        if (!juruOn) { juruOn = true; jTurn = 1; juruConv(); }
        juruPause = true; srKill();
        juruTurn(false, text, () -> { juruPause = false; jTurn = 1; jMiss = 0; h.postDelayed(this::juruNext, 300); });
    }
    void juruPost(String who, String line, boolean mine) {
        Conv cv = juruConv();
        cv.msgs.add(new String[]{mine ? ME : who, line, "" + System.currentTimeMillis()});
        while (cv.msgs.size() > 6) cv.msgs.remove(0);
        try { showConv(cfg(this), cv); } catch (Exception x) { }
    }
    void juruLog(String who, String text, String tr) {
        try {
            android.content.SharedPreferences p = sp(this);
            org.json.JSONArray a = new org.json.JSONArray(p.getString("juruLog", "[]"));
            a.put(new JSONObject().put("w", who).put("t", text).put("tr", tr).put("ts", System.currentTimeMillis()));
            while (a.length() > 40) a.remove(0);
            p.edit().putString("juruLog", a.toString()).apply();
        } catch (Exception x) { }
    }
    interface Heard { void got(String text); }
    /** dengar satu ucapan dalam bahasa lg (berhenti sendiri saat diam ± 1,5 dtk, paling lama 15 dtk) */
    void hear(String lg, Heard cb) { hear(lg, cb, true); }
    void hear(String lg, Heard cb0, boolean offline) {
        try {
            srKill();
            final int gen = hearGen;
            final Heard cb = t -> { if (gen == hearGen) cb0.got(t); };
            if (!android.speech.SpeechRecognizer.isRecognitionAvailable(this)) { h.postDelayed(() -> cb.got("\u0000err:none"), 300); return; }
            sr = android.speech.SpeechRecognizer.createSpeechRecognizer(this);
            final boolean[] once = {false};
            final Runnable timeout = () -> { if (!once[0] && gen == hearGen) { once[0] = true; srKill(); cb0.got(null); } };
            sr.setRecognitionListener(new android.speech.RecognitionListener() {
                public void onReadyForSpeech(android.os.Bundle b) { juruLog("listen", jTurn == 1 ? "them" : "me", ""); }
                public void onBeginningOfSpeech() { }
                public void onRmsChanged(float v) { }
                public void onBufferReceived(byte[] b) { }
                public void onEndOfSpeech() { }
                public void onPartialResults(android.os.Bundle b) { }
                public void onEvent(int t, android.os.Bundle b) { }
                public void onError(int err) {
                    if (once[0]) return; once[0] = true; h.removeCallbacks(timeout);
                    if (gen != hearGen) return;
                    // 12/13 = bahasa tak didukung / paket luring tak ada → coba lagi lewat internet sekali
                    if ((err == 12 || err == 13 || err == 5) && offline) { h.postDelayed(() -> { if (gen == hearGen) hear(lg, cb0, false); }, 150); return; }
                    if (err == 12 || err == 13 || err == 9) { h.post(() -> cb.got("\u0000err:" + err)); return; }
                    h.postDelayed(() -> cb.got(null), err == 8 ? 600 : 150);
                }
                public void onResults(android.os.Bundle b) {
                    if (once[0]) return; once[0] = true; h.removeCallbacks(timeout);
                    java.util.ArrayList<String> r = b.getStringArrayList(android.speech.SpeechRecognizer.RESULTS_RECOGNITION);
                    cb.got(r == null || r.isEmpty() ? null : r.get(0));
                }
            });
            Intent i = new Intent(android.speech.RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE_MODEL, android.speech.RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(android.speech.RecognizerIntent.EXTRA_LANGUAGE, lg)
                .putExtra(android.speech.RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                .putExtra(android.speech.RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
                .putExtra(android.speech.RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1500L);
            sr.startListening(i);
            h.postDelayed(timeout, 15000);
        } catch (Exception x) { h.postDelayed(() -> cb0.got(null), 2000); }
    }
    /** terjemahkan di HP (ML Kit); modul diunduh bila perlu (butuh internet sekali) */
    void juruTr(String text, String src, String tgt, java.util.function.Consumer<String> cb) {
        final boolean[] once = {false};
        final java.util.function.Consumer<String> fin = v -> { if (once[0]) return; once[0] = true; h.post(() -> cb.accept(v)); };
        try {
            final com.google.mlkit.nl.translate.Translator tr = Lens.translator(src.split("-")[0], tgt.split("-")[0]);
            if (tr == null) { fin.accept(null); return; }
            tr.downloadModelIfNeeded()
                .addOnSuccessListener(v -> tr.translate(text).addOnSuccessListener(fin::accept).addOnFailureListener(e -> fin.accept(null)))
                .addOnFailureListener(e -> fin.accept(null));
            h.postDelayed(() -> fin.accept(null), 15000);
        } catch (Throwable x) { fin.accept(null); }
    }

    static void read(String key) {
        Siaga s = inst; if (s == null) return;
        s.h.post(() -> {
            convs.remove(key);
            ((NotificationManager) s.getSystemService(NOTIFICATION_SERVICE)).cancel("tin", 700000 + (key.hashCode() & 0xFFFF));
        });
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
