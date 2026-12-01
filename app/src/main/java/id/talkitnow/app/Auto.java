package id.talkitnow.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;

/** Tombol "Balas" & "Tandai dibaca" di notifikasi obrolan — juga dipakai Android Auto (balas dengan suara di mobil). */
public class Auto extends BroadcastReceiver {
    static final String BALAS = "id.talkitnow.app.BALAS", BACA = "id.talkitnow.app.BACA", JEDA = "id.talkitnow.app.JEDA", HENTI = "id.talkitnow.app.HENTI", KEY = "balas";

    @Override public void onReceive(Context ctx, Intent i) {
        String k = i.getStringExtra("k"); if (k == null) return;
        if (BALAS.equals(i.getAction())) {
            Bundle r = androidx.core.app.RemoteInput.getResultsFromIntent(i);
            CharSequence t = r == null ? null : r.getCharSequence(KEY);
            if (t != null) Siaga.reply(k, t.toString());
        } else if (BACA.equals(i.getAction())) { if (!Siaga.JURU.equals(k)) Siaga.read(k); }
        else if (JEDA.equals(i.getAction())) Siaga.juru("{\"cmd\":\"" + ("pause".equals(Siaga.juruState()) ? "resume" : "pause") + "\"}");
        else if (HENTI.equals(i.getAction())) Siaga.juru("{\"cmd\":\"off\"}");
    }
}
