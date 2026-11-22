package id.talkitnow.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.io.File;

/**
 * Tombol "Perbarui": unduh APK terbaru dari situs lalu buka layar pemasangan Android.
 * Kemajuan unduhan dipantau sendiri (tidak bergantung pada sinyal "selesai" yang kadang tidak sampai di MIUI),
 * dan dikirim ke halaman lewat window.updProg(persen) / window.updErr(alasan).
 */
public class AppUpdate {
    final Activity act;
    final WebView web;
    final Handler ui = new Handler(Looper.getMainLooper());
    long dlId = -1;
    String pendingUrl = null;

    AppUpdate(Activity a, WebView w) { act = a; web = w; }

    @JavascriptInterface public boolean busy() { return dlId != -1; }

    @JavascriptInterface public void update(String url0) {
        // ponsel 32-bit memakai APK khusus
        boolean is64 = Build.SUPPORTED_64_BIT_ABIS.length > 0;
        final String url = is64 ? url0 : url0.replace("TalkItNow.apk", "TalkItNow-32bit.apk");
        ui.post(() -> {
            if (dlId != -1) { js("updProg", "-1"); return; }
            if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                // sekali saja: izinkan TalkItNow memasang pembaruannya sendiri; dilanjutkan otomatis saat kembali
                pendingUrl = url;
                js("updErr", "izin");
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                return;
            }
            start(url);
        });
    }

    /** Dipanggil saat aplikasi kembali tampil (mis. setelah memberi izin). */
    void onResume() {
        if (pendingUrl != null && (Build.VERSION.SDK_INT < 26 || act.getPackageManager().canRequestPackageInstalls())) {
            String u = pendingUrl; pendingUrl = null; start(u);
        }
    }

    void start(String url) {
        File f = new File(act.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "TalkItNow.apk");
        if (f.exists()) f.delete();
        DownloadManager dm = (DownloadManager) act.getSystemService(Context.DOWNLOAD_SERVICE);
        DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url + "?t=" + System.currentTimeMillis()))
                .setTitle("TalkItNow").setDescription("Pembaruan aplikasi")
                .setMimeType("application/vnd.android.package-archive")
                .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
                .setDestinationInExternalFilesDir(act, Environment.DIRECTORY_DOWNLOADS, "TalkItNow.apk");
        try { dlId = dm.enqueue(r); } catch (Exception e) { dlId = -1; js("updErr", "unduh"); return; }
        js("updProg", "0");
        poll(dm);
    }

    void poll(DownloadManager dm) {
        ui.postDelayed(() -> {
            if (dlId == -1) return;
            int st = -1; long got = 0, all = 0;
            try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(dlId))) {
                if (c != null && c.moveToFirst()) {
                    st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                    got = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                    all = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                }
            } catch (Exception e) { st = -1; }
            if (st == DownloadManager.STATUS_SUCCESSFUL) {
                Uri apk = dm.getUriForDownloadedFile(dlId);
                dlId = -1;
                js("updProg", "100");
                if (apk == null) { js("updErr", "unduh"); return; }
                Intent inst = new Intent(Intent.ACTION_VIEW).setDataAndType(apk, "application/vnd.android.package-archive")
                        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try { act.startActivity(inst); } catch (Exception e) { js("updErr", "pasang"); }
                return;
            }
            if (st == DownloadManager.STATUS_FAILED || st == -1) { dlId = -1; js("updErr", "unduh"); return; }
            if (all > 0) js("updProg", String.valueOf(got * 100 / all));
            poll(dm);
        }, 700);
    }

    void js(String fn, String arg) {
        ui.post(() -> web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + org.json.JSONObject.quote(arg) + ")", null));
    }
}
