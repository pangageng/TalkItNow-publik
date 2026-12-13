// Uji v111: suara bahasa tidak terpasang → peringatan menetap dengan tombol ke Paket bahasa & suara; kelas Belajar mengganti soal dengar menjadi baca. Dulu: v109 kelas belajar.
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
    fs.writeFileSync("/tmp/_wk_t111.mjs", src); const W = W98 = await import("/tmp/_wk_t108.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8911, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8911", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8911/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  const r = await A.evaluate(async () => { const sl = ms => new Promise(r => setTimeout(r, ms)), e = [];
    window.__vs = [{lang:"en-US", name:"x"}, {lang:"id-ID", name:"y"}];
    speechSynthesis.getVoices = () => window.__vs;
    setSp(countryOfLang("ko"), "ko"); RB.blj = {}; RB.srs = {}; closeShow(); view = "home"; render(); await sl(100);
    if (vcHas("ko") !== false || vcHas("en") !== true) e.push("pemeriksa suara keliru");
    /* 🔊 di layar kalimat */
    view = "sos"; render(); await sl(100); say(PH.sos[0].ja, document.querySelector("#app .card, #app [data-act]"), "ko"); await sl(200);
    const n1 = document.querySelectorAll("#app .vcmiss").length; if (n1 !== 1) e.push("peringatan di layar kalimat: " + n1);
    say(PH.sos[0].ja, null, "ko"); await sl(100); if (document.querySelectorAll("#app .vcmiss").length !== 1) e.push("peringatan ganda");
    document.querySelector("#app .vcmiss [data-act=vcfix]").click(); await sl(150);
    if (!(view === "lang" && setPg === "pack")) e.push("tombol tidak membuka Paket bahasa & suara: " + view + "/" + setPg);
    /* kelas belajar */
    view = "home"; render(); await sl(50); bljOpen(); await sl(50);
    if (!document.querySelector("#ov .vcmiss")) e.push("menu Belajar tanpa peringatan suara");
    bljStart("u5", "ujian"); if (BLS.q.some(q => q.t === "dengar" || q.t === "angka")) e.push("masih ada soal dengar tanpa suara");
    bljStart("", "fin"); if (BLS.q.some(q => q.t === "dengar")) e.push("kelulusan masih soal dengar"); 
    const i = BLS.q.findIndex(q => q.t === "baca" && q.ctx); if (i < 0) e.push("soal baca berkonteks tidak ada"); else { BLS.i = i; bljDraw(); if (!/Jawabannya tertulis di bawah/.test(document.querySelector("#ov").textContent)) e.push("teks soal baca berkonteks"); }
    closeShow();
    /* suara terpasang → normal */
    window.__vs.push({lang:"ko-KR", name:"z"}); bljOpen(); await sl(50);
    if (document.querySelector("#ov .vcmiss")) e.push("peringatan tetap muncul padahal suara ada");
    let dg = false; for (let k = 0; k < 5 && !dg; k++){ bljStart("u4", "latih"); dg = BLS.q.some(q => q.t === "dengar"); } if (!dg) e.push("soal dengar hilang padahal suara ada");
    closeShow(); return e; });
  ok("suara_tidak_terpasang", r.length ? "⛔ " + r.join(" | ") : "✅ peringatan menetap + tombol pasang, kelas menyesuaikan");
  /* formulir menawarkan tumpangan: jumlah kursi tidak ditimpa; fasilitas tidak hilang walau profil kendaraan belum diisi, dan tampil di kartu */
  const gv = await A.evaluate(async () => { const sl = ms => new Promise(r => setTimeout(r, ms)), e = []; await ambilPos(); RB.me.veh = {}; saveRB();
    view = "ride"; render(); await sl(80); document.querySelector('[data-act="rdform"][data-k="give"]').click(); await sl(80);
    const f = document.querySelector("form[data-rdform]"); const p = f.querySelector("#rdppl"); p.value = "4"; p.dispatchEvent(new Event("change", {bubbles:true}));
    if (p.value !== "4") e.push("kursi ditimpa jadi " + p.value);
    const vt = f.querySelector("#rdvt"); vt.value = "mobil"; vt.dispatchEvent(new Event("change", {bubbles:true}));
    const ac = f.querySelector('input[value="ac"]'); if (!ac) e.push("centang AC tidak ada"); else { ac.checked = true; ac.dispatchEvent(new Event("change", {bubbles:true})); }
    f.querySelector("#rdto").value = "Uji"; f.requestSubmit(); await sl(900);
    const m = rdMine(); if (!m) { e.push("iklan tidak terpasang"); return e; }
    if (m.ppl !== 4) e.push("kursi terkirim " + m.ppl);
    if ((RB.me.veh || {}).t !== "mobil") e.push("jenis kendaraan tidak masuk profil");
    if (!((m.pf || {}).veh || {}).fac || !m.pf.veh.fac.includes("ac")) e.push("fasilitas tidak ikut iklan");
    if (!/❄️/.test(rdCard(Object.assign({}, m, {p:"orang-lain"})))) e.push("fasilitas tidak tampil di kartu");
    return e; });
  ok("menawarkan_kursi_fasilitas", gv.length ? "⛔ " + gv.join(" | ") : "✅ kursi, jenis kendaraan, dan fasilitas sampai & tampil");
  const errs = log.filter(x => /ERROR/.test(x)); ok("galat_halaman", errs.length ? "⛔ " + errs.slice(0, 3).join(" | ") : "✅ tidak ada");
  let bad = 0; for (const [k, v] of Object.entries(R)){ console.log(k.padEnd(22), v); if (/⛔/.test(v)) bad++; }
  console.log(bad ? "GAGAL " + bad : "SEMUA LULUS");
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
