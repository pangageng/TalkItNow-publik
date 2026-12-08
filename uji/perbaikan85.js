// Uji v85: Tumpangan di layar Android Auto — ringkasan order & perjalanan untuk pengemudi, perintah dari mobil (tawar, tiba, kode, selesai, bunyikan), antrean saat halaman tidak aktif. (kerangka uji v84)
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
    fs.writeFileSync("/tmp/_wk_t85.mjs", src); const W = await import("/tmp/_wk_t85.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8885, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8885", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8885/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  await C.evaluate(() => { RB.me.veh = {t:"motor", mk:"Honda Beat", cl:"Hitam", pl:"N 1234 AB", cap:1}; RB.drvLocOk = 1; saveRB();
    window.__q = []; window.TINTools = Object.assign(window.TINTools || {}, {carRide:j => { window.__car = JSON.parse(j); }, carRideQ:() => { const q = JSON.stringify(window.__q); window.__q = []; return q; }}); });
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  await A.evaluate(() => { $("#rdpr").value = "20000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(2500);
  await sl(3500);
  const s1 = await C.evaluate(() => window.__car);
  ok("1_ringkasanKeMobil", !!(s1 && s1.drv === true && s1.orders.length === 1 && /20\.000/.test(s1.orders[0].title) && /📍/.test(s1.orders[0].line1) && /bersih/.test(s1.orders[0].line2) && s1.lbl && s1.lbl.offerAt));
  const oid = s1.orders[0].id;
  await C.evaluate(id => window.carRideAct({a:"offer", k:id, ts:Date.now()}), oid); await sl(2500);
  ok("2_tawarDariMobil", await A.evaluate(() => Object.values(NEG).some(g => g.st === "open")));
  await sl(3500);
  ok("2_tandaSudahDitawar", await C.evaluate(() => window.__car.orders[0] && window.__car.orders[0].offered === true));
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200); await A.click('[data-act="rdacc"]'); await sl(4500);
  const s2 = await C.evaluate(() => window.__car);
  ok("3_perjalananDiMobil", s2.trips.length === 1 && s2.trips[0].ph === "tinjau" && /Menunggu penumpang/.test(s2.trips[0].info));
  await A.evaluate(() => { render(); }); await sl(200); await A.click('[data-act="tjgo"]'); await sl(4500);
  const s3 = await C.evaluate(() => window.__car.trips[0]);
  ok("4_tombolTiba_navigasi", s3.ph === "jemput" && s3.acts[0].a === "arr" && s3.acts.some(a => a.a === "nav" && a.la != null) && s3.nla != null);
  const k = s3.k;
  await C.evaluate(k => window.carRideAct({a:"arr", k, ts:Date.now()}), k); await sl(2000);
  ok("5_tibaDariMobil", (await A.evaluate(() => Object.values(NEG)[0].ph)) === "tiba");
  await sl(3200);
  ok("5_tombolKode", await C.evaluate(() => window.__car.trips[0].acts[0].a === "code"));
  await C.evaluate(k => window.carRideAct({a:"start", k, code:"0000", ts:Date.now()}), k); await sl(3500);
  ok("6_kodeSalahDiberitahu", await C.evaluate(() => /Kode salah/.test(window.__car.msg) && Object.values(NEG)[0].ph === "tiba"));
  const code = await A.evaluate(() => Object.values(NEG)[0].code);
  /* lewat antrean (halaman sempat tidak aktif) */
  await C.evaluate((k, c) => { window.__q = [{a:"start", k, code:c, ts:Date.now()}]; }, k, code); await sl(5500);
  ok("6_kodeBenarLewatAntrean", (await A.evaluate(() => Object.values(NEG)[0].ph)) === "jalan");
  await sl(3200);
  ok("7_tombolSelesai", await C.evaluate(() => window.__car.trips[0].acts.some(a => a.a === "end")));
  await C.evaluate(k => window.carRideAct({a:"end", k, ts:Date.now()}), k); await sl(3500);
  ok("7_selesaiJauhDitahan", await C.evaluate(() => /150 m/.test(window.__car.msg) && Object.values(NEG)[0].ph === "jalan"));
  await C.evaluate(k => window.carRideAct({a:"ring", k, ts:Date.now()}), k); await sl(1500);
  ok("8_bunyikanDariMobil", await A.evaluate(() => !!$("#ringov")));
  ok("8_perintahKadaluarsaDiabaikan", await C.evaluate(async k => { await window.carRideAct({a:"arr", k, ts:Date.now() - 3600e3}); return true; }, k));
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
