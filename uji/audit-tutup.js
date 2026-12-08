// Audit tata letak: tombol tertutup, keluar layar, terlalu kecil — di semua halaman utama & tahap perjalanan.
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
    fs.writeFileSync("/tmp/_wk_tat.mjs", src); const W = W98 = await import("/tmp/_wk_tat.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8879, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8879", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8879/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  await A.evaluate(async () => { RB.me.name = "Andi"; RB.mesh = false; saveRB(); await dmKeys(); await ambilPos(); window.__toastKeep = 1; });
  const audit = async (label) => A.evaluate(async label => {
    const out = [], vw = innerWidth, vh = innerHeight;
    if (document.documentElement.scrollWidth > vw + 2) out.push({k:"lebar", t:"halaman lebih lebar dari layar: " + document.documentElement.scrollWidth});
    const ov = [...document.querySelectorAll('#ov:not([hidden]), [role=dialog], [role=alertdialog]')].filter(d => d.getBoundingClientRect().height > 50).pop(); const root = ov || document; const els = [...root.querySelectorAll('button, a[href], input:not([type=hidden]), select, textarea, [data-act]')].filter(e => !(e.tagName === 'INPUT' && ['checkbox', 'radio'].includes(e.type) && e.closest('label'))).filter(e => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && !e.closest("details:not([open]) > :not(summary)") && !e.disabled; });
    for (const e of els){ e.scrollIntoView({block:"center"}); await new Promise(r => setTimeout(r, 5)); const r = e.getBoundingClientRect();
      if (r.right > vw + 1 || r.left < -1) out.push({k:"keluar", t:(e.outerHTML || "").slice(0, 120)});
      const x = Math.min(vw - 2, Math.max(1, r.left + r.width / 2)), y = Math.min(vh - 2, Math.max(1, r.top + r.height / 2)), at = document.elementFromPoint(x, y);
      if (at && at !== e && !e.contains(at) && !(e.tagName === "INPUT" && e.closest("label") && e.closest("label").contains(at)) && !(at.tagName === "LABEL" && at.control === e)) out.push({k:"tertutup", t:(e.outerHTML || "").slice(0, 110), oleh:(at.outerHTML || "").slice(0, 110)});
      if ((e.tagName === "BUTTON" || e.matches("[data-act]")) && (r.height < 30 || r.width < 30) && !e.closest(".lcmk,.rpmap,.svmap")) out.push({k:"kecil", t:(e.outerHTML || "").slice(0, 100) + ` ${r.width | 0}x${r.height | 0}`}); }
    return out.map(o => Object.assign({hal:label}, o)); }, label);
  const ALL = [], go = async (label, fn, arg) => { try { await A.evaluate(fn, arg); await sl(500); ALL.push(...await audit(label)); } catch(e){ ALL.push({hal:label, k:"galat", t:e.message.slice(0, 200)}); } };
  await go("beranda", () => { closeShow && closeShow(); view = "home"; render(); });
  for (const t of ["chats", "nb", "grp", "ct"]) await go("obrolan-" + t, t => { view = "hub"; HUBTAB = t; render(); });
  await go("tumpangan-kosong", () => { view = "ride"; render(); });
  await go("form-butuh", () => { ovPlain(rdFormHTML("need")); });
  await go("form-tawarkan", () => { closeShow(); ovPlain(rdFormHTML("give")); });
  await go("kantuk", () => { closeShow(); view = "kantuk"; render(); });
  await go("foto-jalan", () => { view = "jalan"; render(); });
  /* data perjalanan contoh untuk setiap tahap — sebagai penumpang & pengemudi */
  await A.evaluate(() => { RIDES.o1 = {id:"o1", k:"need", p:"P1", n:"Budi", st:"open", sv:"orang", pr:"25.000", fr:{la:-7.934, lo:112.652, t:"Jl. Mawar"}, to:{t:"Stasiun Kota"}, ts:Date.now(), ppl:1};
    RIDES.o2 = {id:"o2", k:"give", p:"P2", n:"Cici", st:"open", sv:"orang", pr:"20.000", fr:{la:-7.935, lo:112.653, t:"Jl. Melati"}, to:{t:"Terminal"}, ts:Date.now(), ppl:2}; });
  await go("tumpangan-daftar", () => { RB.drvOn = 1; view = "ride"; render(); });
  for (const [ph, drv] of [["", 1], ["tinjau", 1], ["jemput", 1], ["tiba", 1], ["jalan", 1], ["selesai", 1], ["tinjau", 0], ["jemput", 0], ["tiba", 0], ["jalan", 0], ["selesai", 0]])
  { await go(`perjalanan-${drv ? "pengemudi" : "penumpang"}-${ph || "nego"}`, ([ph, drv]) => { Object.keys(NEG).forEach(k => delete NEG[k]);
      const rid = drv ? "o1" : "m1"; if (!drv) RIDES.m1 = {id:"m1", k:"need", p:RB.me.id, n:"Andi", st:"done", sv:"orang", pr:"25.000", fr:{la:-7.934, lo:112.652, t:"Jl. Mawar"}, to:{la:-7.97, lo:112.63, t:"Stasiun Kota"}, ts:Date.now()};
      NEG[negKey(rid, drv ? "P1" : "P3")] = {rid, other:drv ? "P1" : "P3", n:drv ? "Budi" : "Dodi", st:ph ? "deal" : "open", ph, phTs:Date.now(), pr:"25.000", hist:[{by:"them", pr:"25.000", ts:Date.now()}], log:[], ts:Date.now(), veh:{t:"mobil", mk:"Avanza", cl:"Hitam", pl:"N 1234 AB"}};
      KT.run = 1; view = "ride"; render(); window.scrollTo(0, 0); }, [ph, drv]);
    await A.evaluate(() => window.scrollTo(0, 0)); await A.screenshot({path:`/tmp/aud-${drv ? "drv" : "pax"}-${ph || "nego"}.png`}); }
  await go("pengaturan", () => { closeShow && closeShow(); const b = document.createElement("button"); b.dataset.act = "setgo"; b.dataset.k = "net"; document.body.appendChild(b); b.click(); b.remove(); });
  const by = {}; ALL.forEach(o => { (by[o.k] = by[o.k] || []).push(o); });
  console.log(JSON.stringify(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.length]))));
  fs.writeFileSync("/tmp/audit-tutup.json", JSON.stringify(ALL, null, 1));
  console.log(log.slice(0, 10).join("\n"));
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(2); });
