// Uji v78: sumber harga, data rute + 👍/👎, acuan aplikasi, peta satelit, nama titik menunggu. (kerangka uji v76): Tumpangan 2 — peta, ongkos wajar, data pengguna, kendaraan, kepercayaan, nilai, hanya perempuan. (kerangka uji v75): 🚗 Tumpangan — papan terbuka sekitar, tawar-menawar, sepakat. (kerangka uji v74): pemberitahuan kecil di atas + pesan jarak jauh tanpa kuota lewat HP TalkItNow sekitar yang ada internet (gerbang).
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
    fs.writeFileSync("/tmp/_wk_t78.mjs", src); const W = await import("/tmp/_wk_t78.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8878, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8878", ["geolocation", "camera", "microphone"]);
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
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => ({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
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
    await p.goto(url || "http://localhost:8878/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);





  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.002, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); await ambilPos(); }, n);
  const backdate = () => DB.prepare("UPDATE au SET ts = ?").run(Date.now() - 3 * 86400000);
  for (const P of [A, C]) await P.evaluate(() => { view = "ride"; render(); }); await sl(300);
  /* 1. nama titik menunggu dimuat */
  await A.click('[data-act="rdform"][data-k="need"]'); await sl(200);
  await A.click('[data-act="rpopen"][data-k="to"]'); await sl(150); await A.click('[data-act="rpok"]'); await sl(2000);
  ok("1_namaTitik_bukanKoordinat", await A.evaluate(() => $("#rdto").value === "Jalan Lingkar Blimbing Indah" && RDF.to.t === "Jalan Lingkar Blimbing Indah"));
  await A.evaluate(() => { RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; rdRoute(); }); await sl(1200);
  /* 2. sumbang dengan sumber harga */
  for (const [src, pr, note] of [["app:maxim", "13000", "Maxim"], ["app:gojek", "16000", ""]]){
    await A.click('#rdfare [data-act="rfgive"]'); await sl(250);
    ok("2_pilihanSumber_" + src, await A.evaluate(() => !!$("#rfsrc") && [...$("#rfsrc").options].map(o => o.value).join() === "self,app:maxim,app:gojek,app:grab,app:indrive,app:lain,driver,warga,papan"));
    await A.select("#rfvt", "motor"); await A.select("#rfsrc", src); await A.type("#rfpr", pr); if (note) await A.type("#rfnote", note);
    await A.evaluate(() => document.querySelector("form[data-rfform]").requestSubmit()); await sl(900);
  }
  backdate();
  await C.evaluate(() => ovPlain(rdFormHTML("need"))); await sl(200);
  await C.evaluate(() => { RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; rdRoute(); }); await sl(1500);
  const tx = await C.evaluate(() => $("#rdfare").textContent);
  ok("3_dataRute_denganSumber", /Aplikasi Maxim/.test(tx) && /Rp 13\.000/.test(tx) && /Aplikasi Gojek/.test(tx) && /Rp 16\.000/.test(tx) && /Maxim/.test(tx));
  ok("3_acuanAplikasi", /Acuan tarif aplikasi/.test(tx) && /Maxim Bike/.test(tx) && /inDrive/.test(tx));
  await C.click('[data-act="ofv"][data-v="1"]'); await sl(1200);
  ok("4_nilaiSesuai", await C.evaluate(() => [...document.querySelectorAll('[data-act="ofv"][data-v="1"]')].some(b => /👍 1/.test(b.textContent))));
  ok("2b_formulirTumpanganTetapTerbuka", await A.evaluate(() => !!document.querySelector("form[data-rdform]") && !$("#rfsheet")));
  ok("4_dataSendiriTanpaTombolNilai", await A.evaluate(async () => { const q = await dirPost("tp/ongkos", {la:RDF.fr.la, lo:RDF.fr.lo, la2:-7.8888, lo2:112.665, pid:RB.me.id}); RDF.comm = q.j; RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; rdFarePanel(); return !document.querySelector('#rdfare [data-act="ofv"]') && /data Anda/.test($("#rdfare").textContent); }));
  await C.evaluate(() => closeShow());
  /* 5. peta satelit */
  await C.evaluate(() => rpOpen("to")); await sl(300);
  ok("5_tombolSatelit", await C.evaluate(() => !!document.querySelector('#rpmap [data-act="rpsat"]')));
  await C.click('#rpmap [data-act="rpsat"]'); await sl(300);
  ok("5_ubinSatelit_namaJalan", await C.evaluate(() => { const s = [...document.querySelectorAll("#rptiles img")].map(i => i.src); return RB.rpSat && s.some(x => /World_Imagery/.test(x)) && s.some(x => /World_Transportation/.test(x)) && /Esri/.test($("#rpattr").textContent); }));
  await C.screenshot({path:"/tmp/s78a.png"});
  await C.click('#rpmap [data-act="rpsat"]'); await sl(300);
  ok("5_kembaliPetaBiasa", await C.evaluate(() => !RB.rpSat && [...document.querySelectorAll("#rptiles img")].every(i => /openstreetmap/.test(i.src))));
  await C.evaluate(() => rpClose());
  await C.evaluate(() => { view = "svc"; render(); }); await sl(800); await C.evaluate(() => svVw("map")); await sl(400);
  ok("5_satelitDiCariLayanan", await C.evaluate(() => !!document.querySelector('#svmap [data-act="rpsat"]')));
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; rdRoute(); }); await sl(1500); await A.screenshot({path:"/tmp/s78b.png", fullPage:true});
  ok("6_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
