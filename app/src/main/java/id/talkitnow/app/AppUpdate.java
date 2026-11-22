package id.talkitnow.app;

import android.app.Activity;
import android.app.DownloadManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.net.Uri;
import android.os.Build;
import android.os.Environment;
import android.provider.Settings;
import android.webkit.JavascriptInterface;

import java.io.File;

/** Tombol "Perbarui": unduh APK terbaru dari situs lalu buka layar pemasangan Android. */
public class AppUpdate {
    final Activity act;
    long dlId = -1;

    AppUpdate(Activity a) { act = a; }

    @JavascriptInterface public void update(String url0) {
        // ponsel 32-bit memakai APK khusus
        boolean is64 = Build.SUPPORTED_64_BIT_ABIS.length > 0;
        final String url = is64 ? url0 : url0.replace("TalkItNow.apk", "TalkItNow-32bit.apk");
        act.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 26 && !act.getPackageManager().canRequestPackageInstalls()) {
                // sekali saja: izinkan TalkItNow memasang pembaruannya sendiri
                act.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + act.getPackageName())));
                return;
            }
            File old = new File(act.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), "TalkItNow.apk");
            if (old.exists()) old.delete();
            DownloadManager dm = (DownloadManager) act.getSystemService(Context.DOWNLOAD_SERVICE);
            DownloadManager.Request r = new DownloadManager.Request(Uri.parse(url + "?t=" + System.currentTimeMillis()))
                    .setTitle("TalkItNow").setDescription("Pembaruan aplikasi")
                    .setMimeType("application/vnd.android.package-archive")
                    .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE)
                    .setDestinationInExternalFilesDir(act, Environment.DIRECTORY_DOWNLOADS, "TalkItNow.apk");
            dlId = dm.enqueue(r);
            BroadcastReceiver done = new BroadcastReceiver() {
                @Override public void onReceive(Context c, Intent i) {
                    if (i.getLongExtra(DownloadManager.EXTRA_DOWNLOAD_ID, -2) != dlId) return;
                    try { act.unregisterReceiver(this); } catch (Exception e) { }
                    Uri apk = dm.getUriForDownloadedFile(dlId);
                    if (apk == null) return;
                    Intent inst = new Intent(Intent.ACTION_VIEW).setDataAndType(apk, "application/vnd.android.package-archive")
                            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    try { act.startActivity(inst); } catch (Exception e) { }
                }
            };
            IntentFilter f = new IntentFilter(DownloadManager.ACTION_DOWNLOAD_COMPLETE);
            if (Build.VERSION.SDK_INT >= 33) act.registerReceiver(done, f, Context.RECEIVER_EXPORTED);
            else act.registerReceiver(done, f);
        });
    }
}
