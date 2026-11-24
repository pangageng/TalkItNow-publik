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
    final Runnable ringTimeout = () -> { if (!ringCid.isEmpty()) { String n = ringName; stopRinging(); missed(n); } };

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
    }

    @Override public void onCreate() {
        super.onCreate();
        inst = this;
        h = new Handler(Looper.getMainLooper());
        http = new OkHttpClient.Builder().pingInterval(25, TimeUnit.SECONDS).retryOnConnectionFailure(true).build();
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
            } catch (Exception e) { }
        }
        for (String r : new ArrayList<>(socks.keySet())) if (!want.containsKey(r)) closeWs(r);
        rooms.clear(); rooms.putAll(want);
        if (want.isEmpty()) return;
        if (sp(this).getLong("last", 0) == 0) sp(this).edit().putLong("last", System.currentTimeMillis()).apply();
        for (String r : want.keySet()) {
            if (socks.containsKey(r)) continue;
            final String room = r;
            Request q = new Request.Builder().url(site.replaceFirst("^http", "ws") + "/relay?r=" + room).build();
            WebSocket w = http.newWebSocket(q, new WebSocketListener() {
                @Override public void onOpen(WebSocket w, Response resp) { netAlive = true; }
                @Override public void onMessage(WebSocket w, String text) {
                    JSONObject e = rooms.get(room); if (e == null) return;
                    for (String l : text.split("\n")) if (!l.isEmpty()) try { if (e.optInt("inbox") == 1) inboxLine(l); else line(l, e); } catch (Exception x) { }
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
        post(env.optString("n", "TalkItNow"), c.optString("dmT", "🔒"), false, "TalkItNow");
        speakDm(c, env.optString("n", "TalkItNow"), env.optString("pk"), env.optString("iv"), env.optString("c"));
    }

    /** buka isi pesan pribadi di HP ini (ECDH P-256 + AES-GCM, sama dengan halaman) lalu bacakan */
    void speakDm(JSONObject c, String name, String pk, String iv, String ct) {
        String head = lbl1(c, "spkDm", "{p}").replace("{p}", name);
        String body = "";
        try { JSONObject in = new JSONObject(dmOpen(c.optJSONObject("dk"), pk, iv, ct)); body = innerText(c, in); } catch (Exception x) { }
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
        if (e.optInt("mute") == 1 && !alert && !t.equals("dm")) return;
        post(name, txt, alert, e.optString("grp", "TalkItNow"));
        if (t.equals("dm")) { JSONObject d = o.optJSONObject("d"); speakDm(c, name, d.optString("pk"), d.optString("iv"), d.optString("c")); }
        else speakMsg(c, name + ". " + txt, o.optString("lg"));
    }

    /** bacakan pesan masuk saat aplikasi tidak di layar (layar mati / aplikasi lain): mode "hs" = hanya bila headset tersambung, "all" = selalu */
    void speakMsg(JSONObject c, String text, String lg) {
        String m = c.optString("spk", "off");
        if (!(m.equals("all") || (m.equals("hs") && Tools.headsetOn(this)))) return;
        final String say = text.length() > 1000 ? text.substring(0, 1000) : text;
        h.post(() -> {
            if (tts == null) {
                tts = new android.speech.tts.TextToSpeech(getApplicationContext(), st -> { ttsOk = st == android.speech.tts.TextToSpeech.SUCCESS; if (ttsOk) speakNow(say, lg); });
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
            if (tts != null) tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                @Override public void onStart(String id) { }
                @Override public void onDone(String id) { focusOff(); }
                @Override public void onError(String id) { focusOff(); }
            });
        } catch (Exception x) { }
    }
    void focusOff() {
        try { if (tts != null && tts.isSpeaking()) return; AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE); if (Build.VERSION.SDK_INT >= 26 && afr != null) am.abandonAudioFocusRequest(afr); else am.abandonAudioFocus(null); } catch (Exception x) { }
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
            String id = Base64.encodeToString(rb, Base64.URL_SAFE | Base64.NO_WRAP | Base64.NO_PADDING).replaceAll("[^A-Za-z0-9]", "x");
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
        stopRinging();
        closeAll();
        try { if (tts != null) tts.shutdown(); } catch (Exception x) { }
        super.onDestroy();
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
