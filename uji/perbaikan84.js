// Uji v84: nama tempat tambahan pengguna (tambah, cari, nilai, sembunyi otomatis, label titik), pencarian gabungan favorit+pengguna+OSM, Photon di server. (kerangka uji v83)
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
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
    fs.writeFileSync("/tmp/_wk_t84.mjs", src); const W = await import("/tmp/_wk_t84.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8884, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8884", ["geolocation", "camera", "microphone"]);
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
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => Object.assign({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]}, u.includes("alt=1") ? {alt:[{km:5.6, mn:15, g:[[-7.9336, 112.6516], [-7.95, 112.66], [-7.9774, 112.637]]}]} : {})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
        if (u.includes("/kurs")) return {ok:true, json: async () => ({r:{USD:1, IDR:16000, JPY:150, THB:35}})};
        if (u.includes("/terjemah")){ const j = JSON.parse(o.body); return {ok:true, json: async () => ({t:"[" + j.g + "] " + j.t})}; }
        if (u.includes("/geo/cari")) return {ok:true, json: async () => ([{n:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}])};
        if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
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
    await p.goto(url || "http://localhost:8884/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  /* 0. server: Photon digabung ke /geo/cari */
  { globalThis.caches = {default:{match:async () => null, put:async () => {}}};
    const W = await import("/tmp/_wk_t84.mjs"), rf = globalThis.fetch;
    globalThis.fetch = async u => ({ok:true, json:async () => String(u).includes("photon") ? {features:[{properties:{name:"Perumahan Griya Asri", city:"Malang"}, geometry:{coordinates:[112.65, -7.93]}}, {properties:{name:"Duplikat"}, geometry:{coordinates:[112.6001, -7.9001]}}]} : [{display_name:"Jalan Raya, Malang", lat:"-7.9", lon:"112.6"}]});
    const j = await (await W.default.fetch(new Request("https://x/geo/cari?q=griya&la=-7.93&lo=112.65"), {})).json(); globalThis.fetch = rf;
    ok("0_photonDigabung", j.length === 2 && j.some(x => /Griya Asri/.test(x.n)) && !j.some(x => /Duplikat/.test(x.n))); }

  const LA = -7.9336, LO = 112.6516;
  const backdateAll = () => DB.prepare("UPDATE au SET ts = ?").run(Date.now() - 3 * 86400000);
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); await ambilPos(); }, n);
  for (const P of [A, C]) await P.evaluate(() => { window.__toasts = []; const o = toast; toast = function(s){ window.__toasts.push(String(s)); return o.apply(this, arguments); }; });
  /* 1. A menambah nama tempat dari pemilih peta */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); rpOpen("to"); RP.lat = -7.9401; RP.lon = 112.6602; rpDraw(); }); await sl(600);
  await A.type("#rpq", "Perum Pandawa Asri"); await A.evaluate(() => document.querySelector("form[data-rpq]").requestSubmit()); await sl(1200);
  ok("1_tombolTambahDiPemilih", await A.evaluate(() => !!document.querySelector('#rdpick .rpfav [data-act="tpadd"]')));
  ok("1_ajakanTambah", await A.evaluate(() => !!document.querySelector('#rpres [data-act="tpadd"]')));
  await A.click('#rpres [data-act="tpadd"]'); await sl(200);
  ok("1_formTambahTerisi", await A.evaluate(() => $("#tpn").value === "Perum Pandawa Asri"));
  await A.select("#tpc", "perum"); await A.type("#tpd", "gerbang biru"); await A.select("#tpa", "kecil");
  await A.evaluate(() => document.querySelector("form[data-tpform]").requestSubmit()); await sl(1000);
  ok("1_tersimpanServer", DB.prepare("SELECT COUNT(*) AS c FROM tpt").get().c === 1 && await A.evaluate(() => window.__toasts.some(t => /Tempat ditambahkan/.test(t))));
  await A.evaluate(() => { const f = $("#tpform"); if (f) f.remove(); });
  /* duplikat tidak membuat data baru */
  await A.evaluate(async () => { await dirPost("tp/tempat/tambah", Object.assign({n:"Perum Pandawa Asri", c:"perum", la:-7.94012, lo:112.66021}, svAuth())); });
  ok("1_duplikatDitolak", DB.prepare("SELECT COUNT(*) AS c FROM tpt").get().c === 1);
  await A.evaluate(() => { rpClose(); closeShow(); });
  /* 2. C mencari dan menemukan; label titik otomatis; detail ikut */
  await C.evaluate(() => { ovPlain(rdFormHTML("need")); rpOpen("to"); }); await sl(500);
  await C.type("#rpq", "pandawa"); await C.evaluate(() => document.querySelector("form[data-rpq]").requestSubmit()); await sl(1200);
  const res = await C.evaluate(() => (document.querySelector("#rpres") || {}).innerHTML || "");
  ok("2_ditemukanPenggunaLain", /Perum Pandawa Asri/.test(res) && /ditambahkan pengguna/.test(res) && /data-act="tpv"/.test(res));
  ok("2_urutanPenggunaDulu", await C.evaluate(() => RP.res[0] && RP.res[0].k === "usr"));
  await C.click('#rpres .rpusr [data-act="rpres"]'); await sl(1500);
  ok("2_labelTempatTambahan", await C.evaluate(() => /Perum Pandawa Asri/.test($("#rplab").textContent)));
  await C.click('[data-act="rpok"]'); await sl(800);
  ok("2_detailIkutTerisi", await C.evaluate(() => $("#rdtd").value === "gerbang biru" && $("#rdta").value === "kecil" && /Perum Pandawa Asri/.test($("#rdto").value)));
  /* 3. nilai: 👍 dari C; pembuat tak bisa menilai sendiri */
  await C.evaluate(() => { rpOpen("to"); }); await sl(300); await C.type("#rpq", "pandawa"); await C.evaluate(() => document.querySelector("form[data-rpq]").requestSubmit()); await sl(1000);
  await C.click('#rpres [data-act="tpv"][data-v="1"]'); await sl(800);
  backdateAll();
  ok("3_nilaiTercatat", DB.prepare("SELECT COUNT(*) AS c FROM tptv WHERE v = 1").get().c === 1 && await C.evaluate(() => window.__toasts.some(t => /Terima kasih/.test(t))));
  const own = await A.evaluate(async () => { const id = Object.keys(TPTC)[0]; const r = await dirPost("tp/tempat/nilai", Object.assign({id, v:1}, svAuth())); return r.j && r.j.err; });
  ok("3_tidakBisaNilaiSendiri", own === "sendiri");
  /* 4. disembunyikan otomatis bila banyak 🚩 (akun lama) */
  const id = DB.prepare("SELECT id FROM tpt").get().id;
  for (const w of ["zz111111111111111111", "zz222222222222222222"]) await DIRO.fetch(new Request("https://dir/tp/tempat/nilai", {method:"POST", body:JSON.stringify({pid:w, s:"r-" + w, id, v:-2})}));
  backdateAll();
  await DIRO.fetch(new Request("https://dir/tp/tempat/nilai", {method:"POST", body:JSON.stringify({pid:"zz333333333333333333", s:"r-zz3", id, v:-1})}));
  const hid = await C.evaluate(async () => (await dirPost("tp/tempat/cari", {q:"pandawa", la:-7.94, lo:112.66})).j.r.length);
  ok("4_palsuDisembunyikan", hid === 0);
  await C.screenshot({path:"/tmp/s84c.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
