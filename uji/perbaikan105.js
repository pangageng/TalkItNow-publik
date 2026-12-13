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
    fs.writeFileSync("/tmp/_wk_t105.mjs", src); const W = W98 = await import("/tmp/_wk_t105.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8905, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8905", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8905/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516), B = await phone("B", -7.9400, 112.6560);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.scrollIntoView({block:"center"}); e.click(); }, sel);
  const pull = P => P.evaluate(async () => { IBP.t = 0; IBP.busy = 0; await inboxPull("uji"); });
  const shot = async (P, n) => { fs.mkdirSync("/tmp/v105", {recursive:true}); await P.screenshot({path:`/tmp/v105/${n}.png`}); };
  const go = async (P, la, lo) => { await P.setGeolocation({latitude:la, longitude:lo, accuracy:10}); await P.evaluate((la, lo) => { lastPos = {latitude:la, longitude:lo, accuracy:10}; lastPosT = Date.now(); }, la, lo); };
  for (const [P, n] of [[A, "Andi"], [B, "Budi"]]) await P.evaluate(async n => { RB.me.name = n; RB.mesh = false; saveRB(); await dmKeys(); auxTick(); await ambilPos();
    window.__rn = []; window.__ch = 0; MESH.notifyRide = (t, x) => window.__rn.push(x); const oc = rideChime; rideChime = () => { window.__ch++; }; window.__open = []; window.open = u => { window.__open.push(u); }; }, n);
  /* pengemudi: punya kendaraan di profil, Android (sensor kantuk ada), TIDAK menyalakan pilihan apa pun */
  await B.evaluate(() => { RB.me.veh = {t:"mobil", mk:"Avanza", cl:"Hitam", pl:"N 1 AB", cap:4}; saveRB(); window.TINKantuk = {available:() => true, start(){ setTimeout(() => kantukIn(JSON.stringify({st:"cek_ok", m:"cek"})), 50); return "ok"; }, stop(){}, quiet(){}, restReset(){}, running:() => false, uji(){}}; view = "home"; render(); });
  await B.evaluate(() => { view = "ride"; render(); }); await sl(1500); await B.evaluate(() => { view = "home"; render(); });
  /* 1. penumpang memasang order dengan tujuan dipilih */
  await A.evaluate(() => { view = "ride"; render(); }); await sl(800);
  await tap(A, '[data-act="rdform"][data-k="need"]'); await sl(300);
  await A.type("#rdto", "Stasiun Malang Kota Baru"); await sl(1500);
  await A.evaluate(() => { RDF.to = {t:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}; }); await A.type("#rdpr", "25000");
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  ok("1_orderTerpasang", await A.evaluate(() => !!rdMine()));
  ok("1_pengemudiDiBerandaDiberiTahuBerbunyi", await B.evaluate(() => window.__rn.some(x => /Stasiun/.test(x)) && window.__ch > 0));
  await B.evaluate(() => { view = "ride"; render(); }); await sl(500); await shot(B, "01-driver-papan");
  /* 2. ambil */
  await tap(B, '#rdlist [data-act="rdtake"]'); await sl(1500); await pull(A); await sl(1500); await pull(B); await sl(1500);
  await shot(B, "02-driver-setelah-ambil"); await shot(A, "02-pax-setelah-ambil");
  const phA = () => A.evaluate(() => (Object.values(NEG).find(g => g.st === "deal") || {}).ph || ""), phB = () => B.evaluate(() => (Object.values(NEG).find(g => g.st === "deal") || {}).ph || "");
  console.log("tahap setelah ambil:", await phA(), await phB());
  ok("2_sepakatKeduanya", (await phA()) !== "" && (await phB()) !== "");
  ok("2_penumpangLihatHitungMundur", await A.evaluate(() => { view = "ride"; render(); return /berangkat menjemput otomatis/.test(($(".agotip") || {}).textContent || ""); }));
  /* 3. penumpang sudah setuju (langsung sepakat) → pengemudi langsung menjemput, tidak menunggu */
  let t3 = false; for (let i = 0; i < 40 && !t3; i++){ await sl(800); await pull(B); t3 = (await phB()) === "jemput"; }
  ok("3_tidakGantung_langsungJemput", t3 && (await phA()) === "jemput");
  await B.evaluate(() => { view = "ride"; render(); RB.drvLocOk = 1; saveRB(); }); await sl(300); await shot(B, "03-driver-jemput");
  await sl(500); await B.evaluate(() => { view = "ride"; render(); }); ok("3_pengemudiLihatAlamatJemputDanTujuan", await B.evaluate(() => { const b = $(".rdnow .nvbox"); return !!b && /Titik jemput/.test(b.textContent) && /Jalan Lingkar Blimbing Indah/.test(b.textContent) && /Tujuan/.test(b.textContent) && /Stasiun Malang Kota Baru/.test(b.textContent); }));
  ok("3_tombolNavigasiKeJemput", await B.evaluate(() => { const b = $('.rdnow [data-act="tjnav"]'); if (!b) return false; b.click(); return /google\.com\/maps\/dir/.test(window.__open[window.__open.length - 1] || "") && /Navigasi ke titik jemput/.test(b.textContent); }));
  ok("10_satuLangkah_pengemudiJemput", await B.evaluate(() => { view = "ride"; render(); const c = $(".rdnow .rdneg"), n = c && c.querySelector(".tjnow"); return !!n && /Jemput Andi/.test(n.textContent) && !!n.querySelector('[data-act="tjnav"]') && !!n.querySelector('[data-act="tjarr"]') && c.getBoundingClientRect().height < 900 && !!c.querySelector("details.tjmore:not([open])"); }));
  ok("10_satuLangkah_penumpangMenunggu", await A.evaluate(() => { view = "ride"; render(); const n = $(".rdnow .tjnow"); return !!n && /Budi sedang menuju Anda/.test(n.textContent) && $(".rdnow .rdneg").getBoundingClientRect().height < 900; }));
  /* 4. mendekati titik jemput (lokasi pengemudi berpindah) */
  await A.evaluate(() => { window.__rn = []; window.__ch = 0; });
  const pk = await B.evaluate(() => { const g = Object.values(NEG).find(x => x.st === "deal"); return exOf(g).pick; }); console.log("titik jemput", JSON.stringify(pk));
  await go(B, pk.la + 0.002, pk.lo); await B.evaluate(() => drvNearTick()); await sl(800); await pull(A); await sl(800);
  ok("4_hampirTiba_keduaPihakDiberiTahu", await B.evaluate(() => window.__rn.some(x => /300 m dari titik jemput/.test(x))) && await A.evaluate(() => window.__rn.some(x => /300 m lagi tiba/.test(x)) && window.__ch > 0));
  await go(B, pk.la + 0.0002, pk.lo); await B.evaluate(() => drvNearTick()); await sl(800); await pull(A); await sl(500);
  await B.evaluate(() => { view = "ride"; render(); }); await shot(B, "04-driver-di-titik-jemput");
  ok("4_diTitik_pengemudiDiminta_tekanTiba", await B.evaluate(() => !!$('.rdnow [data-act="tjarr"][data-hot="1"]') && /sudah di titik jemput/.test($(".rdnow").textContent)));
  ok("4_penumpangTahuPengemudiDiTitik", await A.evaluate(() => window.__rn.some(x => /sudah di titik jemput/.test(x))));
  await tap(B, '.rdnow [data-act="tjarr"]'); await sl(800); await pull(A); await sl(800);
  ok("4_tekanTiba_penumpangBerbunyi", await A.evaluate(() => window.__rn.some(x => /tiba|sampai/i.test(x))) && (await phA()) === "tiba");
  /* 5. kode → jalan; tujuan & navigasi jelas */
  const code = await A.evaluate(() => Object.values(NEG).find(x => x.st === "deal").code);
  await B.evaluate(() => { view = "ride"; render(); }); await B.type(".rdnow #tjcode", code); await tap(B, '.rdnow [data-act="tjstart"]'); await sl(500); await B.evaluate(() => { const k = document.querySelector('[data-act="ktgo"]'); if (k) k.click(); }); await sl(2500); await pull(A); await sl(800);
  ok("5_jalan", (await phB()) === "jalan" && (await phA()) === "jalan");
  await B.evaluate(() => { view = "ride"; render(); }); await sl(200); await shot(B, "05-driver-jalan");
  ok("5_tujuanJelas_navigasiKeTujuan", await B.evaluate(() => { const b = $('.rdnow [data-act="tjnav"]'), r = $(".rdnow .nvrow.on"); return !!b && /Navigasi ke tujuan/.test(b.textContent) && !!r && /Stasiun Malang Kota Baru/.test(r.textContent); }));
  ok("5_petaLebihBesar", await B.evaluate(() => { const m = $(".rdnow .tjmap"); return !!m && m.getBoundingClientRect().height >= 290; }));
  /* 6. menjelang tujuan & tiba di tujuan */
  await A.evaluate(() => { window.__rn = []; }); await B.evaluate(() => { window.__rn = []; });
  await go(B, -7.9774 + 0.006, 112.637); await B.evaluate(() => drvNearTick()); await sl(800); await pull(A); await sl(800);
  ok("6_menjelangTujuan_keduaPihak", await B.evaluate(() => window.__rn.some(x => /1 km lagi/.test(x))) && await A.evaluate(() => window.__rn.some(x => /bersiap turun/.test(x))));
  await go(B, -7.9774 + 0.0003, 112.637); await B.evaluate(() => drvNearTick()); await sl(800); await pull(A); await sl(800);
  await B.evaluate(() => { view = "ride"; render(); }); await shot(B, "06-driver-di-tujuan"); await A.evaluate(() => { view = "ride"; render(); }); await shot(A, "06-pax-di-tujuan");
  ok("6_diTujuan_tekanSelesaiDitandai", await B.evaluate(() => !!$('.rdnow [data-act="tjend"][data-hot="1"]')));
  ok("6_penumpangTahuSudahSampai", await A.evaluate(() => window.__rn.some(x => /Sudah sampai tujuan/.test(x))));
  console.log("B:", await B.evaluate(() => [Object.values(NEG).map(g => g.ph + "/" + g.st).join(","), ($(".rdnow") || {textContent:""}).textContent.slice(0, 700)]));
  await tap(B, '.rdnow [data-act="tjend"]'); await sl(1200); await pull(A); await sl(800);
  console.log("ph setelah selesai", await phA(), await phB(), await B.evaluate(() => ($("#ov") && !$("#ov").hidden) ? $("#ov").textContent.slice(0, 300) : "-"));
  ok("7_selesai", (await phA()) === "selesai");
  ok("10_baruSelesai_diAtas", await A.evaluate(() => { view = "ride"; render(); const c = $(".rdnow .rdneg.ended"); return !!c && /Selesai/.test(c.textContent); }));
  /* 8. menunggu penumpang > 1 menit: ada keterangan & tombol hubungi */
  ok("8_tungguPenumpang_adaJalanKeluar", await B.evaluate(() => { RIDES.rw1 = {id:"rw1", k:"need", p:"PX1", n:"Sari", st:"open", pr:"10.000", fr:{t:"A"}, to:{t:"B"}, ts:Date.now()};
    NEG[negKey("rw1", "PX1")] = {rid:"rw1", other:"PX1", n:"Sari", take:1, st:"open", hist:[{by:"me", pr:"10.000", ts:Date.now() - 90000}], ts:Date.now() - 90000};
    view = "ride"; render(); const c = [...document.querySelectorAll(".rdneg")].find(x => /Sari/.test(x.textContent)); return !!c && !!c.querySelector(".wpax [data-act=rdcall]") && /belum menanggapi \(1 menit\)/.test(c.textContent); }));
  ok("99_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 10).join("\n"));
  const bad = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
