// Uji v79: foto bukti harga (tutup bagian pribadi), foto titik jemput & tujuan. (kerangka uji v78): sumber harga, data rute + 👍/👎, acuan aplikasi, peta satelit, nama titik menunggu. (kerangka uji v76): Tumpangan 2 — peta, ongkos wajar, data pengguna, kendaraan, kepercayaan, nilai, hanya perempuan. (kerangka uji v75): 🚗 Tumpangan — papan terbuka sekitar, tawar-menawar, sepakat. (kerangka uji v74): pemberitahuan kecil di atas + pesan jarak jauh tanpa kuota lewat HP TalkItNow sekitar yang ada internet (gerbang).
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
    fs.writeFileSync("/tmp/_wk_t79.mjs", src); const W = await import("/tmp/_wk_t79.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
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
    await p.goto(url || "http://localhost:8879/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);






  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.002, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  const backdate = () => DB.prepare("UPDATE au SET ts = ?").run(Date.now() - 3 * 86400000);
  /* foto tiruan: 400×300 merah, kotak putih (pura-pura nama) di kiri atas */
  for (const P of [A, C]) await P.evaluate(() => { phPick = async () => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#d33"; g.fillRect(0, 0, 400, 300); g.fillStyle = "#fff"; g.fillRect(20, 20, 160, 40); const b = await new Promise(r => c.toBlob(r, "image/png")); return new File([b], "layar.png", {type:"image/png"}); }; });
  for (const P of [A, C]) await P.evaluate(() => { view = "ride"; render(); }); await sl(300);
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(1200);
  /* 1. bukti harga dengan bagian pribadi ditutup */
  await A.click('#rdfare [data-act="rfgive"]'); await sl(250);
  ok("1_tombolFotoBukti", await A.evaluate(() => !!document.querySelector('#rfph [data-act="rfphadd"]')));
  await A.click('#rfph [data-act="rfphadd"]'); await A.waitForFunction(() => !!$("#redact") && !!$("#rdccv"), {timeout:10000}).catch(() => {}); await sl(150);   // v113: tunggu penutup muncul (dulu jeda tetap 600 ms → gagal saat komputer sibuk)
  ok("1_penutupBagianPribadi", await A.evaluate(() => !!$("#redact") && !!$("#rdccv")));
  const bb = await A.evaluate(() => { const r = $("#rdccv").getBoundingClientRect(); return {x:r.left, y:r.top, w:r.width, h:r.height}; });
  const sx = bb.w / 400, sy = bb.h / 300;
  await A.mouse.move(bb.x + 10 * sx, bb.y + 10 * sy); await A.mouse.down(); await A.mouse.move(bb.x + 200 * sx, bb.y + 70 * sy, {steps:5}); await A.mouse.up(); await sl(100);
  await A.click('#redact [data-r="ok"]'); await A.waitForFunction(() => /^[0-9a-f]{32}$/.test(RFPH) && !!document.querySelector("#rfph .phthumb"), {timeout:10000}).catch(() => {});
  const ph = await A.evaluate(() => RFPH);
  ok("1_terunggah", /^[0-9a-f]{32}$/.test(ph) && await A.evaluate(() => !!document.querySelector("#rfph .phthumb")));
  const px = await A.evaluate(async id => { const b = await (await fetch("/berkas/" + id)).blob(); const im = await createImageBitmap(b), c = document.createElement("canvas"); c.width = im.width; c.height = im.height; const g = c.getContext("2d"); g.drawImage(im, 0, 0); const k = im.width / 400; return [g.getImageData(Math.round(60 * k), Math.round(35 * k), 1, 1).data, g.getImageData(Math.round(300 * k), Math.round(200 * k), 1, 1).data].map(d => [...d].slice(0, 3)); }, ph);
  ok("1_bagianPribadiHitam_sisanyaUtuh", px[0].every(v => v < 40) && px[1][0] > 150 && px[1][1] < 120);
  await A.select("#rfvt", "motor"); await A.select("#rfsrc", "app:maxim"); await A.type("#rfpr", "13000");
  await A.evaluate(() => document.querySelector("form[data-rfform]").requestSubmit()); await sl(900);
  backdate();
  await C.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Tujuan"}; rdRoute(); }); await sl(1500);
  ok("2_tombolBuktiDiDaftar", await C.evaluate(id => !!document.querySelector(`#rdfare [data-act="phv"][data-id="${id}"]`), ph));
  await C.click('#rdfare [data-act="phv"]'); await sl(300);
  ok("2_lihatBukti_formulirTetap", await C.evaluate(id => !!$("#phview") && $("#phview img").src.endsWith("/berkas/" + id) && !!document.querySelector("form[data-rdform]"), ph));
  await C.click('#phview [data-act="phx"]'); await sl(100); await C.evaluate(() => closeShow());
  /* 3. foto titik jemput & tujuan */
  await A.evaluate(() => closeShow()); await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(900);
  ok("3_tombolFotoTitik", await A.evaluate(() => !!document.querySelector('[data-act="rdph"][data-k="f"]') && !!document.querySelector('[data-act="rdph"][data-k="t"]')));
  await A.click('[data-act="rdph"][data-k="f"]'); await sl(200); await A.click('#rdphsh [data-act="rdphgo"][data-v="cam"]'); await sl(900); await A.click('[data-act="rdph"][data-k="t"]'); await sl(200); await A.click('#rdphsh [data-act="rdphgo"][data-v="cam"]'); await sl(900);
  ok("3_terunggahKeduanya", await A.evaluate(() => /^[0-9a-f]{32}$/.test(RDPH.f) && /^[0-9a-f]{32}$/.test(RDPH.t) && document.querySelectorAll(".phslot .phthumb").length === 2));
  await A.click('#rdpht [data-act="rdphdel"]'); await sl(100);
  ok("3_hapusFoto", await A.evaluate(() => RDPH.t === "" && !!document.querySelector('#rdpht [data-act="rdph"]')));
  await A.click('[data-act="rdph"][data-k="t"]'); await sl(200); await A.click('#rdphsh [data-act="rdphgo"][data-v="cam"]'); await sl(900);
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  await C.evaluate(() => { view = "ride"; render(); }); await sl(300);
  const fids = await A.evaluate(() => { const m = rdMine(); return [m.fph, m.tph]; });
  ok("4_kartuPunyaFoto", await C.evaluate(f => !!document.querySelector(`#rdlist [data-act="phv"][data-id="${f[0]}"]`) && !!document.querySelector(`#rdlist [data-act="phv"][data-id="${f[1]}"]`), fids));
  await C.click(`#rdlist [data-act="phv"][data-id="${fids[0]}"]`); await sl(200);
  ok("4_lihatFotoJemput", await C.evaluate(() => !!$("#phview") && /Foto titik jemput/.test($("#phview").textContent)));
  await C.screenshot({path:"/tmp/s79a.png"});
  ok("5_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
