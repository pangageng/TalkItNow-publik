package id.talkitnow.app;

import android.app.Activity;
import android.content.Context;
import android.media.AudioManager;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;

/** Pengaturan suara saat telepon: mode panggilan, pengeras suara, nada dering, layar tetap menyala. */
public class CallAudio {
    final Activity act;
    final AudioManager am;
    Ringtone ring;

    CallAudio(Activity a) { act = a; am = (AudioManager) a.getSystemService(Context.AUDIO_SERVICE); }

    @JavascriptInterface public void begin() {
        act.runOnUiThread(() -> {
            stopRing();
            am.setMode(AudioManager.MODE_IN_COMMUNICATION);
            am.setSpeakerphoneOn(false);
            act.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    @JavascriptInterface public void speaker(boolean on) { act.runOnUiThread(() -> am.setSpeakerphoneOn(on)); }

    @JavascriptInterface public void end() {
        act.runOnUiThread(() -> {
            stopRing();
            am.setSpeakerphoneOn(false);
            am.setMode(AudioManager.MODE_NORMAL);
            act.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        });
    }

    @JavascriptInterface public void ring() {
        act.runOnUiThread(() -> {
            try {
                stopRing();
                ring = RingtoneManager.getRingtone(act, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE));
                if (ring != null) { if (Build.VERSION.SDK_INT >= 28) ring.setLooping(true); ring.play(); }
                Vibrator v = (Vibrator) act.getSystemService(Context.VIBRATOR_SERVICE);
                if (v != null) {
                    long[] p = {0, 800, 600, 800, 600, 800, 600, 800, 600, 800};
                    if (Build.VERSION.SDK_INT >= 26) v.vibrate(VibrationEffect.createWaveform(p, -1)); else v.vibrate(p, -1);
                }
            } catch (Exception e) { }
        });
    }

    @JavascriptInterface public void stopRing() {
        try { if (ring != null) ring.stop(); } catch (Exception e) { }
        ring = null;
        try { Vibrator v = (Vibrator) act.getSystemService(Context.VIBRATOR_SERVICE); if (v != null) v.cancel(); } catch (Exception e) { }
    }
}
