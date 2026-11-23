package id.talkitnow.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Setelah HP dinyalakan ulang: siaga rombongan berjalan lagi tanpa perlu membuka aplikasi. */
public class Boot extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (!Siaga.cfg(c).optBoolean("on", false)) return;
        Intent s = new Intent(c, Siaga.class);
        try { if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(s); else c.startService(s); } catch (Exception e) { }
    }
}
