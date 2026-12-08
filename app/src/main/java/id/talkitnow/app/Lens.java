package id.talkitnow.app;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Rect;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import com.google.android.gms.tasks.Task;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.common.model.DownloadConditions;
import com.google.mlkit.nl.translate.TranslateLanguage;
import com.google.mlkit.nl.translate.Translation;
import com.google.mlkit.nl.translate.Translator;
import com.google.mlkit.nl.translate.TranslatorOptions;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.face.Face;
import com.google.mlkit.vision.face.FaceDetection;
import com.google.mlkit.vision.face.FaceDetectorOptions;
import com.google.mlkit.vision.label.ImageLabel;
import com.google.mlkit.vision.label.ImageLabeling;
import com.google.mlkit.vision.label.defaults.ImageLabelerOptions;
import com.google.mlkit.vision.text.Text;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.chinese.ChineseTextRecognizerOptions;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import com.google.mlkit.vision.text.korean.KoreanTextRecognizerOptions;
import com.google.mlkit.vision.text.latin.TextRecognizerOptions;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/**
 * Foto papan → tulisan terbaca (ML Kit, di dalam ponsel) → diterjemahkan ke Bahasa Saya (ML Kit Translate,
 * tanpa internet setelah paket bahasa diunduh sekali). Hasil dikirim ke halaman lewat window.lensOut.
 */
public class Lens {
    final Activity act;
    final WebView web;

    Lens(Activity a, WebView w) { act = a; web = w; }

    static TextRecognizer recognizer(String src) {
        switch (src) {
            case "ja": return TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build());
            case "zh": return TextRecognition.getClient(new ChineseTextRecognizerOptions.Builder().build());
            case "ko": return TextRecognition.getClient(new KoreanTextRecognizerOptions.Builder().build());
            default: return TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS);
        }
    }

    static Translator translator(String src, String tgt) {
        String s = TranslateLanguage.fromLanguageTag(src), t = TranslateLanguage.fromLanguageTag(tgt);
        if (s == null || t == null || s.equals(t)) return null;
        return Translation.getClient(new TranslatorOptions.Builder().setSourceLanguage(s).setTargetLanguage(t).build());
    }

    /** Membaca foto (dataURL) lalu menerjemahkan setiap bagian tulisan. */
    @JavascriptInterface public void read(String id, String dataUrl, String src, String tgt) {
        Bitmap bm;
        try {
            byte[] b = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            bm = BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) { out(id, err("foto")); return; }
        if (bm == null) { out(id, err("foto")); return; }
        final int W = bm.getWidth(), H = bm.getHeight();
        final boolean cjk = src.equals("ja") || src.equals("zh") || src.equals("ko");
        recognizer(src).process(InputImage.fromBitmap(bm, 0))
            .addOnFailureListener(e -> out(id, err("baca")))
            .addOnSuccessListener(text -> {
                List<String> parts = new ArrayList<>();
                List<Rect> boxes = new ArrayList<>();
                for (Text.TextBlock bl : text.getTextBlocks()) {
                    String s = bl.getText().replace("\n", cjk ? "" : " ").trim();
                    if (s.isEmpty()) continue;
                    parts.add(s);
                    boxes.add(bl.getBoundingBox());
                }
                Translator tr = translator(src, tgt);
                if (parts.isEmpty() || tr == null) { out(id, result(parts, boxes, null, W, H, tr != null)); return; }
                // tanpa internet: dipakai bila paket bahasa sudah ada; bila belum, kembalikan tulisan saja
                ready(tr, src, tgt)
                    .addOnFailureListener(e -> out(id, result(parts, boxes, null, W, H, false)))
                    .addOnSuccessListener(v -> {
                        List<Task<String>> jobs = new ArrayList<>();
                        for (String p : parts) jobs.add(tr.translate(p));
                        Tasks.whenAllComplete(jobs).addOnCompleteListener(all -> {
                            List<String> res = new ArrayList<>();
                            for (Task<String> j : jobs) res.add(j.isSuccessful() ? j.getResult() : "");
                            out(id, result(parts, boxes, res, W, H, true));
                        });
                    });
            });
    }

    /** Unduh paket terjemahan lebih dulu (butuh internet sekali), agar nanti bisa dipakai tanpa internet. */
    @JavascriptInterface public void prepare(String src, String tgt) {
        Translator tr = translator(src, tgt);
        if (tr == null) { js("lensReady", "skip"); return; }
        ready(tr, src, tgt)
            .addOnSuccessListener(v -> js("lensReady", "ok"))
            .addOnFailureListener(e -> js("lensReady", "fail"));
    }

    /** Baca seluruh tulisan (baris utuh) dari foto dokumen, mis. baris MRZ paspor/visa. Hasil: window.ocrOut(id, teks). */
    @JavascriptInterface public void ocr(String id, String dataUrl, String src) {
        Bitmap bm;
        try {
            byte[] b = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            bm = BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) { js2("ocrOut", id, ""); return; }
        if (bm == null) { js2("ocrOut", id, ""); return; }
        recognizer(src == null ? "en" : src).process(InputImage.fromBitmap(bm, 0))
            .addOnSuccessListener(t -> js2("ocrOut", id, t.getText()))
            .addOnFailureListener(e -> js2("ocrOut", id, ""));
    }

    /** v89: kenali isi foto (label umum, di HP; model dari layanan Google Play). Hasil: window.labelOut(id, json [{t, c}]). */
    @JavascriptInterface public void label(String id, String dataUrl) {
        Bitmap bm;
        try {
            byte[] b = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            bm = BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) { js2("labelOut", id, "[]"); return; }
        if (bm == null) { js2("labelOut", id, "[]"); return; }
        ImageLabeling.getClient(ImageLabelerOptions.DEFAULT_OPTIONS).process(InputImage.fromBitmap(bm, 0))
            .addOnSuccessListener(list -> {
                JSONArray a = new JSONArray();
                for (ImageLabel l : list) { try { JSONObject o = new JSONObject(); o.put("t", l.getText()); o.put("c", (double) l.getConfidence()); a.put(o); } catch (Exception e) { } }
                js2("labelOut", id, a.toString());
            })
            .addOnFailureListener(e -> js2("labelOut", id, "[]"));
    }

    /**
     * v91: cari bagian yang harus dikaburkan pada foto jalan (di HP, tanpa internet setelah model siap):
     * wajah (ML Kit face detection) + baris tulisan yang memuat angka (pelat, nomor rumah).
     * Hasil: window.blurOut(id, {"ok":1,"b":[[x,y,w,h],...]}) dalam pecahan 0..1; gagal → {"ok":0} (foto tidak boleh diunggah).
     */
    @JavascriptInterface public void blur(String id, String dataUrl) {
        Bitmap bm;
        try {
            byte[] b = Base64.decode(dataUrl.substring(dataUrl.indexOf(',') + 1), Base64.DEFAULT);
            bm = BitmapFactory.decodeByteArray(b, 0, b.length);
        } catch (Exception e) { js2("blurOut", id, "{\"ok\":0}"); return; }
        if (bm == null) { js2("blurOut", id, "{\"ok\":0}"); return; }
        final float W = bm.getWidth(), H = bm.getHeight();
        final InputImage img = InputImage.fromBitmap(bm, 0);
        final JSONArray a = new JSONArray();
        FaceDetectorOptions fo = new FaceDetectorOptions.Builder()
            .setPerformanceMode(FaceDetectorOptions.PERFORMANCE_MODE_ACCURATE).setMinFaceSize(0.03f).build();
        FaceDetection.getClient(fo).process(img)
            .addOnFailureListener(e -> js2("blurOut", id, "{\"ok\":0}"))
            .addOnSuccessListener(faces -> {
                for (Face f : faces) box(a, f.getBoundingBox(), W, H, 0.35f);
                recognizer("en").process(img)
                    .addOnFailureListener(e -> js2("blurOut", id, "{\"ok\":0}"))
                    .addOnSuccessListener(t -> {
                        for (Text.TextBlock bl : t.getTextBlocks()) for (Text.Line ln : bl.getLines()) {
                            String s = ln.getText();
                            if (s != null && s.matches(".*\\d.*") && s.length() <= 24) box(a, ln.getBoundingBox(), W, H, 0.25f);
                        }
                        try { JSONObject o = new JSONObject(); o.put("ok", 1); o.put("b", a); o.put("f", faces.size()); js2("blurOut", id, o.toString()); }
                        catch (Exception e) { js2("blurOut", id, "{\"ok\":0}"); }
                    });
            });
    }

    static void box(JSONArray a, Rect r, float W, float H, float pad) {
        if (r == null) return;
        float pw = r.width() * pad, ph = r.height() * pad;
        float x = Math.max(0, r.left - pw), y = Math.max(0, r.top - ph), x2 = Math.min(W, r.right + pw), y2 = Math.min(H, r.bottom + ph);
        try { JSONArray q = new JSONArray(); q.put(x / W); q.put(y / H); q.put((x2 - x) / W); q.put((y2 - y) / H); a.put(q); } catch (Exception e) { }
    }

    /** Terjemahkan teks pendek (mis. catatan alergi) tanpa internet bila paket sudah ada. Hasil: window.trOut(id, teks). */
    @JavascriptInterface public void translateText(String id, String text, String src, String tgt) {
        Translator tr = translator(src, tgt);
        if (tr == null) { js2("trOut", id, ""); return; }
        ready(tr, src, tgt)
            .addOnFailureListener(e -> js2("trOut", id, ""))
            .addOnSuccessListener(v -> tr.translate(text).addOnSuccessListener(r -> js2("trOut", id, r)).addOnFailureListener(e -> js2("trOut", id, "")));
    }

    /** Cara unduh otomatis penerjemah saat dibutuhkan: all = selalu, wifi = hanya lewat Wi-Fi, ask = tidak pernah otomatis (unduh manual di Modul bahasa). */
    static volatile String AUTO = "all";
    @JavascriptInterface public void setAuto(String m) { AUTO = "wifi".equals(m) || "ask".equals(m) ? m : "all"; }

    static Task<Void> ready(Translator tr, String src, String tgt) {
        if ("ask".equals(AUTO)) {
            String a = TranslateLanguage.fromLanguageTag(src), b = TranslateLanguage.fromLanguageTag(tgt);
            if (a == null || b == null) return Tasks.forException(new Exception("bahasa"));
            com.google.mlkit.common.model.RemoteModelManager mm = com.google.mlkit.common.model.RemoteModelManager.getInstance();
            Task<Boolean> x = mm.isModelDownloaded(new com.google.mlkit.nl.translate.TranslateRemoteModel.Builder(a).build());
            Task<Boolean> y = mm.isModelDownloaded(new com.google.mlkit.nl.translate.TranslateRemoteModel.Builder(b).build());
            return Tasks.whenAllComplete(x, y).continueWithTask(t -> {
                boolean ok = (TranslateLanguage.ENGLISH.equals(a) || (x.isSuccessful() && Boolean.TRUE.equals(x.getResult())))
                          && (TranslateLanguage.ENGLISH.equals(b) || (y.isSuccessful() && Boolean.TRUE.equals(y.getResult())));
                return ok ? Tasks.forResult((Void) null) : Tasks.forException(new Exception("belum diunduh"));
            });
        }
        DownloadConditions.Builder c = new DownloadConditions.Builder();
        if ("wifi".equals(AUTO)) c.requireWifi();
        return tr.downloadModelIfNeeded(c.build());
    }

    static String err(String why) { return "{\"err\":\"" + why + "\"}"; }

    static String result(List<String> parts, List<Rect> boxes, List<String> tr, int W, int H, boolean model) {
        try {
            JSONArray a = new JSONArray();
            for (int i = 0; i < parts.size(); i++) {
                Rect r = boxes.get(i);
                JSONObject o = new JSONObject().put("t", parts.get(i)).put("tr", tr == null ? "" : tr.get(i));
                if (r != null) o.put("x", r.left).put("y", r.top).put("w", r.width()).put("h", r.height());
                a.put(o);
            }
            return new JSONObject().put("lines", a).put("W", W).put("H", H).put("model", model).toString();
        } catch (Exception e) { return err("hasil"); }
    }

    void out(String id, String json) { js2("lensOut", id, json); }

    /** Daftar paket terjemahan yang sudah ada di HP. Hasil: window.lensModels(id, "ja,en,..."). */
    @JavascriptInterface public void models(String id) {
        com.google.mlkit.common.model.RemoteModelManager.getInstance()
            .getDownloadedModels(com.google.mlkit.nl.translate.TranslateRemoteModel.class)
            .addOnSuccessListener(set -> {
                StringBuilder b = new StringBuilder();
                for (com.google.mlkit.nl.translate.TranslateRemoteModel m : set) { if (b.length() > 0) b.append(','); b.append(m.getLanguage()); }
                js2("lensModels", id, b.toString());
            })
            .addOnFailureListener(e -> js2("lensModels", id, "?"));
    }

    /** Unduh satu paket bahasa (butuh internet sekali). Hasil: window.lensDl(lang, "ok"|"fail"). */
    @JavascriptInterface public void download(String lang) {
        String t = TranslateLanguage.fromLanguageTag(lang);
        if (t == null) { js2("lensDl", lang, "fail"); return; }
        com.google.mlkit.common.model.RemoteModelManager.getInstance()
            .download(new com.google.mlkit.nl.translate.TranslateRemoteModel.Builder(t).build(), new DownloadConditions.Builder().build())
            .addOnSuccessListener(v -> js2("lensDl", lang, "ok"))
            .addOnFailureListener(e -> js2("lensDl", lang, "fail"));
    }

    /** Hapus paket bahasa (hemat memori). */
    @JavascriptInterface public void remove(String lang) {
        String t = TranslateLanguage.fromLanguageTag(lang);
        if (t == null || t.equals(TranslateLanguage.ENGLISH)) { js2("lensDl", lang, "fail"); return; }
        com.google.mlkit.common.model.RemoteModelManager.getInstance()
            .deleteDownloadedModel(new com.google.mlkit.nl.translate.TranslateRemoteModel.Builder(t).build())
            .addOnSuccessListener(v -> js2("lensDl", lang, "del"))
            .addOnFailureListener(e -> js2("lensDl", lang, "fail"));
    }

    void js(String fn, String arg) {
        web.post(() -> web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(arg) + ")", null));
    }

    void js2(String fn, String a, String b) {
        web.post(() -> web.evaluateJavascript("window." + fn + "&&window." + fn + "(" + JSONObject.quote(a) + "," + JSONObject.quote(b) + ")", null));
    }
}
