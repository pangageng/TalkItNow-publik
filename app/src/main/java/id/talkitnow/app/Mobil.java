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
    /* ---------- v85: 🚗 Tumpangan untuk pengemudi di layar mobil ---------- */
    static volatile String RIDE = null;
    static JSONObject ride(CarContext c) {
        String j = RIDE; if (j == null) { j = Siaga.sp(c).getString("carRide", "{}"); RIDE = j; }
        try { return new JSONObject(j); } catch (Exception e) { return new JSONObject(); }
    }
    static String rl(CarContext c, String k, String def) { JSONObject l = ride(c).optJSONObject("lbl"); return l != null && l.has(k) ? l.optString(k, def) : def; }
    /** kirim perintah ke halaman (langsung bila halaman hidup, bila tidak disimpan & diambil saat halaman aktif) */
    static void act(CarContext c, JSONObject a) {
        try { a.put("ts", System.currentTimeMillis()); } catch (Exception e) { }
        final String j = a.toString();
        Mesh m = Mesh.inst; android.webkit.WebView w = m == null ? null : m.web;
        if (w != null) { w.post(() -> { try { w.evaluateJavascript("window.carRideAct&&window.carRideAct(" + JSONObject.quote(j) + ")", null); } catch (Exception e) { } }); return; }
        try { org.json.JSONArray q = new org.json.JSONArray(Siaga.sp(c).getString("carRideQ", "[]")); q.put(new JSONObject(j)); Siaga.sp(c).edit().putString("carRideQ", q.toString()).apply(); } catch (Exception e) { }
        androidx.car.app.CarToast.makeText(c, rl(c, "openPhone", "Buka TalkItNow di HP sekali agar perintah dijalankan"), androidx.car.app.CarToast.LENGTH_LONG).show();
    }
    static void nav(CarContext c, double la, double lo) {
        try { c.startCarApp(new Intent(CarContext.ACTION_NAVIGATE, android.net.Uri.parse("geo:0,0?q=" + la + "," + lo))); }
        catch (Exception e) { androidx.car.app.CarToast.makeText(c, rl(c, "noNav", "Aplikasi navigasi tidak tersedia"), androidx.car.app.CarToast.LENGTH_SHORT).show(); }
    }
    static JSONObject o(String k, String v) { try { return new JSONObject().put("a", k).put("k", v); } catch (Exception e) { return new JSONObject(); } }
    static Row rideRow(CarContext c) {
        JSONObject r = ride(c); org.json.JSONArray t = r.optJSONArray("trips"), od = r.optJSONArray("orders");
        if (!r.optBoolean("drv") && (t == null || t.length() == 0)) return null;
        String sub = t != null && t.length() > 0 ? "▶ " + t.optJSONObject(0).optString("n") + " · " + t.optJSONObject(0).optString("phT") : (od == null ? 0 : od.length()) + " " + rl(c, "ordersN", "order di sekitar");
        return new Row.Builder().setTitle("🚗 " + rl(c, "title", "Tumpangan")).addText(sub).setBrowsable(true).setOnClickListener(() -> c.getCarService(androidx.car.app.ScreenManager.class).push(new Tumpang(c))).build();
    }
    /** daftar order + perjalanan aktif */
    static class Tumpang extends Screen implements DefaultLifecycleObserver {
        final Handler h = new Handler(Looper.getMainLooper()); String sig = "", msg = "";
        final Runnable poll = new Runnable() { public void run() { JSONObject r = ride(getCarContext()); String s = r.optString("sig"); if (!s.equals(sig)) { sig = s; invalidate(); }
            String m = r.optString("msg"); if (!m.isEmpty() && !m.equals(msg)) { msg = m; androidx.car.app.CarToast.makeText(getCarContext(), m.replaceFirst("^\\d+\\|", ""), androidx.car.app.CarToast.LENGTH_LONG).show(); }
            h.postDelayed(this, 1500); } };
        Tumpang(CarContext c) { super(c); getLifecycle().addObserver(this); msg = ride(c).optString("msg"); }
        @Override public void onStart(@NonNull LifecycleOwner o) { h.post(poll); }
        @Override public void onStop(@NonNull LifecycleOwner o) { h.removeCallbacks(poll); }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext(); JSONObject r = ride(c); ItemList.Builder l = new ItemList.Builder(); int n = 0, max = 6;
            try { max = c.getCarService(androidx.car.app.constraints.ConstraintManager.class).getContentLimit(androidx.car.app.constraints.ConstraintManager.CONTENT_LIMIT_TYPE_LIST); } catch (Throwable t) { }
            org.json.JSONArray t = r.optJSONArray("trips");
            if (t != null) for (int i = 0; i < t.length() && n < max; i++, n++) { final JSONObject x = t.optJSONObject(i); final String k = x.optString("k");
                l.addItem(new Row.Builder().setTitle("▶ " + x.optString("n") + " · " + x.optString("phT")).addText(x.optString("to")).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(new Trip(c, k))).build()); }
            org.json.JSONArray od = r.optJSONArray("orders");
            if (od != null) for (int i = 0; i < od.length() && n < max; i++, n++) { final JSONObject x = od.optJSONObject(i); final String id = x.optString("id");
                l.addItem(new Row.Builder().setTitle(x.optString("title")).addText(x.optString("line1")).addText(x.optString("line2")).setBrowsable(true).setOnClickListener(() -> getScreenManager().push(new Order(c, id))).build()); }
            if (n == 0) l.setNoItemsMessage(rl(c, "none", "Belum ada order di sekitar."));
            long age = (System.currentTimeMillis() - r.optLong("ts")) / 60000;
            String title = "🚗 " + rl(c, "title", "Tumpangan") + (r.optLong("ts") > 0 && age >= 3 ? " · " + rl(c, "stale", "buka HP untuk memperbarui") : "");
            return new ListTemplate.Builder().setSingleList(l.build()).setTitle(title).setHeaderAction(Action.BACK).build();
        }
    }
    static JSONObject find(CarContext c, String arr, String key, String v) { org.json.JSONArray a = ride(c).optJSONArray(arr); if (a != null) for (int i = 0; i < a.length(); i++) if (v.equals(a.optJSONObject(i).optString(key))) return a.optJSONObject(i); return null; }
    /** rincian order: tawar sesuai harga / arah ke titik jemput */
    static class Order extends Screen {
        final String id; Order(CarContext c, String id) { super(c); this.id = id; }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext(); JSONObject x = find(c, "orders", "id", id);
            androidx.car.app.model.Pane.Builder p = new androidx.car.app.model.Pane.Builder();
            if (x == null) { p.addRow(new Row.Builder().setTitle(rl(c, "gone", "Order sudah tidak tersedia")).build()); return new androidx.car.app.model.PaneTemplate.Builder(p.build()).setTitle("🚗").setHeaderAction(Action.BACK).build(); }
            p.addRow(new Row.Builder().setTitle(x.optString("title")).addText(x.optString("line1")).build());
            p.addRow(new Row.Builder().setTitle(x.optString("route")).addText(x.optString("terms")).build());
            if (x.optBoolean("offered")) p.addRow(new Row.Builder().setTitle("✓ " + rl(c, "offered", "Tawaran terkirim — tunggu jawaban")).build());
            else p.addAction(new Action.Builder().setTitle(rl(c, "offerAt", "Tawar sesuai harga")).setBackgroundColor(androidx.car.app.model.CarColor.GREEN)
                .setOnClickListener(() -> { act(c, o("offer", id)); androidx.car.app.CarToast.makeText(c, rl(c, "offerSent", "Tawaran dikirim"), androidx.car.app.CarToast.LENGTH_SHORT).show(); getScreenManager().pop(); }).build());
            if (x.has("la")) p.addAction(new Action.Builder().setTitle(rl(c, "navPick", "Arah ke jemput")).setOnClickListener(() -> nav(c, x.optDouble("la"), x.optDouble("lo"))).build());
            return new androidx.car.app.model.PaneTemplate.Builder(p.build()).setTitle(x.optString("n")).setHeaderAction(Action.BACK).build();
        }
    }
    /** perjalanan aktif: tombol tahap + navigasi + bunyikan HP penumpang */
    static class Trip extends Screen implements DefaultLifecycleObserver {
        final String k; final Handler h = new Handler(Looper.getMainLooper()); String sig = "";
        final Runnable poll = new Runnable() { public void run() { JSONObject x = find(getCarContext(), "trips", "k", k); String s = x == null ? "-" : x.toString(); if (!s.equals(sig)) { sig = s; invalidate(); } h.postDelayed(this, 1500); } };
        Trip(CarContext c, String k) { super(c); this.k = k; getLifecycle().addObserver(this); }
        @Override public void onStart(@NonNull LifecycleOwner o) { h.post(poll); }
        @Override public void onStop(@NonNull LifecycleOwner o) { h.removeCallbacks(poll); }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext(); JSONObject x = find(c, "trips", "k", k);
            androidx.car.app.model.Pane.Builder p = new androidx.car.app.model.Pane.Builder();
            if (x == null) { p.addRow(new Row.Builder().setTitle(rl(c, "tripEnd", "Perjalanan sudah selesai / batal")).build()); return new androidx.car.app.model.PaneTemplate.Builder(p.build()).setTitle("🚗").setHeaderAction(Action.BACK).build(); }
            p.addRow(new Row.Builder().setTitle(x.optString("phT")).addText(x.optString("info")).build());
            p.addRow(new Row.Builder().setTitle(x.optString("route")).addText(x.optString("terms")).build());
            org.json.JSONArray acts = x.optJSONArray("acts"); int na = 0;
            if (acts != null) for (int i = 0; i < acts.length() && na < 2; i++) { final JSONObject a = acts.optJSONObject(i); final String ak = a.optString("a");
                Action.Builder b = new Action.Builder().setTitle(a.optString("t"));
                if (na == 0) b.setBackgroundColor(androidx.car.app.model.CarColor.GREEN);
                if (ak.equals("nav")) b.setOnClickListener(() -> nav(c, a.optDouble("la"), a.optDouble("lo")));
                else if (ak.equals("code")) b.setOnClickListener(() -> getScreenManager().push(new Kode(c, k)));
                else b.setOnClickListener(() -> { try { act(c, o(ak, k).put("i", a.optInt("i", -1))); } catch (Exception e) { } });
                p.addAction(b.build()); na++; }
            androidx.car.app.model.ActionStrip.Builder s = new androidx.car.app.model.ActionStrip.Builder();
            s.addAction(new Action.Builder().setTitle("🔔").setOnClickListener(() -> act(c, o("ring", k))).build());
            if (x.has("nla")) s.addAction(new Action.Builder().setTitle("🧭").setOnClickListener(() -> nav(c, x.optDouble("nla"), x.optDouble("nlo"))).build());
            return new androidx.car.app.model.PaneTemplate.Builder(p.build()).setTitle(x.optString("n")).setHeaderAction(Action.BACK).setActionStrip(s.build()).build();
        }
    }
    /** kode jemput: papan ketik mobil (hanya saat berhenti — dibatasi sistem mobil) */
    static class Kode extends Screen {
        final String k; Kode(CarContext c, String k) { super(c); this.k = k; }
        @NonNull @Override public Template onGetTemplate() {
            CarContext c = getCarContext();
            return new androidx.car.app.model.SearchTemplate.Builder(new androidx.car.app.model.SearchTemplate.SearchCallback() {
                @Override public void onSearchTextChanged(@NonNull String s) { }
                @Override public void onSearchSubmitted(@NonNull String s) { try { act(c, o("start", k).put("code", s.trim())); } catch (Exception e) { } getScreenManager().pop(); }
            }).setSearchHint(rl(c, "codeHint", "Kode jemput 4 angka dari penumpang")).setShowKeyboardByDefault(true).setHeaderAction(Action.BACK).build();
        }
    }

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
            String s = Siaga.juruState() + "|" + Siaga.juruLastTurn() + "|" + (g.isEmpty() ? "" : g.get(0)[1]) + "|" + ride(getCarContext()).optString("sig");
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
            Row rd = rideRow(c); if (rd != null) rows.add(0, rd);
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
