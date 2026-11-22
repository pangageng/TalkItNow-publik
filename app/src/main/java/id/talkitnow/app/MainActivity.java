package id.talkitnow.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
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
    static final String HOST = "appassets.androidplatform.net";
    static final int RQ_CAM = 1, RQ_GEO = 2, RQ_FILE = 3, RQ_MESH = 4;

    WebView web;
    Mesh mesh;
    Speak speak;
    ValueCallback<Uri[]> fileCb;
    PermissionRequest camReq;
    GeolocationPermissions.Callback geoCb;
    String geoOrigin;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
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
                try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception e) { }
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
                try { startActivityForResult(p.createIntent(), RQ_FILE); }
                catch (Exception e) { fileCb = null; return false; }
                return true;
            }
        });
        mesh = new Mesh(this, web);
        web.addJavascriptInterface(mesh, "TINMesh");
        speak = new Speak(this, web);
        web.addJavascriptInterface(speak, "TINSpeak");
        web.addJavascriptInterface(new AppUpdate(this), "TINApp");
        web.addJavascriptInterface(new Lens(this, web), "TINLens");
        web.loadUrl("https://" + HOST + "/assets/www/index.html");
    }

    boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] res) {
        boolean ok = res.length > 0 && res[0] == PackageManager.PERMISSION_GRANTED;
        if (code == RQ_CAM && camReq != null) {
            boolean all = res.length > 0; for (int x : res) if (x != PackageManager.PERMISSION_GRANTED) all = false;
            if (all) camReq.grant(camReq.getResources()); else camReq.deny(); camReq = null; }
        else if (code == RQ_GEO && geoCb != null) { geoCb.invoke(geoOrigin, ok, false); geoCb = null; }
        else if (code == RQ_MESH) mesh.afterPermissions();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        if (code == RQ_FILE && fileCb != null) {
            fileCb.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
            fileCb = null;
        } else super.onActivityResult(code, result, data);
    }

    /** Tombol kembali ponsel: tutup jendela, lalu kembali ke menu, baru keluar. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(function(){var o=document.getElementById('ov');if(o&&!o.hidden){closeShow();return 1}" +
                "var b=document.getElementById('backBtn');if(b&&!b.hidden){b.click();return 1}return 0})()", v -> {
            if ("0".equals(v)) moveTaskToBack(true);
        });
    }

    @Override
    protected void onDestroy() { mesh.stop(); speak.shutdown(); super.onDestroy(); }
}
