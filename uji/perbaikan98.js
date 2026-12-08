// Uji v98: order tumpangan sampai (kirim HTTP + tanda terima, kotak keluar, ambil kotak masuk) & berbunyi.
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
    fs.writeFileSync("/tmp/_wk_t98.mjs", src); const W = W98 = await import("/tmp/_wk_t98.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8898, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8898", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8898/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516), B = await phone("B", -7.9340, 112.6520);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"]]) await P.evaluate(async n => { RB.me.name = n; RB.mesh = false; saveRB(); await dmKeys(); auxTick(); await ambilPos();
    window.__rn = []; window.__ch = 0; MESH.notifyRide = (t, x) => window.__rn.push(x); rideChime = () => { window.__ch++; }; }, n);
  /* 1. pengemudi "Sedang menerima order" otomatis mendengar petak & diberi tahu — juga saat halaman Tumpangan terbuka */
  await B.evaluate(() => { RB.drvOn = 1; saveRB(); view = "ride"; render(); });
  ok("1_rdLiveTermasukPengemudi", await B.evaluate(() => rdLive() && rideBg()));
  await B.evaluate(async () => { NBSCAN = Date.now(); await cellSub(); });
  await A.evaluate(async () => { NBSCAN = Date.now(); await cellSub(); view = "ride"; render(); }); await sl(500);
  ok("1_statusSambungan", await A.evaluate(() => !!$("#rdnet") && !!$('#rdnet [data-act="rdpull"]')));
  await A.click('[data-act="rdform"][data-k="need"]'); await sl(200);
  await A.type("#rdto", "Stasiun Malang Kota Baru"); await A.type("#rdpr", "30000");
  await A.click('form[data-rdform] button[type="submit"]'); await sl(2500);
  ok("1_orderBaruBerbunyi_diHalamanTumpangan", await B.evaluate(() => window.__rn.some(x => /Andi/.test(x) && /Stasiun Malang/.test(x)) && window.__ch >= 1));
  /* 2. tawaran dikirim lewat HTTP dengan tanda terima */
  await B.evaluate(() => render()); await sl(200);
  await B.click('#rdlist [data-act="rdoffer"]'); await sl(200);
  await B.evaluate(() => { $("#rdopr").value = "Rp 35.000"; }); await B.click('form[data-rdoffer] button[type="submit"]'); await sl(1500);
  const aRoom = await A.evaluate(() => roomOf("user|" + RB.me.id));
  ok("2_sampaiDiServer", !!ROOMS[aRoom] && await B.evaluate(() => OBX.length === 0));
  ok("2_belumMasukSebelumDiambil", await A.evaluate(() => !Object.values(NEG).some(g => g.st === "open")));
  /* 3. penumpang menekan 🔄 Periksa sekarang → tawaran masuk + berbunyi */
  await A.evaluate(() => { window.__rn = []; window.__ch = 0; }); await tap(A, '#rdnet [data-act="rdpull"]'); await sl(1500);
  ok("3_tawaranMasuk", await A.evaluate(() => Object.values(NEG).some(g => g.st === "open" && g.n === "Budi")));
  ok("3_tawaranBerbunyi", await A.evaluate(() => window.__rn.some(x => /Budi/.test(x)) && window.__ch >= 1));
  ok("3_nomorUrutDisimpan", await A.evaluate(() => RB.ibS >= 1 && /Tersambung/.test($("#rdnet").textContent)));
  /* 4. penumpang menerima → pengemudi mendapat kabar "order diterima" berbunyi (lewat pengambilan rutin) */
  await A.evaluate(() => render()); await sl(200); await tap(A, '#rdbox [data-act="rdacc"]'); await sl(1500);
  await B.evaluate(async () => { window.__rn = []; window.__ch = 0; IBP.t = 0; await inboxPull("uji"); }); await sl(1200);
  ok("4_pengemudiTahuDiterima", await B.evaluate(() => Object.values(NEG).some(g => g.st === "deal") && window.__rn.length >= 1 && window.__ch >= 1));
  /* 5. server gagal → kotak keluar → dicoba ulang sampai terkirim */
  global.__failKirim = 1;
  const r5 = await B.evaluate(async aid => { const r = await inboxSend(aid, "pm|uji98|abc"); return {r, n:OBX.length}; }, await A.evaluate(() => RB.me.id));
  ok("5_gagalMasukKotakKeluar", r5.n === 1);
  ok("5_statusMenunggu", await B.evaluate(() => { view = "ride"; render(); return /1 pesan menunggu terkirim/.test($("#rdnet").textContent); }));
  global.__failKirim = 0; await B.evaluate(async () => { await obxTick(); });
  ok("5_terkirimUlang", await B.evaluate(() => OBX.length === 0) && (await (await fetch("http://localhost:8898/relay/ambil?r=" + aRoom + "&s=0")).json()).L.includes("pm|uji98|abc"));
  /* 6. layanan latar Android berjalan untuk pengemudi tanpa kontak/grup + petak sekitar untuk order baru */
  ok("6_layananLatar", await B.evaluate(async () => { window.TINTools = {standby(s){ window.__sb = s; }}; standbyLast = ""; await standbyCfg(); const c = JSON.parse(window.__sb || "{}");
    return c.on === true && !!c.inbox && Array.isArray(c.cells) && c.cells.length > 0 && Array.isArray(c.ll) && /butuh tumpangan/.test(c.lbl.rdNear) && Object.keys(RB.ct || {}).length === 0 && bgWant(); }));
  ok("6_tanpaTumpangan_tidakMenyala", await A.evaluate(async () => { window.TINTools = {standby(s){ window.__sb = s; }}; Object.keys(NEG).forEach(k => delete NEG[k]); RIDES.__x = 1; delete RIDES.__x; RB.ct = {}; RB.drvOn = 0; RB.rdAlert = false;
    const m = rdMine(); if (m) m.st = "x"; standbyLast = ""; await standbyCfg(); const c = JSON.parse(window.__sb || "{}"); return !c.on; }));
  ok("9_riwayat", await A.evaluate(async () => { const j = await (await fetch("/riwayat.json")).json(); return j.r[0].v === +APP_VER && j.r.find(x => x.v === 98).k === 1; }));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
