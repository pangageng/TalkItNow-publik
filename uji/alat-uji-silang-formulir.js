// Uji v105: alur pengemudi seperti di jalan — order berbunyi, ambil, tujuan & navigasi jelas, kabar menjelang & saat tiba.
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
    fs.writeFileSync("/tmp/_wk_sil.mjs", src); const W = W98 = await import("/tmp/_wk_sil.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8916, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8916", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8916/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516), B = await phone("B", -7.9350, 112.6530);
  for (const P of [A, B]) await P.evaluate(async () => { RB.mesh = false; saveRB(); await ambilPos(); });
  await B.evaluate(() => { RB.me.veh = {t:"mobil"}; saveRB(); view = "ride"; render(); });
  const KIND = process.env.KIND || "need";
  const ctrls = await A.evaluate(k => { view = "ride"; render(); document.querySelector(`[data-act="rdform"][data-k="${k}"]`).click();
    const f = document.querySelector("form[data-rdform]"); const L = [...f.querySelectorAll("input,select,textarea")].filter(e => e.type !== "hidden");
    const lab = e => { const l = e.id && document.querySelector(`label[for="${e.id}"]`); return ((l ? l.textContent : (e.closest("label") || {}).textContent) || e.placeholder || "").replace(/\s+/g, " ").trim().slice(0, 60); };
    const r = L.map((e, i) => ({i, id:e.id, t:e.type, lab:lab(e), vis:!!e.offsetParent})); try { closeOv(); } catch(x){} return r; }, KIND);
  const SNAP = await A.evaluate(() => JSON.stringify(RB));
  const post = async (ci) => {
    await A.evaluate(sn => { const o = JSON.parse(sn); Object.keys(RB).forEach(k => { if (!(k in o)) delete RB[k]; }); Object.assign(RB, o); saveRB(); }, SNAP);
    await A.evaluate(() => { const m = rdMine(); if (m){ m.st = "done"; RIDES[m.id].st = "done"; rdSave(); } view = "ride"; render(); });
    const ok = await A.evaluate((k, ci) => { document.querySelector(`[data-act="rdform"][data-k="${k}"]`).click();
      const f = document.querySelector("form[data-rdform]"); const L = [...f.querySelectorAll("input,select,textarea")].filter(e => e.type !== "hidden");
      f.querySelector("#rdto").value = "Stasiun Uji Silang"; let ch = "";
      if (Array.isArray(ci)){ for (const [sel, v] of ci){ const e = f.querySelector(sel); if (!e){ ch += " TAK-ADA:" + sel; continue; }
          if (e.type === "checkbox" || e.type === "radio"){ e.checked = v; e.dispatchEvent(new Event("change", {bubbles:true})); e.dispatchEvent(new Event("click", {bubbles:true})); } else { e.value = v; e.dispatchEvent(new Event("input", {bubbles:true})); e.dispatchEvent(new Event("change", {bubbles:true})); } ch += " " + sel + "=" + v; } }
      else if (ci != null){ const e = L[ci]; if (!e) return "tak ada";
        if (e.type === "checkbox"){ e.checked = !e.checked; ch = String(e.checked); }
        else if (e.type === "radio"){ e.checked = true; ch = e.value; }
        else if (e.tagName === "SELECT"){ const o = [...e.options].map(x => x.value), j = o.indexOf(e.value); e.value = o[j === o.length - 1 ? 0 : o.length - 1]; ch = e.value; }
        else if (e.type === "time"){ e.value = "21:30"; ch = e.value; } else if (e.id !== "rdto"){ e.value = e.id === "rdpr" || /IDR/.test(e.id) || /tm.*m$/.test(e.id) || e.id === "rdkb" ? "12345" : "UJI-SILANG"; ch = e.value; }
        e.dispatchEvent(new Event("input", {bubbles:true})); e.dispatchEvent(new Event("change", {bubbles:true})); }
      window.__toasts = []; const ot = window.toast; if (!window.__tw){ window.__tw = 1; window.toast = function(m){ (window.__toasts = window.__toasts || []).push(String(m)); return ot.apply(this, arguments); }; }
      f.requestSubmit(); return "ok:" + ch; }, KIND, ci);
    await sl(1600);
    return B.evaluate(() => { const r = Object.values(RIDES).filter(x => x.p !== RB.me.id && x.st === "open").sort((a, b) => b.ts - a.ts)[0]; if (!r) return null;
      const strip = h => { const d = document.createElement("div"); d.innerHTML = h; return d.textContent.replace(/\s+/g, " ").replace(/\d+ (detik|menit) lalu|\d\d[.:]\d\d/g, ""); };
      const j = Object.assign({}, r); ["id", "ts", "seen", "exp", "sig", "pk", "lg", "via", "_t"].forEach(k => delete j[k]);
      let tm = ""; try { tm = strip(tmFull(r, null)); } catch(e){ tm = "ERR " + e.message; }
      return {id:r.id, data:JSON.stringify(j), card:strip(rdCard(r)), tm}; }).then(x => Object.assign(x || {}, {set:ok}));
  };
  const base = await post(null), base2 = await post(null);
  console.log("DASAR STABIL?", base.data === base2.data, base.card === base2.card, base.tm === base2.tm);
  if (base.data !== base2.data) console.log("D1", base.data, "\nD2", base2.data); if (base.card !== base2.card) console.log("C1", base.card, "\nC2", base2.card); if (base.tm !== base2.tm) console.log("T1", base.tm.slice(0, 600), "\nT2", base2.tm.slice(0, 600));
  if (process.env.STOP){ await br.close(); srv.close(); process.exit(0); }
  if (process.env.COMBO){ const C = JSON.parse(require("fs").readFileSync(process.env.COMBO, "utf8")); const b0 = await post(null);
    for (const [nama, list] of C){ const x = await post(list);
      const d = (a, b) => { const A = JSON.parse(a || "{}"), Bv = JSON.parse(b || "{}"); return Object.keys(Object.assign({}, A, Bv)).filter(k => JSON.stringify(A[k]) !== JSON.stringify(Bv[k])).map(k => k + "=" + JSON.stringify(Bv[k]).slice(0, 70)).join(" ; "); };
      const ts = await A.evaluate(() => (window.__toasts || []).join(" / ")); const same = x.id === (global.__lastId || b0.id); global.__lastId = x.id;
      console.log(`■ ${nama}${same ? "  ⚠️ ORDER TIDAK TERPASANG — pesan: " + ts : ""}\n   diisi:${x.set}\n   data berubah: ${d(b0.data, x.data) || "-"}\n   kartu berubah: ${x.card !== b0.card}  kesepakatan berubah: ${x.tm !== b0.tm}`);
      if (process.env.SHOW) console.log("   KARTU: " + x.card.slice(0, 400) + "\n   KESEPAKATAN: " + x.tm.slice(0, 500)); }
    await br.close(); srv.close(); process.exit(0); }
  const res = [];
  for (const c of ctrls){ if (c.id === "rdto") continue;
    const x = await post(c.i);
    const st = !x.data ? "TIDAK TERKIRIM" : x.data === base.data ? "TIDAK SAMPAI (data sama)" : (x.card !== base.card || x.tm !== base.tm) ? "SAMPAI & TERLIHAT" : "SAMPAI tapi TIDAK TERLIHAT";
    res.push(Object.assign({}, c, {st, set:x.set})); console.log(`${String(c.i).padStart(2)} ${c.vis ? " " : "~"} ${(c.id || "-").padEnd(9)} ${c.t.padEnd(10)} ${c.lab.padEnd(44).slice(0, 44)} → ${st} (${x.set})`); }
  require("fs").writeFileSync(`/tmp/silang-${KIND}.json`, JSON.stringify(res, null, 1));
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(e); process.exit(2); });
