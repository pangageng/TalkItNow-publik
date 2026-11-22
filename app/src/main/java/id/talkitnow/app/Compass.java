package id.talkitnow.app;

import android.app.Activity;
import android.content.Context;
import android.hardware.GeomagneticField;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Surface;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

/**
 * Kompas dari sensor ponsel (vektor rotasi): sudah dikoreksi kemiringan ponsel, posisi layar,
 * dan selisih utara magnet ↔ utara sebenarnya. Hasil dikirim ke halaman lewat window.compassIn(derajat, akurasi).
 */
public class Compass implements SensorEventListener {
    final Activity act;
    final WebView web;
    final SensorManager sm;
    float decl = 0f, smooth = Float.NaN;
    int acc = 3;
    long last = 0;
    boolean on = false;

    Compass(Activity a, WebView w) { act = a; web = w; sm = (SensorManager) a.getSystemService(Context.SENSOR_SERVICE); }

    @JavascriptInterface public boolean start() {
        Sensor s = sm.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (s == null) return false;
        if (!on) sm.registerListener(this, s, SensorManager.SENSOR_DELAY_GAME);
        Sensor m = sm.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
        if (m != null && !on) sm.registerListener(this, m, SensorManager.SENSOR_DELAY_UI);
        on = true;
        return true;
    }

    @JavascriptInterface public void stop() { sm.unregisterListener(this); on = false; smooth = Float.NaN; }

    /** Lokasi saat ini, untuk menghitung selisih utara magnet. */
    @JavascriptInterface public void setLoc(double lat, double lon) {
        GeomagneticField g = new GeomagneticField((float) lat, (float) lon, 0f, System.currentTimeMillis());
        decl = g.getDeclination();
    }

    @Override public void onAccuracyChanged(Sensor s, int a) { if (s.getType() == Sensor.TYPE_MAGNETIC_FIELD) acc = a; }

    @Override public void onSensorChanged(SensorEvent e) {
        if (e.sensor.getType() == Sensor.TYPE_MAGNETIC_FIELD) { acc = e.accuracy; return; }
        float[] R = new float[9], O = new float[3], R2 = new float[9];
        SensorManager.getRotationMatrixFromVector(R, e.values);
        // ponsel tegak (seperti memotret) → arah = ke mana kamera menghadap; ponsel datar → arah ujung atas ponsel
        SensorManager.getOrientation(R, O);
        float pitch = (float) Math.toDegrees(O[1]);
        if (Math.abs(pitch) > 50) { SensorManager.remapCoordinateSystem(R, SensorManager.AXIS_X, SensorManager.AXIS_Z, R2); SensorManager.getOrientation(R2, O); }
        float az = (float) Math.toDegrees(O[0]);
        int rot = act.getWindowManager().getDefaultDisplay().getRotation();
        az += rot == Surface.ROTATION_90 ? 90 : rot == Surface.ROTATION_180 ? 180 : rot == Surface.ROTATION_270 ? 270 : 0;
        az = ((az + decl) % 360 + 360) % 360;
        // haluskan supaya panah tidak gemetar (perhatikan lompatan 359° → 0°)
        if (Float.isNaN(smooth)) smooth = az;
        else { float d = ((az - smooth + 540) % 360) - 180; smooth = ((smooth + d * 0.15f) % 360 + 360) % 360; }
        long now = System.currentTimeMillis();
        if (now - last < 80) return;
        last = now;
        final String js = "window.compassIn&&window.compassIn(" + Math.round(smooth) + "," + acc + ")";
        web.post(() -> web.evaluateJavascript(js, null));
    }
}
