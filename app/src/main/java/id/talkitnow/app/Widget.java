package id.talkitnow.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.widget.RemoteViews;

/** Widget layar utama: 🆘 Darurat · 💬 Mau bilang apa · 🎤 Dengarkan · 🏨 Alamat saya. */
public class Widget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) {
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setOnClickPendingIntent(R.id.w_sos, open(c, "panik", 1));
        v.setOnClickPendingIntent(R.id.w_cari, open(c, "cari", 2));
        v.setOnClickPendingIntent(R.id.w_dengar, open(c, "dengar", 3));
        v.setOnClickPendingIntent(R.id.w_alamat, open(c, "alamat", 4));
        for (int id : ids) m.updateAppWidget(id, v);
    }

    static PendingIntent open(Context c, String what, int rq) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("talkitnow://buka/" + what))
            .setClass(c, MainActivity.class)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(c, rq, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
}
