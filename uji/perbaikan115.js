// Uji v115: halaman pembuka pilihan (RB.start), bilah fitur utama di bawah, gaya tampilan Baru/Klasik. Dulu: v111.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const ROOMS = {}; let W98 = null; global.__failKirim = 0;
function mkRoom(){ const st = new Map(); return new W98.Room({storage:{get:async k => st.get(k), put:async (k, v) => { if (typeof k === "object") for (const [x, y] of Object.entries(k)) st.set(x, y); else st.set(k, v); }, setAlarm:async () => {}, getAlarm:async () => null, deleteAll:async () => st.clear()}, getWebSockets:() => [], waitUntil:() => {}, acceptWebSocket:() => {}}, {}); }
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/relay/kirim" || u === "/relay/ambil"){ const qs = new URL(q.url, "http://x").searchParams, room = qs.get("r"); const b = []; q.on("data", c => b.push(c)); q.on("end", async () => {
      if (u.endsWith("kirim") && global.__failKirim){ r.writeHead(503); r.end("{}"); return; }
      const R0 = ROOMS[room] = ROOMS[room] || mkRoom(); const res = await R0.fetch(new Request("https://room" + u.slice(6) + (u.endsWith("ambil") ? "?s=" + (qs.get("s") || 0) : ""), u.endsWith("kirim") ? {method:"POST", body:Buffer.concat(b).toString()} : {}));
      r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/tp/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const o = JSON.parse(Buffer.concat(b).toString() || "{}"); let out = {ok:1};
      if (u === "/dir/daftar") DIR[o.h + o.pid] = o; else if (u === "/dir/hapus") Object.keys(DIR).forEach(k => { if (DIR[k].pid === o.pid) delete DIR[k]; }); else if (u === "/dir/cari") out = {r:Object.values(DIR).filter(x => (o.h || []).includes(x.h))};
      r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify(out)); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t115.mjs", src); const W = W98 = await import("/tmp/_wk_t115.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8915, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8915", ["geolocation", "camera", "microphone"]);
    await p.setGeolocation({latitude:lat || 35.6812, longitude:lon || 139.7671, accuracy:12});
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404|Failed to load/.test(m.text())) log.push(name + " console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__relay", (room, m) => { if (m.length <= 12000){ (hist[room] = hist[room] || []).push(m); } pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((r, mm) => window.__wsIn && window.__wsIn(r, mm), room, m).catch(() => {})); });
    await p.exposeFunction("__hist", room => (hist[room] || []).join("\n"));
    /* Bluetooth/Wi-Fi tiruan: baris dikirim hanya ke HP yang "berdekatan" (daftar __near) */
    await p.exposeFunction("__meshOut", line => { const me = pages.find(x => x.p === p); if (!me) return; (me.near || []).forEach(n => { const t = pages.find(x => x.name === n); if (t) t.p.evaluate(l => window.__meshRecv && window.__meshRecv(l), line).catch(() => {}); }); });
    await p.evaluateOnNewDocument(() => {
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
      window.__upd = []; window.TINApp = {update(u){ window.__upd.push("u"); }, cancel(){ window.__upd.push("c"); }, busy(){ return false; }};
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => Object.assign({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]}, u.includes("alt=1") ? {alt:[{km:5.6, mn:15, g:[[-7.9336, 112.6516], [-7.95, 112.66], [-7.9774, 112.637]]}]} : {})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
        if (u.includes("/kurs")) return {ok:true, json: async () => ({r:{USD:1, IDR:16000, JPY:150, THB:35}})};
        if (u.includes("/terjemah")){ const j = JSON.parse(o.body); return {ok:true, json: async () => ({t:"[" + j.g + "] " + j.t})}; }
        if (u.includes("/geo/cari")) return {ok:true, json: async () => ([{n:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}])};
        if (u.includes("riwayat.json")) return window.__rw ? {ok:true, json: async () => window.__rw} : rf("/riwayat.json"); if (u.includes("/unduh/lama/daftar.json")) return {ok:true, json: async () => ({r:[{v:94, f:"TalkItNow-v94.apk", mb:11}]})}; if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3 || window.__off){ if (window.__off){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); setTimeout(() => this.onclose && this.onclose(), 50); } return; } this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ if (window.__off) return; window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8915/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  const sv = async (p, fn, ...a) => p.evaluate(fn, ...a);
  /* 1. bilah tampil di 4 halaman utama, tidak tampil di dalam obrolan/pengaturan/lapisan */
  let e = await sv(A, async () => { const sl = ms => new Promise(r => setTimeout(r, ms)), e = []; closeShow();
    const vis = () => { const d = document.getElementById("dock"); return !!d && !d.hidden && getComputedStyle(d).display !== "none"; };
    for (const v of ["home", "hub", "ride", "kantuk"]){ view = v; render(); await sl(80); if (!vis()) e.push("bilah tidak tampil di " + v); const on = document.querySelector("#dock .dk.on"); if (!on || on.dataset.k !== v) e.push("penanda aktif salah di " + v); }
    for (const v of ["lang", "chat", "group", "usul"]){ view = v; if (v === "lang") setPg = ""; try { render(); } catch(x){} await sl(60); if (vis()) e.push("bilah tampil di " + v); }
    view = "home"; render(); await sl(60); $("#ov").hidden = false; document.body.classList.add("ovon"); await sl(60); if (vis()) e.push("bilah menutupi lapisan layar"); closeShow(); document.body.classList.remove("ovon");
    if (document.querySelector('.htools .htool[data-k="chat"]') && document.querySelector('.htools .htool[data-k="chat"]').offsetParent) e.push("Obrolan dobel: di Alat beranda & bilah bawah");
    if (!document.querySelector('.htools .htool[data-k="call"]').offsetParent) e.push("Alat lain ikut hilang");
    RB.simple = 1; render(); await sl(60); if (vis()) e.push("bilah tampil di mode sederhana"); RB.simple = 0; render();
    return e; });
  ok("bilah_tampil", e.length ? "⛔ " + e.join(" | ") : "✅ tampil di Bahasa/Obrolan/Tumpangan/Kantuk saja");
  /* 2. ketuk ikon (ketukan sungguhan, bukan panggil fungsi) */
  e = [];
  for (const [k, v] of [["hub", "hub"], ["ride", "ride"], ["kantuk", "kantuk"], ["home", "home"]]){
    const b = await A.$(`#dock .dk[data-k="${k}"]`); if (!b){ e.push("ikon " + k + " tidak ada"); continue; }
    const bx = await b.boundingBox(); const top = await A.evaluate((x, y) => { const el = document.elementFromPoint(x, y); return el && el.closest("#dock") ? 1 : 0; }, bx.x + bx.width / 2, bx.y + bx.height / 2);
    if (!top) e.push("ikon " + k + " tertutup elemen lain");
    await A.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); await sl(250);
    const st = await A.evaluate(() => ({v:view, kp:!!document.getElementById("kpbox")})); if (st.v !== v) e.push("ketuk " + k + " → " + st.v); if (v === "kantuk" && !st.kp) e.push("layar sensor kantuk kosong");
  }
  e.push(...await sv(A, async () => { const e = [], sl = ms => new Promise(r => setTimeout(r, ms)); view = "home"; render(); await sl(80);
    const i = document.getElementById("cbin"), d = document.getElementById("dock"); if (i && d){ const a = i.getBoundingClientRect(), b = d.getBoundingClientRect(); if (a.bottom > b.top + 1) e.push("bilah ketik tertutup bilah fitur"); const el = document.elementFromPoint(a.left + 20, a.top + a.height / 2); if (el !== i) e.push("kotak ketik tertutup"); }
    return e; }));
  ok("ketuk_pindah_fitur", e.length ? "⛔ " + e.join(" | ") : "✅ sekali ketuk pindah fitur, tidak ada yang tertutup");
  /* 3. Pengaturan → Tampilan → Halaman pembuka; lalu buka ulang aplikasi */
  e = await sv(A, async () => { const e = [], sl = ms => new Promise(r => setTimeout(r, ms)); view = "lang"; setPg = "look"; render(); await sl(100);
    const b = document.querySelector('[data-act="startset"][data-k="hub"]'); if (!b){ e.push("pilihan halaman pembuka tidak ada di Tampilan"); return e; }
    b.click(); await sl(100); if (RB.start !== "hub") e.push("pilihan tidak tersimpan"); if (!document.querySelector('.dkopt.on[data-k="hub"]')) e.push("pilihan tidak ditandai");
    if (JSON.parse(localStorage.getItem("bt_rb")).start !== "hub") e.push("tidak tersimpan di HP"); return e; });
  await A.reload({waitUntil:"load"}); await sl(700);
  let v = await A.evaluate(() => view); if (v !== "hub") e.push("buka ulang tidak langsung ke Obrolan: " + v);
  await A.goto("http://localhost:8915/index.html?x=1", {waitUntil:"load"}); await sl(700);
  v = await A.evaluate(() => view); if (v === "hub") e.push("tautan masuk ikut dialihkan ke halaman pembuka");
  ok("halaman_pembuka", e.length ? "⛔ " + e.join(" | ") : "✅ tersimpan, buka ulang langsung ke Obrolan, tautan masuk tidak dialihkan");
  /* 4. tahan ikon ±1 detik = jadikan halaman pembuka, tanpa pindah halaman */
  await A.goto("http://localhost:8915/index.html", {waitUntil:"load"}); await sl(700);
  await A.evaluate(() => { closeShow(); view = "home"; render(); }); await sl(150);
  { const b = await A.$('#dock .dk[data-k="ride"]'), bx = await b.boundingBox(); const x = bx.x + bx.width / 2, y = bx.y + bx.height / 2;
    await A.mouse.move(x, y); await A.mouse.down(); await sl(1100); await A.mouse.up(); await sl(250); }
  e = await sv(A, () => { const e = []; if (RB.start !== "ride") e.push("tahan tidak mengubah halaman pembuka: " + RB.start); if (view !== "home") e.push("tahan malah pindah halaman: " + view); if (!document.querySelector('#dock .dk[data-k="ride"] .dkpin')) e.push("penanda 📌 tidak tampil"); return e; });
  ok("tahan_ikon", e.length ? "⛔ " + e.join(" | ") : "✅ tahan ikon menyetel halaman pembuka (📌), tidak pindah halaman");
  /* 5. gaya Klasik bisa dipilih lagi dan bertahan */
  e = await sv(A, async () => { const e = [], sl = ms => new Promise(r => setTimeout(r, ms)); if (!document.body.classList.contains("gaya2")) e.push("gaya baru tidak aktif bawaan");
    view = "lang"; setPg = "look"; render(); await sl(80); const k = document.querySelector('[data-act="lookset"][data-k="gy"][data-v="klasik"]'); if (!k){ e.push("pilihan Klasik tidak ada"); return e; } k.click(); await sl(80);
    if (document.body.classList.contains("gaya2")) e.push("Klasik tidak berlaku"); return e; });
  await A.reload({waitUntil:"load"}); await sl(600);
  if (await A.evaluate(() => document.body.classList.contains("gaya2"))) e.push("Klasik hilang setelah buka ulang");
  await A.evaluate(() => { LOOK.gy = "baru"; lookSave(); lookApply(); RB.start = "home"; saveRB(); });
  ok("gaya_tampilan", e.length ? "⛔ " + e.join(" | ") : "✅ Baru bawaan, Klasik bisa dipilih & bertahan");
  /* 6. teks lengkap dua bahasa */
  e = await sv(A, () => ["dkNav", "dkPinned", "dkSetT", "dkStartT", "dkStartD", "dkHoldTip", "gyT", "gyNew", "gyOld"].filter(k => !UI.id[k] || !UI.en[k]));
  ok("teks", e.length ? "⛔ kurang: " + e.join(",") : "✅ id & en lengkap");
  const errs = log.filter(x => /ERROR/.test(x)); ok("galat_halaman", errs.length ? "⛔ " + errs.slice(0, 3).join(" | ") : "✅ tidak ada");
  let bad = 0; for (const [k, v] of Object.entries(R)){ console.log(k.padEnd(22), v); if (/⛔/.test(v)) bad++; }
  console.log(bad ? "GAGAL " + bad : "SEMUA LULUS");
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
