package id.talkitnow.app;

import android.app.Activity;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;

/** Suara pengucapan memakai mesin suara (TTS) ponsel, dipanggil halaman lewat window.TINSpeak. */
public class Speak implements TextToSpeech.OnInitListener {
    final WebView web;
    final TextToSpeech tts;
    final Activity act;
    volatile String spkId = null;
    volatile boolean ready = false;

    Speak(Activity a, WebView w) { act = a; web = w; tts = new TextToSpeech(a, this); }

    @Override public void onInit(int status) {
        ready = status == TextToSpeech.SUCCESS;
        if (!ready) return;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { ev(id, "start"); }
            @Override public void onDone(String id) { ev(id, "end"); }
            @Override public void onError(String id) { ev(id, "error"); }
            @Override public void onStop(String id, boolean interrupted) { ev(id, "end"); }
            /* v71: kata yang sedang diucapkan (Android 8+) → sorotan karaoke per kata tepat mengikuti suara */
            @Override public void onRangeStart(String id, int start, int end, int frame) {
                web.post(() -> web.evaluateJavascript("window.__ttsRange&&window.__ttsRange(" + JSONObject.quote(id) + "," + start + "," + end + ")", null));
            }
        });
    }

    @JavascriptInterface public String voices() {
        JSONArray a = new JSONArray();
        if (!ready) return "[]";
        try { for (Locale l : tts.getAvailableLanguages()) a.put(l.toLanguageTag()); } catch (Exception e) { }
        return a.toString();
    }

    @JavascriptInterface public boolean speak(String id, String text, String lang, float rate) {
        if (!ready) return false;
        int r = tts.setLanguage(Locale.forLanguageTag(lang == null || lang.isEmpty() ? "ja-JP" : lang));
        if (r == TextToSpeech.LANG_MISSING_DATA || r == TextToSpeech.LANG_NOT_SUPPORTED) return false;
        tts.setSpeechRate(rate > 0 ? rate : 1f);
        /* kalimat dalam bahasa lawan bicara → pengeras HP bila pilihan "lewat speaker HP" menyala (v59) */
        String mine = Siaga.sp(act).getString("myLang", "id"), lp = (lang == null ? "" : lang).split("-")[0];
        boolean spk = !lp.isEmpty() && !lp.equalsIgnoreCase(mine.split("-")[0]) && Rute.spkOn(act);
        spkId = spk ? id : null;
        if (android.os.Build.VERSION.SDK_INT >= 21) tts.setAudioAttributes(new android.media.AudioAttributes.Builder()
            .setUsage(spk ? android.media.AudioAttributes.USAGE_VOICE_COMMUNICATION : android.media.AudioAttributes.USAGE_MEDIA)
            .setContentType(android.media.AudioAttributes.CONTENT_TYPE_SPEECH).build());
        boolean ok = tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.SUCCESS;
        if (!ok && spk){ Rute.spkOff(act); spkId = null; }
        return ok;
    }

    @JavascriptInterface public void stop() { if (ready) tts.stop(); }

    void shutdown() { try { tts.shutdown(); } catch (Exception e) { } }

    void ev(String id, String e) {
        if (!"start".equals(e) && id != null && id.equals(spkId)) { spkId = null; Rute.spkOff(act); }
        web.post(() -> web.evaluateJavascript("window.__tts&&window.__tts(" + JSONObject.quote(id) + "," + JSONObject.quote(e) + ")", null));
    }
}
