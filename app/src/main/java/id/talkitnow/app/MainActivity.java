package id.talkitnow.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import java.io.File;
import androidx.core.content.FileProvider;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import androidx.webkit.WebViewAssetLoader;

/** Membungkus aplikasi web TalkItNow (assets/www) dan menyediakan jembatan TINMesh. */
public class MainActivity extends Activity {
    /** dipakai layanan siaga: tampil di layar? masih hidup? (agar pemberitahuan & dering tidak dobel) */
    static volatile boolean visible = false, alive = false;
    static final String HOST = "appassets.androidplatform.net";
    static final int RQ_CAM = 1, RQ_GEO = 2, RQ_FILE = 3, RQ_MESH = 4, RQ_CAMFILE = 5;
    Uri camUri;
    WebChromeClient.FileChooserParams pendingParams;

    WebView web;
    Mesh mesh;
    Speak speak;
    Compass compass;
    AppUpdate appUpdate;
    CallAudio callAudio;
    ValueCallback<Uri[]> fileCb;
    PermissionRequest camReq;
    GeolocationPermissions.Callback geoCb;
    String geoOrigin;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        alive = true;
        web = new WebView(this);
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setGeolocationEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);

        final WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
                .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                return loader.shouldInterceptRequest(r.getUrl());
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl();
                if (HOST.equals(u.getHost())) return false;
                String h = u.getHost() == null ? "" : u.getHost(), pth = u.getPath() == null ? "" : u.getPath();
                /* v66: undangan / profil / telepon dari situs TalkItNow sendiri dibuka di dalam aplikasi, bukan di Chrome */
                if (h.equals("talkitnow.pangageng.workers.dev") && (pth.startsWith("/gabung") || pth.startsWith("/telpon") || pth.startsWith("/profil"))) {
                    v.evaluateJavascript("window.openJoin&&window.openJoin(" + org.json.JSONObject.quote(u.toString()) + ")", null);
                    return true;
                }
                Intent it = new Intent(Intent.ACTION_VIEW, u);
                /* v66: rute & peta langsung ke aplikasi Google Maps (bila tidak ada, sistem memilih sendiri) */
                if ("geo".equals(u.getScheme()) || "google.navigation".equals(u.getScheme()) || h.equals("maps.google.com") || ((h.endsWith("google.com") || h.startsWith("www.google.")) && pth.startsWith("/maps"))) {
                    try { startActivity(new Intent(it).setPackage("com.google.android.apps.maps")); return true; } catch (Exception e) { }
                }
                try { startActivity(it); } catch (Exception e) { }
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(PermissionRequest r) {
                runOnUiThread(() -> {
                    java.util.List<String> need = new java.util.ArrayList<>();
                    for (String res : r.getResources()) {
                        if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res) && !has(Manifest.permission.CAMERA)) need.add(Manifest.permission.CAMERA);
                        if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res) && !has(Manifest.permission.RECORD_AUDIO)) need.add(Manifest.permission.RECORD_AUDIO);
                    }
                    if (need.isEmpty()) r.grant(r.getResources());
                    else { camReq = r; requestPermissions(need.toArray(new String[0]), RQ_CAM); }
                });
            }
            @Override
            public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (has(Manifest.permission.ACCESS_FINE_LOCATION)) cb.invoke(origin, true, false);
                else {
                    geoCb = cb; geoOrigin = origin;
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, RQ_GEO);
                }
            }
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                boolean img = false;
                for (String t : p.getAcceptTypes()) if (t != null && t.startsWith("image")) img = true;
                // foto: kamera dulu (izin kamera diminta bila belum ada), galeri tetap bisa dipilih
                if (img && !has(Manifest.permission.CAMERA)) { pendingParams = p; requestPermissions(new String[]{Manifest.permission.CAMERA}, RQ_CAMFILE); return true; }
                openChooser(p, img);
                return true;
            }
        });
        mesh = Mesh.attach(this, web);
        web.addJavascriptInterface(mesh, "TINMesh");
        speak = new Speak(this, web);
        web.addJavascriptInterface(speak, "TINSpeak");
        appUpdate = new AppUpdate(this, web);
        web.addJavascriptInterface(appUpdate, "TINApp");
        web.addJavascriptInterface(new Lens(this, web), "TINLens");
        compass = new Compass(this, web);
        web.addJavascriptInterface(compass, "TINCompass");
        callAudio = new CallAudio(this);
        web.addJavascriptInterface(callAudio, "TINCall");
        web.addJavascriptInterface(new Tools(this), "TINTools");
        web.addJavascriptInterface(new Listen(this, web), "TINListen");
        web.addJavascriptInterface(new Kantuk.Bridge(this, web), "TINKantuk");   // v97: sensor kantuk
        if (android.os.Build.VERSION.SDK_INT >= 27) { setShowWhenLocked(true); setTurnScreenOn(true); }
        handleIntent(getIntent());
        web.loadUrl("https://" + HOST + "/assets/www/index.html");
    }

    void openChooser(WebChromeClient.FileChooserParams p, boolean img) {
        camUri = null;
        Intent cam = null;
        if (img && has(Manifest.permission.CAMERA)) {
            try {
                File f = new File(getCacheDir(), "foto/" + System.currentTimeMillis() + ".jpg");
                f.getParentFile().mkdirs();
                camUri = FileProvider.getUriForFile(this, getPackageName() + ".foto", f);
                cam = new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, camUri)
                        .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (Exception e) { cam = null; camUri = null; }
        }
        Intent go;
        if (cam != null && p.isCaptureEnabled()) go = cam;
        else if (cam != null) { go = Intent.createChooser(p.createIntent(), null); go.putExtra(Intent.EXTRA_INITIAL_INTENTS, new Intent[]{cam}); }
        else go = p.createIntent();
        try { startActivityForResult(go, RQ_FILE); }
        catch (Exception e) { if (fileCb != null) fileCb.onReceiveValue(null); fileCb = null; }
    }

    /** Pintasan ikon (tekan lama ikon aplikasi): talkitnow://buka/<menu> */
    String pendingView = null;
    void handleIntent(Intent i) {
        if (i == null || i.getData() == null) return;
        android.net.Uri d = i.getData();
        /* undangan grup: talkitnow://gabung?g=… atau https://…/gabung#g=… */
        if ("gabung".equals(d.getHost()) || "telpon".equals(d.getHost()) || "profil".equals(d.getHost()) || (d.getPath() != null && (d.getPath().startsWith("/gabung") || d.getPath().startsWith("/telpon") || d.getPath().startsWith("/profil")))) {
            final String u = org.json.JSONObject.quote(d.toString());
            web.postDelayed(() -> web.evaluateJavascript("window.openJoin&&window.openJoin(" + u + ")", null), 1200);
            return;
        }
        if (!"talkitnow".equals(d.getScheme())) return;
        String v = i.getData().getLastPathSegment();
        if (v == null || !v.matches("[a-z]+")) return;
        pendingView = v;
        web.postDelayed(() -> web.evaluateJavascript("window.openView&&window.openView('" + pendingView + "')", null), 900);
    }

    @Override
    protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); handleIntent(i); }

    boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (code == RQ_CAM && camReq != null) {
            boolean all = res.length > 0; for (int x : res) if (x != PackageManager.PERMISSION_GRANTED) all = false;
            if (all) camReq.grant(camReq.getResources()); else camReq.deny(); camReq = null; }
        else if (code == RQ_GEO && geoCb != null) { geoCb.invoke(geoOrigin, ok, false); geoCb = null; }
        else if (code == RQ_MESH) mesh.afterPermissions();
        else if (code == RQ_CAMFILE && pendingParams != null) { WebChromeClient.FileChooserParams p = pendingParams; pendingParams = null; openChooser(p, true); }
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == RQ_FILE && fileCb != null) {
            Uri[] got = WebChromeClient.FileChooserParams.parseResult(result, data);
            if (got == null && result == RESULT_OK && camUri != null) got = new Uri[]{camUri};
            fileCb.onReceiveValue(got);
            fileCb = null;
        } else super.onActivityResult(code, result, data);
    }

    /** Tombol kembali ponsel = tombol ← di aplikasi: mundur satu langkah; di beranda tekan dua kali untuk keluar. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){try{if(window.tinBack)return tinBack()}catch(e){}var o=document.getElementById('ov');if(o&&!o.hidden){closeShow();return 1}" +
                "var b=document.getElementById('backBtn');if(b&&!b.hidden){b.click();return 1}return 0})()", v -> {
            if ("0".equals(v)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onResume() {
        super.onResume();
        visible = true;
        Siaga.uiVisible(this);
        if (appUpdate != null) appUpdate.onResume();
        // halaman memeriksa versi baru setiap kali aplikasi kembali tampil
        if (web != null) web.evaluateJavascript("window.checkUpd&&window.checkUpd(true)", null);
    }

    @Override
    protected void onPause() { visible = false; super.onPause(); }

    @Override
    protected void onDestroy() { alive = false; visible = false; if (Kantuk.web == web) Kantuk.web = null; mesh.detach(this); speak.shutdown(); compass.stop(); callAudio.end(); super.onDestroy(); }
}
