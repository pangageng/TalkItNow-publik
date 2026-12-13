// Audit pintu masuk (v111): di beranda, menu ⋮, pengaturan, menu samping — cari ikon yang dipakai dua tujuan berbeda, nama sama untuk tujuan berbeda, dan dua pintu ke tujuan yang sama di satu layar.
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
    fs.writeFileSync("/tmp/_wk_aud.mjs", src); const W = W98 = await import("/tmp/_wk_t108.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8912, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8912", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8912/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const A = await phone("A", -7.9336, 112.6516);
  const scr = await A.evaluate(async () => { const sl = ms => new Promise(r => setTimeout(r, ms)), out = {};
    const grab = (root, name) => { const L = []; root.querySelectorAll("button[data-act], a[data-act], [role=button][data-act]").forEach(b => {
        const r = b.getBoundingClientRect(); if (!r.width || !r.height) return; const t = b.textContent.replace(/\s+/g, " ").trim(); if (!t) return;
        const ic = (t.match(/^\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}]*/u) || [""])[0];
        const tgt = b.dataset.act + ":" + (b.dataset.k || b.dataset.c || b.dataset.v || b.dataset.p || "");
        L.push({ic, t:t.replace(/^\p{Extended_Pictographic}[\u{FE0F}\u{200D}\p{Extended_Pictographic}]*\s*/u, "").slice(0, 50), tgt}); }); out[name] = L; };
    setSp("JP", "ja"); closeShow(); view = "home"; render(); await sl(200);
    const more = document.querySelector('#app [data-act="morecat"], #app .more, #app details'); if (more && more.tagName === "DETAILS") more.open = true; else if (more) more.click(); await sl(100);
    grab(document.getElementById("app"), "beranda");
    const mb = document.getElementById("moreBtn"); if (mb){ mb.click(); await sl(200); const dm = document.getElementById("dmenu"); if (dm) grab(dm, "menu⋮"); try { dropClose(); } catch(e){} }
    view = "lang"; setPg = ""; render(); await sl(100); grab(document.getElementById("app"), "pengaturan");
    const sd = document.getElementById("side"); if (sd) grab(sd, "samping");
    return out; });
  /* temuan */
  const F = [];
  for (const [n, L] of Object.entries(scr)){
    const byT = {}; L.forEach(x => (byT[x.tgt] = byT[x.tgt] || []).push(x));
    for (const [t, xs] of Object.entries(byT)) if (xs.length > 1 && !/^(close|back|bjopen|panic):/.test(t)) F.push(`[${n}] dua pintu ke tujuan sama (${t}): ` + xs.map(x => x.ic + x.t).join(" | "));
  }
  const all = Object.entries(scr).flatMap(([n, L]) => L.map(x => Object.assign({n}, x)));
  const byIc = {}; all.filter(x => x.ic).forEach(x => (byIc[x.ic] = byIc[x.ic] || new Map()).set(x.tgt.split(":")[0] === "cat" || x.tgt.split(":")[0] === "go" ? x.tgt : x.tgt, x));
  /* ikon fitur boleh sama dengan halaman pengaturannya sendiri (mis. 💬 Obrolan ↔ pengaturan Obrolan) */
  for (const [ic, m] of Object.entries(byIc)) if ([...m.values()].filter(x => !x.tgt.startsWith("setpg:")).length > 1) F.push(`ikon ${ic} dipakai ${m.size} tujuan: ` + [...m.values()].map(x => `[${x.n}] ${x.t} (${x.tgt})`).join(" | "));
  const byName = {}; all.forEach(x => { const k = x.t.toLowerCase(); (byName[k] = byName[k] || new Map()).set(x.tgt, x); });
  for (const [k, m] of Object.entries(byName)) if (m.size > 1 && k.length > 2) F.push(`nama «${k}» untuk ${m.size} tujuan: ` + [...m.values()].map(x => `[${x.n}] ${x.tgt}`).join(" | "));
  console.log(Object.entries(scr).map(([n, L]) => n + ": " + L.length + " tombol").join(", "));
  F.forEach(x => console.log("• " + x));
  const errs = log.filter(x => /ERROR/.test(x)); if (errs.length) console.log("GALAT", errs.slice(0, 3));
  console.log(F.length ? "TEMUAN " + F.length : "BERSIH");
  await br.close(); srv.close(); process.exit(F.length ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
