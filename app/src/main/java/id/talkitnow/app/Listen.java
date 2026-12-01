package id.talkitnow.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.ArrayList;

/**
 * Mendengarkan ucapan lawan bicara (pengenal suara bawaan HP). Mengutamakan paket tanpa internet bila sudah diunduh.
 * Suara TIDAK direkam/disimpan — hanya teks hasil dengar yang dikirim ke halaman lewat window.__stt(id, jenis, teks).
 * jenis: "part" (sementara), "final", "err".
 */
public class Listen {
    final Activity act;
    final WebView web;
    SpeechRecognizer sr;
    String cur = "";

    Listen(Activity a, WebView w) { act = a; web = w; }

    @JavascriptInterface public boolean available() {
        return SpeechRecognizer.isRecognitionAvailable(act);
    }

    @JavascriptInterface public void start(String id, String lang) { go(id, lang, true); }
    /** v70: bila paket suara luring bahasa itu belum ada (galat 12/13), otomatis dicoba lagi lewat internet */
    void go(String id, String lang, boolean offline) {
        if (act.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            act.runOnUiThread(() -> act.requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, 8));
            out(id, "err", "perm"); return;
        }
        act.runOnUiThread(() -> Rute.micOn(act, () -> {
            try {
                stopNow();
                cur = id;
                sr = SpeechRecognizer.createSpeechRecognizer(act);
                sr.setRecognitionListener(new RecognitionListener() {
                    public void onReadyForSpeech(Bundle b) { out(id, "ready", ""); }
                    public void onBeginningOfSpeech() { }
                    public void onRmsChanged(float v) { }
                    public void onBufferReceived(byte[] b) { }
                    public void onEndOfSpeech() { }
                    public void onError(int e) {
                        if (offline && (e == 12 || e == 13) && id.equals(cur)) { act.runOnUiThread(() -> go(id, lang, false)); return; }
                        Rute.micOff(act); out(id, "err", String.valueOf(e));
                    }
                    public void onResults(Bundle b) { Rute.micOff(act); out(id, "final", best(b)); }
                    public void onPartialResults(Bundle b) { String t = best(b); if (!t.isEmpty()) out(id, "part", t); }
                    public void onEvent(int t, Bundle b) { }
                });
                Intent it = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, offline)
                    .putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 2500L)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                sr.startListening(it);
            } catch (Exception e) { Rute.micOff(act); out(id, "err", "start"); }
        }));
    }

    @JavascriptInterface public void stop() { act.runOnUiThread(this::stopNow); }

    void stopNow() {
        Rute.micOff(act);
        if (sr != null) { try { sr.stopListening(); sr.cancel(); sr.destroy(); } catch (Exception e) { } sr = null; }
    }

    static String best(Bundle b) {
        ArrayList<String> a = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
        return a == null || a.isEmpty() ? "" : a.get(0);
    }

    void out(String id, String kind, String text) {
        web.post(() -> web.evaluateJavascript("window.__stt&&window.__stt(" + JSONObject.quote(id) + "," + JSONObject.quote(kind) + "," + JSONObject.quote(text) + ")", null));
    }
}
