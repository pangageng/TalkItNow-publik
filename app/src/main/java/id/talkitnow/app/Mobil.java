package id.talkitnow.app;

import android.content.Intent;
import android.os.Handler;
import android.os.Looper;

import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.model.Action;
import androidx.car.app.model.ItemList;
import androidx.car.app.model.ListTemplate;
import androidx.car.app.model.Row;
import androidx.car.app.model.Template;
import androidx.car.app.validation.HostValidator;
import androidx.lifecycle.DefaultLifecycleObserver;
import androidx.lifecycle.LifecycleOwner;

import org.json.JSONObject;

/**
 * v70 — Layar TalkItNow di Android Auto (templat Car App Library).
 * Isi: 🚗 Juru bahasa (mulai · siapa bicara · jeda · selesai · giliran terakhir) dan 📍 kirim lokasi ke percakapan terakhir.
 * Pesan & balas suara tetap lewat pemberitahuan percakapan (cara resmi Android Auto).
 * Aplikasi di luar Play Store hanya tampil bila "Sumber tidak dikenal" dinyalakan di setelan pengembang Android Auto.
 */
public class Mobil extends CarAppService {
    @NonNull @Override public HostValidator createHostValidator() { return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR; }
    @NonNull @Override public Session onCreateSession() {
        return new Session() { @NonNull @Override public Screen onCreateScreen(@NonNull Intent intent) { return new Utama(getCarContext()); } };
    }

    static String lbl(CarContext c, String k, String def) {
        try { JSONObject l = new JSONObject(Siaga.sp(c).getString("juruLast", "{}")).optJSONObject("lbl"); if (l != null && l.has(k)) return l.optString(k, def); } catch (Exception e) { }
        return def;
    }
    static void startSiaga(CarContext c) {
        if (Siaga.inst != null) return;
        try {
            Intent i = new Intent(c, Siaga.class);
            if (android.os.Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
        } catch (Exception e) { }
    }
    static void juru(CarContext c, String cmd) {
        try {
            JSONObject o = new JSONObject().put("cmd", cmd);
            if (cmd.equals("on")) {
                JSONObject last = new JSONObject(Siaga.sp(c).getString("juruLast", "{}"));
                o.put("me", last.optString("me", "id-ID")).put("them", last.optString("them", "en-US")).put("first", 1);
                if (last.optJSONObject("lbl") != null) o.put("lbl", last.optJSONObject("lbl"));
            }
            final String j = o.toString();
            startSiaga(c);
            final Handler h = new Handler(Looper.getMainLooper());
            final int[] n = {0};
            final Runnable[] r = new Runnable[1];
            r[0] = () -> { if (Siaga.juru(j)) return; if (++n[0] < 20) h.postDelayed(r[0], 250); };
            h.post(r[0]);
        } catch (Exception e) { }
    }

    /** layar utama: juru bahasa + kirim lokasi */
    static class Utama extends Screen implements DefaultLifecycleObserver {
        final Handler h = new Handler(Looper.getMainLooper());
        String sig = "";
        final Runnable poll = new Runnable() { public void run() {
            String s = Siaga.juruState() + "|" + Siaga.juruLastTurn();
            if (!s.equals(sig)) { sig = s; invalidate(); }
            h.postDelayed(this, 1200);
        } };
        Utama(CarContext c) { super(c); getLifecycle().addObserver(this); }
        @Override public void onStart(@NonNull LifecycleOwner o) { h.post(poll); }
        @Override public void onStop(@NonNull LifecycleOwner o) { h.removeCallbacks(poll); }

        Row row(String title, String text, Runnable onClick) {
            Row.Builder b = new Row.Builder().setTitle(title.isEmpty() ? " " : title);
            if (text != null && !text.isEmpty()) b.addText(text);
            if (onClick != null) b.setOnClickListener(onClick::run);
            return b.build();
        }

        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext();
            String st = Siaga.juruState();
            ItemList.Builder l = new ItemList.Builder();
            if (st.equals("off")) {
                l.addItem(row("▶️ " + lbl(c, "startCar", "Mulai juru bahasa"), lbl(c, "startCarD", "Dengar bergantian penumpang ⇄ saya, terjemahan diucapkan lewat suara mobil"), () -> { juru(c, "on"); invalidate(); }));
            } else {
                String now = st.equals("them") ? "🎤 " + lbl(c, "hearThem", "Mendengarkan penumpang…") : st.equals("me") ? "🎤 " + lbl(c, "hearMe", "Mendengarkan Anda…") : "⏸ " + lbl(c, "pausedS", "Dijeda");
                String last = Siaga.juruLastTurn();
                String lastTxt = "";
                if (!last.isEmpty()) { String[] p = last.split("\n", 3); lastTxt = (p.length > 2 ? p[1] + " → " + p[2] : last); }
                l.addItem(row(now, lastTxt, null));
                l.addItem(row("🎤 " + lbl(c, "them", "Penumpang") + " " + lbl(c, "speaks", "bicara"), null, () -> { juru(c, "them"); invalidate(); }));
                l.addItem(row("🎤 " + lbl(c, "me", "Saya") + " " + lbl(c, "speaks", "bicara"), null, () -> { juru(c, "me"); invalidate(); }));
                l.addItem(row(st.equals("pause") ? lbl(c, "resume", "▶️ Lanjut") : lbl(c, "pause", "⏸ Jeda"), null, () -> { juru(c, st.equals("pause") ? "resume" : "pause"); invalidate(); }));
                l.addItem(row(lbl(c, "stop", "⏹ Selesai"), null, () -> { juru(c, "off"); invalidate(); }));
            }
            l.addItem(row("📍 " + lbl(c, "locCar", "Kirim lokasi saya"), lbl(c, "locCarD", "Pilih percakapan"), () -> getScreenManager().push(new Lokasi(c))));
            return new ListTemplate.Builder().setSingleList(l.build()).setTitle(lbl(c, "title", "🚗 Juru bahasa")).setHeaderAction(Action.APP_ICON).build();
        }
    }

    /** pilih percakapan untuk dikirimi lokasi */
    static class Lokasi extends Screen {
        Lokasi(CarContext c) { super(c); }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext();
            ItemList.Builder l = new ItemList.Builder();
            java.util.List<String[]> cs = Siaga.recentConvs();
            int n = 0;
            for (String[] cv : cs) {
                if (n++ >= 6) break;
                final String key = cv[0];
                l.addItem(new Row.Builder().setTitle(cv[1] == null || cv[1].isEmpty() ? "TalkItNow" : cv[1]).setOnClickListener(() -> {
                    Siaga.locToKey(key);
                    androidx.car.app.CarToast.makeText(c, lbl(c, "locSentCar", "📍 Lokasi dikirim"), androidx.car.app.CarToast.LENGTH_SHORT).show();
                    getScreenManager().pop();
                }).build());
            }
            if (n == 0) l.setNoItemsMessage(lbl(c, "noConv", "Belum ada percakapan. Pesan yang masuk akan muncul di sini."));
            return new ListTemplate.Builder().setSingleList(l.build()).setTitle("📍 " + lbl(c, "locCar", "Kirim lokasi saya")).setHeaderAction(Action.BACK).build();
        }
    }
}
