package id.talkitnow.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Mode siaga rombongan: menjaga aplikasi tetap hidup di latar belakang (dengan notifikasi yang terlihat),
 * supaya pesan, peringatan dan panggilan telepon tetap masuk saat aplikasi diminimalkan.
 */
public class Siaga extends Service {
    static final String CH = "siaga";

    @Override public int onStartCommand(Intent i, int flags, int id) {
        NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= 26) nm.createNotificationChannel(new NotificationChannel(CH, "Siaga rombongan", NotificationManager.IMPORTANCE_LOW));
        PendingIntent pi = PendingIntent.getActivity(this, 1, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CH) : new Notification.Builder(this);
        b.setSmallIcon(R.drawable.ic_stat).setContentTitle("TalkItNow siaga rombongan")
         .setContentText("Pesan, peringatan dan telepon rombongan tetap masuk. Ketuk untuk membuka.")
         .setOngoing(true).setContentIntent(pi);
        Notification n = b.build();
        try {
            if (Build.VERSION.SDK_INT >= 34) {
                boolean bt = checkSelfPermission(android.Manifest.permission.BLUETOOTH_CONNECT) == android.content.pm.PackageManager.PERMISSION_GRANTED;
                startForeground(7, n, bt ? ServiceInfo.FOREGROUND_SERVICE_TYPE_CONNECTED_DEVICE : ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else startForeground(7, n);
        } catch (Exception e) { stopSelf(); }
        return START_STICKY;
    }

    @Override public IBinder onBind(Intent i) { return null; }
}
