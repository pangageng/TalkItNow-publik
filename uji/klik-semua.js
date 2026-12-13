// Penjelajah "klik semua" (v112): buka setiap layar & lapisan yang bisa dicapai dari beranda, ketuk setiap tombol seperti jari (di ukuran layar HP), catat: TERTUTUP (jari mengenai benda lain), TIDAK BEREAKSI, GALAT. Hasil: /tmp/klik-semua.json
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
    fs.writeFileSync("/tmp/_wk_klik.mjs", src); const W = W98 = await import("/tmp/_wk_klik.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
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
    p.on("dialog", d => d.dismiss().catch(() => {}));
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
  const MAXS = +(process.env.MAXS || 400), MAXD = +(process.env.MAXD || 4);
  const A = await phone("A", -7.9336, 112.6516);
  await A.evaluate(async () => { try { await ambilPos(); } catch(e){} RB.me.name = RB.me.name || "Penguji"; saveRB(); });
  const LS = await A.evaluate(() => JSON.stringify(Object.assign({}, localStorage)));
  const helpers = () => {
    window.__fx = window.__fx || 0;
    if (!window.__fxOn){ window.__fxOn = 1; const bump = () => { window.__fx++; };
      try { const s = speechSynthesis.speak.bind(speechSynthesis); speechSynthesis.speak = u => { bump(); try { s(u); } catch(e){} }; } catch(e){}
      const wo = window.open; window.open = function(){ bump(); return null; };
      try { navigator.vibrate = () => { bump(); return true; }; } catch(e){}
      try { navigator.share = async () => { bump(); }; } catch(e){}
      try { navigator.clipboard.writeText = async () => { bump(); }; } catch(e){}
      document.addEventListener("click", e => { const a = e.target.closest("a[href]"); if (a && !/^#/.test(a.getAttribute("href"))){ bump(); e.preventDefault(); } }, true);
      const ot = window.toast; if (ot) window.toast = function(m){ window.__lastToast = String(m); bump(); return ot.apply(this, arguments); };
      if (window.HTMLInputElement){ const oc = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function(){ if (this.type === "file"){ bump(); return; } return oc.apply(this, arguments); }; }
    }
    const vis = el => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; if (el.checkVisibility && !el.checkVisibility()) return false;   /* isi <details> yang tertutup tetap punya kotak di Chrome baru, tetapi tidak terlihat */ const cs = getComputedStyle(el); if (cs.visibility === "hidden" || cs.display === "none" || +cs.opacity === 0) return false; if (!(el.offsetParent || cs.position === "fixed")) return false;
      /* terpotong wadah (mis. daftar yang dilipat) = tidak terlihat */
      for (let p = el.parentElement; p && p !== document.body; p = p.parentElement){ const pc = getComputedStyle(p); if (/hidden|clip/.test(pc.overflowY) || /hidden|clip/.test(pc.overflowX)){ const pr = p.getBoundingClientRect(); if (r.bottom <= pr.top + 1 || r.top >= pr.bottom - 1 || r.right <= pr.left + 1 || r.left >= pr.right - 1) return false; } }
      return true; };
    /* lapisan aktif: lapisan tetap terbesar yang menutup layar, kalau tidak ada → seluruh halaman */
    window.__layer = () => { const W = innerWidth, H = innerHeight; let best = null, bz = -1;
      document.querySelectorAll("body *").forEach(el => { const cs = getComputedStyle(el); if (cs.position !== "fixed" || cs.display === "none" || el.hidden) return; const r = el.getBoundingClientRect(); if (r.width * r.height < W * H * .6) return; const z = +cs.zIndex || 0; if (z > bz){ bz = z; best = el; } });
      return best; };
    window.__cands = () => { const L = __layer(), root = L || document.body;
      const bar = document.getElementById("cbar"), extra = bar && !bar.hidden && (!L || (+getComputedStyle(bar).zIndex || 0) > (+getComputedStyle(L).zIndex || 0)) ? [bar] : [];
      const out = []; [root, ...extra].forEach(R => R.querySelectorAll("button,[data-act],summary,a[href],[role=button]").forEach(el => { if (el.disabled || !vis(el)) return; if (el.closest("[hidden]")) return; if (out.includes(el)) return; out.push(el); }));
      return out.filter(el => !out.some(o => o !== el && o.contains(el))); };
    window.__sig = el => { const d = el.dataset || {}; return [el.tagName, d.act || "", d.k || d.c || d.v || d.i || d.p || d.id || "", (el.getAttribute("aria-label") || el.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40)].join("|"); };
    window.__state = () => { const L = __layer(); const ov = document.getElementById("ov"); const h = L ? (L.querySelector("h1,h2,h3,b") || {}).textContent || L.id : "";
      return [typeof view !== "undefined" ? view : "", typeof setPg !== "undefined" ? setPg : "", L ? (L.id || L.className) : "-", L && L.id === "cv" ? "" : (h || "").replace(/\s+/g, " ").trim().slice(0, 40)].join("¦"); };
    window.__snap = () => { const L = __layer(); const app = document.getElementById("app"), ov = document.getElementById("ov");
      return JSON.stringify([location.href, typeof view !== "undefined" ? view : "", typeof setPg !== "undefined" ? setPg : "", L ? L.id + L.className : "", (L || app || document.body).innerHTML.length, (L || app || document.body).innerHTML.slice(0, 3000).replace(/\d+ (detik|menit)|\d\d[.:]\d\d(:\d\d)?/g, ""), ov && ov.hidden, window.__fx, document.activeElement && document.activeElement.id, document.querySelectorAll("[open]").length, document.querySelectorAll(".show,.open,.on").length, document.body.innerHTML.length]); };
  };
  const reset = async path => {
    await A.evaluate(ls => { localStorage.clear(); Object.entries(JSON.parse(ls)).forEach(([k, v]) => localStorage.setItem(k, v)); }, LS);
    await A.goto("http://localhost:8917/index.html", {waitUntil:"load"}); await sl(200);
    await A.evaluate(helpers);
    for (const s of path){ const ok = await A.evaluate(s => { const L = __cands(); const m = L.filter(e => __sig(e) === s.sig); const el = m[s.n] || m[0]; if (!el) return false; el.dataset.held = String(Date.now()); el.click(); return true; }, s); if (!ok) return false; await sl(180); }
    return true;
  };
  const seen = new Set(), R = {tertutup:[], diam:[], galat:[], lapisan:[]}; const Q = [[]]; let clicks = 0;
  while (Q.length && seen.size < MAXS){
    const path = Q.shift(); if (!(await reset(path))) continue;
    const st = await A.evaluate(() => __state()); if (seen.has(st)) continue; seen.add(st); R.lapisan.push(st);
    const C = await A.evaluate(() => { const L = __cands(), cnt = {}; return L.map(el => { const s = __sig(el); cnt[s] = (cnt[s] || 0); return {sig:s, n:cnt[s]++}; }); });
    process.stdout.write(`\n[${seen.size}] ${st} — ${C.length} tombol `);
    const grp = {};
    for (const c of C){
      const g = c.sig.split("|").slice(0, 3).join("|"); grp[g] = (grp[g] || 0) + 1; if (grp[g] > 2) continue;   /* kartu kalimat serupa: cukup 3 contoh per jenis tombol */
      if (/cbin|INPUT/.test(c.sig) || c.sig === "BUTTON|||Terjemahkan") continue;
      if (!(await reset(path))) break;
      const log0 = log.length;
      const r = await A.evaluate(async c => { const L = __cands(); const m = L.filter(e => __sig(e) === c.sig); const el = m[c.n]; if (!el) return {hilang:1};
        el.scrollIntoView({block:"center", behavior:"instant"}); await new Promise(r => setTimeout(r, 80));
        const rc = el.getBoundingClientRect(), x = rc.left + rc.width / 2, y = rc.top + rc.height / 2; const hit = document.elementFromPoint(x, y);
        const cov = !hit || !(el === hit || el.contains(hit) || hit.contains(el)) ? (hit ? (hit.id || hit.className || hit.tagName) + (hit.closest("[id]") ? "@" + hit.closest("[id]").id : "") : "di luar layar") : "";
        const b = __snap(); el.dataset.held = String(Date.now()); el.click(); await new Promise(r => setTimeout(r, 280));
        let a; try { a = __snap(); } catch(e){ a = "x"; }
        return {cov, diam:a === b, st:__state()}; }, c).catch(e => ({err:e.message}));
      clicks++;
      if (r.hilang) continue;
      const errs = log.slice(log0).filter(x => /ERROR|console/.test(x));
      if (r.err) R.galat.push({st, sig:c.sig, e:r.err});
      if (errs.length) R.galat.push({st, sig:c.sig, e:errs.slice(0, 2).join(" | ")});
      if (r.cov && r.cov !== "di luar layar") R.tertutup.push({st, sig:c.sig, oleh:r.cov}); else if (r.cov) (R.geser = R.geser || []).push({st, sig:c.sig});   /* di luar layar = kartu geser (karusel), bukan tertutup */
      if (r.diam) R.diam.push({st, sig:c.sig});
      if (!r.diam && path.length < MAXD && r.st !== st && !seen.has(r.st)) Q.push(path.concat([c]));
      process.stdout.write(r.cov ? "T" : r.diam ? "·" : "✓");
    }
    fs.writeFileSync("/tmp/klik-semua.json", JSON.stringify(R, null, 1));
  }
  console.log(`\n\nLAPISAN ${seen.size}, KETUKAN ${clicks}, TERTUTUP ${R.tertutup.length}, TIDAK BEREAKSI ${R.diam.length}, GALAT ${R.galat.length}`);
  fs.writeFileSync("/tmp/klik-semua.json", JSON.stringify(R, null, 1));
  await br.close(); srv.close(); process.exit(R.tertutup.length + R.galat.length ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
