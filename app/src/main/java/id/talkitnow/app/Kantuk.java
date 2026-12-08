package id.talkitnow.app;

import android.Manifest;
import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.media.AudioManager;
import android.media.Image;
import android.media.ImageReader;
import android.media.ToneGenerator;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.speech.tts.TextToSpeech;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetector;
import com.google.mlkit.vision.face.FaceDetectorOptions;

import org.json.JSONObject;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;

/**
 * v97 (§106) Sensor kantuk: kamera depan menilai mata & kepala pengemudi di HP (ML Kit, tanpa internet).
 * Tidak ada gambar yang disimpan atau dikirim — setiap bingkai langsung dibuang setelah dinilai.
 * Mode "cek": 10 detik memastikan wajah terlihat & mata terbuka (syarat menerima order / mulai jalan).
 * Mode "jalan": terus menilai selama perjalanan; peringatan bertingkat:
 *   l1 = tanda lelah (bunyi pendek + getar + suara), l2 = berhenti & istirahat (suara tegas, berulang),
 *   l3 = mata terpejam ≥ 1,5 detik / kepala jatuh (alarm keras + getar terus sampai mata terbuka).
 * Alat bantu, bukan alat medis.
 */
public class Kantuk extends Service {
    static Kantuk inst;
    static WebView web;
    static final String CH = "kantuk", CH2 = "kantuk_awas";

    Handler ui, bg; HandlerThread bgT;
    CameraDevice cam; CameraCaptureSession ses; ImageReader ir; FaceDetector det;
    TextToSpeech tts; boolean ttsOk = false; ToneGenerator tone; Vibrator vib;
    JSONObject cfg = new JSONObject();
    String mode = "cek";
    int sensorOri = 270; volatile boolean busy = false; long lastF = 0, t0 = 0;

    // penilaian
    final List<Float> calib = new ArrayList<>();
    float thr = 0.3f, base = -1f;
    int frames = 0, faceFrames = 0, openFrames = 0;
    long closedSince = 0, lastFace = 0, lastOpen = 0, openSince = 0;
    final ArrayDeque<long[]> win = new ArrayDeque<>();      // [waktu, terpejam?1:0, lama bingkai ms]
    final ArrayDeque<Long> longBlinks = new ArrayDeque<>(), l1Hist = new ArrayDeque<>();
    long cdL1 = 0, cdL2 = 0, lastEmit = 0; boolean alarm = false, nfSent = false; int micro = 0;
    int restMin = 0; long restAt = 0;
    volatile boolean sim = false;
    volatile int okFrames = 0, failFrames = 0; volatile String lastErr = ""; boolean cekDone = false;
    /** v101: cek 10 detik tidak boleh menggantung — bila tidak ada bingkai yang berhasil dinilai, beri hasil "gagal" dengan alasannya */
    final Runnable cekGuard = new Runnable() { @Override public void run() {
        if (!"cek".equals(mode) || cekDone) return;
        try { emit(new JSONObject().put("st", "cek_gagal").put("why", okFrames == 0 ? (failFrames > 0 ? "model" : "kamera") : "lambat").put("m", "cek").put("err", lastErr)); } catch (Exception e) { }
        cekDone = true; stopSelf();
    } };      // v99: pengingat istirahat terjadwal (menit menyetir)
    final Runnable restLoop = new Runnable() { @Override public void run() {
        long now = System.currentTimeMillis();
        if ("jalan".equals(mode) && restAt > 0 && now >= restAt) {
            restAt = now + restMin * 60000L;
            String t = cfg.optString("t4", "Sudah waktunya istirahat. Berhentilah di tempat aman lima belas menit.");
            if (tone != null) tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 500); buzz(new long[]{0, 400, 200, 400}, -1); say(t); notifyHigh(t);
            emit("rest");
        }
        ui.postDelayed(this, 60000);
    } };

    /* ================= jembatan halaman ================= */
    public static class Bridge {
        final Activity act;
        Bridge(Activity a, WebView w) { act = a; web = w; }
        @JavascriptInterface public boolean available() {
            try { CameraManager cm = (CameraManager) act.getSystemService(Context.CAMERA_SERVICE);
                for (String id : cm.getCameraIdList()) { Integer f = cm.getCameraCharacteristics(id).get(CameraCharacteristics.LENS_FACING); if (f != null && f == CameraCharacteristics.LENS_FACING_FRONT) return true; }
            } catch (Exception e) { }
            return false;
        }
        /** cfg JSON: m ("cek"|"jalan"), lanjut (1: setelah cek lolos langsung mode jalan), lang, t1, t2, t3, tn (teks notifikasi) */
        @JavascriptInterface public String start(String cfg) {
            if (act.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
                act.runOnUiThread(() -> act.requestPermissions(new String[]{Manifest.permission.CAMERA}, 11));
                return "izin";
            }
            Intent i = new Intent(act, Kantuk.class).putExtra("cfg", cfg == null ? "{}" : cfg);
            try { if (Build.VERSION.SDK_INT >= 26) act.startForegroundService(i); else act.startService(i); } catch (Exception e) { return "gagal"; }
            return "ok";
        }
        @JavascriptInterface public void stop() { act.stopService(new Intent(act, Kantuk.class)); }
        @JavascriptInterface public void quiet() { Kantuk k = inst; if (k != null) k.ui.post(k::alarmOff); }
        @JavascriptInterface public boolean running() { return inst != null; }
        /** v103: uji — foto (data URL) dinilai penilai wajah yang sama, lalu dialirkan ke logika cek/kantuk dengan waktu tiruan.
            json: {seq:[{img:"data:image/jpeg;base64,...", ms:11000}, ...]} → kabar "ujiImg" per foto, "ujiDone" di akhir. */
        @JavascriptInterface public String uji(String json) { Kantuk k = inst; if (k == null) return "mati"; k.bg.post(() -> k.simRun(json)); return "ok"; }
        /** v99: pengemudi menekan "Saya sudah istirahat" → pengingat istirahat dihitung ulang */
        @JavascriptInterface public void restReset() { Kantuk k = inst; if (k != null) k.ui.post(() -> k.restAt = k.restMin > 0 ? System.currentTimeMillis() + k.restMin * 60000L : 0); }
    }

    static void emit(JSONObject o) {
        WebView w = web; if (w == null) return;
        String s = o.toString();
        w.post(() -> w.evaluateJavascript("window.kantukIn&&window.kantukIn(" + JSONObject.quote(s) + ")", null));
    }
    void emit(String st) { try { JSONObject o = new JSONObject().put("st", st).put("m", mode).put("pc", Math.round(perclos() * 100)).put("ms", micro); if (base >= 0) o.put("b", Math.round(base * 100)); if (lastEye >= 0) o.put("e", Math.round(lastEye * 100)); emit(o); } catch (Exception e) { } }

    /* ================= layanan ================= */
    @Override public IBinder onBind(Intent i) { return null; }

    @Override public void onCreate() {
        super.onCreate(); inst = this; ui = new Handler(Looper.getMainLooper());
        bgT = new HandlerThread("kantuk"); bgT.start(); bg = new Handler(bgT.getLooper());
        vib = (Vibrator) getSystemService(VIBRATOR_SERVICE);
        try { tone = new ToneGenerator(AudioManager.STREAM_ALARM, 100); } catch (Exception e) { tone = null; }
        det = FaceDetection.getClient(new FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_FAST)
            .setClassificationMode(FaceDetectorOptions.CLASSIFICATION_MODE_ALL)
            .setMinFaceSize(0.2f).build());
    }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        try { cfg = new JSONObject(i != null && i.getStringExtra("cfg") != null ? i.getStringExtra("cfg") : "{}"); } catch (Exception e) { cfg = new JSONObject(); }
        String m = cfg.optString("m", "cek");
        boolean fresh = cam == null;
        mode = m; foreground();
        if (tts == null) tts = new TextToSpeech(this, s -> { if (s == TextToSpeech.SUCCESS) { ttsOk = true; try { tts.setLanguage(Locale.forLanguageTag(cfg.optString("lang", "id"))); } catch (Exception e) { } } });
        if (fresh || "cek".equals(m)) resetScore(!"jalan".equals(m) || base < 0);
        if ("cek".equals(m)) { cekDone = false; okFrames = 0; failFrames = 0; ui.removeCallbacks(cekGuard); ui.postDelayed(cekGuard, 16000); }
        if (fresh) openCam();
        int rm = Math.max(0, cfg.optInt("rest", 0));
        if (rm != restMin || fresh) { restMin = rm; restAt = rm > 0 ? System.currentTimeMillis() + rm * 60000L : 0; }
        ui.removeCallbacks(restLoop); ui.postDelayed(restLoop, 60000);
        emit("cek".equals(m) ? "cal" : "on");
        return START_NOT_STICKY;
    }

    void foreground() {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) {
            nm.createNotificationChannel(new NotificationChannel(CH, "Sensor kantuk", NotificationManager.IMPORTANCE_LOW));
            NotificationChannel c2 = new NotificationChannel(CH2, "Peringatan kantuk", NotificationManager.IMPORTANCE_HIGH); c2.setBypassDnd(true); nm.createNotificationChannel(c2);
        }
        PendingIntent pi = PendingIntent.getActivity(this, 11, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle("😴 TalkItNow").setContentText(cfg.optString("tn", "Sensor kantuk aktif — kamera depan menilai mata, tidak ada yang direkam."))
         .setOngoing(true).setContentIntent(pi);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 30) startForeground(12, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA); else startForeground(12, n);
        } catch (Exception e) { emit("gagal_latar"); stopSelf(); }
    }

    void resetScore(boolean recal) {
        frames = 0; faceFrames = 0; openFrames = 0; t0 = System.currentTimeMillis(); closedSince = 0; lastFace = t0; lastOpen = t0; nfSent = false;
        win.clear(); longBlinks.clear();
        if (recal) { calib.clear(); base = -1f; thr = 0.3f; }
    }

    int rotation() {
        int r = 0;
        try { WindowManager wm = (WindowManager) getSystemService(WINDOW_SERVICE); int d = wm.getDefaultDisplay().getRotation(); r = d == Surface.ROTATION_90 ? 90 : d == Surface.ROTATION_180 ? 180 : d == Surface.ROTATION_270 ? 270 : 0; } catch (Exception e) { }
        return (sensorOri + r) % 360;     // kamera depan
    }

    void openCam() {
        try {
            CameraManager cm = (CameraManager) getSystemService(CAMERA_SERVICE); String fid = null;
            for (String c : cm.getCameraIdList()) { CameraCharacteristics ch = cm.getCameraCharacteristics(c); Integer f = ch.get(CameraCharacteristics.LENS_FACING);
                if (f != null && f == CameraCharacteristics.LENS_FACING_FRONT) { fid = c; Integer so = ch.get(CameraCharacteristics.SENSOR_ORIENTATION); if (so != null) sensorOri = so; break; } }
            if (fid == null) { emit("tanpa_kamera"); stopSelf(); return; }
            ir = ImageReader.newInstance(640, 480, ImageFormat.YUV_420_888, 2);
            ir.setOnImageAvailableListener(r -> {
                Image im; try { im = r.acquireLatestImage(); } catch (Exception e) { return; }
                if (im == null) return;
                long now = System.currentTimeMillis();
                if (sim || busy || now - lastF < 180) { im.close(); return; }   // ± 5 bingkai per detik: cukup & hemat baterai
                busy = true; long dt = lastF == 0 ? 200 : Math.min(1000, now - lastF); lastF = now;
                InputImage in;
                try { in = InputImage.fromMediaImage(im, rotation()); } catch (Exception e) { im.close(); busy = false; return; }
                det.process(in)
                    .addOnSuccessListener(L -> { okFrames++; judge(L, now, dt); })
                    .addOnFailureListener(e -> { failFrames++; lastErr = String.valueOf(e.getMessage()); })
                    .addOnCompleteListener(t -> { try { im.close(); } catch (Exception e) { } busy = false; });
            }, bg);
            if (checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) { emit("izin"); stopSelf(); return; }
            cm.openCamera(fid, new CameraDevice.StateCallback() {
                @Override public void onOpened(CameraDevice d) {
                    cam = d;
                    try {
                        d.createCaptureSession(Arrays.asList(ir.getSurface()), new CameraCaptureSession.StateCallback() {
                            @Override public void onConfigured(CameraCaptureSession s) {
                                ses = s;
                                try { CaptureRequest.Builder rb = d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW); rb.addTarget(ir.getSurface()); s.setRepeatingRequest(rb.build(), null, bg); }
                                catch (Exception e) { emit("gagal_kamera"); }
                            }
                            @Override public void onConfigureFailed(CameraCaptureSession s) { emit("gagal_kamera"); }
                        }, bg);
                    } catch (Exception e) { emit("gagal_kamera"); }
                }
                @Override public void onDisconnected(CameraDevice d) { try { d.close(); } catch (Exception e) { } cam = null; emit("kamera_dipakai"); }
                @Override public void onError(CameraDevice d, int err) { try { d.close(); } catch (Exception e) { } cam = null; emit("kamera_dipakai"); }
            }, bg);
        } catch (Exception e) { emit("gagal_kamera"); }
    }

    float perclos() {
        long tot = 0, cl = 0; for (long[] w : win) { tot += w[2]; if (w[1] == 1) cl += w[2]; }
        return tot < 1 ? 0f : (float) cl / tot;
    }

    /** dinilai di utas latar; peringatan dijalankan di utas utama */
    void judge(List<Face> L, long now, long dt) {
        frames++;
        Face f = null; for (Face x : L) if (f == null || x.getBoundingBox().width() > f.getBoundingBox().width()) f = x;
        Float le = f == null ? null : f.getLeftEyeOpenProbability(), re = f == null ? null : f.getRightEyeOpenProbability();
        if (f == null || le == null || re == null) {
            if (now - lastFace > 4000 && !nfSent) { nfSent = true; emit("nf"); }
            if ("cek".equals(mode)) { live(now, false, -1); checkDone(now); }
            return;
        }
        faceFrames++; lastFace = now; if (nfSent) { nfSent = false; emit("on"); }
        /* v102: pakai mata yang paling terbuka (kacamata/pantulan sering membuat satu mata salah terbaca); terpejam = keduanya terpejam */
        float eye = Math.max(le, re), pitch = f.getHeadEulerAngleX(); lastEye = eye;
        if ("cek".equals(mode) || base < 0) calib.add(eye);
        if (base < 0 && !"cek".equals(mode) && calib.size() >= 30) calibrate();      // berjalan tanpa cek: kalibrasi dari 30 bingkai pertama
        if ("cek".equals(mode)) { live(now, true, eye); checkDone(now); return; }
        boolean closed = eye < thr || pitch < -25f;
        win.addLast(new long[]{now, closed ? 1 : 0, dt}); while (!win.isEmpty() && now - win.peekFirst()[0] > 60000) win.pollFirst();
        while (!longBlinks.isEmpty() && now - longBlinks.peekFirst() > 60000) longBlinks.pollFirst();
        while (!l1Hist.isEmpty() && now - l1Hist.peekFirst() > 900000) l1Hist.pollFirst();
        if (closed) { if (closedSince == 0) closedSince = now; openSince = 0; }
        else {
            if (closedSince > 0) { long d = now - closedSince; if (d >= 400) longBlinks.addLast(now); openSince = now; }
            closedSince = 0; lastOpen = now; if (openSince == 0) openSince = now;
            if (alarm && now - openSince >= 800) ui.post(() -> { if (alarm){ alarmOff(); emit("ok3"); } });   // mata terbuka ± 1 detik → alarm berhenti
        }
        long run = closedSince == 0 ? 0 : now - closedSince;
        if (run >= 1500 && !alarm) { micro++; ui.post(this::alarmOn); emit("l3"); return; }
        boolean enough = now - t0 > 30000;
        float pc = perclos();
        if (enough && now > cdL2 && (pc > 0.20f || longBlinks.size() >= 5 || l1Hist.size() >= 2 || micro > 0 && now - t0 > 0 && pc > 0.12f)) {
            cdL2 = now + 180000; cdL1 = now + 120000; l1Hist.clear();
            ui.post(() -> warn(2)); emit("l2"); return;
        }
        if (enough && now > cdL1 && (pc > 0.12f || longBlinks.size() >= 3)) {
            cdL1 = now + 120000; l1Hist.addLast(now);
            ui.post(() -> warn(1)); emit("l1"); return;
        }
        if (now - lastEmit > 2000) { lastEmit = now; emit("on"); }
    }

    float lastEye = -1; long lastLive = 0;
    void simRun(String json) {
        sim = true;
        try {
            org.json.JSONArray seq = new JSONObject(json).getJSONArray("seq"); long now = System.currentTimeMillis(); t0 = now; lastLive = 0;
            for (int i = 0; i < seq.length(); i++) {
                JSONObject it = seq.getJSONObject(i); String d = it.getString("img"); byte[] b = android.util.Base64.decode(d.substring(d.indexOf(',') + 1), android.util.Base64.DEFAULT);
                android.graphics.Bitmap bm = android.graphics.BitmapFactory.decodeByteArray(b, 0, b.length);
                List<Face> L = com.google.android.gms.tasks.Tasks.await(det.process(InputImage.fromBitmap(bm, 0)));
                JSONObject r = new JSONObject().put("st", "ujiImg").put("i", i).put("n", L.size());
                if (!L.isEmpty()) { Face f = L.get(0); r.put("le", f.getLeftEyeOpenProbability() == null ? -1 : f.getLeftEyeOpenProbability()).put("re", f.getRightEyeOpenProbability() == null ? -1 : f.getRightEyeOpenProbability()); }
                emit(r);
                for (long t = 0; t < it.optLong("ms", 1000); t += 200) { now += 200; judge(L, now, 200); }
            }
            emit(new JSONObject().put("st", "ujiDone"));
        } catch (Exception e) { try { emit(new JSONObject().put("st", "ujiErr").put("err", String.valueOf(e))); } catch (Exception x) { } }
        sim = false;
    }
    /** v102: kabar langsung selama cek (wajah terlihat? seberapa terbuka mata?) agar pengguna tahu sensor bekerja */
    void live(long now, boolean face, float eye) {
        if (now - lastLive < 450) return; lastLive = now;
        try { emit(new JSONObject().put("st", "lv").put("f", face ? 1 : 0).put("e", eye < 0 ? -1 : Math.round(eye * 100)).put("t", Math.max(0, 10 - (now - t0) / 1000))); } catch (Exception e) { }
    }
    void calibrate() {
        List<Float> c = new ArrayList<>(calib); Collections.sort(c); base = c.isEmpty() ? -1 : c.get(c.size() / 2);
        thr = base < 0 ? 0.3f : Math.max(0.08f, Math.min(0.4f, base * 0.5f));
    }
    void checkDone(long now) {
        if (now - t0 < 10000 || cekDone) return;
        cekDone = true; ui.removeCallbacks(cekGuard);
        calibrate();
        /* lolos bila wajah terlihat di sebagian besar bingkai dan mata terbaca terbuka (dibandingkan mata orang itu sendiri, bukan angka tetap) */
        boolean ok = frames >= 10 && faceFrames >= frames * 0.5 && base >= 0.2f;
        String why = frames < 10 ? "lambat" : faceFrames < frames * 0.5 ? "wajah" : base < 0.2f ? "mata" : "";
        if (ok && cfg.optInt("lanjut", 0) == 1) { mode = "jalan"; resetScore(false); try { emit(new JSONObject().put("st", "cek_ok").put("m", "jalan").put("b", Math.round(base * 100))); } catch (Exception e) { } return; }
        try { emit(new JSONObject().put("st", ok ? "cek_ok" : "cek_gagal").put("why", why).put("m", "cek").put("b", Math.round(Math.max(base, 0) * 100))); } catch (Exception e) { }
        ui.post(this::stopSelf);
    }

    /* ================= peringatan ================= */
    void say(String t) { if (ttsOk && t != null && !t.isEmpty()) try { tts.speak(t, TextToSpeech.QUEUE_FLUSH, null, "kantuk"); } catch (Exception e) { } }
    void buzz(long[] p, int rep) {
        if (vib == null) return;
        try { if (Build.VERSION.SDK_INT >= 26) vib.vibrate(VibrationEffect.createWaveform(p, rep)); else vib.vibrate(p, rep); } catch (Exception e) { }
    }
    void notifyHigh(String t) {
        try {
            NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
            PendingIntent pi = PendingIntent.getActivity(this, 12, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH2) : new Notification.Builder(this);
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle("😴 TalkItNow").setContentText(t).setAutoCancel(true).setContentIntent(pi).setCategory(Notification.CATEGORY_ALARM);
            nm.notify(13, b.build());
        } catch (Exception e) { }
    }
    void warn(int lv) {
        if (lv == 1) { if (tone != null) tone.startTone(ToneGenerator.TONE_PROP_BEEP2, 400); buzz(new long[]{0, 300, 150, 300}, -1); say(cfg.optString("t1", "Tanda lelah. Buka jendela, minum air, dan bersiaplah berhenti.")); }
        else { if (tone != null) tone.startTone(ToneGenerator.TONE_CDMA_ALERT_CALL_GUARD, 900); buzz(new long[]{0, 600, 200, 600, 200, 600}, -1);
            String t = cfg.optString("t2", "Anda tampak mengantuk. Berhentilah di tempat aman dan istirahat lima belas menit."); say(t); notifyHigh(t); }
    }
    final Runnable loop = new Runnable() { @Override public void run() {
        if (!alarm) return;
        if (tone != null) tone.startTone(ToneGenerator.TONE_CDMA_EMERGENCY_RINGBACK, 900);
        ui.postDelayed(this, 1000);
    } };
    void alarmOn() {
        if (alarm) return; alarm = true;
        try { AudioManager am = (AudioManager) getSystemService(AUDIO_SERVICE); int mx = am.getStreamMaxVolume(AudioManager.STREAM_ALARM); if (am.getStreamVolume(AudioManager.STREAM_ALARM) < mx * 0.8) am.setStreamVolume(AudioManager.STREAM_ALARM, (int) (mx * 0.9), 0); } catch (Exception e) { }
        buzz(new long[]{0, 800, 200}, 0); ui.post(loop);
        notifyHigh(cfg.optString("t3", "BANGUN! Mata terpejam terlalu lama."));
        ui.postDelayed(() -> { if (alarm) say(cfg.optString("t3", "Bangun! Mata terpejam terlalu lama.")); }, 1200);
    }
    void alarmOff() {
        if (!alarm) return; alarm = false; ui.removeCallbacks(loop);
        try { if (tone != null) tone.stopTone(); } catch (Exception e) { } try { if (vib != null) vib.cancel(); } catch (Exception e) { }
        say(cfg.optString("t2", "Berhentilah di tempat aman dan istirahat."));
        cdL2 = System.currentTimeMillis() + 180000;
    }

    @Override public void onDestroy() {
        alarm = false; ui.removeCallbacks(loop); ui.removeCallbacks(restLoop); ui.removeCallbacks(cekGuard);
        try { if (vib != null) vib.cancel(); } catch (Exception e) { }
        try { if (ses != null) ses.close(); } catch (Exception e) { } try { if (cam != null) cam.close(); } catch (Exception e) { } try { if (ir != null) ir.close(); } catch (Exception e) { }
        try { det.close(); } catch (Exception e) { } try { if (tts != null) tts.shutdown(); } catch (Exception e) { } try { if (tone != null) tone.release(); } catch (Exception e) { }
        try { bgT.quitSafely(); } catch (Exception e) { }
        cam = null; inst = null;
        emit("off");
        super.onDestroy();
    }
}
