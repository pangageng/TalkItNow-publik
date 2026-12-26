// Perantara internet untuk obrolan rombongan TalkItNow.
// Hanya meneruskan baris "id|gid|isi" yang sudah dikunci di ponsel; perantara tidak bisa membaca isinya.
// Satu "ruang" per rombongan (nama ruang = sidik kunci rombongan). Pesan pendek terakhir disimpan
// sebentar supaya anggota yang baru tersambung ikut menerima.
import { DurableObject } from "cloudflare:workers";
import AWAL from "../app/src/main/assets/www/layanan-awal.json";

const MAX_LINE = 40000, HIST_N = 250, HIST_BYTES = 200000, HIST_LINE = 12000, EPH_N = 40, EPH_BYTES = 60000;
/* Riwayat kamar: pesan penting (teks, foto, suara, lokasi, status) disimpan terpisah dari sinyal rutin
   (posisi berkala, pantau, tanda dibaca, sapa). Sinyal rutin dari versi 68+ ditandai id berawalan "E_" dan
   disimpan di cincin pendek sendiri, sehingga tidak lagi mendorong keluar pesan penting dari riwayat
   — HP yang sedang tertutup/versi lama tetap menerima pesannya saat tersambung lagi. */
/* 📶 Layanan dorong Google (FCM, v71): saat ada pesan baru di ruang, HP anggota yang terdaftar dibangunkan
   dengan pesan kosong {w:"1"} — tanpa isi & tanpa pengirim. Isi tetap terkunci dan diambil HP dari perantara.
   Aktif hanya bila pemilik memasang FCM_SA (kunci akun layanan, rahasia) & FCM_CFG (pengaturan publik). */
let FCM_TOK = null, FCM_EXP = 0;
const b64u = b => btoa(typeof b === "string" ? b : String.fromCharCode(...b)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
async function fcmAccess(env) {
  if (FCM_TOK && Date.now() < FCM_EXP) return FCM_TOK;
  let sa; try { sa = JSON.parse(env.FCM_SA); } catch (e) { throw new Error("parse"); }
  if (!sa || !sa.client_email || !sa.private_key) throw new Error("field:" + (sa && typeof sa === "object" ? Object.keys(sa).slice(0, 8).join(",").replace(/[^\w,]/g, "").slice(0, 120) : typeof sa));
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", typ: "JWT" })), claim = b64u(JSON.stringify({ iss: sa.client_email, scope: "https://www.googleapis.com/auth/firebase.messaging", aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  let der; try { der = Uint8Array.from(atob(String(sa.private_key).replace(/\\n/g, "\n").replace(/-----[^-]+-----/g, "").replace(/\s+/g, "")), c => c.charCodeAt(0)); } catch (e) { throw new Error("key"); }
  let key; try { key = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]); } catch (e) { throw new Error("key"); }
  const sig = new Uint8Array(await crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, new TextEncoder().encode(head + "." + claim)));
  const r = await fetch("https://oauth2.googleapis.com/token", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "grant_type=urn%3Aietf%3Aparams%3Aoauth%3Agrant-type%3Ajwt-bearer&assertion=" + head + "." + claim + "." + b64u(sig) });
  let j = {}; try { j = await r.json(); } catch (e) { }
  if (!j.access_token) throw new Error("google:" + String(j.error || r.status).slice(0, 40) + (j.error_description ? ":" + String(j.error_description).replace(/[^\w .:-]/g, "").slice(0, 80) : ""));
  FCM_TOK = j.access_token; FCM_EXP = Date.now() + ((j.expires_in || 3600) - 120) * 1000;
  return FCM_TOK;
}
export class Room extends DurableObject {
  async wake() {
    if (!this.env || !this.env.FCM_SA) return;
    const now = Date.now(); if (now - (this.lastWake || 0) < 10000) return; this.lastWake = now;
    const tk = (await this.ctx.storage.get("tk")) || {}, list = Object.keys(tk); if (!list.length) return;
    let at; try { at = await fcmAccess(this.env); } catch (e) { return; }
    const pid = JSON.parse(this.env.FCM_SA).project_id, gone = [];
    await Promise.all(list.slice(0, 300).map(async t => {
      try {
        const r = await fetch("https://fcm.googleapis.com/v1/projects/" + pid + "/messages:send", { method: "POST", headers: { authorization: "Bearer " + at, "content-type": "application/json" },
          body: JSON.stringify({ message: { token: t, data: { w: "1" }, android: { priority: "HIGH", ttl: "600s", collapse_key: "tin" } } }) });
        if (r.status === 404 || r.status === 400) gone.push(t);
      } catch (e) { }
    }));
    if (gone.length) { const cur = (await this.ctx.storage.get("tk")) || {}; gone.forEach(t => delete cur[t]); await this.ctx.storage.put("tk", cur); }
  }
  async fetch(req) {
    const u = new URL(req.url);
    if (u.pathname === "/fcm" && req.method === "POST") {   // daftar / hapus token HP untuk ruang ini
      let b = {}; try { b = await req.json(); } catch (e) { }
      const t = String(b.t || ""); if (t.length < 20 || t.length > 400) return new Response("tidak sah", { status: 400 });
      const tk = (await this.ctx.storage.get("tk")) || {};
      if (b.op === "del") delete tk[t]; else tk[t] = Date.now();
      const ks = Object.keys(tk).sort((a, c) => tk[c] - tk[a]); ks.slice(300).forEach(k => delete tk[k]);
      await this.ctx.storage.put("tk", tk);
      if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(Date.now() + 3 * 24 * 3600 * 1000);
      return Response.json({ ok: 1 });
    }
    /* v98: kirim lewat HTTP (ada tanda terima) & ambil kotak masuk sejak nomor urut tertentu */
    if (u.pathname === "/kirim" && req.method === "POST") {
      const m = await req.text();
      if (m.length > MAX_LINE || m.split("|").length < 3) return Response.json({ ok: 0 }, { status: 400 });
      const sq = await this.simpan(m, null);
      return Response.json({ ok: 1, s: sq });
    }
    if (u.pathname === "/ambil") {
      const since = +(u.searchParams.get("s") || 0) || 0, { qs, q } = await this.kotak();
      return Response.json({ s: qs, L: (since > qs ? q : q.filter(x => x[0] > since)).map(x => x[1]) });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const h = (await this.ctx.storage.get("h")) || [], e = (await this.ctx.storage.get("e")) || [];
    const all = h.concat(e);
    if (all.length) server.send(all.join("\n"));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== "string" || msg.length > MAX_LINE || msg.split("|").length < 3) return;
    await this.simpan(msg, ws);
  }
  /* v114: hemat tulisan penyimpanan. Paket gratis Cloudflare membatasi 100.000 baris tertulis per hari; bila habis,
     semua kirim/ambil gagal sampai 07.00 WIB. Dulu 1 pesan pribadi = 5 baris (q, qs, h, 2× alarm) dan 1 sinyal rutin = 2 baris.
     Sekarang kotak masuk satu kunci "Q" {s, L} (dulu "q" + "qs", tetap terbaca), dan alarm
     pembersih hanya diperbarui bila tersisa < 2 hari → pesan pribadi 2 baris, sinyal rutin 1 baris. */
  async kotak() {
    const Q = await this.ctx.storage.get("Q");
    if (Q) return { qs: Q.s || 0, q: Q.L || [] };
    return { qs: (await this.ctx.storage.get("qs")) || 0, q: (await this.ctx.storage.get("q")) || [] };
  }
  async alarmNanti() {
    const now = Date.now(), a = await this.ctx.storage.getAlarm();
    if (!a || a < now + 2 * 24 * 3600 * 1000) await this.ctx.storage.setAlarm(now + 3 * 24 * 3600 * 1000);
  }
  /** teruskan ke yang tersambung, simpan di riwayat, dan (v98) catat pesan kotak masuk "pm|" dengan nomor urut */
  async simpan(msg, ws) {
    for (const o of this.ctx.getWebSockets()) if (o !== ws) { try { o.send(msg); } catch (e) {} }
    let sq = 0; const tulis = {};
    if (msg.startsWith("pm|")) {
      const k = await this.kotak(); sq = k.qs + 1; const q = k.q;
      q.push([sq, msg]); let qb = q.reduce((a, x) => a + x[1].length, 0);
      while (q.length > 150 || qb > 400000) qb -= q.shift()[1].length;
      tulis.Q = { s: sq, L: q };
    }
    const eph = msg.startsWith("E_");
    if (msg.length <= HIST_LINE) {
      const key = eph ? "e" : "h", N = eph ? EPH_N : HIST_N, B = eph ? EPH_BYTES : HIST_BYTES;
      const h = (await this.ctx.storage.get(key)) || [];
      h.push(msg);
      let bytes = h.reduce((a, l) => a + l.length, 0);
      while (h.length > N || bytes > B) bytes -= h.shift().length;
      tulis[key] = h;
    }
    if (Object.keys(tulis).length) {
      for (const [k, v] of Object.entries(tulis)) await this.ctx.storage.put(k, v);
      if (tulis.Q && this.ctx.storage.delete && (await this.ctx.storage.get("qs")) != null) { await this.ctx.storage.delete("q"); await this.ctx.storage.delete("qs"); }   // sekali saja: buang bentuk lama
      await this.alarmNanti();
    }
    if (sq || (!eph && msg.length <= HIST_LINE)) this.ctx.waitUntil(this.wake());
    return sq;
  }
  async webSocketClose(ws, code) { try { ws.close(code, "selesai"); } catch (e) {} }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

// Penyimpanan berkas sementara (video & dokumen obrolan). Isinya SUDAH TERKUNCI di HP pengirim (AES-GCM);
// kuncinya hanya ada di dalam pesan grup, jadi perantara tidak bisa membukanya. Dihapus otomatis setelah 14 hari.
const FILE_MAX = 17 * 1024 * 1024, CHUNK = 1900000;
const JPAGE = `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>TalkItNow — Jemput & serah</title>
<style>body{font:17px/1.45 system-ui,sans-serif;margin:0;background:#f4f7f8;color:#162024}main{max-width:520px;margin:auto;padding:16px}h1{font-size:1.25em;margin:.2em 0}.c{background:#fff;border-radius:14px;padding:14px;margin:10px 0;box-shadow:0 1px 3px rgba(0,0,0,.12)}.code{font-size:3em;font-weight:800;letter-spacing:.15em;text-align:center;margin:.1em 0}.big{display:block;width:100%;min-height:56px;font-size:1.1em;font-weight:700;border:0;border-radius:12px;background:#1d6e78;color:#fff;margin:8px 0;text-align:center;line-height:56px;text-decoration:none}.sec{background:#e6ecee;color:#162024}.sos{background:#b3261e}.ok{color:#14632d;font-weight:700}.mut{color:#5b6b70;font-size:.9em}.pill{display:inline-block;padding:2px 10px;border-radius:10px;background:#e6f2f3;font-weight:600}</style></head>
<body><main><h1 id="h">TalkItNow</h1><div id="b" class="c">Memuat… / Loading…</div><p class="mut">Halaman ini hanya untuk orang yang menerima tautan. Jangan dibagikan. · This page is only for the person who received the link. Don't share it.</p></main>
<script>
const q=new URLSearchParams(location.search),t=q.get("t")||"",E=s=>String(s==null?"":s).replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const PH={tinjau:"Pengemudi meninjau / reviewing",jemput:"Pengemudi menuju titik jemput / on the way",tiba:"Pengemudi sudah tiba / has arrived",jalan:"Dalam perjalanan / on the trip",selesai:"Selesai / finished",batal:"Dibatalkan / cancelled"};
async function api(op,b){const r=await fetch("/dir/tp/jl/"+op,{method:"POST",body:JSON.stringify(Object.assign({t},b||{}))});return r.json();}
async function load(){let j;try{j=await api("d");}catch(e){return;}const b=document.getElementById("b");
if(!j||!j.d){b.innerHTML="Tautan tidak berlaku atau perjalanan sudah selesai. · This link has expired.";return;}
const d=j.d,f=j.f||{},jemput=d.k==="jemput";document.getElementById("h").textContent=jemput?"🚗 Jemput "+(d.pn||""):"🏁 Serah terima "+(d.pn||"");
const done=jemput?f.s:f.r;
b.innerHTML=\`<p><span class="pill">\${E(PH[d.ph]||d.ph||"")}</span></p>\`+
\`<p>Pengemudi / driver: <b>\${E(d.dn)}</b><br>\${E(d.vh||"")} · <b>\${E(d.cl||"")}</b> · Pelat / plate: <b>\${E(d.pl||"—")}</b></p>\`+
(d.la!=null?\`<p>📍 <a href="https://www.google.com/maps/search/?api=1&query=\${d.la},\${d.lo}" target="_blank" rel="noopener">Posisi pengemudi / driver location</a> <span class="mut">(\${E(new Date(d.ts).toLocaleTimeString())})</span></p>\`:"")+
\`<div class="c" style="background:#fffbe6"><p>\${jemput?"Saat pengemudi tiba, cocokkan pelat & nama, lalu <b>tunjukkan 4 angka ini</b> kepada pengemudi. Penumpang naik hanya bila pengemudi menyebut <b>kata sandi keluarga</b>.<br><span class=mut>When the driver arrives, check the plate & name, then show these 4 digits. The passenger only gets in if the driver says the family password.</span>":"Setelah penumpang <b>Anda terima dengan selamat</b>, tunjukkan 4 angka ini kepada pengemudi. Perjalanan baru bisa selesai dengan kode ini.<br><span class=mut>After you have safely received the passenger, show these 4 digits to the driver. The trip can only end with this code.</span>"}</p><div class="code">\${E(d.code||"----")}</div></div>\`+
(done?\`<p class="ok">✓ \${jemput?"Sudah diserahkan / handed over":"Sudah diterima / received"}</p>\`:\`<button class="big" id="okb">✓ \${jemput?"Sudah saya serahkan / I handed over":"Sudah saya terima / I received"}</button>\`)+
(d.tel?\`<a class="big sec" href="tel:\${E(d.tel)}">📞 Telepon pemesan / call the booker</a>\`:"")+\`<a class="big sos" href="tel:112">🆘 112</a>\`;
const ok=document.getElementById("okb");if(ok)ok.onclick=async()=>{ok.disabled=true;try{await api("ok",{f:jemput?"s":"r"});}catch(e){}load();};}
load();setInterval(load,8000);
</script></body></html>
`;
export class Berkas extends DurableObject {
  async fetch(req) {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS c (i INTEGER PRIMARY KEY, b BLOB)");
    if (req.method === "POST") {
      const buf = new Uint8Array(await req.arrayBuffer());
      if (!buf.length || buf.length > FILE_MAX) return new Response("ukuran tidak sah", { status: 413 });
      sql.exec("DELETE FROM c");
      for (let i = 0, n = 0; i < buf.length; i += CHUNK, n++) sql.exec("INSERT INTO c (i, b) VALUES (?, ?)", n, buf.slice(i, i + CHUNK).buffer);
      const hari = Math.min(Math.max(+new URL(req.url).searchParams.get("hari") || 14, 14), 730);   // agenda grup 120 hari; v91 foto jalan kiriman pengguna ± 2 tahun
      await this.ctx.storage.setAlarm(Date.now() + hari * 24 * 3600 * 1000);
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
    /* 🔗 Tautkan perangkat tanpa kamera (v69): titipan sekali ambil, 15 menit. Kunci = sidik kode (server tidak tahu
       kodenya); isi tersandi dengan kode itu di HP, jadi server tidak bisa membukanya. */
    if (u.pathname === "/tautan/simpan" || u.pathname === "/tautan/ambil") {
      sql.exec("CREATE TABLE IF NOT EXISTS tt (k TEXT PRIMARY KEY, c TEXT, ts INTEGER)");
      sql.exec("DELETE FROM tt WHERE ts < ?", Date.now() - 15 * 60 * 1000);
      if (!/^[0-9a-f]{64}$/.test(String(b.k || ""))) return new Response("tidak sah", { status: 400 });
      if (u.pathname === "/tautan/simpan") {
        if (!okS(b.c, 195000)) return new Response("terlalu besar", { status: 413 });
        sql.exec("INSERT OR REPLACE INTO tt (k, c, ts) VALUES (?, ?, ?)", b.k, b.c, Date.now());
        return Response.json({ ok: 1 });
      }
      for (const x of sql.exec("SELECT c FROM tt WHERE k = ?", b.k)) { sql.exec("DELETE FROM tt WHERE k = ?", b.k); return Response.json({ c: x.c }); }
      return Response.json({});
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
    /* 🚗 Tumpangan (v76): data ongkos dari pengguna & penilaian setelah perjalanan */
    if (u.pathname.startsWith("/tp/")) return this.tp(u.pathname.slice(4), b, sql, okS);
    /* 🛍️ Cari Layanan: usaha yang ditambahkan pengguna, ulasan, klaim pemilik */
    if (u.pathname.startsWith("/lay/")) return this.lay(u.pathname.slice(5), b, sql, okS);
    /* 📱 verifikasi nomor HP (opsional) — aktif hanya bila rahasia Twilio dipasang pemilik */
    if (u.pathname.startsWith("/otp/")) return this.otp(u.pathname.slice(5), b, sql, okS);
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
  async tp(op, b, sql, okS) {
    sql.exec("CREATE TABLE IF NOT EXISTS au (pid TEXT PRIMARY KEY, sh TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS ofr (id TEXT PRIMARY KEY, pid TEXT, k TEXT, vt TEXT, cc TEXT, c1 TEXT, la REAL, lo REAL, la2 REAL, lo2 REAL, km REAL, pr REAL, cur TEXT, note TEXT, ts INTEGER, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS ofv (id TEXT, pid TEXT, v INTEGER, PRIMARY KEY (id, pid))");
    try { sql.exec("ALTER TABLE ofr ADD COLUMN src TEXT"); } catch (e) {}
    try { sql.exec("ALTER TABLE ofr ADD COLUMN ph TEXT"); } catch (e) {}   /* v79: foto layar bukti harga (id berkas) */
    /* v78: sumber harga */
    const SRC = ["self", "app:maxim", "app:gojek", "app:grab", "app:indrive", "app:lain", "driver", "warga", "papan"];
    sql.exec("CREATE TABLE IF NOT EXISTS nl (to_ TEXT, fr TEXT, rid TEXT, st INTEGER, tx TEXT, ts INTEGER, PRIMARY KEY (to_, fr, rid))");
    /* v81: perjalanan selesai (dikonfirmasi dua pihak), laporan dua arah, tanggapan */
    sql.exec("CREATE TABLE IF NOT EXISTS tj (rid TEXT, pid TEXT, other TEXT, ts INTEGER, PRIMARY KEY (rid, pid))");
    sql.exec("CREATE TABLE IF NOT EXISTS lr (to_ TEXT, fr TEXT, rid TEXT, why TEXT, tx TEXT, ph TEXT, sb INTEGER, ts INTEGER, PRIMARY KEY (to_, fr, rid))");
    sql.exec("CREATE TABLE IF NOT EXISTS lt (to_ TEXT PRIMARY KEY, tx TEXT, ts INTEGER)");
    const WHY = ["veh", "plat", "orang", "jumlah", "harga", "aman", "bayar", "telat", "lain"];
    /* v82: keputusan pengembang atas saran blokir (ditinjau manusia) */
    sql.exec("CREATE TABLE IF NOT EXISTS rs (pid TEXT PRIMARY KEY, why TEXT, ts INTEGER)");
    /* v84: nama tempat tambahan pengguna (dibagi ke semua), dengan 👍/👎/🚩 */
    sql.exec("CREATE TABLE IF NOT EXISTS tpt (id TEXT PRIMARY KEY, pid TEXT, n TEXT, nl TEXT, c TEXT, la REAL, lo REAL, d TEXT, a TEXT, ph TEXT, ts INTEGER, up INTEGER DEFAULT 0, dn INTEGER DEFAULT 0, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS tptv (id TEXT, pid TEXT, v INTEGER, PRIMARY KEY (id, pid))");
    try { sql.exec("ALTER TABLE tpt ADD COLUMN lid TEXT"); } catch (e) {}   /* v93: tautan ke usaha Cari Layanan (satu tempat, dua fitur) */
    /* v86: katalog kendaraan bersama (seri/varian, pintu, kursi per baris, AC, tenaga, julukan) */
    sql.exec("CREATE TABLE IF NOT EXISTS vk (id TEXT PRIMARY KEY, pid TEXT, k TEXT, t TEXT, br TEXT, md TEXT, sr TEXT, vr TEXT, yf INTEGER, yt INTEGER, ft TEXT, dr INTEGER, rw TEXT, ac INTEGER, fac TEXT, al TEXT, s TEXT, ts INTEGER, up INTEGER DEFAULT 0, dn INTEGER DEFAULT 0, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS vkv (id TEXT, pid TEXT, v INTEGER, PRIMARY KEY (id, pid))");
    /* v87: kebiasaan ketentuan per daerah dari kesepakatan nyata (tanpa nama, hanya angka gabungan) */
    /* v88: rute antarkota pengemudi, kehadiran pengemudi aktif, konfirmasi "sesuai" setelah perjalanan */
    sql.exec("CREATE TABLE IF NOT EXISTS rk (id TEXT PRIMARY KEY, pid TEXT, n TEXT, a TEXT, b TEXT, al TEXT, bl TEXT, pt TEXT, jm TEXT, hr TEXT, pr REAL, pv REAL, cur TEXT, st INTEGER, fac TEXT, vh TEXT, c0 INTEGER, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS da (pid TEXT PRIMARY KEY, c1 TEXT, ts INTEGER)");
    try { sql.exec("ALTER TABLE nl ADD COLUMN ok INTEGER"); } catch (e) {}
    sql.exec("CREATE TABLE IF NOT EXISTS kt (pid TEXT, c1 TEXT, vt TEXT, km REAL, pr REAL, cur TEXT, tm TEXT, ts INTEGER)");
    /* v91: 📷 foto jalan kiriman pengguna (titik + arah hadap), dinilai 👍/👎/🚩, lisensi CC BY-SA, wajah & pelat dikaburkan di HP */
    sql.exec("CREATE TABLE IF NOT EXISTS jf (id TEXT PRIMARY KEY, pid TEXT, nm TEXT, la REAL, lo REAL, hd INTEGER, ph TEXT, m TEXT, km REAL, ts INTEGER, up INTEGER DEFAULT 0, dn INTEGER DEFAULT 0, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS jfv (id TEXT, pid TEXT, v INTEGER, PRIMARY KEY (id, pid))");
    const jfHide = r => (r.dn + r.rp * 2) >= 3 && (r.dn + r.rp * 2) > r.up * 2;
    const jfOut = r => ({ id: r.id, nm: r.nm || "", la: r.la, lo: r.lo, hd: r.hd, ph: r.ph, m: r.m, ts: r.ts, up: r.up, dn: r.dn });
    const jfStat = p => { let n = 0, km = 0; for (const r of sql.exec("SELECT km, up, dn, rp FROM jf WHERE pid = ?", p)) { if (jfHide(r)) continue; n++; km += r.km || 0; } return { n, km: Math.round(km * 10) / 10 }; };
    const TPC = ["rumah", "perum", "toko", "makan", "kantor", "sekolah", "ibadah", "sehat", "umum", "wisata", "lain"];
    const tptHide = r => (r.dn + r.rp * 2) >= 3 && (r.dn + r.rp * 2) > r.up * 2;
    const tptOut = r => ({ id: r.id, n: r.n, c: r.c, la: r.la, lo: r.lo, d: r.d || "", a: r.a || "", ph: r.ph || "", up: r.up, dn: r.dn, ts: r.ts, lid: r.lid || "" });
    try { sql.exec("ALTER TABLE lr ADD COLUMN rv INTEGER DEFAULT 0"); } catch (e) {}
    const one = (q, ...a) => { for (const x of sql.exec(q, ...a)) return x; return null; };
    const str = (x, m) => String(x == null ? "" : x).trim().slice(0, m);
    const num = (x, lo, hi) => typeof x === "number" && isFinite(x) && x >= lo && x <= hi ? x : null;
    const VT = ["motor", "sespan", "mobil", "mpv", "minibus", "bajaj", "pickup", "bus", "angkot", "kereta", "kapal", "lain"];
    const cell = (la, lo) => Math.floor(la / 0.2) + ":" + Math.floor(lo / 0.2);
    const near = (la, lo) => { const c = []; for (const a of [-1, 0, 1]) for (const o of [-1, 0, 1]) c.push((Math.floor(la / 0.2) + a) + ":" + (Math.floor(lo / 0.2) + o)); return c; };
    const dkm = (a, c, d, e) => { const R = 6371, r = Math.PI / 180, dl = (d - a) * r, dn = (e - c) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(d * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    const q = (arr, p) => { if (!arr.length) return null; const s2 = [...arr].sort((x, y) => x - y), i = (s2.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s2[lo] + (s2[hi] - s2[lo]) * (i - lo); };
    const now = Date.now(), HOLD = 86400000;
    const votes = id => { const r = one("SELECT COALESCE(SUM(CASE WHEN v > 0 THEN 1 ELSE 0 END), 0) AS up, COALESCE(SUM(CASE WHEN v < 0 THEN 1 ELSE 0 END), 0) AS dn FROM ofv WHERE id = ?", id) || {}; return { up: r.up || 0, dn: r.dn || 0 }; };
    const held = pid => { const a = one("SELECT ts FROM au WHERE pid = ?", pid); return !a || now - a.ts < HOLD; };
    if (op === "ongkos") {
      const la = num(b.la, -90, 90), lo = num(b.lo, -180, 180); if (la == null || lo == null) return Response.json({ km: [], rt: [] });
      const cs = near(la, lo), since = now - 365 * HOLD, la2 = num(b.la2, -90, 90), lo2 = num(b.lo2, -180, 180), byVt = {}, rt = [];
      for (const r of sql.exec(`SELECT * FROM ofr WHERE c1 IN (${cs.map(() => "?").join(",")}) AND ts > ? AND rp < 5`, ...cs, since)) {
        if (held(r.pid)) continue;
        const v = votes(r.id); if (v.dn >= 3 && v.dn > v.up) continue;
        if (r.k === "km") { (byVt[r.vt] = byVt[r.vt] || []).push(r.pr); continue; }
        if (la2 == null || r.la2 == null) continue;
        if (dkm(la, lo, r.la, r.lo) <= 1.5 && dkm(la2, lo2, r.la2, r.lo2) <= 1.5) rt.push({ id: r.id, vt: r.vt, pr: r.pr, cur: r.cur, km: r.km, note: r.note, src: r.src || "self", ph: r.ph || "", ts: r.ts, up: v.up, dn: v.dn, me: r.pid === b.pid ? 1 : 0 });
      }
      const km = Object.keys(byVt).map(vt => ({ vt, n: byVt[vt].length, med: q(byVt[vt], .5), p25: q(byVt[vt], .25), p75: q(byVt[vt], .75) }));
      const g = {}; rt.forEach(r => { (g[r.vt] = g[r.vt] || []).push(r); });
      return Response.json({ km, rt: Object.keys(g).map(vt => ({ vt, n: g[vt].length, med: q(g[vt].map(r => r.pr), .5), cur: g[vt][0].cur, list: g[vt].sort((x, y) => y.ts - x.ts).slice(0, 8) })) });
    }
    if (op === "nilai/lihat") {
      const ps = Array.isArray(b.p) ? b.p.filter(x => okS(x, 40)).slice(0, 60) : [], out = {};
      for (const p of ps) { let n = 0, s = 0; const L = [];
        for (const r of sql.exec("SELECT fr, st, tx, ts FROM nl WHERE to_ = ? ORDER BY ts DESC", p)) { if (held(r.fr)) continue; n++; s += r.st; if (b.full && L.length < 5) L.push({ st: r.st, tx: r.tx || "", ts: r.ts }); }
        const c = (one("SELECT COUNT(*) AS c FROM tj a JOIN tj b2 ON a.rid = b2.rid AND a.other = b2.pid AND b2.other = a.pid WHERE a.pid = ?", p) || {}).c || 0;
        /* peringatan: tampil hanya bila ≥2 pelapor berbeda (akun bukan baru); nama pelapor tidak pernah dikirim */
        const W = {}, frs = new Set(); for (const r of sql.exec("SELECT fr, why FROM lr WHERE to_ = ?", p)) { if (held(r.fr)) continue; frs.add(r.fr); W[r.why] = (W[r.why] || 0) + 1; }
        const o = {}; if (n) { o.n = n; o.av = Math.round(s / n * 10) / 10; } if (c) o.c = c; if (b.full && L.length) o.L = L;
        if (frs.size >= 2) { o.w = W; o.wn = frs.size; const t = one("SELECT tx FROM lt WHERE to_ = ?", p); if (t) o.tg = t.tx; }
        if (one("SELECT pid FROM rs WHERE pid = ?", p)) o.rs = 1;
        { const k = jfStat(p); if (k.n) o.jk = k; }
        { let cf = 0; for (const r of sql.exec("SELECT fr FROM nl WHERE to_ = ? AND ok = 1", p)) if (!held(r.fr)) cf++; if (cf) o.cf = cf; }
        if (Object.keys(o).length) out[p] = o; }
      return Response.json({ r: out });
    }
    if (op === "tempat/cari") {
      const q = String(b.q || "").toLowerCase().trim().slice(0, 60), la = +b.la, lo = +b.lo; if (q.length < 2) return Response.json({ r: [] });
      const near = Number.isFinite(la) && Number.isFinite(lo), L = [];
      for (const r of near ? sql.exec("SELECT * FROM tpt WHERE nl LIKE ? AND la BETWEEN ? AND ? AND lo BETWEEN ? AND ? LIMIT 80", "%" + q + "%", la - .5, la + .5, lo - .5, lo + .5) : sql.exec("SELECT * FROM tpt WHERE nl LIKE ? LIMIT 80", "%" + q + "%")) if (!tptHide(r)) L.push(r);
      if (near) L.sort((x, y) => ((x.la - la) ** 2 + (x.lo - lo) ** 2) - ((y.la - la) ** 2 + (y.lo - lo) ** 2));
      return Response.json({ r: L.slice(0, 12).map(tptOut) });
    }
    if (op === "kendaraan/cari") {
      const q = String(b.q || "").toLowerCase().replace(/[^a-z0-9+# ]/g, "").trim().slice(0, 40), br = String(b.br || "").toLowerCase().trim().slice(0, 24), md = String(b.md || "").toLowerCase().trim().slice(0, 30), L = [];
      const it = q.length >= 2 ? sql.exec("SELECT * FROM vk WHERE s LIKE ? LIMIT 120", "%" + q.replace(/ /g, "%") + "%") : br ? (md ? sql.exec("SELECT * FROM vk WHERE lower(br) = ? AND lower(md) = ? LIMIT 120", br, md) : sql.exec("SELECT * FROM vk WHERE lower(br) = ? LIMIT 120", br)) : [];
      for (const r of it) if (!tptHide(r)) L.push(r);
      L.sort((x, y) => (y.up - y.dn) - (x.up - x.dn) || y.ts - x.ts);
      return Response.json({ r: L.slice(0, 40).map(r => ({ id: r.id, t: r.t, br: r.br, md: r.md, sr: r.sr || "", vr: r.vr || "", yf: r.yf || 0, yt: r.yt || 0, ft: r.ft || "", dr: r.dr || 0, rw: r.rw ? JSON.parse(r.rw) : null, ac: r.ac == null ? null : r.ac, fac: r.fac ? r.fac.split(",") : [], al: r.al || "", up: r.up, dn: r.dn })) });
    }
    if (op === "rute/cari") {
      const a = String(b.a || "").toLowerCase().trim().slice(0, 40), bb = String(b.b || "").toLowerCase().trim().slice(0, 40), L = [];
      for (const r of sql.exec("SELECT * FROM rk WHERE ts > ? AND al LIKE ? AND bl LIKE ? ORDER BY ts DESC LIMIT 200", now - 30 * 86400000, "%" + a + "%", "%" + bb + "%")) L.push(r);
      if (b.me && okS(b.me, 40)) for (const r of sql.exec("SELECT * FROM rk WHERE pid = ?", b.me)) if (!L.some(x => x.id === r.id)) L.push(r);
      L.sort((x, y) => ((x.pr || x.pv || 9e15) - (y.pr || y.pv || 9e15)));
      return Response.json({ r: L.slice(0, 60).map(r => ({ id: r.id, p: r.pid, n: r.n, a: r.a, b: r.b, pt: r.pt, jm: r.jm, hr: r.hr, pr: r.pr, pv: r.pv, cur: r.cur, st: r.st, fac: r.fac ? r.fac.split(",") : [], vh: r.vh, c0: r.c0, ts: r.ts })) });
    }
    if (op === "pengemudi/sekitar") {
      const la = +b.la, lo = +b.lo; if (!Number.isFinite(la) || !Number.isFinite(lo)) return Response.json({ n: 0 });
      const c = (one("SELECT COUNT(*) AS c FROM da WHERE c1 = ? AND ts > ?", cell(la, lo), now - 600000) || {}).c || 0; return Response.json({ n: c });
    }
    if (op === "ketentuan/umum") {
      const la = +b.la, lo = +b.lo; if (!Number.isFinite(la) || !Number.isFinite(lo)) return Response.json({ n: 0 });
      const vt = String(b.vt || "any").slice(0, 10), L = [];
      for (const r of sql.exec("SELECT * FROM kt WHERE c1 = ? AND ts > ? ORDER BY ts DESC LIMIT 400", cell(la, lo), now - 180 * 86400000)) { if (vt !== "any" && r.vt !== vt && r.vt !== "any") continue; if (held(r.pid)) continue; L.push(r); }
      if (!L.length) return Response.json({ n: 0 });
      const cnt = {}; L.forEach(r => { let t = {}; try { t = JSON.parse(r.tm || "{}"); } catch (e) {} Object.entries(t).forEach(([k, v]) => { if (typeof v === "object") return; (cnt[k] = cnt[k] || {})[v] = (cnt[k][v] || 0) + 1; }); });
      const tm = {}; Object.entries(cnt).forEach(([k, m]) => { const best = Object.entries(m).sort((x, y) => y[1] - x[1])[0]; if (best) tm[k] = isNaN(+best[0]) || best[0] === "" ? best[0] : +best[0]; });
      const cur = (L.find(r => r.cur) || {}).cur || "", pk = L.filter(r => r.km > 0.3 && r.pr > 0 && r.cur === cur).map(r => r.pr / r.km).sort((x, y) => x - y);
      return Response.json({ n: L.length, tm, pk: pk.length >= 5 ? Math.round(pk[Math.floor(pk.length / 2)]) : 0, cur });
    }
    if (op === "tempat/dekat") {
      const la = +b.la, lo = +b.lo; if (!Number.isFinite(la) || !Number.isFinite(lo)) return Response.json({});
      let best = null; for (const r of sql.exec("SELECT * FROM tpt WHERE la BETWEEN ? AND ? AND lo BETWEEN ? AND ?", la - .0006, la + .0006, lo - .0006, lo + .0006)) { if (tptHide(r)) continue; if (!best || r.up - r.dn > best.up - best.dn) best = r; }
      return Response.json(best ? { r: tptOut(best) } : {});
    }
    if (op === "fotojalan/dekat") {
      const la = +b.la, lo = +b.lo, r = Math.min(Math.max(+b.r || .01, .001), .05); if (!Number.isFinite(la) || !Number.isFinite(lo)) return Response.json({ r: [] });
      const L = []; for (const x of sql.exec("SELECT * FROM jf WHERE la BETWEEN ? AND ? AND lo BETWEEN ? AND ? ORDER BY ts DESC LIMIT 400", la - r, la + r, lo - r, lo + r)) if (!jfHide(x)) L.push(jfOut(x));
      return Response.json({ r: L.slice(0, 250) });
    }
    /* v94: tautan jemput/serah — ditulis pemesan (dengan kunci tulis), dibaca pemegang tautan; kedaluwarsa 24 jam */
    if (op.startsWith("jl/")) {
      sql.exec("CREATE TABLE IF NOT EXISTS jl (t TEXT PRIMARY KEY, wh TEXT, d TEXT, f TEXT, ts INTEGER)");
      sql.exec("DELETE FROM jl WHERE ts < ?", now - 24 * 3600000);
      const t = String(b.t || ""); if (!/^[A-Za-z0-9_-]{20,40}$/.test(t)) return Response.json({ err: "data" }, { status: 400 });
      const row = one("SELECT * FROM jl WHERE t = ?", t);
      if (op === "jl/set") {
        const w = String(b.w || ""), d = JSON.stringify(b.d || {}); if (!/^[A-Za-z0-9_-]{20,40}$/.test(w) || d.length > 3000) return Response.json({ err: "data" }, { status: 400 });
        const wh = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("jl|" + w)))].map(v => v.toString(16).padStart(2, "0")).join("");
        if (row && row.wh !== wh) return Response.json({ err: "kunci" }, { status: 403 });
        if (b.del) { sql.exec("DELETE FROM jl WHERE t = ?", t); return Response.json({ ok: 1 }); }
        if (row) sql.exec("UPDATE jl SET d = ?, ts = ? WHERE t = ?", d, now, t); else sql.exec("INSERT INTO jl (t, wh, d, f, ts) VALUES (?, ?, ?, '{}', ?)", t, wh, d, now);
        return Response.json({ ok: 1, f: row ? JSON.parse(row.f || "{}") : {} });
      }
      if (!row) return Response.json({});
      if (op === "jl/d") return Response.json({ d: JSON.parse(row.d || "{}"), f: JSON.parse(row.f || "{}") });
      if (op === "jl/ok") { const f = JSON.parse(row.f || "{}"), k = b.f === "r" ? "r" : "s"; if (!f[k]) f[k] = now; sql.exec("UPDATE jl SET f = ? WHERE t = ?", JSON.stringify(f), t); return Response.json({ ok: 1, f }); }
      return Response.json({ err: "op" }, { status: 404 });
    }
    if (op === "fotojalan/saya") { const p = str(b.p, 40); return Response.json(okS(p, 40) ? jfStat(p) : { n: 0, km: 0 }); }
    /* v82: halaman peninjau khusus pemilik — kunci ADMIN_KEY dipasang sebagai Secret di Cloudflare (tidak pernah di kode) */
    if (op === "admin/lapor" || op === "admin/putus") {
      const K = (this.env || {}).ADMIN_KEY || "";
      if (!K) return Response.json({ err: "belum" }, { status: 503 });
      const a = new TextEncoder().encode(String(b.k || "")), c = new TextEncoder().encode(K); let d = a.length ^ c.length; for (let i = 0; i < Math.min(a.length, c.length); i++) d |= a[i] ^ c[i];
      sql.exec("CREATE TABLE IF NOT EXISTS af (ts INTEGER)");
      if (d) { sql.exec("INSERT INTO af (ts) VALUES (?)", now); sql.exec("DELETE FROM af WHERE ts < ?", now - 7 * 86400000); await new Promise(r => setTimeout(r, 800)); return Response.json({ err: "kunci" }, { status: 403 }); }
      if (op === "admin/putus") { const pid = str(b.pid, 40); if (!okS(pid, 40)) return Response.json({ err: "data" }, { status: 400 });
        if (b.act === "batasi") sql.exec("INSERT OR REPLACE INTO rs (pid, why, ts) VALUES (?, ?, ?)", pid, str(b.why, 200), now);
        else if (b.act === "pulihkan") sql.exec("DELETE FROM rs WHERE pid = ?", pid);
        sql.exec("UPDATE lr SET rv = 1 WHERE to_ = ?", pid); return Response.json({ ok: 1 }); }
      const g = {};
      for (const r of sql.exec("SELECT to_, fr, rid, why, tx, ph, sb, ts, rv FROM lr ORDER BY ts DESC LIMIT 500")) {
        const x = g[r.to_] = g[r.to_] || { pid: r.to_, n: 0, sb: 0, open: 0, why: {}, L: [] }; x.n++; if (r.sb) x.sb++; if (!r.rv) x.open++; x.why[r.why] = (x.why[r.why] || 0) + 1;
        if (x.L.length < 8) x.L.push({ why: r.why, tx: r.tx || "", ph: r.ph || "", sb: r.sb, ts: r.ts, baru: held(r.fr) ? 1 : 0 }); }
      const out = Object.values(g).filter(x => x.sb > 0 || b.all).map(x => Object.assign(x, { rs: one("SELECT pid FROM rs WHERE pid = ?", x.pid) ? 1 : 0, t: (one("SELECT tx FROM lt WHERE to_ = ?", x.pid) || {}).tx || "" }));
      out.sort((p1, p2) => p2.open - p1.open || p2.sb - p1.sb);
      const gagal = (one("SELECT COUNT(*) AS c FROM af WHERE ts > ?", now - 86400000) || {}).c || 0;   // v83: tanda anomali (kunci salah 24 jam)
      return Response.json({ r: out.slice(0, 100), gagal });
    }
    /* yang mengubah data wajib membuktikan pemilik ID (sama dengan Cari Layanan) */
    if (!okS(b.pid, 40) || !okS(b.s, 80)) return new Response("tidak sah", { status: 400 });
    const sh = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tin-au|" + b.s)))].map(v => v.toString(16).padStart(2, "0")).join("");
    const au = one("SELECT sh FROM au WHERE pid = ?", b.pid);
    if (!au) sql.exec("INSERT INTO au (pid, sh, ts) VALUES (?, ?, ?)", b.pid, sh, now);
    else if (au.sh !== sh) return Response.json({ err: "bukan pemilik" }, { status: 403 });
    if (op === "ongkos/tambah") {
      const k = b.k === "km" ? "km" : "rt", vt = VT.includes(b.vt) ? b.vt : "", la = num(b.la, -90, 90), lo = num(b.lo, -180, 180), pr = num(b.pr, 0.01, 1e9);
      if (!vt || la == null || lo == null || pr == null) return Response.json({ err: "data" }, { status: 400 });
      const la2 = k === "rt" ? num(b.la2, -90, 90) : null, lo2 = k === "rt" ? num(b.lo2, -180, 180) : null;
      if (k === "rt" && (la2 == null || lo2 == null)) return Response.json({ err: "rute" }, { status: 400 });
      const n24 = (one("SELECT COUNT(*) AS n FROM ofr WHERE pid = ? AND ts > ?", b.pid, now - HOLD) || {}).n || 0;
      if (n24 >= 20) return Response.json({ err: "batas" }, { status: 429 });
      /* satu data per orang per jenis per petak/rute: data lama diganti */
      const key = k === "km" ? [b.pid, k, vt, cell(la, lo)].join("|") : [b.pid, k, vt, cell(la, lo), Math.round(la2 * 100), Math.round(lo2 * 100), Math.round(la * 100), Math.round(lo * 100), SRC.includes(b.src) && b.src !== "self" ? b.src : ""].join("|");
      const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(key)))].slice(0, 9).map(v => v.toString(16).padStart(2, "0")).join("");
      sql.exec("INSERT OR REPLACE INTO ofr (id, pid, k, vt, cc, c1, la, lo, la2, lo2, km, pr, cur, note, ts, rp, src, ph) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)",
        id, b.pid, k, vt, str(b.cc, 2), cell(la, lo), la, lo, la2, lo2, num(b.km, 0, 5000), pr, str(b.cur, 6), str(b.note, 120), now, SRC.includes(b.src) ? b.src : "self", /^[0-9a-f]{32}$/.test(String(b.ph || "")) ? b.ph : "");
      return Response.json({ ok: 1, id });
    }
    if (op === "ongkos/nilai") {
      const id = str(b.id, 24), v = b.v > 0 ? 1 : b.v < 0 ? -1 : 0; if (!one("SELECT id FROM ofr WHERE id = ?", id)) return Response.json({ err: "tidak ada" }, { status: 404 });
      if (v) sql.exec("INSERT OR REPLACE INTO ofv (id, pid, v) VALUES (?, ?, ?)", id, b.pid, v); else sql.exec("DELETE FROM ofv WHERE id = ? AND pid = ?", id, b.pid);
      return Response.json(Object.assign({ ok: 1 }, votes(id)));
    }
    if (op === "jalan/selesai") {
      const rid = str(b.rid, 20), other = str(b.other, 40); if (!rid || !okS(other, 40) || other === b.pid) return Response.json({ err: "data" }, { status: 400 });
      sql.exec("INSERT OR REPLACE INTO tj (rid, pid, other, ts) VALUES (?, ?, ?, ?)", rid, b.pid, other, now); return Response.json({ ok: 1 });
    }
    if (op === "tempat/tambah") {
      const n = str(b.n, 80).trim(), la = +b.la, lo = +b.lo, c = TPC.includes(b.c) ? b.c : "lain";
      if (n.length < 3 || !Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90 || Math.abs(lo) > 180) return Response.json({ err: "data" }, { status: 400 });
      const nl = n.toLowerCase(), dup = one("SELECT id FROM tpt WHERE nl = ? AND la BETWEEN ? AND ? AND lo BETWEEN ? AND ?", nl, la - .0008, la + .0008, lo - .0008, lo + .0008);
      const lid = /^[0-9a-z_-]{3,24}$/i.test(String(b.lid || "")) ? String(b.lid) : "";
      if (dup) { if (lid) sql.exec("UPDATE tpt SET lid = ? WHERE id = ? AND (lid IS NULL OR lid = '')", lid, dup.id); return Response.json({ ok: 1, id: dup.id, dup: 1 }); }
      const today = (one("SELECT COUNT(*) AS c FROM tpt WHERE pid = ? AND ts > ?", b.pid, now - HOLD) || {}).c || 0; if (today >= 20) return Response.json({ err: "batas" }, { status: 429 });
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 12);
      sql.exec("INSERT INTO tpt (id, pid, n, nl, c, la, lo, d, a, ph, ts, lid) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, b.pid, n, nl, c, +la.toFixed(6), +lo.toFixed(6), str(b.d, 100), ["motor", "kecil", "besar"].includes(b.a) ? b.a : "", /^[0-9a-f]{32}$/.test(b.ph || "") ? b.ph : "", now, lid);
      return Response.json({ ok: 1, id });
    }
    if (op === "fotojalan/kirim") {
      const la = num(b.la, -90, 90), lo = num(b.lo, -180, 180), ph = String(b.ph || "");
      if (la == null || lo == null || !/^[0-9a-f]{32}$/.test(ph) || b.blur !== 1 || b.lis !== "ccbysa") return Response.json({ err: "data" }, { status: 400 });
      const today = (one("SELECT COUNT(*) AS c FROM jf WHERE pid = ? AND ts > ?", b.pid, now - HOLD) || {}).c || 0; if (today >= 300) return Response.json({ err: "batas" }, { status: 429 });
      const hd = Number.isInteger(b.hd) && b.hd >= 0 && b.hd < 360 ? b.hd : -1, m = b.m === "d" ? "d" : "m", km = m === "d" ? (num(b.km, 0, .3) || 0) : 0;
      const id = crypto.randomUUID().replace(/-/g, "").slice(0, 14);
      sql.exec("INSERT INTO jf (id, pid, nm, la, lo, hd, ph, m, km, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", id, b.pid, str(String(b.nm || "").replace(/[<>]/g, ""), 40), +la.toFixed(6), +lo.toFixed(6), hd, ph, m, km, now);
      return Response.json(Object.assign({ ok: 1, id }, jfStat(b.pid)));
    }
    if (op === "fotojalan/nilai") {
      const id = str(b.id, 20), v = [1, -1, -2].includes(+b.v) ? +b.v : 0; const r = id && one("SELECT * FROM jf WHERE id = ?", id); if (!r || !v) return Response.json({ err: "data" }, { status: 400 });
      if (r.pid === b.pid) return Response.json({ err: "sendiri" }, { status: 400 });
      sql.exec("INSERT OR REPLACE INTO jfv (id, pid, v) VALUES (?, ?, ?)", id, b.pid, v);
      let up = 0, dn = 0, rp = 0; for (const x of sql.exec("SELECT pid, v FROM jfv WHERE id = ?", id)) { if (held(x.pid)) continue; if (x.v === 1) up++; else if (x.v === -1) dn++; else rp++; }
      sql.exec("UPDATE jf SET up = ?, dn = ?, rp = ? WHERE id = ?", up, dn, rp, id); return Response.json({ ok: 1, up, dn });
    }
    if (op === "fotojalan/hapus") { sql.exec("DELETE FROM jf WHERE id = ? AND pid = ?", str(b.id, 20), b.pid); sql.exec("DELETE FROM jfv WHERE id = ?", str(b.id, 20)); return Response.json(Object.assign({ ok: 1 }, jfStat(b.pid))); }
    if (op === "pengemudi/aktif") {
      const la = +b.la, lo = +b.lo; if (!Number.isFinite(la) || !Number.isFinite(lo)) return Response.json({ err: "data" }, { status: 400 });
      sql.exec("INSERT OR REPLACE INTO da (pid, c1, ts) VALUES (?, ?, ?)", b.pid, cell(la, lo), now); sql.exec("DELETE FROM da WHERE ts < ?", now - 3600000); return Response.json({ ok: 1 });
    }
    if (op === "rute/pasang") {
      const S = (x, n) => String(x == null ? "" : x).replace(/[<>]/g, "").trim().slice(0, n), a = S(b.a, 40), bb = S(b.b, 40);
      if (a.length < 2 || bb.length < 2) return Response.json({ err: "data" }, { status: 400 });
      const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode([b.pid, a.toLowerCase(), bb.toLowerCase(), S(b.jm, 5)].join("|"))))].slice(0, 6).map(v => v.toString(16).padStart(2, "0")).join("");
      const mine = (one("SELECT COUNT(*) AS c FROM rk WHERE pid = ? AND id != ?", b.pid, id) || {}).c || 0; if (mine >= 10) return Response.json({ err: "batas" }, { status: 429 });
      sql.exec("INSERT OR REPLACE INTO rk (id, pid, n, a, b, al, bl, pt, jm, hr, pr, pv, cur, st, fac, vh, c0, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, b.pid, S(b.n, 40), a, bb, a.toLowerCase(), bb.toLowerCase(), S(b.pt, 60), /^\d{2}:\d{2}$/.test(b.jm || "") ? b.jm : "", String(b.hr || "").replace(/[^0-6]/g, "").slice(0, 7), num(b.pr, 0, 1e9) || 0, num(b.pv, 0, 1e10) || 0, S(b.cur, 6), Math.max(1, Math.min(60, +b.st || 1)),
        (Array.isArray(b.fac) ? b.fac : []).map(f => S(f, 8)).filter(Boolean).slice(0, 12).join(","), S(b.vh, 80), +b.c0 || 0, now);
      return Response.json({ ok: 1, id });
    }
    if (op === "rute/hapus") { sql.exec("DELETE FROM rk WHERE id = ? AND pid = ?", str(b.id, 20), b.pid); return Response.json({ ok: 1 }); }
    if (op === "nilai/cek") {
      const to = str(b.to, 40), rid = str(b.rid, 20); if (!okS(to, 40) || to === b.pid || !rid) return Response.json({ err: "data" }, { status: 400 });
      if (!one("SELECT rid FROM nl WHERE to_ = ? AND fr = ? AND rid = ?", to, b.pid, rid)) return Response.json({ err: "nilai dulu" }, { status: 400 });
      sql.exec("UPDATE nl SET ok = ? WHERE to_ = ? AND fr = ? AND rid = ?", b.ok ? 1 : 0, to, b.pid, rid); return Response.json({ ok: 1 });
    }
    if (op === "ketentuan/catat") {
      const la = +b.la, lo = +b.lo; if (!Number.isFinite(la) || !Number.isFinite(lo) || Math.abs(la) > 90) return Response.json({ err: "data" }, { status: 400 });
      const today = (one("SELECT COUNT(*) AS c FROM kt WHERE pid = ? AND ts > ?", b.pid, now - HOLD) || {}).c || 0; if (today >= 30) return Response.json({ err: "batas" }, { status: 429 });
      const tm = {}; if (b.tm && typeof b.tm === "object") Object.entries(b.tm).slice(0, 30).forEach(([k, v]) => { if (/^[a-z]{1,4}$/.test(k) && (typeof v === "number" || (typeof v === "string" && v.length <= 8))) tm[k] = v; });
      sql.exec("INSERT INTO kt (pid, c1, vt, km, pr, cur, tm, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", b.pid, cell(la, lo), str(b.vt, 10) || "any", num(b.km, 0, 5000) || 0, num(b.pr, 0, 1e9) || 0, str(b.cur, 6), JSON.stringify(tm), now);
      sql.exec("DELETE FROM kt WHERE ts < ?", now - 365 * 86400000);
      return Response.json({ ok: 1 });
    }
    if (op === "kendaraan/tambah") {
      const S = (x, n) => String(x == null ? "" : x).replace(/[<>]/g, "").trim().slice(0, n), br = S(b.br, 24), md = S(b.md, 30), sr = S(b.sr, 30), vr = S(b.vr, 24);
      if (br.length < 2 || md.length < 1) return Response.json({ err: "data" }, { status: 400 });
      const FT = ["bensin", "solar", "bbg", "ev", "hev", "phev", "reev"], RQ = ["n", "s", "f"], yr = x => { x = +x; return x >= 1950 && x <= 2100 ? x : 0; };
      const rw = Array.isArray(b.rw) ? JSON.stringify(b.rw.slice(0, 3).map(r => [Math.max(0, Math.min(5, +(r || [])[0] || 0)), RQ.includes((r || [])[1]) ? r[1] : "n"])) : "";
      const today = (one("SELECT COUNT(*) AS c FROM vk WHERE pid = ? AND ts > ?", b.pid, now - HOLD) || {}).c || 0; if (today >= 20) return Response.json({ err: "batas" }, { status: 429 });
      const key = [br, md, sr, vr].map(x => x.toLowerCase().replace(/[^a-z0-9+#]/g, "")).join("|");
      const id = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(b.pid + "|" + key)))].slice(0, 6).map(v => v.toString(16).padStart(2, "0")).join("");
      const al = S(b.al, 60), fac = (Array.isArray(b.fac) ? b.fac : []).filter(f => ["sun"].includes(f)).join(",");
      sql.exec("INSERT OR REPLACE INTO vk (id, pid, k, t, br, md, sr, vr, yf, yt, ft, dr, rw, ac, fac, al, s, ts, up, dn, rp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0)",
        id, b.pid, key, b.t === "motor" ? "motor" : "mobil", br, md, sr, vr, yr(b.yf), yr(b.yt), FT.includes(b.ft) ? b.ft : "", +b.dr >= 1 && +b.dr <= 6 ? +b.dr : 0, rw, [0, 1, 2, 3].includes(b.ac) ? b.ac : null, fac, al,
        [br, md, sr, vr, al].join(" ").toLowerCase(), now);
      sql.exec("DELETE FROM vkv WHERE id = ?", id);
      return Response.json({ ok: 1, id });
    }
    if (op === "kendaraan/nilai") {
      const id = str(b.id, 20), v = [1, -1, -2].includes(+b.v) ? +b.v : 0; const r = id && one("SELECT * FROM vk WHERE id = ?", id); if (!r || !v) return Response.json({ err: "data" }, { status: 400 });
      if (r.pid === b.pid) return Response.json({ err: "sendiri" }, { status: 400 });
      sql.exec("INSERT OR REPLACE INTO vkv (id, pid, v) VALUES (?, ?, ?)", id, b.pid, v);
      let up = 0, dn = 0, rp = 0; for (const x of sql.exec("SELECT pid, v FROM vkv WHERE id = ?", id)) { if (held(x.pid)) continue; if (x.v === 1) up++; else if (x.v === -1) dn++; else rp++; }
      sql.exec("UPDATE vk SET up = ?, dn = ?, rp = ? WHERE id = ?", up, dn, rp, id); return Response.json({ ok: 1, up, dn });
    }
    if (op === "tempat/nilai") {
      const id = str(b.id, 20), v = [1, -1, -2].includes(+b.v) ? +b.v : 0; const r = id && one("SELECT * FROM tpt WHERE id = ?", id); if (!r || !v) return Response.json({ err: "data" }, { status: 400 });
      if (r.pid === b.pid) return Response.json({ err: "sendiri" }, { status: 400 });
      sql.exec("INSERT OR REPLACE INTO tptv (id, pid, v) VALUES (?, ?, ?)", id, b.pid, v);
      let up = 0, dn = 0, rp = 0; for (const x of sql.exec("SELECT pid, v FROM tptv WHERE id = ?", id)) { if (held(x.pid)) continue; if (x.v === 1) up++; else if (x.v === -1) dn++; else rp++; }
      sql.exec("UPDATE tpt SET up = ?, dn = ?, rp = ? WHERE id = ?", up, dn, rp, id); return Response.json({ ok: 1, up, dn });
    }
    if (op === "lapor/tambah") {
      const to = str(b.to, 40), rid = str(b.rid, 20), why = WHY.includes(b.why) ? b.why : "";
      if (!okS(to, 40) || to === b.pid || !rid || !why) return Response.json({ err: "data" }, { status: 400 });
      const today = (one("SELECT COUNT(*) AS c FROM lr WHERE fr = ? AND ts > ?", b.pid, now - HOLD) || {}).c || 0; if (today >= 10) return Response.json({ err: "batas" }, { status: 429 });
      sql.exec("INSERT OR REPLACE INTO lr (to_, fr, rid, why, tx, ph, sb, ts) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", to, b.pid, rid, why, str(b.tx, 300), /^[0-9a-f]{32}$/.test(b.ph || "") ? b.ph : "", b.sb ? 1 : 0, now);
      return Response.json({ ok: 1 });
    }
    if (op === "lapor/tanggap") { sql.exec("INSERT OR REPLACE INTO lt (to_, tx, ts) VALUES (?, ?, ?)", b.pid, str(b.tx, 300), now); return Response.json({ ok: 1 }); }
    if (op === "nilai/tambah") {
      const to = str(b.to, 40), st = [1, 2, 3, 4, 5].includes(+b.st) ? +b.st : 0, rid = str(b.rid, 20);
      if (!okS(to, 40) || to === b.pid || !st || !rid) return Response.json({ err: "data" }, { status: 400 });
      const last = one("SELECT ts FROM nl WHERE to_ = ? AND fr = ? AND rid != ? ORDER BY ts DESC LIMIT 1", to, b.pid, rid);
      if (last && now - last.ts < HOLD) return Response.json({ err: "sehari" }, { status: 429 });
      sql.exec("INSERT OR REPLACE INTO nl (to_, fr, rid, st, tx, ts) VALUES (?, ?, ?, ?, ?, ?)", to, b.pid, rid, st, str(b.tx, 200), now);
      return Response.json({ ok: 1 });
    }
    return new Response("tidak ada", { status: 404 });
  }
  async otp(op, b, sql, okS) {
    const E = this.env || {}, on = !!(E.TWILIO_SID && E.TWILIO_TOKEN && E.TWILIO_VERIFY);
    sql.exec("CREATE TABLE IF NOT EXISTS otm (m TEXT PRIMARY KEY, n INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS cr (pid TEXT PRIMARY KEY, n INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS pay (ext TEXT PRIMARY KEY, pid TEXT, ts INTEGER, st TEXT)");
    sql.exec("CREATE TABLE IF NOT EXISTS otv (h TEXT PRIMARY KEY, pid TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS inv (h TEXT, u TEXT, ts INTEGER, PRIMARY KEY (h, u))");
    sql.exec("CREATE TABLE IF NOT EXISTS otr (k TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS au (pid TEXT PRIMARY KEY, sh TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS nm (h TEXT PRIMARY KEY, pid TEXT, n TEXT, pk TEXT, sh TEXT, ts INTEGER)");
    const one = (q, ...a) => { for (const x of sql.exec(q, ...a)) return x; return null; };
    const now = Date.now(), month = new Date().toISOString().slice(0, 7);
    const FREE = Math.max(0, parseInt(E.OTP_FREE || "0", 10) || 0), PRICE = Math.max(1000, parseInt(E.OTP_PRICE || "5000", 10) || 5000);
    const freeLeft = () => Math.max(0, FREE - ((one("SELECT n FROM otm WHERE m = ?", month) || {}).n || 0));
    const credit = pid => (one("SELECT n FROM cr WHERE pid = ?", pid) || {}).n || 0;
    /* pembayaran lunas (dipanggil dari penerus webhook Xendit, membawa token rahasia) */
    if (op === "lunas") {
      if (!E.XENDIT_CB || b.k !== E.XENDIT_CB) return new Response("tidak sah", { status: 403 });
      const p = one("SELECT pid, st FROM pay WHERE ext = ?", String(b.ext || ""));
      if (p && p.st !== "PAID" && /^(PAID|SETTLED)$/.test(String(b.status || ""))) {
        sql.exec("UPDATE pay SET st = 'PAID' WHERE ext = ?", b.ext);
        sql.exec("INSERT INTO cr (pid, n) VALUES (?, 1) ON CONFLICT(pid) DO UPDATE SET n = n + 1", p.pid);
      }
      return Response.json({ ok: 1 });
    }
    if (!on) return Response.json({ on: false });
    if (!okS(b.pid, 40)) return new Response("tidak sah", { status: 400 });
    if (op === "info") return Response.json({ on: true, free: freeLeft(), credit: credit(b.pid), price: PRICE, pay: !!E.XENDIT_KEY });
    if (!okS(b.s, 80)) return new Response("tidak sah", { status: 400 });
    const sh = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tin-au|" + b.s)))].map(v => v.toString(16).padStart(2, "0")).join("");
    const au = one("SELECT sh FROM au WHERE pid = ?", b.pid);
    if (!au) sql.exec("INSERT INTO au (pid, sh, ts) VALUES (?, ?, ?)", b.pid, sh, now); else if (au.sh !== sh) return Response.json({ err: "bukan pemilik" }, { status: 403 });
    const hash = async p => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tin-hp|" + String(p).replace(/^\+/, ""))))].map(v => v.toString(16).padStart(2, "0")).join("");
    const tw = (path, form) => fetch("https://verify.twilio.com/v2/Services/" + E.TWILIO_VERIFY + "/" + path, { method: "POST",
      headers: { "Authorization": "Basic " + btoa(E.TWILIO_SID + ":" + E.TWILIO_TOKEN), "Content-Type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form) });
    const hits = k => { sql.exec("DELETE FROM otr WHERE ts < ?", now - 86400000); return (one("SELECT COUNT(*) AS n FROM otr WHERE k = ? AND ts > ?", k, now - 86400000) || {}).n || 0; };
    const okPh = p => /^\+[1-9]\d{7,14}$/.test(String(p || ""));
    if (op === "kirim") {
      if (!okPh(b.ph)) return new Response("nomor", { status: 400 });
      const hk = "ph:" + await hash(b.ph);
      if (hits("pid:" + b.pid) >= 6 || hits(hk) >= 4) return Response.json({ err: "batas" }, { status: 429 });
      if (freeLeft() <= 0 && credit(b.pid) <= 0) return Response.json({ err: "bayar" }, { status: 402 });
      sql.exec("INSERT INTO otr (k, ts) VALUES (?, ?)", "pid:" + b.pid, now); sql.exec("INSERT INTO otr (k, ts) VALUES (?, ?)", hk, now);
      const r = await tw("Verifications", { To: b.ph, Channel: b.ch === "sms" ? "sms" : "whatsapp" });
      return r.ok ? Response.json({ ok: 1 }) : Response.json({ err: "kirim" }, { status: 502 });
    }
    if (op === "cek") {
      if (!okPh(b.ph) || !/^\d{4,10}$/.test(String(b.code || ""))) return new Response("tidak sah", { status: 400 });
      if (hits("cek:" + b.pid) >= 10) return Response.json({ err: "batas" }, { status: 429 });
      sql.exec("INSERT INTO otr (k, ts) VALUES (?, ?)", "cek:" + b.pid, now);
      const r = await tw("VerificationCheck", { To: b.ph, Code: b.code }); let j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok || j.status !== "approved") return Response.json({ ok: 0 });
      if (freeLeft() > 0) sql.exec("INSERT INTO otm (m, n) VALUES (?, 1) ON CONFLICT(m) DO UPDATE SET n = n + 1", month);
      else sql.exec("UPDATE cr SET n = MAX(0, n - 1) WHERE pid = ?", b.pid);
      const h = await hash(b.ph), old = one("SELECT pid FROM otv WHERE h = ?", h);
      sql.exec("INSERT OR REPLACE INTO otv (h, pid, ts) VALUES (?, ?, ?)", h, b.pid, now);
      const inv = []; for (const x of sql.exec("SELECT u FROM inv WHERE h = ? ORDER BY ts DESC LIMIT 10", h)) inv.push(x.u);
      const nm = old ? one("SELECT h FROM nm WHERE pid = ?", old.pid) : one("SELECT h FROM nm WHERE pid = ?", b.pid);
      return Response.json({ ok: 1, inv, nm: nm ? nm.h : "" });
    }
    if (op === "undangan") {
      const L = Array.isArray(b.items) ? b.items.slice(0, 500) : [];
      for (const x of L) if (/^[0-9a-f]{64}$/.test(String(x.h || "")) && /^https:\/\/[^\s]{10,1500}$/.test(String(x.u || ""))) sql.exec("INSERT OR REPLACE INTO inv (h, u, ts) VALUES (?, ?, ?)", x.h, x.u, now);
      sql.exec("DELETE FROM inv WHERE ts < ?", now - 180 * 86400000);
      return Response.json({ ok: 1 });
    }
    if (op === "bayar") {
      if (!E.XENDIT_KEY) return Response.json({ err: "tidak ada" }, { status: 404 });
      const ext = "otp-" + b.pid + "-" + now;
      const r = await fetch("https://api.xendit.co/v2/invoices", { method: "POST", headers: { "Authorization": "Basic " + btoa(E.XENDIT_KEY + ":"), "Content-Type": "application/json" },
        body: JSON.stringify({ external_id: ext, amount: PRICE, currency: "IDR", description: "TalkItNow — biaya 1 kode verifikasi nomor HP", success_redirect_url: "https://talkitnow.pangageng.workers.dev/#v=lang" }) });
      let j = {}; try { j = await r.json(); } catch (e) {}
      if (!r.ok || !j.invoice_url) return Response.json({ err: "bayar" }, { status: 502 });
      sql.exec("INSERT INTO pay (ext, pid, ts, st) VALUES (?, ?, ?, 'PENDING')", ext, b.pid, now);
      return Response.json({ url: j.invoice_url });
    }
    return new Response("tidak ada", { status: 404 });
  }
  async lay(op, b, sql, okS) {
    sql.exec("CREATE TABLE IF NOT EXISTS lay (id TEXT PRIMARY KEY, cat TEXT, cx TEXT, n TEXT, d TEXT, mp TEXT, la REAL, lo REAL, kt TEXT, by TEXT, own TEXT, ts INTEGER, rp INTEGER DEFAULT 0)");
    sql.exec("CREATE TABLE IF NOT EXISTS rv (id TEXT, pid TEXT, n TEXT, st INTEGER, tx TEXT, rep TEXT, ts INTEGER, rp INTEGER DEFAULT 0, PRIMARY KEY (id, pid))");
    sql.exec("CREATE TABLE IF NOT EXISTS au (pid TEXT PRIMARY KEY, sh TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS lp (id TEXT, to_ TEXT, pid TEXT, PRIMARY KEY (id, to_, pid))");
    sql.exec("CREATE TABLE IF NOT EXISTS pt (id TEXT PRIMARY KEY, lid TEXT, tx TEXT, en TEXT, src TEXT, by TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS pv (pt TEXT, pid TEXT, v INTEGER, ts INTEGER, PRIMARY KEY (pt, pid))");
    sql.exec("CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT)");
    for (const c of ["cc TEXT", "web TEXT", "en TEXT"]) { try { sql.exec("ALTER TABLE lay ADD COLUMN " + c); } catch (e) {} }
    try { sql.exec("ALTER TABLE pt ADD COLUMN tg TEXT"); } catch (e) {}
    sql.exec("CREATE TABLE IF NOT EXISTS rh (id TEXT, rpid TEXT, pid TEXT, ts INTEGER, PRIMARY KEY (id, rpid, pid))");
    const TAGS = ["24j", "id", "en", "gratis", "bandara", "kartu", "kursi", "wifi", "halal", "parkir"];
    sql.exec("CREATE TABLE IF NOT EXISTS jb (id TEXT PRIMARY KEY, v TEXT, by TEXT, ts INTEGER)");
    sql.exec("CREATE TABLE IF NOT EXISTS jv (id TEXT, pid TEXT, v INTEGER, ts INTEGER, PRIMARY KEY (id, pid))");
    const CATS = ["hotel", "inap", "makan", "sewa", "alat", "paket", "pandu", "juru", "uang", "klinik", "wni", "lain"];
    /* data awal (Pilihan awal TalkItNow): dimuat ulang bila versinya berubah; usaha yang sudah diambil alih pemiliknya tidak ditimpa */
    { let kvr = null; for (const x of sql.exec("SELECT v FROM kv WHERE k = 'awal'")) kvr = x;
      if (!kvr || kvr.v !== String(AWAL.v)) {
        const ids = AWAL.r.map(x => x.id);
        for (const x of AWAL.r) {
          sql.exec("INSERT INTO lay (id, cat, cx, n, d, mp, la, lo, kt, by, own, ts, rp, cc, web, en) VALUES (?, ?, '', ?, ?, ?, ?, ?, ?, 'talkitnow', '', ?, 0, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET cat = excluded.cat, n = excluded.n, d = excluded.d, mp = excluded.mp, la = excluded.la, lo = excluded.lo, kt = excluded.kt, cc = excluded.cc, web = excluded.web, en = excluded.en WHERE lay.own = ''",
            x.id, x.cat, x.n, x.d || "", x.mp || "", x.la ?? null, x.lo ?? null, x.kt || "", Date.now(), x.cc, x.web || "", x.en || "");
          (x.pt || []).forEach((p, i) => sql.exec("INSERT INTO pt (id, lid, tx, en, src, by, ts, tg) VALUES (?, ?, ?, ?, ?, 'talkitnow', ?, ?) ON CONFLICT(id) DO UPDATE SET tx = excluded.tx, en = excluded.en, src = excluded.src, tg = excluded.tg", x.id + "-" + i, x.id, p.tx, p.en || "", p.src || "", Date.now(), p.tg || ""));
          sql.exec("DELETE FROM pt WHERE lid = ? AND by = 'talkitnow' AND CAST(substr(id, length(lid) + 2) AS INTEGER) >= ?", x.id, (x.pt || []).length);
        }
        for (const r of [...sql.exec("SELECT id FROM lay WHERE by = 'talkitnow' AND own = ''")]) if (!ids.includes(r.id)) { sql.exec("DELETE FROM lay WHERE id = ?", r.id); sql.exec("DELETE FROM pt WHERE lid = ? AND by = 'talkitnow'", r.id); }
        sql.exec("INSERT INTO kv (k, v) VALUES ('awal', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(AWAL.v));
      } }
    const one = (q, ...a) => { for (const x of sql.exec(q, ...a)) return x; return null; };
    const str = (x, m) => String(x == null ? "" : x).trim().slice(0, m);
    const num = (x, lim) => typeof x === "number" && isFinite(x) && Math.abs(x) <= lim ? x : null;
    const km = (a, c, d, e) => { const R = 6371, r = Math.PI / 180, dl = (d - a) * r, dn = (e - c) * r, h = Math.sin(dl / 2) ** 2 + Math.cos(a * r) * Math.cos(d * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };
    const HOLD = 86400000, now = Date.now();
    /* ulasan: hn = jumlah "membantu", un = jumlah ulasan yang ditulis orang itu; urutan gaya Google Maps */
    const visible = (id, ru, rs, me) => {
      const L = [];
      for (const r of sql.exec("SELECT rv.pid, rv.n, rv.st, rv.tx, rv.rep, rv.ts, (SELECT COUNT(*) FROM rh WHERE rh.id = rv.id AND rh.rpid = rv.pid) AS hn, (SELECT COUNT(*) FROM rv r2 WHERE r2.pid = rv.pid AND r2.rp < 5) AS un, (SELECT COUNT(*) FROM rh WHERE rh.id = rv.id AND rh.rpid = rv.pid AND rh.pid = ?) AS hm FROM rv JOIN au ON au.pid = rv.pid WHERE rv.id = ? AND rv.rp < 5 AND au.ts < ?" + (rs ? " AND rv.st = ?" : ""), me || "-", id, now - HOLD, ...(rs ? [rs] : []))) L.push(r);
      const rel = r => r.hn * 3 + (r.tx ? 2 : 0) + Math.min(r.un, 20) * 0.1 + 3 * Math.exp(-(now - r.ts) / (180 * 86400000));
      const f = { baru: (a, c) => c.ts - a.ts, tinggi: (a, c) => c.st - a.st || c.ts - a.ts, rendah: (a, c) => a.st - c.st || c.ts - a.ts, pengalaman: (a, c) => c.un - a.un || c.ts - a.ts }[ru] || ((a, c) => rel(c) - rel(a));
      return L.sort(f).slice(0, 100);
    };
    const stat = id => { const x = one("SELECT COUNT(*) AS n, AVG(rv.st) AS a FROM rv JOIN au ON au.pid = rv.pid WHERE rv.id = ? AND rv.rp < 5 AND au.ts < ?", id, now - HOLD); return { rn: x ? x.n : 0, av: x && x.a ? Math.round(x.a * 10) / 10 : 0 }; };
    const pub = x => ({ id: x.id, cat: x.cat, cx: x.cx, n: x.n, d: x.d, en: x.en || "", mp: x.mp, la: x.la, lo: x.lo, kt: x.kt, own: x.own || "", aw: x.by === "talkitnow" ? 1 : 0, cc: x.cc || "", web: x.web || "" });
    /* poin keunggulan: benar (y) & tidak sesuai (t) dihitung dari akun berumur > 24 jam; poin pengguna baru tampil setelah 24 jam */
    const pts = (id, me, lim) => {
      const L = [];
      for (const p of sql.exec("SELECT pt.id, pt.tx, pt.en, pt.src, pt.by, pt.ts, pt.tg, COALESCE((SELECT SUM(CASE WHEN pv.v > 0 THEN 1 ELSE 0 END) FROM pv JOIN au ON au.pid = pv.pid WHERE pv.pt = pt.id AND au.ts < ?), 0) AS y, COALESCE((SELECT SUM(CASE WHEN pv.v < 0 THEN 1 ELSE 0 END) FROM pv JOIN au ON au.pid = pv.pid WHERE pv.pt = pt.id AND au.ts < ?), 0) AS t FROM pt LEFT JOIN au ON au.pid = pt.by WHERE pt.lid = ? AND (pt.by = 'talkitnow' OR pt.by = ? OR au.ts < ?)", now - HOLD, now - HOLD, id, me || "-", now - HOLD)) L.push(p);
      const own = (one("SELECT own FROM lay WHERE id = ?", id) || {}).own || "";
      const mv = {}; if (me) for (const v of sql.exec("SELECT pv.pt, pv.v FROM pv JOIN pt ON pt.id = pv.pt WHERE pt.lid = ? AND pv.pid = ?", id, me)) mv[v.pt] = v.v;
      const out = L.map(p => ({ id: p.id, tx: p.tx, en: p.en || "", src: p.src || "", w: p.by === "talkitnow" ? "aw" : p.by === own && own ? "own" : "usr", y: p.y, t: p.t, ts: p.ts, mine: p.by === me ? 1 : 0, mv: mv[p.id] || 0, bad: p.t >= 3 && p.t > p.y ? 1 : 0, tg: p.tg || "", ok: (p.by === "talkitnow" ? p.y >= p.t : p.y > p.t) ? 1 : 0 }));
      out.sort((a, c) => a.bad - c.bad || (c.y - c.t) - (a.y - a.t) || a.ts - c.ts);
      if (lim === -1) return out;
      return lim ? out.filter(p => !p.bad).slice(0, lim).map(p => ({ tx: p.tx, en: p.en, y: p.y })) : out;
    };
    /* jam buka: {h24:1} atau {w:[7 hari (0 = Minggu) × ≤ 2 rentang [buka, tutup] menit]}; dibantah ≥ 3 & lebih banyak dari dibenarkan = diragukan */
    const jbOk = v => { if (!v || typeof v !== "object") return null; if (v.h24) return { h24: 1 };
      if (!Array.isArray(v.w) || v.w.length !== 7) return null; const w = [];
      for (const d of v.w) { if (!Array.isArray(d) || d.length > 2) return null; const dd = [];
        for (const r of d) { if (!Array.isArray(r) || r.length !== 2) return null; const [o, c] = r.map(Math.round); if (!(o >= 0 && o < 1440 && c >= 0 && c <= 1440) || o === c) return null; dd.push([o, c]); } w.push(dd); }
      return w.some(d => d.length) ? { w } : null; };
    const jbPub = (id, me, tg) => {
      const r = one("SELECT v, by FROM jb WHERE id = ?", id);
      if (!r) return tg && tg.includes("24j") ? { v: { h24: 1 }, w: "aw", y: 0, t: 0, bad: 0 } : null;
      const c = one("SELECT COALESCE(SUM(CASE WHEN jv.v > 0 THEN 1 ELSE 0 END), 0) AS y, COALESCE(SUM(CASE WHEN jv.v < 0 THEN 1 ELSE 0 END), 0) AS t FROM jv JOIN au ON au.pid = jv.pid WHERE jv.id = ? AND au.ts < ?", id, now - HOLD) || { y: 0, t: 0 };
      const own = (one("SELECT own FROM lay WHERE id = ?", id) || {}).own || "", mv = me ? (one("SELECT v FROM jv WHERE id = ? AND pid = ?", id, me) || {}).v || 0 : 0;
      let v = null; try { v = JSON.parse(r.v); } catch (e) {}
      return v ? { v, w: own && r.by === own ? "own" : "usr", y: c.y, t: c.t, bad: c.t >= 3 && c.t > c.y ? 1 : 0, mine: r.by === me ? 1 : 0, mv } : null;
    };
    if (op === "cari") {
      const la = num(b.la, 90), lo = num(b.lo, 180), cat = CATS.includes(b.cat) ? b.cat : "", q = str(b.q, 60).toLowerCase();
      let L = []; const args = []; let w = "rp < 5";
      if (cat) { w += " AND cat = ?"; args.push(cat); }
      if (q) { w += " AND (lower(n) LIKE ? OR lower(d) LIKE ? OR lower(cx) LIKE ?)"; args.push("%" + q + "%", "%" + q + "%", "%" + q + "%"); }
      const cc = /^[A-Z]{2}$/.test(String(b.cc || "")) ? b.cc : "";
      const ar = ["dekat", "kota", "negeri"].includes(b.ar) ? b.ar : "", rad = Math.min(Math.max(+b.r || 50, 1), 300);
      /* titik acuan jarak: posisi HP (la/lo) atau pusat kota (ka/ko) */
      const ka = num(b.ka, 90), ko = num(b.ko, 180), ra = ar === "kota" && ka != null ? ka : la, ro = ar === "kota" && ko != null ? ko : lo;
      if (b.mirip || !ar) {
        if (la != null && lo != null) { const dl = b.mirip ? 0.02 : 0.5; w += " AND ((la BETWEEN ? AND ? AND lo BETWEEN ? AND ?)" + (cc && !b.mirip ? " OR (la IS NULL AND by = 'talkitnow' AND cc = ?)" : "") + ")"; args.push(la - dl, la + dl, lo - dl * 1.5, lo + dl * 1.5); if (cc && !b.mirip) args.push(cc); }
        else if (cc) { w += " AND (cc = ? OR cc IS NULL OR cc = '')"; args.push(cc); }
      } else if (ar === "negeri" || ra == null) { if (cc) { w += " AND cc = ?"; args.push(cc); } }
      else { const dl = rad / 111 + 0.01; w += " AND ((la BETWEEN ? AND ? AND lo BETWEEN ? AND ?)" + (cc ? " OR (la IS NULL AND cc = ?)" : "") + ")"; args.push(ra - dl, ra + dl, ro - dl * 2, ro + dl * 2); if (cc) args.push(cc); }
      for (const x of sql.exec(`SELECT * FROM lay WHERE ${w} ORDER BY ts DESC LIMIT 300`, ...args)) L.push(x);
      const kq = Array.isArray(b.kq) ? b.kq.filter(t => TAGS.includes(t)) : [];
      L = L.map(x => { const P = pts(x.id, "", -1); const o = Object.assign(pub(x), stat(x.id), { pt: P.filter(p => !p.bad).slice(0, 2).map(p => ({ tx: p.tx, en: p.en, y: p.y })), sk: P.filter(p => !p.bad).reduce((a, p) => a + p.y - p.t, 0), tg: [...new Set(P.filter(p => p.tg && p.ok).map(p => p.tg))] }, ra != null && x.la != null ? { km: Math.round(km(ra, ro, x.la, x.lo) * 100) / 100 } : {}); return o; });
      L.forEach(x => { const j = jbPub(x.id, "", x.tg); if (j) x.jb = { v: j.v, bad: j.bad, w: j.w }; });
      if (ar && ar !== "negeri" && ra != null && !b.mirip) L = L.filter(x => x.km == null || x.km <= rad);
      const mr = Math.min(Math.max(+b.mr || 0, 0), 5), mn = Math.min(Math.max(Math.round(+b.mn || 0), 0), 1000);
      if (mr) L = L.filter(x => x.av >= mr); if (mn) L = L.filter(x => x.rn >= mn);
      if (kq.length) L = L.filter(x => kq.every(t => x.tg.includes(t)));
      const ur = ["jarak", "rating", "ulasan", "poin", "relevan"].includes(b.ur) ? b.ur : "jarak", dk = x => x.km ?? 1e9;
      /* relevansi: rating (dirata dengan 3 ulasan bayangan bernilai 3,5) + banyaknya ulasan + keunggulan dibenarkan − jarak */
      const rel = x => 2 * ((x.av * x.rn + 3.5 * 3) / (x.rn + 3)) + 0.6 * Math.log(1 + x.rn) + 0.3 * Math.max(-5, Math.min(x.sk, 10)) - (x.km != null ? 1.2 * Math.log(1 + x.km) : 0.8);
      if (ur === "rating") L.sort((a, c) => (c.rn >= 3) - (a.rn >= 3) || c.av - a.av || c.rn - a.rn || dk(a) - dk(c));
      else if (ur === "ulasan") L.sort((a, c) => c.rn - a.rn || c.av - a.av || dk(a) - dk(c));
      else if (ur === "poin") L.sort((a, c) => c.sk - a.sk || dk(a) - dk(c));
      else if (ur === "relevan") L.sort((a, c) => rel(c) - rel(a) || dk(a) - dk(c));
      else if (ra != null) L.sort((a, c) => dk(a) - dk(c));
      return Response.json({ r: L.slice(0, b.mirip ? 5 : 80) });
    }
    if (op === "lihat") {
      const x = one("SELECT * FROM lay WHERE id = ? AND rp < 5", str(b.id, 20)); if (!x) return Response.json({});
      const mine = okS(b.pid, 40) ? one("SELECT st, tx FROM rv WHERE id = ? AND pid = ?", x.id, b.pid) : null;
      return Response.json({ x: Object.assign(pub(x), stat(x.id), { rv: visible(x.id, b.ru, [1, 2, 3, 4, 5].includes(+b.rs) ? +b.rs : 0, okS(b.pid, 40) ? b.pid : ""), mine, pts: pts(x.id, okS(b.pid, 40) ? b.pid : ""), hist: (() => { const h = {}; for (const r of sql.exec("SELECT rv.st, COUNT(*) AS k FROM rv JOIN au ON au.pid = rv.pid WHERE rv.id = ? AND rv.rp < 5 AND au.ts < ? GROUP BY rv.st", x.id, now - HOLD)) h[r.st] = r.k; return h; })(), jb: jbPub(x.id, okS(b.pid, 40) ? b.pid : "", pts(x.id, "", -1).filter(p => p.tg && p.ok).map(p => p.tg)) }) });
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
      sql.exec("INSERT INTO lay (id, cat, cx, n, d, mp, la, lo, kt, by, own, ts, rp, cc) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, 0, ?)", id, cat, cat === "lain" ? str(b.cx, 40) : "", n, str(b.d, 400), mp, num(b.la, 90), num(b.lo, 180), str(b.kt, 160), b.pid, now, /^[A-Z]{2}$/.test(String(b.cc || "")) ? b.cc : "");
      return Response.json({ id });
    }
    /* usaha yang ditambahkan pemilik ID ini (agar tidak "hilang" saat Area/negara berbeda) */
    if (op === "saya") {
      const L = []; for (const x of sql.exec("SELECT * FROM lay WHERE by = ? AND rp < 5 ORDER BY ts DESC LIMIT 100", b.pid)) L.push(Object.assign(pub(x), { ts: x.ts }));
      return Response.json({ r: L });
    }
    const x = one("SELECT * FROM lay WHERE id = ?", str(b.id, 20)); if (!x) return Response.json({ err: "tidak ada" }, { status: 404 });
    if (op === "ulas") {
      const st = Math.round(+b.st); if (!(st >= 1 && st <= 5) || x.own === b.pid) return new Response("tidak sah", { status: 400 });
      sql.exec("INSERT INTO rv (id, pid, n, st, tx, rep, ts, rp) VALUES (?, ?, ?, ?, ?, '', ?, 0) ON CONFLICT(id, pid) DO UPDATE SET n = excluded.n, st = excluded.st, tx = excluded.tx, ts = excluded.ts", x.id, b.pid, str(b.un, 40), st, str(b.tx, 600), now);
      return Response.json({ ok: 1 });
    }
    if (op === "poin") {
      const tx = str(b.tx, 80); if (tx.length < 3) return new Response("tidak sah", { status: 400 });
      const a = one("SELECT COUNT(*) AS k FROM pt WHERE lid = ? AND by = ?", x.id, b.pid); if (a && a.k >= 3) return Response.json({ err: "batas" }, { status: 429 });
      const d = one("SELECT COUNT(*) AS k FROM pt WHERE by = ? AND ts > ?", b.pid, now - 86400000); if (d && d.k >= 20) return Response.json({ err: "batas" }, { status: 429 });
      if (one("SELECT 1 AS k FROM pt WHERE lid = ? AND lower(tx) = lower(?)", x.id, tx)) return Response.json({ err: "sudah" }, { status: 409 });
      const id = "p" + [...crypto.getRandomValues(new Uint8Array(8))].map(v => v.toString(16).padStart(2, "0")).join("");
      sql.exec("INSERT INTO pt (id, lid, tx, en, src, by, ts, tg) VALUES (?, ?, ?, '', '', ?, ?, ?)", id, x.id, tx, b.pid, now, TAGS.includes(b.tg) ? b.tg : "");
      return Response.json({ id });
    }
    if (op === "nilai") {
      const p = one("SELECT id, by FROM pt WHERE id = ? AND lid = ?", str(b.pt, 40), x.id); if (!p) return Response.json({ err: "tidak ada" }, { status: 404 });
      if (p.by === b.pid) return Response.json({ err: "milik sendiri" }, { status: 400 });
      const v = Math.sign(+b.v || 0);
      if (!v) sql.exec("DELETE FROM pv WHERE pt = ? AND pid = ?", p.id, b.pid);
      else sql.exec("INSERT INTO pv (pt, pid, v, ts) VALUES (?, ?, ?, ?) ON CONFLICT(pt, pid) DO UPDATE SET v = excluded.v, ts = excluded.ts", p.id, b.pid, v, now);
      return Response.json({ ok: 1 });
    }
    if (op === "bantu") {
      const rp = str(b.rp, 40); if (!one("SELECT 1 AS k FROM rv WHERE id = ? AND pid = ?", x.id, rp) || rp === b.pid) return Response.json({ err: "tidak sah" }, { status: 400 });
      if (b.v) sql.exec("INSERT OR IGNORE INTO rh (id, rpid, pid, ts) VALUES (?, ?, ?, ?)", x.id, rp, b.pid, now); else sql.exec("DELETE FROM rh WHERE id = ? AND rpid = ? AND pid = ?", x.id, rp, b.pid);
      return Response.json({ ok: 1 });
    }
    if (op === "jam") {
      if (x.own && x.own !== b.pid) return Response.json({ err: "bukan pemilik" }, { status: 403 });
      const v = jbOk(b.v); if (!v) return new Response("tidak sah", { status: 400 });
      const c = one("SELECT COUNT(*) AS k FROM jb WHERE by = ? AND ts > ?", b.pid, now - 86400000); if (c && c.k >= 20) return Response.json({ err: "batas" }, { status: 429 });
      sql.exec("INSERT INTO jb (id, v, by, ts) VALUES (?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET v = excluded.v, by = excluded.by, ts = excluded.ts", x.id, JSON.stringify(v), b.pid, now);
      sql.exec("DELETE FROM jv WHERE id = ?", x.id);
      return Response.json({ ok: 1 });
    }
    if (op === "jamnilai") {
      const r = one("SELECT by FROM jb WHERE id = ?", x.id); if (!r) return Response.json({ err: "tidak ada" }, { status: 404 });
      if (r.by === b.pid) return Response.json({ err: "milik sendiri" }, { status: 400 });
      const v = Math.sign(+b.v || 0);
      if (!v) sql.exec("DELETE FROM jv WHERE id = ? AND pid = ?", x.id, b.pid);
      else sql.exec("INSERT INTO jv (id, pid, v, ts) VALUES (?, ?, ?, ?) ON CONFLICT(id, pid) DO UPDATE SET v = excluded.v, ts = excluded.ts", x.id, b.pid, v, now);
      return Response.json({ ok: 1 });
    }
    if (op === "poinhapus") { const p = one("SELECT id FROM pt WHERE id = ? AND lid = ? AND by = ?", str(b.pt, 40), x.id, b.pid); if (p) { sql.exec("DELETE FROM pt WHERE id = ?", p.id); sql.exec("DELETE FROM pv WHERE pt = ?", p.id); } return Response.json({ ok: 1 }); }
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
    if (u.pathname === "/relay/kirim" || u.pathname === "/relay/ambil") {   // v98: kirim dengan tanda terima & ambil kotak masuk lewat HTTP
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      const r = u.searchParams.get("r") || "";
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(r)) return Response.json({ ok: 0 }, { status: 400, headers: CORS });
      const sub = u.pathname.slice(6) + (u.pathname.endsWith("ambil") ? "?s=" + encodeURIComponent(u.searchParams.get("s") || "0") : "");
      const res = await env.ROOM.get(env.ROOM.idFromName(r)).fetch(new Request("https://room" + sub, req.method === "POST" ? { method: "POST", body: await req.text() } : {}));
      return new Response(res.body, { status: res.status, headers: Object.assign({ "content-type": "application/json", "cache-control": "no-store" }, CORS) });
    }
    if (u.pathname === "/fcm/cfg") {   // pengaturan publik proyek Firebase (bukan rahasia): apiKey, appId, projectId, senderId
      let c = {}; try { c = env.FCM_CFG && env.FCM_SA ? JSON.parse(env.FCM_CFG) : {}; } catch (e) { }
      return Response.json(c, { headers: CORS });
    }
    if (u.pathname === "/fcm/uji" && (req.method === "POST" || req.method === "OPTIONS")) {   // v72: uji layanan dorong ke HP sendiri — hanya status, tanpa rahasia
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      let b = {}; try { b = await req.json(); } catch (e) { }
      const t = String(b.t || ""); if (t.length < 20 || t.length > 400) return Response.json({ ok: 0, step: "token" }, { headers: CORS });
      if (!env.FCM_SA || !env.FCM_CFG) return Response.json({ ok: 0, step: "cfg" }, { headers: CORS });
      let at; try { at = await fcmAccess(env); } catch (e) { const m = String(e && e.message || ""); return Response.json({ ok: 0, step: "auth", why: /^(parse|field|key|google:)/.test(m) ? m : "lain" }, { headers: CORS }); }
      try {
        const pid = JSON.parse(env.FCM_SA).project_id;
        const r = await fetch("https://fcm.googleapis.com/v1/projects/" + pid + "/messages:send", { method: "POST", headers: { authorization: "Bearer " + at, "content-type": "application/json" },
          body: JSON.stringify({ message: { token: t, data: { w: "1", u: "1" }, android: { priority: "HIGH", ttl: "120s" } } }) });
        return Response.json({ ok: r.ok ? 1 : 0, step: "send", code: r.status }, { headers: CORS });
      } catch (e) { return Response.json({ ok: 0, step: "send", code: 0 }, { headers: CORS }); }
    }
    if (u.pathname === "/fcm/daftar" && req.method === "POST") {
      let b = {}; try { b = await req.json(); } catch (e) { }
      const t = String(b.t || ""), rooms = Array.isArray(b.rooms) ? b.rooms.slice(0, 40) : [];
      if (t.length < 20 || t.length > 400) return new Response("tidak sah", { status: 400 });
      await Promise.all(rooms.filter(r => /^[A-Za-z0-9_-]{16,64}$/.test(String(r))).map(r => env.ROOM.get(env.ROOM.idFromName(r)).fetch(new Request("https://room/fcm", { method: "POST", body: JSON.stringify({ t, op: b.op === "del" ? "del" : "add" }) })).catch(() => null)));
      return Response.json({ ok: 1 }, { headers: CORS });
    }
    if (u.pathname === "/berkas" || u.pathname.startsWith("/berkas/")) {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      let id = u.pathname.slice(8);
      if (req.method === "POST" && !id) id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      else if (req.method !== "GET" || !/^[0-9a-f]{32}$/.test(id)) return new Response("tidak sah", { status: 400, headers: CORS });
      const r = await env.BERKAS.get(env.BERKAS.idFromName(id)).fetch(new Request("https://berkas/?hari=" + (+u.searchParams.get("hari") || 14), { method: req.method, body: req.method === "POST" ? req.body : undefined }));
      const h = new Headers(r.headers); for (const k in CORS) h.set(k, CORS[k]);
      if (req.method === "POST") return new Response(JSON.stringify(r.ok ? { id } : { err: r.status }), { status: r.status, headers: { ...CORS, "content-type": "application/json" } });
      return new Response(r.body, { status: r.status, headers: h });
    }
    /* webhook pembayaran Xendit → kredit 1 kode verifikasi (token rahasia dicek dua kali) */
    if (u.pathname === "/bayar/xendit" && req.method === "POST") {
      if (!env.XENDIT_CB || req.headers.get("x-callback-token") !== env.XENDIT_CB) return new Response("tidak sah", { status: 403 });
      let x = {}; try { x = await req.json(); } catch (e) {}
      await env.DIREKTORI.get(env.DIREKTORI.idFromName("dir")).fetch(new Request("https://dir/otp/lunas", { method: "POST", body: JSON.stringify({ k: env.XENDIT_CB, ext: x.external_id, status: x.status }) }));
      return Response.json({ ok: 1 });
    }
    if (u.pathname === "/geo/cari" || u.pathname === "/geo/balik" || u.pathname === "/rute") {   // v76: peta tumpangan
      const cache = caches.default, ck = new Request("https://cache.talkitnow" + u.pathname + u.search);
      const hit = await cache.match(ck); if (hit) return new Response(hit.body, { headers: { ...CORS, "content-type": "application/json" } });
      const f = x => Number.isFinite(+x) ? (+x).toFixed(5) : null; let url = "";
      if (u.pathname === "/geo/cari") { const qq = (u.searchParams.get("q") || "").slice(0, 120); if (qq.length < 2) return Response.json([], { headers: CORS });
        const la = f(u.searchParams.get("la")), lo = f(u.searchParams.get("lo"));
        url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=6&accept-language=" + encodeURIComponent((u.searchParams.get("hl") || "id").slice(0, 5)) + "&q=" + encodeURIComponent(qq) + (la && lo ? `&viewbox=${(+lo - .5).toFixed(3)},${(+la + .5).toFixed(3)},${(+lo + .5).toFixed(3)},${(+la - .5).toFixed(3)}` : ""); }
      else if (u.pathname === "/geo/balik") { const la = f(u.searchParams.get("la")), lo = f(u.searchParams.get("lo")); if (!la || !lo) return Response.json({}, { headers: CORS });
        url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=17&accept-language=${encodeURIComponent((u.searchParams.get("hl") || "id").slice(0, 5))}&lat=${la}&lon=${lo}`; }
      else { const a1 = (u.searchParams.get("a") || "").split(",").map(f), b1 = (u.searchParams.get("b") || "").split(",").map(f), pf = u.searchParams.get("p") === "motor" ? "driving" : "driving";
        if (a1.length !== 2 || b1.length !== 2 || a1.includes(null) || b1.includes(null)) return Response.json({}, { headers: CORS });
        url = `https://router.project-osrm.org/route/v1/${pf}/${a1[1]},${a1[0]};${b1[1]},${b1[0]}?overview=simplified&geometries=geojson` + (u.searchParams.get("alt") === "1" ? "&alternatives=3" : ""); }
      let out = u.pathname === "/geo/cari" ? [] : {};
      try {
        const r = await fetch(url, { headers: { "User-Agent": "TalkItNow/1.0 (+https://talkitnow.pangageng.workers.dev; pangageng@users.noreply.github.com)", "Referer": "https://talkitnow.pangageng.workers.dev/" } });
        if (r.ok) { const j = await r.json();
          if (u.pathname === "/geo/cari") { out = (Array.isArray(j) ? j : []).map(x => ({ n: String(x.display_name || "").slice(0, 160), la: +x.lat, lo: +x.lon }));
            /* v84: Photon (OpenStreetMap, toleran salah ketik & pencarian sebagian) digabung — gratis, dipakai wajar, hasil disimpan 1 hari */
            try { const qq = (u.searchParams.get("q") || "").slice(0, 120), la = f(u.searchParams.get("la")), lo = f(u.searchParams.get("lo"));
              const pr = await fetch("https://photon.komoot.io/api/?limit=8&q=" + encodeURIComponent(qq) + (la && lo ? `&lat=${la}&lon=${lo}` : ""), { headers: { "User-Agent": "TalkItNow/1.0 (+https://talkitnow.pangageng.workers.dev)" } });
              if (pr.ok) { const pj = await pr.json();
                for (const ft of (pj.features || [])) { const P = ft.properties || {}, c = (ft.geometry || {}).coordinates || []; if (c.length !== 2) continue;
                  const n = [P.name, [P.street, P.housenumber].filter(Boolean).join(" "), P.district || P.locality, P.city || P.county, P.state].filter(Boolean).filter((v, i, A) => A.indexOf(v) === i).join(", ").slice(0, 160);
                  if (!n || out.some(o => Math.abs(o.la - c[1]) < .0008 && Math.abs(o.lo - c[0]) < .0008)) continue; out.push({ n, la: +c[1], lo: +c[0] }); } } } catch (e) { }
            out = out.slice(0, 12); }
          else if (u.pathname === "/geo/balik") out = { n: String(j.display_name || "").slice(0, 160), s: String(((j.address || {}).road || (j.address || {}).pedestrian || j.name || "")).slice(0, 80), cc: String((j.address || {}).country_code || "").toUpperCase().slice(0, 2) };
          else { const one1 = rt => ({ km: Math.round(rt.distance / 100) / 10, mn: Math.round(rt.duration / 60), g: ((rt.geometry || {}).coordinates || []).filter((_, i, A) => i % Math.max(1, Math.ceil(A.length / 120)) === 0 || i === A.length - 1).map(c => [+c[1].toFixed(5), +c[0].toFixed(5)]) });
            const R0 = j.routes || []; out = R0[0] ? one1(R0[0]) : {}; if (R0.length > 1 && u.searchParams.get("alt") === "1") out.alt = R0.slice(1, 3).map(one1); }
          const resp = Response.json(out, { headers: { ...CORS, "cache-control": "public, max-age=86400" } }); await cache.put(ck, resp.clone()); return resp; }
      } catch (e) { }
      return Response.json(out, { headers: CORS });
    }
    if (u.pathname === "/kurs") {   // v80: kurs harian (Exchange Rate API, tanpa kunci), disimpan 12 jam
      const cache = caches.default, ck = new Request("https://cache.talkitnow/kurs");
      const hit = await cache.match(ck); if (hit) return new Response(hit.body, { headers: { ...CORS, "content-type": "application/json" } });
      try { const r = await fetch("https://open.er-api.com/v6/latest/USD"); if (r.ok) { const j = await r.json();
        if (j && j.result === "success" && j.rates) { const resp = Response.json({ r: j.rates, d: j.time_last_update_utc || "", src: "Rates By Exchange Rate API (https://www.exchangerate-api.com)" }, { headers: { ...CORS, "cache-control": "public, max-age=43200" } });
          await cache.put(ck, resp.clone()); return resp; } } } catch (e) { }
      return Response.json({}, { headers: CORS });
    }
    if (u.pathname === "/terjemah") {   // v80: terjemahan catatan pendek (Workers AI m2m100); tidak disimpan selain tembolok 7 hari
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      if (req.method !== "POST" || !env.AI) return Response.json({}, { headers: CORS });
      let b = {}; try { b = await req.json(); } catch (e) { }
      const t = String(b.t || "").slice(0, 400).trim(), L = x => String(x || "").toLowerCase().replace(/[^a-z]/g, "").slice(0, 3);
      const sl = { jv: "jv", su: "su", mad: "id" }[L(b.s)] || L(b.s), tl = L(b.g);
      if (!t || !sl || !tl || sl === tl) return Response.json({}, { headers: CORS });
      const ck = new Request("https://cache.talkitnow/tr/" + sl + "/" + tl + "/" + encodeURIComponent(t).slice(0, 1500)), cache = caches.default;
      const hit = await cache.match(ck); if (hit) return new Response(hit.body, { headers: { ...CORS, "content-type": "application/json" } });
      try { const r = await env.AI.run("@cf/meta/m2m100-1.2b", { text: t, source_lang: sl, target_lang: tl }); const o = String((r && r.translated_text) || "").slice(0, 800);
        if (o) { const resp = Response.json({ t: o }, { headers: { ...CORS, "cache-control": "public, max-age=604800" } }); await cache.put(ck, resp.clone()); return resp; } } catch (e) { }
      return Response.json({}, { headers: CORS });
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
    /* v94: halaman tautan jemput / serah untuk penyerah & penerima (tanpa memasang aplikasi) */
    if (u.pathname === "/j" || u.pathname === "/j/") return new Response(JPAGE, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-robots-tag": "noindex" } });
    // tautan undangan grup: …/gabung#g=… → halaman aplikasi yang sama
    if (["/gabung", "/gabung/", "/telpon", "/telpon/", "/profil", "/profil/", "/pasang", "/pasang/"].includes(u.pathname)) return env.ASSETS.fetch(new Request(new URL("/", u), req));
    /* v117: APK pembaruan mendukung unduhan bersambung (Range → 206). Penyaji berkas bawaan selalu menjawab 200 penuh,
       sehingga Pengelola Unduhan Android gagal ("tidak bisa melanjutkan") tiap kali sinyal putus di tengah unduhan 20 MB. */
    if (u.pathname.startsWith("/unduh/") && u.pathname.endsWith(".apk") && (req.method === "GET" || req.method === "HEAD")) return unduhApk(req, env, u);
    return env.ASSETS.fetch(req);
  },
};
async function unduhApk(req, env, u) {
  const a = await env.ASSETS.fetch(new Request(new URL(u.pathname, u), { method: "GET" }));
  if (!a.ok) return a;
  const h = new Headers({ "content-type": "application/vnd.android.package-archive", "accept-ranges": "bytes", "cache-control": "no-cache", "access-control-allow-origin": "*" });
  const etag = a.headers.get("etag") || ""; if (etag) h.set("etag", etag);
  const im = req.headers.get("if-match");
  if (im && etag && im !== "*" && im !== etag) return new Response(null, { status: 412, headers: h });
  const rg = (req.headers.get("range") || "").trim(), ifr = req.headers.get("if-range");
  const m = /^bytes=(\d*)-(\d*)$/.exec(rg);
  if (!m || (!m[1] && !m[2]) || (ifr && etag && ifr !== etag)) {
    const len = a.headers.get("content-length"); if (len) h.set("content-length", len);
    return new Response(req.method === "HEAD" ? null : a.body, { status: 200, headers: h });
  }
  const buf = await a.arrayBuffer(), n = buf.byteLength;
  let s0, e0;
  if (m[1] === "") { s0 = Math.max(0, n - +m[2]); e0 = n - 1; } else { s0 = +m[1]; e0 = m[2] === "" ? n - 1 : Math.min(+m[2], n - 1); }
  if (s0 >= n || s0 > e0) { h.set("content-range", "bytes */" + n); return new Response(null, { status: 416, headers: h }); }
  h.set("content-range", "bytes " + s0 + "-" + e0 + "/" + n); h.set("content-length", String(e0 - s0 + 1));
  return new Response(req.method === "HEAD" ? null : new Uint8Array(buf, s0, e0 - s0 + 1), { status: 206, headers: h });
}
