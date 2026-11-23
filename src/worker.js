// Perantara internet untuk obrolan rombongan TalkItNow.
// Hanya meneruskan baris "id|gid|isi" yang sudah dikunci di ponsel; perantara tidak bisa membaca isinya.
// Satu "ruang" per rombongan (nama ruang = sidik kunci rombongan). Pesan pendek terakhir disimpan
// sebentar supaya anggota yang baru tersambung ikut menerima.
import { DurableObject } from "cloudflare:workers";

const MAX_LINE = 40000, HIST_N = 120, HIST_BYTES = 200000, HIST_LINE = 12000;

export class Room extends DurableObject {
  async fetch(req) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const h = (await this.ctx.storage.get("h")) || [];
    if (h.length) server.send(h.join("\n"));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== "string" || msg.length > MAX_LINE || msg.split("|").length < 3) return;
    for (const o of this.ctx.getWebSockets()) if (o !== ws) { try { o.send(msg); } catch (e) {} }
    if (msg.length > HIST_LINE) return;
    let h = (await this.ctx.storage.get("h")) || [];
    h.push(msg);
    while (h.length > HIST_N || h.reduce((a, l) => a + l.length, 0) > HIST_BYTES) h.shift();
    await this.ctx.storage.put("h", h);
    await this.ctx.storage.setAlarm(Date.now() + 3 * 24 * 3600 * 1000);
  }
  async webSocketClose(ws, code) { try { ws.close(code, "selesai"); } catch (e) {} }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

// Penyimpanan berkas sementara (video & dokumen obrolan). Isinya SUDAH TERKUNCI di HP pengirim (AES-GCM);
// kuncinya hanya ada di dalam pesan grup, jadi perantara tidak bisa membukanya. Dihapus otomatis setelah 14 hari.
const FILE_MAX = 17 * 1024 * 1024, CHUNK = 1900000;
export class Berkas extends DurableObject {
  async fetch(req) {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS c (i INTEGER PRIMARY KEY, b BLOB)");
    if (req.method === "POST") {
      const buf = new Uint8Array(await req.arrayBuffer());
      if (!buf.length || buf.length > FILE_MAX) return new Response("ukuran tidak sah", { status: 413 });
      sql.exec("DELETE FROM c");
      for (let i = 0, n = 0; i < buf.length; i += CHUNK, n++) sql.exec("INSERT INTO c (i, b) VALUES (?, ?)", n, buf.slice(i, i + CHUNK).buffer);
      await this.ctx.storage.setAlarm(Date.now() + 14 * 24 * 3600 * 1000);
      return new Response("ok");
    }
    const parts = [...sql.exec("SELECT b FROM c ORDER BY i")].map(r => new Uint8Array(r.b));
    if (!parts.length) return new Response("tidak ada", { status: 404 });
    return new Response(new Blob(parts), { headers: { "content-type": "application/octet-stream" } });
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
// Direktori nomor HP (hanya bila pengguna mengizinkan): yang disimpan sidik nomor (SHA-256), bukan nomornya.
export class Direktori extends DurableObject {
  async fetch(req) {
    const sql = this.ctx.storage.sql, u = new URL(req.url);
    sql.exec("CREATE TABLE IF NOT EXISTS d (h TEXT, pid TEXT, n TEXT, pk TEXT, ts INTEGER, PRIMARY KEY (h, pid))");
    let b = {}; try { b = await req.json(); } catch (e) { return new Response("tidak sah", { status: 400 }); }
    const okS = (x, m) => typeof x === "string" && x.length > 0 && x.length <= m;
    if (u.pathname === "/daftar") {
      if (!okS(b.h, 64) || !okS(b.pid, 40) || !okS(b.pk, 300)) return new Response("tidak sah", { status: 400 });
      sql.exec("DELETE FROM d WHERE pid = ?", b.pid);
      sql.exec("INSERT OR REPLACE INTO d (h, pid, n, pk, ts) VALUES (?, ?, ?, ?, ?)", b.h, b.pid, String(b.n || "").slice(0, 60), b.pk, Date.now());
      return Response.json({ ok: 1 });
    }
    /* ID khusus @nama: pemilik dibuktikan dengan rahasia (hanya hash-nya yang disimpan) */
    if (u.pathname.startsWith("/nama/") || u.pathname.startsWith("/cadangan/")) {
      sql.exec("CREATE TABLE IF NOT EXISTS nm (h TEXT PRIMARY KEY, pid TEXT, n TEXT, pk TEXT, sh TEXT, ts INTEGER)");
      sql.exec("CREATE TABLE IF NOT EXISTS bk (h TEXT PRIMARY KEY, c TEXT, ts INTEGER)");
      const NM = /^[a-z][a-z0-9._]{2,19}$/;
      const sha = async x => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tin-nama|" + x)))].map(b => b.toString(16).padStart(2, "0")).join("");
      const row = h => { for (const x of sql.exec("SELECT h, pid, n, pk, sh FROM nm WHERE h = ?", h)) return x; return null; };
      if (!NM.test(String(b.h || ""))) return new Response("tidak sah", { status: 400 });
      if (u.pathname === "/nama/cari") { const x = row(b.h); return Response.json(x ? { pid: x.pid, n: x.n, pk: x.pk } : {}); }
      if (u.pathname === "/cadangan/ambil") { for (const x of sql.exec("SELECT c, ts FROM bk WHERE h = ?", b.h)) return Response.json({ c: x.c, ts: x.ts }); return Response.json({}); }
      if (!okS(b.s, 80)) return new Response("tidak sah", { status: 400 });
      const sh = await sha(b.s), x = row(b.h);
      if (u.pathname === "/nama/pakai") {
        if (!okS(b.pid, 40) || !okS(b.pk, 300)) return new Response("tidak sah", { status: 400 });
        if (x && x.sh !== sh) return Response.json({ err: "dipakai" }, { status: 409 });
        const old = []; for (const y of sql.exec("SELECT h FROM nm WHERE sh = ? AND h != ?", sh, b.h)) old.push(y.h);
        old.forEach(h => { sql.exec("DELETE FROM nm WHERE h = ?", h); sql.exec("DELETE FROM bk WHERE h = ?", h); });
        sql.exec("INSERT OR REPLACE INTO nm (h, pid, n, pk, sh, ts) VALUES (?, ?, ?, ?, ?, ?)", b.h, b.pid, String(b.n || "").slice(0, 60), b.pk, sh, Date.now());
        return Response.json({ ok: 1 });
      }
      if (!x || x.sh !== sh) return Response.json({ err: "bukan pemilik" }, { status: 403 });
      if (u.pathname === "/nama/lepas") { sql.exec("DELETE FROM nm WHERE h = ?", b.h); sql.exec("DELETE FROM bk WHERE h = ?", b.h); return Response.json({ ok: 1 }); }
      if (u.pathname === "/cadangan/simpan") {
        if (!okS(b.c, 195000)) return new Response("terlalu besar", { status: 413 });
        sql.exec("INSERT OR REPLACE INTO bk (h, c, ts) VALUES (?, ?, ?)", b.h, b.c, Date.now());
        return Response.json({ ok: 1 });
      }
      return new Response("tidak ada", { status: 404 });
    }
    /* 🛍️ Cari Layanan: usaha yang ditambahkan pengguna, ulasan, klaim pemilik */
    if (u.pathname.startsWith("/lay/")) return this.lay(u.pathname.slice(5), b, sql, okS);
    if (u.pathname === "/hapus") { if (okS(b.pid, 40)) sql.exec("DELETE FROM d WHERE pid = ?", b.pid); return Response.json({ ok: 1 }); }
    if (u.pathname === "/cari") {
      const hs = Array.isArray(b.h) ? b.h.filter(x => okS(x, 64)).slice(0, 2000) : [], r = [];
      for (let i = 0; i < hs.length; i += 90) {
        const part = hs.slice(i, i + 90);
        for (const x of sql.exec(`SELECT h, pid, n, pk FROM d WHERE h IN (${part.map(() => "?").join(",")})`, ...part)) r.push({ h: x.h, pid: x.pid, n: x.n, pk: x.pk });
      }
      return Response.json({ r });
    }
    return new Response("tidak ada", { status: 404 });
  }
  async lay(op, b, sql, okS) {
    sql.exec("CREATE TABLE IF NOT EXISTS lay (id TEXT PRIMARY KEY, cat TEXT, cx TEXT, n TEXT, d TEXT, mp TEXT, la REAL, lo REAL, kt TEXT, by TEXT, own TEXT, ts INTEGER, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS rv (id TEXT, pid TEXT, n TEXT, st INTEGER, tx TEXT, rep TEXT, ts INTEGER, rp INTEGER DEFAULT 0, PRIMARY KEY (id, pid))");
    sql.exec("CREATE TABLE IF NOT EXISTS au (pid TEXT PRIMARY KEY, sh TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS lp (id TEXT, to_ TEXT, pid TEXT, PRIMARY KEY (id, to_, pid))");
    const CATS = ["hotel", "inap", "makan", "sewa", "alat", "paket", "pandu", "juru", "uang", "klinik", "wni", "lain"];
    const one = (q, ...a) => { for (const x of sql.exec(q, ...a)) return x; return null; };
    const str = (x, m) => String(x == null ? "" : x).trim().slice(0, m);
    const num = (x, lim) => typeof x === "number" && isFinite(x) && Math.abs(x) <= lim ? x : null;
    const km = (a, c, d, e) => { const R = 6371, r = Math.PI / 180, dl = (d - a) * r, dn = (e - c) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(d * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    const HOLD = 86400000, now = Date.now();
    const visible = id => { const L = []; for (const r of sql.exec("SELECT rv.pid, rv.n, rv.st, rv.tx, rv.rep, rv.ts FROM rv JOIN au ON au.pid = rv.pid WHERE rv.id = ? AND rv.rp < 5 AND au.ts < ? ORDER BY rv.ts DESC LIMIT 100", id, now - HOLD)) L.push(r); return L; };
    const stat = id => { const x = one("SELECT COUNT(*) AS n, AVG(rv.st) AS a FROM rv JOIN au ON au.pid = rv.pid WHERE rv.id = ? AND rv.rp < 5 AND au.ts < ?", id, now - HOLD); return { rn: x ? x.n : 0, av: x && x.a ? Math.round(x.a * 10) / 10 : 0 }; };
    const pub = x => ({ id: x.id, cat: x.cat, cx: x.cx, n: x.n, d: x.d, mp: x.mp, la: x.la, lo: x.lo, kt: x.kt, own: x.own || "" });
    if (op === "cari") {
      const la = num(b.la, 90), lo = num(b.lo, 180), cat = CATS.includes(b.cat) ? b.cat : "", q = str(b.q, 60).toLowerCase();
      let L = []; const args = []; let w = "rp < 5";
      if (cat) { w += " AND cat = ?"; args.push(cat); }
      if (q) { w += " AND (lower(n) LIKE ? OR lower(d) LIKE ? OR lower(cx) LIKE ?)"; args.push("%" + q + "%", "%" + q + "%", "%" + q + "%"); }
      if (la != null && lo != null) { const dl = b.mirip ? 0.02 : 0.5; w += " AND la BETWEEN ? AND ? AND lo BETWEEN ? AND ?"; args.push(la - dl, la + dl, lo - dl * 1.5, lo + dl * 1.5); }
      for (const x of sql.exec(`SELECT * FROM lay WHERE ${w} ORDER BY ts DESC LIMIT 200`, ...args)) L.push(x);
      L = L.map(x => Object.assign(pub(x), stat(x.id), la != null && x.la != null ? { km: Math.round(km(la, lo, x.la, x.lo) * 100) / 100 } : {}));
      if (la != null) L.sort((a, c) => (a.km ?? 1e9) - (c.km ?? 1e9));
      return Response.json({ r: L.slice(0, b.mirip ? 5 : 60) });
    }
    if (op === "lihat") {
      const x = one("SELECT * FROM lay WHERE id = ? AND rp < 5", str(b.id, 20)); if (!x) return Response.json({});
      const mine = okS(b.pid, 40) ? one("SELECT st, tx FROM rv WHERE id = ? AND pid = ?", x.id, b.pid) : null;
      return Response.json({ x: Object.assign(pub(x), stat(x.id), { rv: visible(x.id), mine }) });
    }
    /* yang mengubah data wajib membuktikan pemilik ID (rahasia di HP; hanya hash yang disimpan) */
    if (!okS(b.pid, 40) || !okS(b.s, 80)) return new Response("tidak sah", { status: 400 });
    const sh = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tin-au|" + b.s)))].map(v => v.toString(16).padStart(2, "0")).join("");
    const au = one("SELECT sh FROM au WHERE pid = ?", b.pid);
    if (!au) sql.exec("INSERT INTO au (pid, sh, ts) VALUES (?, ?, ?)", b.pid, sh, now);
    else if (au.sh !== sh) return Response.json({ err: "bukan pemilik" }, { status: 403 });
    if (op === "tambah") {
      const n = str(b.n, 80), cat = CATS.includes(b.cat) ? b.cat : ""; if (!n || !cat) return new Response("tidak sah", { status: 400 });
      const c = one("SELECT COUNT(*) AS k FROM lay WHERE by = ? AND ts > ?", b.pid, now - 86400000); if (c && c.k >= 20) return Response.json({ err: "batas" }, { status: 429 });
      const mp = /^https?:\/\//i.test(String(b.mp || "")) ? str(b.mp, 300) : "", id = [...crypto.getRandomValues(new Uint8Array(8))].map(v => v.toString(16).padStart(2, "0")).join("");
      sql.exec("INSERT INTO lay (id, cat, cx, n, d, mp, la, lo, kt, by, own, ts, rp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 0)", id, cat, cat === "lain" ? str(b.cx, 40) : "", n, str(b.d, 400), mp, num(b.la, 90), num(b.lo, 180), str(b.kt, 160), b.pid, now);
      return Response.json({ id });
    }
    const x = one("SELECT * FROM lay WHERE id = ?", str(b.id, 20)); if (!x) return Response.json({ err: "tidak ada" }, { status: 404 });
    if (op === "ulas") {
      const st = Math.round(+b.st); if (!(st >= 1 && st <= 5) || x.own === b.pid) return new Response("tidak sah", { status: 400 });
      sql.exec("INSERT INTO rv (id, pid, n, st, tx, rep, ts, rp) VALUES (?, ?, ?, ?, ?, '', ?, 0) ON CONFLICT(id, pid) DO UPDATE SET n = excluded.n, st = excluded.st, tx = excluded.tx, ts = excluded.ts", x.id, b.pid, str(b.un, 40), st, str(b.tx, 600), now);
      return Response.json({ ok: 1 });
    }
    if (op === "klaim") { if (x.own && x.own !== b.pid) return Response.json({ err: "sudah" }, { status: 409 }); sql.exec("UPDATE lay SET own = ? WHERE id = ?", b.pid, x.id); return Response.json({ ok: 1 }); }
    if (op === "ubah") {
      if (x.own !== b.pid) return Response.json({ err: "bukan pemilik" }, { status: 403 });
      const cat = CATS.includes(b.cat) ? b.cat : x.cat, mp = /^https?:\/\//i.test(String(b.mp || "")) ? str(b.mp, 300) : x.mp;
      sql.exec("UPDATE lay SET n = ?, cat = ?, cx = ?, d = ?, mp = ?, kt = ?, la = COALESCE(?, la), lo = COALESCE(?, lo) WHERE id = ?", str(b.n, 80) || x.n, cat, cat === "lain" ? str(b.cx, 40) : "", str(b.d, 400), mp, str(b.kt, 160), num(b.la, 90), num(b.lo, 180), x.id);
      return Response.json({ ok: 1 });
    }
    if (op === "balas") { if (x.own !== b.pid || !okS(b.to, 40)) return Response.json({ err: "bukan pemilik" }, { status: 403 }); sql.exec("UPDATE rv SET rep = ? WHERE id = ? AND pid = ?", str(b.tx, 400), x.id, b.to); return Response.json({ ok: 1 }); }
    if (op === "lapor") {
      const to = okS(b.to, 40) ? b.to : "";
      if (one("SELECT 1 AS k FROM lp WHERE id = ? AND to_ = ? AND pid = ?", x.id, to, b.pid)) return Response.json({ ok: 1 });
      sql.exec("INSERT INTO lp (id, to_, pid) VALUES (?, ?, ?)", x.id, to, b.pid);
      if (to) sql.exec("UPDATE rv SET rp = rp + 1 WHERE id = ? AND pid = ?", x.id, to); else sql.exec("UPDATE lay SET rp = rp + 1 WHERE id = ?", x.id);
      return Response.json({ ok: 1 });
    }
    return new Response("tidak ada", { status: 404 });
  }
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/relay") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Perlu WebSocket", { status: 426 });
      const r = u.searchParams.get("r") || "";
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(r)) return new Response("Ruang tidak sah", { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(r)).fetch(req);
    }
    if (u.pathname === "/berkas" || u.pathname.startsWith("/berkas/")) {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      let id = u.pathname.slice(8);
      if (req.method === "POST" && !id) id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      else if (req.method !== "GET" || !/^[0-9a-f]{32}$/.test(id)) return new Response("tidak sah", { status: 400, headers: CORS });
      const r = await env.BERKAS.get(env.BERKAS.idFromName(id)).fetch(new Request("https://berkas/", { method: req.method, body: req.method === "POST" ? req.body : undefined }));
      const h = new Headers(r.headers); for (const k in CORS) h.set(k, CORS[k]);
      if (req.method === "POST") return new Response(JSON.stringify(r.ok ? { id } : { err: r.status }), { status: r.status, headers: { ...CORS, "content-type": "application/json" } });
      return new Response(r.body, { status: r.status, headers: h });
    }
    if (u.pathname.startsWith("/dir/")) {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      if (req.method !== "POST") return new Response("tidak sah", { status: 405, headers: CORS });
      const body = await req.text(); if (body.length > 200000) return new Response("terlalu besar", { status: 413, headers: CORS });
      const r = await env.DIREKTORI.get(env.DIREKTORI.idFromName("dir")).fetch(new Request("https://dir/" + u.pathname.slice(5), { method: "POST", body }));
      return new Response(r.body, { status: r.status, headers: { ...CORS, "content-type": "application/json" } });
    }
    if (u.pathname === "/.well-known/assetlinks.json") {
      return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "id.talkitnow.app",
        sha256_cert_fingerprints: ["92:78:FA:05:3B:0D:84:C3:4E:4A:70:4D:F2:BA:A7:95:A3:16:F6:87:8E:0A:15:99:92:10:35:6C:EE:C7:46:E6"] } }]);
    }
    // tautan undangan grup: …/gabung#g=… → halaman aplikasi yang sama
    if (["/gabung", "/gabung/", "/telpon", "/telpon/", "/profil", "/profil/"].includes(u.pathname)) return env.ASSETS.fetch(new Request(new URL("/", u), req));
    return env.ASSETS.fetch(req);
  },
};
