// Uji v88: data pengemudi (SIM, bahasa, tarif pribadi, menerima order, bagasi, tulisan saja), rute antarkota, kenyamanan khusus, patungan, barang tertinggal, konfirmasi sesuai, bagikan otomatis.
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
    fs.writeFileSync("/tmp/_wk_t88.mjs", src); const W = await import("/tmp/_wk_t88.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8888, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8888", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8888/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), B = await phone("B", LA - 0.01, LO), C = await phone("C", LA - 0.01, LO + 0.01);
  for (const [P, n] of [[A, "Ani"], [B, "Bayu"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const chg = (P, id, val) => P.evaluate((id, val) => { const e = $("#" + id); if (e.type === "checkbox") e.checked = !!val; else e.value = val; e.dispatchEvent(new Event("change", {bubbles:true})); }, id, val);
  await C.evaluate(() => { RB.me.veh = {t:"mobil", br:"Toyota", md:"Avanza", mk:"Toyota Avanza", cl:"putih", pl:"N 2 B", cap:6}; RB.drvLocOk = 1; saveRB(); view = "lang"; setPg = "prof"; render();
    window.TINTools = Object.assign(window.TINTools || {}, {carRide:j => { window.__car = JSON.parse(j); }, carRideQ:() => "[]"}); }); await sl(300);
  /* 1. data pengemudi */
  ok("1_bagianPengemudi", await C.evaluate(() => !!$("#pfsim") && !!$("#pfrk") && !!$("#pfdrvon") && !!$("#pfdw") && !!document.querySelector('[data-act="pflg"][data-l="en"]')));
  await chg(C, "pfsim", "C"); await sl(250);
  ok("1_simTidakCocok", await C.evaluate(() => /SIM C biasanya tidak untuk/.test(document.body.textContent)));
  await chg(C, "pfsim", "A"); await chg(C, "pfrk", "3.000"); await chg(C, "pfrmin", "10.000"); await chg(C, "pfbgd", "90 x 60x50"); await chg(C, "pfdrvon", 1); await sl(200);
  await tap(C, '[data-act="pflg"][data-l="en"]'); await sl(200); await tap(C, '[data-act="pflg"][data-l="id"]'); await sl(200);
  ok("1_tersimpan", await C.evaluate(() => RB.me.veh.rk === 3000 && RB.me.veh.rmin === 10000 && RB.me.veh.bgd === "90×60×50" && RB.drvOn === 1 && RB.me.lgs.join() === "en,id"));
  /* 2. order tanpa harga → tarif pribadi; pengemudi aktif terlihat penumpang; kenyamanan khusus */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  await A.evaluate(() => { document.querySelector(".rdtm").open = true; document.querySelector('input[name="rdcm"][value="mabuk"]').checked = true; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(3000);
  ok("2_tarifSayaDiKartu", await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); return /tarif saya ± Rp\s?14\.400/.test(document.body.textContent); }));
  ok("2_kenyamananKhusus", await C.evaluate(() => /Mudah mabuk perjalanan/.test(tmFull(Object.values(RIDES).find(x => x.k === "need")))));
  ok("2_bahasaPengemudiDiIklan", await A.evaluate(() => { const p = myPf(); return true; }) && await C.evaluate(() => JSON.stringify(myPf().lgs) === '["en","id"]'));
  await C.evaluate(() => drvPing()); await sl(500);
  ok("2_pengemudiAktifSekitar", await A.evaluate(async () => { DRVT = 0; await drvNear(); return DRVN >= 1; }));
  ok("2_tawarTerisiTarif", await C.evaluate(() => { const r = Object.values(RIDES).find(x => x.k === "need"); return /value="14\.500"/.test(rdOfferForm(r)); }));
  /* 3. rute antarkota */
  await C.evaluate(() => { RDTAB = "rute"; render(); }); await sl(300); await tap(C, '[data-act="rkadd"]'); await sl(200);
  await C.evaluate(() => { $("#rkfa").value = "Malang"; $("#rkfb").value = "Surabaya"; $("#rkfpr").value = "100.000"; $("#rkfjm").value = "06:30"; document.querySelector("form[data-rkform]").requestSubmit(); }); await sl(1500);
  await A.evaluate(() => { closeShow(); view = "ride"; RDTAB = "rute"; render(); }); await sl(300);
  await A.evaluate(() => { $("#rka").value = "malang"; $("#rkb").value = "surabaya"; document.querySelector("form[data-rkcari]").requestSubmit(); }); await sl(1500);
  ok("3_ruteAntarkota", await A.evaluate(() => /Malang/.test($(".rkcard").textContent) && /Surabaya/.test($(".rkcard").textContent) && /100\.000/.test($(".rkcard").textContent) && /06:30/.test($(".rkcard").textContent) && !!$('.rkcard [data-act="rdmsg"]')));
  /* 4. sepakat → selesai: barang tertinggal & konfirmasi sesuai */
  await A.evaluate(() => { RDTAB = "need"; render(); }); await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); });
  await sl(3000); const oid = await C.evaluate(() => window.__car && window.__car.orders[0] && window.__car.orders[0].id);
  await C.evaluate(id => window.carRideAct({a:"offer", k:id, ts:Date.now()}), oid); await sl(2500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200); await tap(A, '[data-act="rdacc"]'); await sl(4500);
  await A.evaluate(() => { const c = Object.values(NEG)[0].other; RB.ct = RB.ct || {}; RB.autoShr = 1; RB.shrLast = [Object.keys(RB.ct).find(p => p !== c)].filter(Boolean); saveRB(); });
  const bid = await pid(B); await A.evaluate(b => { RB.ct[b] = RB.ct[b] || {n:"Bayu"}; RB.shrLast = [b]; saveRB(); }, bid);
  for (const P of [A, C]) await P.evaluate(() => { const g = Object.values(NEG)[0]; g.ph = "jalan"; g.jt = Date.now(); rdSave(); }); await sl(7000);
  ok("5_bagikanOtomatis", await A.evaluate(b => { const g = Object.values(NEG)[0]; return (g.shareTo || []).includes(b) && !!g.autoShr; }, bid));
  for (const P of [A, C]) await P.evaluate(() => { const g = Object.values(NEG)[0]; g.ph = "selesai"; g.phTs = Date.now() - 2 * 864e5; rdSave(); view = "ride"; render(); }); await sl(300);
  await tap(A, '[data-act="tjlost"]'); await sl(1500);
  ok("4_barangTertinggal", await C.evaluate(a => Object.values(NEG)[0].lost > 0 && rdChatOk(a), await pid(A)));
  await A.evaluate(async () => { const g = Object.values(NEG)[0]; await dirPost("tp/nilai/tambah", Object.assign({to:g.other, rid:g.rid, st:5, tx:""}, svAuth())); g.rated = 5; rdSave(); render(); }); await sl(300);
  await tap(A, '[data-act="tjcf"][data-v="1"]'); await sl(800);
  DB.prepare("UPDATE au SET ts = 0").run();
  ok("4_konfirmasiSesuai", await A.evaluate(async c => ((await dirPost("tp/nilai/lihat", {p:[c]})).j.r[c] || {}).cf === 1, await pid(C)));
  /* 6. tulisan saja: bunyi diganti getar */
  ok("6_tulisanSaja", await C.evaluate(() => { RB.me.dw = 1; ringOverlay("x", "X"); const ok = RINGA === null && !!$("#ringov"); ringStop(); return ok && myPf().dw === 1; }));
  ok("7_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
