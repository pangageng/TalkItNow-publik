// Uji v116: alat pendukung (Nomor darurat, Siaga bencana/jalan tol, Cari layanan, Foto jalan) menyatu ke fitur: ⋮ → 🧰 Alat, jalan pintas per fitur, bilah ↩ Kembali.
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
    fs.writeFileSync("/tmp/_wk_t116.mjs", src); const W = W98 = await import("/tmp/_wk_t116.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8917, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8917", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8917/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; };
  const A = await phone("A", 35.681, 139.767);
  const jari = async sel => { const h = await A.$(sel); if (!h) return "tidak ada " + sel; await h.evaluate(e => e.scrollIntoView({block:"center"})); await sl(150);
    const bx = await h.boundingBox(); const kena = await A.evaluate((x, y, s) => { const e = document.elementFromPoint(x, y); return !!e && !!e.closest(s); }, bx.x + bx.width / 2, bx.y + bx.height / 2, sel);
    if (!kena) return "tertutup " + sel; await A.touchscreen.tap(bx.x + bx.width / 2, bx.y + bx.height / 2); await sl(350); return ""; };
  const st = () => A.evaluate(() => ({v:view, hub:HUBTAB, ret:!!document.querySelector(".tlret"), rl:(document.querySelector(".tlret") || {}).textContent || "", tabs:document.querySelectorAll(".tgtabs").length, tol:SFTOLL}));
  /* 1. beranda Bahasa bersih; ⋮ → 🧰 Alat paling atas; lembar lengkap & bisa ditutup */
  let e = [];
  e.push(...await A.evaluate(() => { closeShow(); view = "home"; render(); const e = []; if (document.querySelector("#app .htools")) e.push("bagian Alat masih di beranda Bahasa");
    if ([...document.querySelectorAll("#app h3.hsec")].some(h => h.textContent.trim() === T("hsTool"))) e.push("judul Alat masih ada"); return e; }));
  { const m = await jari("#moreBtn"); if (m) e.push(m); }
  e.push(...await A.evaluate(() => { const f = document.querySelector("#dmenu .dmi"); return f && f.dataset.act === "tlopen" ? [] : ["🧰 Alat bukan butir pertama menu ⋮"]; }));
  { const m = await jari('[data-act="tlopen"]'); if (m) e.push(m); }
  e.push(...await A.evaluate(() => { const e = [], s = $("#tlsh"); if (!s){ e.push("lembar Alat tidak terbuka"); return e; }
    const ks = [...s.querySelectorAll('[data-act="tlgo"]')].map(b => b.dataset.k).join(","); if (ks !== "call,safe,tol,svc,jalan") e.push("isi lembar: " + ks);
    if (window.tinBack() !== 1 || $("#tlsh")) e.push("tombol kembali HP tidak menutup lembar"); return e; }));
  ok("pintu_umum", e.length ? "⛔ " + e.join(" | ") : "✅ beranda bersih, ⋮ → 🧰 Alat, lembar 5 alat, tombol kembali HP menutup");
  /* 2. Obrolan › Sekitar → 🛍️ Cari layanan → tab Foto jalan → ↩ kembali tepat ke Sekitar */
  e = [];
  await A.evaluate(() => { HUBTAB = "nb"; view = "hub"; render(); }); await sl(200);
  { const m = await jari('.tlstrip [data-k="svc"]'); if (m) e.push(m); }
  let s = await st(); if (s.v !== "svc") e.push("buka layanan → " + s.v); if (!s.ret || !/Obrolan|Chats/.test(s.rl)) e.push("bilah kembali: " + s.rl); if (s.tabs !== 1) e.push("tab " + s.tabs);
  { const m = await jari('.tgtab[data-k="jalan"]'); if (m) e.push(m); }
  s = await st(); if (s.v !== "jalan" || !s.ret) e.push("pindah tab menghilangkan bilah kembali");
  { const m = await jari(".tlret"); if (m) e.push(m); }
  s = await st(); if (s.v !== "hub" || s.hub !== "nb") e.push("kembali ke " + s.v + "/" + s.hub);
  ok("obrolan_sekitar", e.length ? "⛔ " + e.join(" | ") : "✅ Sekitar → Cari layanan → Foto jalan → ↩ kembali ke Sekitar");
  /* 3. Kantuk → 🛣️ Siaga jalan tol (bagian tol terbuka) → tombol Kembali atas pulih ke Kantuk; judul tidak ganda */
  e = [];
  e.push(...await A.evaluate(() => { view = "kantuk"; render(); const e = []; if ($("#kpbox") && $("#kpbox").querySelector(":scope > h3")) e.push("judul Sensor kantuk ganda");
    const ks = [...document.querySelectorAll("#kpbox .tlstrip [data-act=tlgo]")].map(b => b.dataset.k).join(","); if (ks !== "tol,call") e.push("jalan pintas kantuk: " + ks); return e; }));
  { const m = await jari('#kpbox .tlstrip [data-k="tol"]'); if (m) e.push(m); }
  s = await st(); if (s.v !== "safe" || !s.tol) e.push("siaga tol: " + s.v + " tol=" + s.tol); if (!/kantuk|Drowsiness/i.test(s.rl)) e.push("bilah kembali: " + s.rl);
  { const m = await jari("#backBtn"); if (m) e.push(m); }
  s = await st(); if (s.v !== "kantuk") e.push("tombol Kembali atas → " + s.v);
  ok("kantuk_tol", e.length ? "⛔ " + e.join(" | ") : "✅ Kantuk → Siaga jalan tol → Kembali ke Kantuk");
  /* 4. Tumpangan → 📷 Foto jalan → tombol kembali HP → Tumpangan; lalu pindah lewat bilah bawah melupakan tempat kembali */
  e = [];
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200);
  { const m = await jari('.tlstrip [data-k="jalan"]'); if (m) e.push(m); }
  s = await st(); if (s.v !== "jalan" || !/Tumpangan|Rides/.test(s.rl)) e.push("foto jalan: " + s.v + " / " + s.rl);
  await A.evaluate(() => window.tinBack()); await sl(250);
  s = await st(); if (s.v !== "ride") e.push("tombol kembali HP → " + s.v);
  await A.evaluate(() => { tlGo("call"); }); await sl(150);
  await A.evaluate(() => { view = "home"; render(); }); await sl(150);   /* pindah lewat jalur lain (mis. pencarian/tautan) */
  e.push(...await A.evaluate(() => { const e = []; if (TLRET) e.push("tempat kembali tidak dilupakan"); view = "call"; render(); if (document.querySelector(".tlret")) e.push("bilah kembali muncul tanpa asal"); return e; }));
  e.push(...await A.evaluate(() => { const e = []; const keep = DMTO; DMTO = "px"; const v0 = view; view = "chat"; const h = tlHere(); view = v0; DMTO = keep; if (!/percakapan|chat/i.test(h.lbl)) e.push("label dari percakapan: " + h.lbl); return e; }));
  ok("tumpangan_foto", e.length ? "⛔ " + e.join(" | ") : "✅ Tumpangan → Foto jalan → kembali HP → Tumpangan; jalur lain melupakan tempat kembali");
  /* 5. bahasa Inggris, bantuan, teks */
  e = await A.evaluate(() => { const e = []; const keep = lang; lang = "en"; tlOpen(); if (!/Emergency numbers/.test($("#tlsh").textContent)) e.push("lembar tidak berbahasa Inggris"); tlClose(); lang = keep;
    const kb = SUPKB.map(x => x.a).join(" "); if (/Jelajah sekitar|Darurat & siaga|Beranda → 🛍️|Beranda → 📞|Alat → 🚗/.test(kb)) e.push("bantuan menunjuk pintu lama");
    if (!/⋮ → 🧰 Alat → 📷 Foto jalan/.test(kb) || !/⋮ → 🧰 Alat → 📞 Nomor darurat/.test(kb) || !/⋮ → 🧰 Alat → 🛍️ Cari layanan/.test(kb)) e.push("bantuan belum menunjuk 🧰 Alat");
    ["alT", "alD", "alSafe", "alNear", "alBackChat", "alBackHub", "alBackRide", "alBackKt", "alBackHome", "alBackPrev"].forEach(k => { if (!UI.id[k] || !UI.en[k]) e.push("teks " + k); }); return e; });
  ok("bahasa_bantuan", e.length ? "⛔ " + e.join(" | ") : "✅");
  const errs = log.filter(x => /ERROR/.test(x)); ok("galat_halaman", errs.length ? "⛔ " + errs.slice(0, 3).join(" | ") : "✅ tidak ada");
  let bad = 0; for (const [k, v] of Object.entries(R)){ console.log(k.padEnd(22), v); if (/⛔/.test(v)) bad++; }
  console.log(bad ? "GAGAL " + bad : "SEMUA LULUS");
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
