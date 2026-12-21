package id.talkitnow.app;

import android.app.Activity;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.util.Base64;
import android.webkit.JavascriptInterface;

import androidx.core.content.FileProvider;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;

/** Alat bantu: bagikan kartu/teks ke aplikasi lain, mode siaga, dan tampilan panggilan masuk. */
public class Tools {
    final Activity act;

    Tools(Activity a) { act = a; }

    /** Bagikan teks, dan gambar kartu (dataURL PNG/JPEG) bila ada, lewat menu Bagikan Android. */
    static String safeName(String n) { n = n == null ? "berkas" : n.replaceAll("[\\\\/:*?\"<>|\\p{Cntrl}]", "_"); return n.isEmpty() ? "berkas" : (n.length() > 100 ? n.substring(n.length() - 100) : n); }

    /** Buka berkas obrolan (PDF, DOC, XLS, APK, …) dengan aplikasi yang sesuai di HP. */
    /** Huruf latin untuk huruf asing (Android 10+, ICU bawaan). Tidak dipakai untuk kanji Jepang. */
    @JavascriptInterface public String latin(String text) {
        if (Build.VERSION.SDK_INT < 29 || text == null) return "";
        try { return android.icu.text.Transliterator.getInstance("Any-Latin; Latin-ASCII").transliterate(text); } catch (Exception e) { return ""; }
    }
    /** Tambah ke kalender HP (aplikasi kalender bawaan); false bila tidak ada aplikasi kalender. */
    @JavascriptInterface public boolean calendar(String title, String desc, double start, double end, boolean daily) {
        try {
            Intent i = new Intent(Intent.ACTION_INSERT).setData(android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, (long) start)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, (long) end)
                .putExtra(android.provider.CalendarContract.Events.TITLE, title)
                .putExtra(android.provider.CalendarContract.Events.DESCRIPTION, desc)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            if (daily) i.putExtra(android.provider.CalendarContract.Events.RRULE, "FREQ=DAILY");
            act.startActivity(i);
            return true;
        } catch (Exception e) { return false; }
    }
    /** headset (Bluetooth / kabel / USB) sedang tersambung? */
    static boolean headsetOn(android.content.Context c) {
        try {
            android.media.AudioManager am = (android.media.AudioManager) c.getSystemService(android.content.Context.AUDIO_SERVICE);
            for (android.media.AudioDeviceInfo d : am.getDevices(android.media.AudioManager.GET_DEVICES_OUTPUTS)) {
                int t = d.getType();
                if (t == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_A2DP || t == android.media.AudioDeviceInfo.TYPE_BLUETOOTH_SCO || t == android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET
                    || t == android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES || t == android.media.AudioDeviceInfo.TYPE_USB_HEADSET || (Build.VERSION.SDK_INT >= 31 && t == android.media.AudioDeviceInfo.TYPE_BLE_HEADSET)) return true;
            }
        } catch (Exception e) { }
        return false;
    }
    @JavascriptInterface public boolean headset() { return headsetOn(act); }
    @JavascriptInterface public void openFile(String b64, String name, String mime) {
        try {
            File dir = new File(act.getCacheDir(), "foto"); dir.mkdirs();
            File f = new File(dir, safeName(name));
            try (FileOutputStream o = new FileOutputStream(f)) { o.write(Base64.decode(b64, Base64.DEFAULT)); }
            Uri u = FileProvider.getUriForFile(act, act.getPackageName() + ".foto", f);
            String mt = mime == null || mime.isEmpty() ? android.webkit.MimeTypeMap.getSingleton().getMimeTypeFromExtension(android.webkit.MimeTypeMap.getFileExtensionFromUrl(f.getName().toLowerCase())) : mime;
            if (f.getName().toLowerCase().endsWith(".apk")) mt = "application/vnd.android.package-archive";
            Intent v = new Intent(Intent.ACTION_VIEW).setDataAndType(u, mt == null ? "*/*" : mt).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            act.runOnUiThread(() -> { try { act.startActivity(Intent.createChooser(v, null)); } catch (Exception e) { } });
        } catch (Exception e) { }
    }

    /** Simpan berkas obrolan ke folder Unduhan (Download/TalkItNow). */
    @JavascriptInterface public boolean saveFile(String b64, String name, String mime) {
        try {
            byte[] data = Base64.decode(b64, Base64.DEFAULT);
            if (Build.VERSION.SDK_INT >= 29) {
                android.content.ContentValues cv = new android.content.ContentValues();
                cv.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, safeName(name));
                if (mime != null && !mime.isEmpty()) cv.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime);
                cv.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS + "/TalkItNow");
                Uri u = act.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                if (u == null) return false;
                try (java.io.OutputStream o = act.getContentResolver().openOutputStream(u)) { o.write(data); }
                return true;
            }
            File dir = new File(android.os.Environment.getExternalStoragePublicDirectory(android.os.Environment.DIRECTORY_DOWNLOADS), "TalkItNow"); dir.mkdirs();
            try (FileOutputStream o = new FileOutputStream(new File(dir, safeName(name)))) { o.write(data); }
            return true;
        } catch (Exception e) { return false; }
    }

    /** Kirim file aplikasi ini sendiri ke HP lain (Quick Share / Bluetooth), tanpa internet. */
    @JavascriptInterface public void shareApk() {
        new Thread(() -> {
            try {
                File src = new File(act.getApplicationInfo().sourceDir);
                File dir = new File(act.getCacheDir(), "foto"); dir.mkdirs();
                File f = new File(dir, "TalkItNow.apk");
                try (FileInputStream in = new FileInputStream(src); FileOutputStream o = new FileOutputStream(f)) {
                    byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n);
                }
                Uri u = FileProvider.getUriForFile(act, act.getPackageName() + ".foto", f);
                Intent s = new Intent(Intent.ACTION_SEND);
                s.setType("application/vnd.android.package-archive");
                s.putExtra(Intent.EXTRA_STREAM, u);
                s.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                act.runOnUiThread(() -> { try { act.startActivity(Intent.createChooser(s, "TalkItNow")); } catch (Exception e) { } });
            } catch (Exception e) { }
        }).start();
    }

    @JavascriptInterface public void share(String text, String dataUrl, String fileName) {
        act.runOnUiThread(() -> {
            try {
                Intent s = new Intent(Intent.ACTION_SEND);
                if (text != null && !text.isEmpty()) s.putExtra(Intent.EXTRA_TEXT, text);
                if (dataUrl != null && dataUrl.startsWith("data:")) {
                    byte[] b = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
                    File dir = new File(act.getCacheDir(), "foto"); dir.mkdirs();
                    String mt = dataUrl.startsWith("data:application/pdf") ? "application/pdf" : dataUrl.startsWith("data:image/png") ? "image/png" : "image/jpeg";
                    String fn = (fileName == null || fileName.isEmpty() ? "kartu" : fileName.replaceAll("[^A-Za-z0-9_-]", "_")) + (mt.equals("application/pdf") ? ".pdf" : mt.equals("image/png") ? ".png" : ".jpg");
                    File f = new File(dir, fn);
                    try (FileOutputStream o = new FileOutputStream(f)) { o.write(b); }
                    Uri u = FileProvider.getUriForFile(act, act.getPackageName() + ".foto", f);
                    s.setType(mt);
                    s.putExtra(Intent.EXTRA_STREAM, u);
                    s.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } else s.setType("text/plain");
                act.startActivity(Intent.createChooser(s, null));
            } catch (Exception e) { }
        });
    }

    /** Pengaturan siaga latar belakang dari halaman (ruang, kunci grup, nama, label pemberitahuan). */
    @JavascriptInterface public void standby(String json) {
        Siaga.configure(act, json);
        boolean on = false; try { on = new org.json.JSONObject(json).optBoolean("on", false); } catch (Exception e) { }
        keepAlive(on);
    }

    /** Jalur suara (v59): mikrofon headset untuk dengar, kalimat untuk lawan bicara lewat speaker HP, bahasa saya. */
    @JavascriptInterface public void audioPref(boolean hsMic, boolean spkOut, String myLang) {
        Siaga.sp(act).edit().putBoolean("hsMic", hsMic).putBoolean("spkOut", spkOut).putString("myLang", myLang == null ? "id" : myLang).apply();
    }

    /** Jawaban suara yang dikirim layanan saat aplikasi tertutup (Mode Pendamping): diserahkan sekali ke halaman agar tampil di obrolan. */
    @JavascriptInterface public String takeMine() {
        synchronized (Siaga.class) {
            android.content.SharedPreferences p = Siaga.sp(act);
            String v = p.getString("mine", "[]");
            p.edit().remove("mine").apply();
            return v;
        }
    }

    /** Uji Mode Pendamping di HP ini: bacakan contoh, tanya "ingin menjawab?", rekam — tidak mengirim apa pun. */
    @JavascriptInterface public boolean pendTest(String text) { return Siaga.test(text); }

    /** Apakah layanan siaga sedang tersambung ke perantara internet. */
    @JavascriptInterface public boolean standbyNet() { return Siaga.netAlive; }

    /** Panggilan masuk yang diterima layanan saat aplikasi tertutup (diserahkan sekali ke halaman). */
    @JavascriptInterface public String takePending() {
        android.content.SharedPreferences p = Siaga.sp(act);
        String l = p.getString("pend", "");
        long t = p.getLong("pendT", 0);
        p.edit().remove("pend").apply();
        return System.currentTimeMillis() - t < 60000 ? l : "";
    }

    @JavascriptInterface public boolean batteryOk() {
        if (Build.VERSION.SDK_INT < 23) return true;
        android.os.PowerManager pm = (android.os.PowerManager) act.getSystemService(Activity.POWER_SERVICE);
        return pm != null && pm.isIgnoringBatteryOptimizations(act.getPackageName());
    }

    @JavascriptInterface public void askBattery() {
        act.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT < 23) return;
            try { act.startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + act.getPackageName()))); }
            catch (Exception e) { try { act.startActivity(new Intent(android.provider.Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS)); } catch (Exception e2) { } }
        });
    }

    /** Layar izin "mulai otomatis" (Xiaomi, Oppo, Vivo, Huawei); bila tidak ada, buka info aplikasi. */
    @JavascriptInterface public void autostart() {
        act.runOnUiThread(() -> {
            String[][] c = {
                {"com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity"},
                {"com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity"},
                {"com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity"},
                {"com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"},
                {"com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"},
                {"com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"},
                {"com.samsung.android.lool", "com.samsung.android.sm.ui.battery.BatteryActivity"}};
            for (String[] x : c) {
                try { act.startActivity(new Intent().setComponent(new android.content.ComponentName(x[0], x[1])).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return; } catch (Exception e) { }
            }
            try { act.startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + act.getPackageName()))); } catch (Exception e) { }
        });
    }

    /** 🚗 Juru bahasa mobil (v68): perintah ke layanan latar — {cmd:on|pause|resume|swap|off, me, them, first, lbl}.
     *  Layanan dinyalakan dulu bila belum (mikrofon di latar harus dimulai saat aplikasi terbuka). */
    @JavascriptInterface public boolean juru(String json) {
        boolean start = false; try { start = "on".equals(new org.json.JSONObject(json).optString("cmd", "on")); } catch (Exception e) { }
        if (start && Siaga.inst == null) keepAlive(true);
        final int[] n = {0};
        final Runnable[] r = new Runnable[1];
        r[0] = () -> { if (Siaga.juru(json)) return; if (++n[0] < 20) act.getWindow().getDecorView().postDelayed(r[0], 250); };
        act.runOnUiThread(r[0]);
        return true;
    }
    /** v71: pasang layanan dorong Google dengan pengaturan dari server */
    @JavascriptInterface public boolean fcmInit(String json) { return Dorong.init(act.getApplicationContext(), json); }
    @JavascriptInterface public boolean fcmReady() { return !Siaga.sp(act).getString("fcmTok", "").isEmpty(); }
    /** v72: token dorong HP ini (hanya untuk uji dari Pengaturan; tidak pernah ditampilkan) + kapan tanda terakhir diterima */
    /** v85: ringkasan Tumpangan untuk layar Android Auto (pengemudi) — diisi halaman, dibaca Mobil.java */
    @JavascriptInterface public void carRide(String json) { if (json != null && json.length() < 60000) { Mobil.RIDE = json; Siaga.sp(act).edit().putString("carRide", json).apply(); } }
    /** v85: perintah dari layar mobil yang belum sempat dijalankan halaman (diambil sekali) */
    @JavascriptInterface public String carRideQ() { String q = Siaga.sp(act).getString("carRideQ", "[]"); Siaga.sp(act).edit().putString("carRideQ", "[]").apply(); return q; }
    @JavascriptInterface public String fcmTok() { return Siaga.sp(act).getString("fcmTok", ""); }
    @JavascriptInterface public long fcmGot() { return Siaga.sp(act).getLong("fcmGot", 0); }
    @JavascriptInterface public void fcmLbl(String t, String d) { Siaga.sp(act).edit().putString("fcmUjiT", t).putString("fcmUjiD", d).apply(); }
    /** v71: apakah penerima latar sedang berjalan */
    @JavascriptInterface public boolean siagaRunning() { return Siaga.inst != null; }
    /** v113: bahasa & label juru bahasa untuk layar Android Auto (pilihan bahasa di mobil) — disimpan tanpa menyalakan juru bahasa.
     *  me/them hanya diganti bila dikirim; daftar bahasa ada di lbl.langs. */
    @JavascriptInterface public void juruPrep(String json) {
        try {
            org.json.JSONObject o = new org.json.JSONObject(json), last = new org.json.JSONObject(Siaga.sp(act).getString("juruLast", "{}"));
            if (o.has("me")) last.put("me", o.optString("me"));
            if (o.has("them")) last.put("them", o.optString("them"));
            if (o.optJSONObject("lbl") != null) last.put("lbl", o.optJSONObject("lbl"));
            Siaga.sp(act).edit().putString("juruLast", last.toString()).apply();
        } catch (Exception e) { }
    }
    /** v113: pasangan bahasa juru bahasa yang sedang dipakai (bisa diganti dari layar mobil) */
    @JavascriptInterface public String juruCur() {
        try { org.json.JSONObject l = new org.json.JSONObject(Siaga.sp(act).getString("juruLast", "{}")); return new org.json.JSONObject().put("me", l.optString("me", "")).put("them", l.optString("them", "")).toString(); }
        catch (Exception e) { return "{}"; }
    }
    @JavascriptInterface public String juruLog() { return Siaga.sp(act).getString("juruLog", "[]"); }
    @JavascriptInterface public String juruState() { return Siaga.juruState(); }

    /** Nyalakan/matikan mode siaga (layanan latar depan). */
    @JavascriptInterface public void keepAlive(boolean on) {
        act.runOnUiThread(() -> {
            Intent i = new Intent(act, Siaga.class);
            try {
                if (on) { if (Build.VERSION.SDK_INT >= 26) act.startForegroundService(i); else act.startService(i); }
                else act.stopService(i);
            } catch (Exception e) { }
        });
    }

    /** Panggilan masuk: notifikasi penting yang membuka aplikasi, juga saat layar terkunci. */
    @JavascriptInterface public void incoming(String name) {
        act.runOnUiThread(() -> {
            NotificationManager nm = (NotificationManager) act.getSystemService(Activity.NOTIFICATION_SERVICE);
            if (Build.VERSION.SDK_INT >= 26) {
                NotificationChannel c = new NotificationChannel("panggilan", "Panggilan rombongan", NotificationManager.IMPORTANCE_HIGH);
                c.setSound(null, null);
                nm.createNotificationChannel(c);
            }
            Intent o = new Intent(act, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("panggilan", true);
            PendingIntent pi = PendingIntent.getActivity(act, 2, o, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(act, "panggilan") : new Notification.Builder(act);
            b.setSmallIcon(R.drawable.ic_stat).setContentTitle("📞 " + name).setContentText("Panggilan rombongan TalkItNow — ketuk untuk menjawab")
             .setCategory(Notification.CATEGORY_CALL).setOngoing(true).setAutoCancel(true).setContentIntent(pi).setFullScreenIntent(pi, true);
            if (Build.VERSION.SDK_INT < 26) b.setPriority(Notification.PRIORITY_MAX);
            try { nm.notify(9, b.build()); } catch (SecurityException e) { }
            // bawa aplikasi ke depan bila sedang di latar belakang
            try { act.startActivity(o); } catch (Exception e) { }
        });
    }

    @JavascriptInterface public void incomingDone() {
        act.runOnUiThread(() -> ((NotificationManager) act.getSystemService(Activity.NOTIFICATION_SERVICE)).cancel(9));
    }

    /** Kontak HP (nama + nomor) untuk dicocokkan dengan pengguna TalkItNow — hanya sidik nomor yang dikirim. "perm" = minta izin dulu. */
    @JavascriptInterface public String contacts() {
        if (act.checkSelfPermission(android.Manifest.permission.READ_CONTACTS) != android.content.pm.PackageManager.PERMISSION_GRANTED) {
            act.runOnUiThread(() -> act.requestPermissions(new String[]{android.Manifest.permission.READ_CONTACTS}, 7));
            return "perm";
        }
        org.json.JSONArray out = new org.json.JSONArray();
        java.util.Map<String, org.json.JSONObject> by = new java.util.LinkedHashMap<>();
        try (android.database.Cursor c = act.getContentResolver().query(android.provider.ContactsContract.CommonDataKinds.Phone.CONTENT_URI,
                new String[]{android.provider.ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME, android.provider.ContactsContract.CommonDataKinds.Phone.NUMBER}, null, null, null)) {
            while (c != null && c.moveToNext() && by.size() < 3000) {
                String n = c.getString(0), num = c.getString(1);
                if (num == null) continue;
                String k = n == null ? num : n;
                org.json.JSONObject o = by.get(k);
                if (o == null) { o = new org.json.JSONObject(); o.put("n", n == null ? "" : n); o.put("p", new org.json.JSONArray()); by.put(k, o); }
                o.getJSONArray("p").put(num);
            }
        } catch (Exception e) { return "[]"; }
        for (org.json.JSONObject o : by.values()) out.put(o);
        return out.toString();
    }

    /** Senter untuk sinyal SOS. */
    @JavascriptInterface public void torch(boolean on) {
        try {
            android.hardware.camera2.CameraManager cm = (android.hardware.camera2.CameraManager) act.getSystemService(android.content.Context.CAMERA_SERVICE);
            for (String id : cm.getCameraIdList()) {
                Boolean f = cm.getCameraCharacteristics(id).get(android.hardware.camera2.CameraCharacteristics.FLASH_INFO_AVAILABLE);
                if (f != null && f) { cm.setTorchMode(id, on); return; }
            }
        } catch (Exception e) { }
    }

    /** Buka aplikasi SMS dengan nomor & isi siap kirim (pengguna tinggal menekan Kirim). */
    @JavascriptInterface public void sms(String num, String text) {
        try {
            Intent i = new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:" + Uri.encode(num))).putExtra("sms_body", text).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            act.runOnUiThread(() -> { try { act.startActivity(i); } catch (Exception e) { } });
        } catch (Exception e) { }
    }

    /** Suara pengeras HP dibuat paling keras (dipakai saat membacakan kalimat ke lawan bicara & mode darurat). */
    @JavascriptInterface public void volMax() {
        try {
            android.media.AudioManager am = (android.media.AudioManager) act.getSystemService(android.content.Context.AUDIO_SERVICE);
            am.setStreamVolume(android.media.AudioManager.STREAM_MUSIC, am.getStreamMaxVolume(android.media.AudioManager.STREAM_MUSIC), 0);
        } catch (Exception e) { }
    }

    /** Buka pengaturan HP: "tts" = suara pembaca, "voice" = pengenal suara/masukan suara. */
    /** v73: buka setelan HP yang tepat — bt (Bluetooth), loc (Lokasi), app (info aplikasi TalkItNow / izin) */
    @JavascriptInterface public void openSys(String which) {
        act.runOnUiThread(() -> {
            Intent i = "bt".equals(which) ? new Intent(android.provider.Settings.ACTION_BLUETOOTH_SETTINGS)
                : "loc".equals(which) ? new Intent(android.provider.Settings.ACTION_LOCATION_SOURCE_SETTINGS)
                : "dnd".equals(which) ? new Intent(android.provider.Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
                : new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS, android.net.Uri.parse("package:" + act.getPackageName()));
            try { act.startActivity(i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); }
            catch (Exception e) { try { act.startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception x) { } }
        });
    }
    /** v82: apakah aplikasi sudah diizinkan menembus mode Jangan Ganggu (untuk 🔔 bunyikan paksa) */
    @JavascriptInterface public boolean dndOk() {
        try { android.app.NotificationManager nm = (android.app.NotificationManager) act.getSystemService(android.content.Context.NOTIFICATION_SERVICE); return android.os.Build.VERSION.SDK_INT < 23 || nm.isNotificationPolicyAccessGranted(); } catch (Exception e) { return false; }
    }
    @JavascriptInterface public void openSetting(String which) {
        act.runOnUiThread(() -> {
            String[] acts = "tts".equals(which) ? new String[]{"com.android.settings.TTS_SETTINGS"} : new String[]{android.provider.Settings.ACTION_VOICE_INPUT_SETTINGS, "com.android.settings.TTS_SETTINGS"};
            for (String a : acts) { try { act.startActivity(new Intent(a).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); return; } catch (Exception e) { } }
            try { act.startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception e) { }
        });
    }

    /** v71: foto layar aplikasi (isi tampilan TalkItNow saja, bukan layar HP lain) sebagai dataURL JPEG — untuk laporan masalah. */
    @JavascriptInterface public String shot() {
        if (!(act instanceof MainActivity)) return "";
        final android.webkit.WebView w = ((MainActivity) act).web; if (w == null) return "";
        final String[] out = {""};
        final java.util.concurrent.CountDownLatch done = new java.util.concurrent.CountDownLatch(1);
        act.runOnUiThread(() -> {
            try {
                int W = w.getWidth(), H = w.getHeight();
                if (W > 0 && H > 0) {
                    float sc = Math.min(1f, 1080f / W);
                    android.graphics.Bitmap b = android.graphics.Bitmap.createBitmap(Math.max(1, Math.round(W * sc)), Math.max(1, Math.round(H * sc)), android.graphics.Bitmap.Config.RGB_565);
                    android.graphics.Canvas cv = new android.graphics.Canvas(b); cv.scale(sc, sc); w.draw(cv);
                    java.io.ByteArrayOutputStream o = new java.io.ByteArrayOutputStream();
                    b.compress(android.graphics.Bitmap.CompressFormat.JPEG, 70, o); b.recycle();
                    out[0] = "data:image/jpeg;base64," + Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP);
                }
            } catch (Throwable e) { }
            done.countDown();
        });
        try { done.await(3, java.util.concurrent.TimeUnit.SECONDS); } catch (InterruptedException e) { }
        return out[0];
    }
}
