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
            java.util.List<String[]> g = Siaga.gfRecent();
            String s = Siaga.juruState() + "|" + Siaga.juruLastTurn() + "|" + (g.isEmpty() ? "" : g.get(0)[1]);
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
            java.util.List<Row> rows = new java.util.ArrayList<>();
            Row area = areaRow(c);
            if (st.equals("off")) {
                rows.add(row("▶️ " + lbl(c, "startCar", "Mulai juru bahasa"), lbl(c, "startCarD", "Dengar bergantian penumpang ⇄ saya, terjemahan diucapkan lewat suara mobil"), () -> { juru(c, "on"); invalidate(); }));
            } else {
                String now = st.equals("them") ? "🎤 " + lbl(c, "hearThem", "Mendengarkan penumpang…") : st.equals("me") ? "🎤 " + lbl(c, "hearMe", "Mendengarkan Anda…") : "⏸ " + lbl(c, "pausedS", "Dijeda");
                String last = Siaga.juruLastTurn();
                String lastTxt = "";
                if (!last.isEmpty()) { String[] p = last.split("\n", 3); lastTxt = (p.length > 2 ? p[1] + " → " + p[2] : last); }
                rows.add(row(now, lastTxt, null));
                if (area != null) { rows.add(area); area = null; }
                rows.add(row("🎤 " + lbl(c, "them", "Penumpang") + " " + lbl(c, "speaks", "bicara"), null, () -> { juru(c, "them"); invalidate(); }));
                rows.add(row("🎤 " + lbl(c, "me", "Saya") + " " + lbl(c, "speaks", "bicara"), null, () -> { juru(c, "me"); invalidate(); }));
                rows.add(row(st.equals("pause") ? lbl(c, "resume", "▶️ Lanjut") : lbl(c, "pause", "⏸ Jeda"), null, () -> { juru(c, st.equals("pause") ? "resume" : "pause"); invalidate(); }));
                rows.add(row(lbl(c, "stop", "⏹ Selesai"), null, () -> { juru(c, "off"); invalidate(); }));
            }
            if (area != null) rows.add(area);
            Row loc = row("📍 " + lbl(c, "locCar", "Kirim lokasi saya"), lbl(c, "locCarD", "Pilih percakapan"), () -> getScreenManager().push(new Lokasi(c)));
            int max = 6;
            try { max = c.getCarService(androidx.car.app.constraints.ConstraintManager.class).getContentLimit(androidx.car.app.constraints.ConstraintManager.CONTENT_LIMIT_TYPE_LIST); } catch (Throwable t) { }
            ItemList.Builder l = new ItemList.Builder();
            int n = 0;
            for (Row r : rows) { if (n >= max - 1) break; l.addItem(r); n++; }
            l.addItem(loc);
            return new ListTemplate.Builder().setSingleList(l.build()).setTitle(lbl(c, "title", "🚗 Juru bahasa")).setHeaderAction(Action.APP_ICON).build();
        }
    }

    /** v71: peringatan area aman terakhir (2 jam terakhir) → baris di layar utama; ketuk = daftar peringatan */
    static Row areaRow(CarContext c) {
        java.util.List<String[]> g = Siaga.gfRecent();
        if (g.isEmpty()) return null;
        long ago = (System.currentTimeMillis() - Long.parseLong(g.get(0)[1])) / 60000;
        if (ago > 120) return null;
        return new Row.Builder().setTitle("🛡️ " + lbl(c, "gfCar", "Area aman"))
            .addText(g.get(0)[0] + " · " + ago + " " + lbl(c, "minAgo", "mnt lalu"))
            .setOnClickListener(() -> c.getCarService(androidx.car.app.ScreenManager.class).push(new Area(c))).build();
    }
    static class Area extends Screen {
        Area(CarContext c) { super(c); }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext();
            ItemList.Builder l = new ItemList.Builder();
            int n = 0;
            for (String[] g : Siaga.gfRecent()) {
                if (n++ >= 6) break;
                long ago = (System.currentTimeMillis() - Long.parseLong(g[1])) / 60000;
                l.addItem(new Row.Builder().setTitle(g[0]).addText(ago + " " + lbl(c, "minAgo", "mnt lalu")).build());
            }
            if (n == 0) l.setNoItemsMessage(lbl(c, "gfNone", "Belum ada peringatan area."));
            return new ListTemplate.Builder().setSingleList(l.build()).setTitle("🛡️ " + lbl(c, "gfCar", "Area aman")).setHeaderAction(Action.BACK).build();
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
