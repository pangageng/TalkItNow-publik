// Uji v89: kode wilayah pelat, pengenal isi foto (TINLens.label tiruan), tarif pribadi untuk tawaran tanpa harga // Uji v88: data pengemudi (SIM, bahasa, tarif pribadi, menerima order, bagasi, tulisan saja), rute antarkota, kenyamanan khusus, patungan, barang tertinggal, konfirmasi sesuai, bagikan otomatis. Android Auto, pilih kendaraan saat menawar.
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
    fs.writeFileSync("/tmp/_wk_t89.mjs", src); const W = await import("/tmp/_wk_t89.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8889, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8889", ["geolocation", "camera", "microphone"]);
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
      /* v97: sensor kantuk tiruan — dianggap sudah aktif agar alur lama tetap teruji */
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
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
    await p.goto(url || "http://localhost:8889/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO + 0.01);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  await C.evaluate(() => { const v1 = {t:"mobil", br:"Toyota", md:"Avanza", mk:"Toyota Avanza", cl:"putih", pl:"N 1234 AB", cap:6, rk:3000, rmin:10000}, v2 = {t:"motor", br:"Honda", md:"BeAT", mk:"Honda BeAT", cl:"hitam", pl:"N 5 C", cap:1};
    RB.me.vehs = [v1, v2]; RB.me.vi = 0; RB.me.veh = v1; RB.drvLocOk = 1; saveRB();
    window.TINLens = {ocr(){}, label(id){ setTimeout(() => window.labelOut(id, JSON.stringify(id.includes("_i1_") ? [{t:"Sky", c:.9}] : [{t:"Car", c:.92}, {t:"Wheel", c:.8}])), 50); }};
    window.TINTools = Object.assign(window.TINTools || {}, {carRide:j => { window.__car = JSON.parse(j); }, carRideQ:() => "[]"}); view = "lang"; setPg = "prof"; render(); }); await sl(300);
  ok("1_wilayahPelat", await C.evaluate(() => /Kode N: Jawa Timur \(Malang/.test(document.body.textContent)));
  ok("2_pengenalIsiFoto", await C.evaluate(async () => { const mk = () => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const x = c.getContext("2d"); const d = x.createImageData(800, 600); for (let i = 0; i < d.data.length; i += 4){ const q = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = q; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); return c; };
    const v = RB.me.veh; v.ph = {v:"a".repeat(32), i1:"b".repeat(32)}; const a = mk(), b = mk(); v.phc = {v:vphCheck("v", a), i1:vphCheck("i1", b)}; vphOcr("v", a); vphOcr("i1", b); await new Promise(r => setTimeout(r, 300));
    render(); return v.phc.v.lb === 1 && v.phc.v.ok === 1 && v.phc.i1.lb === 0 && v.phc.i1.ok === 0 && v.phc.i1.w.includes("isi") && /isi foto sesuai/.test(document.body.textContent) && /isi foto belum tampak/.test(document.body.textContent); }));
  /* 3. order tanpa harga → tawaran dari layar mobil memakai tarif saya */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(3000);
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(3500);
  ok("3_tarifDiLayarMobil", await C.evaluate(() => /tarif saya Rp\s?14\.500/.test(window.__car.orders[0].title)));
  const oid = await C.evaluate(() => window.__car.orders[0].id);
  await C.evaluate(id => window.carRideAct({a:"offer", k:id, ts:Date.now()}), oid); await sl(2500);
  ok("3_tawaranBerhargaTarifSaya", await A.evaluate(() => { const g = Object.values(NEG)[0]; return !!g && g.hist.some(h => h.pr === "14.500"); }));
  /* 4. pilih kendaraan saat menawar */
  ok("4_pilihKendaraan", await C.evaluate(() => { const r = Object.values(RIDES).find(x => x.k === "need"); ovPlain(rdOfferForm(r)); return !!$("#rdoveh") && $("#rdoveh").options.length === 2; }));
  await C.evaluate(() => { $("#rdoveh").value = "1"; const f = document.querySelector("form[data-rdoffer]"); f.requestSubmit(); }); await sl(800);
  ok("4_kendaraanBergantiSaatKirim", await C.evaluate(() => RB.me.vi === 1 && RB.me.veh.t === "motor"));
  ok("5_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
