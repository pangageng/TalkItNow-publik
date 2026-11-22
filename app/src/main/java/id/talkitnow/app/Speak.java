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
    volatile boolean ready = false;

    Speak(Activity a, WebView w) { web = w; tts = new TextToSpeech(a, this); }

    @Override public void onInit(int status) {
        ready = status == TextToSpeech.SUCCESS;
        if (!ready) return;
        tts.setOnUtteranceProgressListener(new UtteranceProgressListener() {
            @Override public void onStart(String id) { ev(id, "start"); }
            @Override public void onDone(String id) { ev(id, "end"); }
            @Override public void onError(String id) { ev(id, "error"); }
            @Override public void onStop(String id, boolean interrupted) { ev(id, "end"); }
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
        return tts.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) == TextToSpeech.SUCCESS;
    }

    @JavascriptInterface public void stop() { if (ready) tts.stop(); }

    void shutdown() { try { tts.shutdown(); } catch (Exception e) { } }

    void ev(String id, String e) {
        web.post(() -> web.evaluateJavascript("window.__tts&&window.__tts(" + JSONObject.quote(id) + "," + JSONObject.quote(e) + ")", null));
    }
}
