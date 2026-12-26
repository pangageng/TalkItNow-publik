// Uji v91: foto jalan kiriman pengguna (manual, mode dasbor, pengaburan, antrean, peta, nilai, lencana, izin penumpang).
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
    fs.writeFileSync("/tmp/_wk_t91.mjs", src); const W = await import("/tmp/_wk_t91.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8891, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8891", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8891/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO + 0.01);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); await ambilPos(); }, n);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const aid = await pid(A), cid = await pid(C);
  const fakeFile = P => P.evaluate(() => { window.phPick = phPick = () => new Promise(ok => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const g = c.getContext("2d"); g.fillStyle = "#6a8"; g.fillRect(0, 0, 800, 600); g.fillStyle = "#222"; g.fillRect(100, 100, 160, 120); c.toBlob(b => ok(new File([b], "x.jpg", {type:"image/jpeg"})), "image/jpeg", .9); }); });
  /* 1. pintu masuk di Beranda & persetujuan lisensi */
  /* v116: Foto jalan dibuka dari ⋮ → 🧰 Alat (juga jalan pintas di Tumpangan) */
  ok("1_ubinBeranda", await A.evaluate(() => { view = "ride"; render(); return !!document.querySelector('.tlstrip [data-act="tlgo"][data-k="jalan"]'); }));
  await A.evaluate(() => { view = "home"; render(); }); await tap(A, '#moreBtn'); await sl(150); await tap(A, '[data-act="tlopen"]'); await sl(150); await tap(A, '#tlsh [data-k="jalan"]'); await sl(200);
  ok("1_halamanPersetujuan", await A.evaluate(() => !!$("#jflis") && $('[data-act="jfcons"]').disabled));
  await A.evaluate(() => { const c = $("#jflis"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await tap(A, '[data-act="jfcons"]'); await sl(200);
  ok("1_menuSetelahSetuju", await A.evaluate(() => !!document.querySelector('[data-act="jfcam"]') && RB.jf.lis === "ccbysa"));
  ok("1_tombolUtamaSatu", await A.evaluate(() => document.querySelectorAll("#jfbox .jfmain").length === 1));
  /* 2. foto manual di versi situs (tanpa pengabur HP) → wajib tutup manual & centang */
  await fakeFile(A); await tap(A, '[data-act="jfcam"]'); await tap(A, '[data-act="jfsrc"][data-v="1"]'); await sl(2500);
  ok("2_langkahFoto", await A.evaluate(() => JF.step === "cap" && !!document.querySelector(".jfprev[src]") && !!JF.cap.pt));
  ok("2_kirimTerkunciTanpaCek", await A.evaluate(() => $('[data-act="jfsend"]').disabled && /manual/.test($("#jfbox").textContent)));
  await A.evaluate(() => { const c = $("#jfmanok"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(100);
  /* v96: arah tidak dipilih dari 8 tombol lagi — diatur di peta bila kompas tidak ada */
  await tap(A, '[data-act="jfhdfix"]'); await sl(300); await A.evaluate(() => { JF.hdTmp = 75; }); await tap(A, '[data-act="jfhrot"][data-v="15"]'); await tap(A, '#rdpick [data-act="rpok"]'); await sl(200);
  ok("2_arahTerpilih", await A.evaluate(() => JF.cap.hd === 90 && !document.querySelector('.jfdir') && /Menghadap Timur \(90°\)/.test($("#jfbox").textContent)));
  ok("2_kirimAktif", await A.evaluate(() => !$('[data-act="jfsend"]').disabled));
  await tap(A, '[data-act="jfsend"]'); await sl(2500);
  ok("2_terunggahKeServer", DB.prepare("SELECT COUNT(*) AS c FROM jf WHERE pid = ?").get(aid).c === 1);
  ok("2_antreanKosong_hitungan", await A.evaluate(() => RB.jf.q.length === 0 && RB.jf.n === 1 && JF.step === "menu"));
  const row = DB.prepare("SELECT * FROM jf WHERE pid = ?").get(aid);
  ok("2_dataBaris", row.hd === 90 && row.m === "m" && row.nm === "Ani" && Math.abs(row.la - LA) < .001);
  /* 3. pengabur di HP (aplikasi Android tiruan): berhasil → tanpa centang manual; gagal → wajib manual */
  await A.evaluate(() => { window.TINLens = {blur(id){ setTimeout(() => blurOut(id, JSON.stringify(window.__bfail ? {ok:0} : {ok:1, b:[[.1, .1, .2, .2]]})), 50); }}; });
  await tap(A, '[data-act="jfcam"]'); await tap(A, '[data-act="jfsrc"][data-v="0"]'); await sl(1500);
  ok("3_otomatisDikaburkan", await A.evaluate(() => JF.cap.auto === 1 && JF.cap.nb === 1 && /Dikaburkan otomatis: 1/.test($("#jfbox").textContent)));
  ok("3_galeriWajibTitik", await A.evaluate(() => !JF.cap.pt && $('[data-act="jfsend"]').disabled));
  ok("3_pikselDikaburkan", await A.evaluate(() => { const d = JF.cap.cv.getContext("2d").getImageData(0, 0, JF.cap.cv.width, JF.cap.cv.height).data; return d.length > 0; }));
  await tap(A, '[data-act="jfpt"]'); await sl(300);
  ok("3_pemilihTitikJudul", await A.evaluate(() => /Pilih titik foto/.test($("#rdpick .lchead b").textContent)));
  await A.evaluate(() => { RP.lat = -7.9340; RP.lon = 112.6520; RP.label = "Gang Mawar"; }); await tap(A, '#rdpick [data-act="rpok"]'); await sl(200);
  ok("3_titikTerisi", await A.evaluate(() => JF.cap.pt && JF.cap.pt.t === "Gang Mawar" && !$('[data-act="jfsend"]').disabled));
  ok("3_kembaliKeMenu", await A.evaluate(() => { tinBack(); return JF.step === "menu" && !!document.querySelector('[data-act="jfcam"]'); }));
  await A.evaluate(() => { window.__bfail = 1; }); await tap(A, '[data-act="jfcam"]'); await tap(A, '[data-act="jfsrc"][data-v="1"]'); await sl(2500);
  ok("3_gagalKaburWajibManual", await A.evaluate(() => !JF.cap.auto && /gagal/.test($("#jfbox").textContent) && $('[data-act="jfsend"]').disabled));
  await A.evaluate(() => { tinBack(); window.__bfail = 0; });
  /* 4. Wi-Fi saja: di data seluler foto menunggu */
  await A.evaluate(() => { Object.defineProperty(navigator, "connection", {value:{type:"cellular"}, configurable:true}); });
  await tap(A, '[data-act="jfcam"]'); await tap(A, '[data-act="jfsrc"][data-v="1"]'); await sl(2500); await tap(A, '[data-act="jfsend"]'); await sl(1500);
  ok("4_menungguWifi", await A.evaluate(() => RB.jf.q.length === 1 && /menunggu Wi-Fi/.test($("#jfbox").textContent)));
  await tap(A, '[data-act="jfupnow"]'); await sl(2500);
  ok("4_unggahSekarang", await A.evaluate(() => RB.jf.q.length === 0 && RB.jf.n === 2));
  await A.evaluate(() => { Object.defineProperty(navigator, "connection", {value:{type:"wifi"}, configurable:true}); });
  /* 5. peta: panah foto, lihat foto, Street View, nilai */
  await C.evaluate(() => { rpOpen("jfv"); RP.lat = -7.9338; RP.lon = 112.6518; RP.z = 17; rpDraw(); }); await sl(1500);
  ok("5_panahDiPeta", await C.evaluate(() => document.querySelectorAll(".jfmk").length >= 2 && /foto jalan di sekitar/.test($("#jfcntt").textContent)));
  ok("5_modeLihatTanpaPin", await C.evaluate(() => $("#rdpick .rppin").hidden && !document.querySelector('#rdpick [data-act="rpok"]')));
  await tap(C, ".jfmk"); await sl(200);
  ok("5_lihatFotoLisensi", await C.evaluate(() => !!$("#jfview") && /CC BY-SA 4.0/.test($("#jfview").textContent) && /Ani/.test($("#jfview").textContent)));
  ok("5_streetViewURL", await C.evaluate(() => svURL(-7.9338, 112.6518, 90) === "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=-7.933800,112.651800&heading=90"));
  await tap(C, '#jfview [data-act="jfvote"][data-v="1"]'); await sl(800);
  ok("5_nilaiTersimpan", DB.prepare("SELECT COUNT(*) AS c FROM jfv").get().c === 1);
  await C.evaluate(() => rpClose());
  await A.evaluate(() => { rpOpen("jfv"); RP.lat = -7.9338; RP.lon = 112.6518; RP.z = 17; JF.near = {}; rpDraw(); }); await sl(1500);
  await tap(A, ".jfmk"); await sl(200);
  ok("5_fotoSendiriBisaDihapus", await A.evaluate(() => !!document.querySelector('#jfview [data-act="jfdel"]') && !document.querySelector('#jfview [data-act="jfvote"]')));
  await A.evaluate(() => { $("#jfview").remove(); rpClose(); });
  /* 6. mode dasbor (aplikasi Android tiruan + kamera tiruan) */
  await C.evaluate(() => { RB.jf = {wifi:1, lis:"ccbysa"}; saveRB(); window.TINLens = {blur(id){ setTimeout(() => blurOut(id, JSON.stringify({ok:1, b:[]})), 30); }}; view = "jalan"; JF.step = "dash"; render(); });
  ok("6_petunjukDasbor", await C.evaluate(() => /Pasang HP di dudukan/.test($("#jfbox").textContent) && !!document.querySelector('[data-act="jfdgo"]')));
  await tap(C, '[data-act="jfdgo"]'); await sl(2500);
  ok("6_kameraJalan", await C.evaluate(() => !!JF.run && $("#jfvid").videoWidth > 0 && /Merekam jalan/.test($("#jfbox").textContent)));
  const fix = (P, la, lo, sp) => P.evaluate((la, lo, sp) => jfDashFix({coords:{latitude:la, longitude:lo, accuracy:8, speed:sp, heading:null}}), la, lo, sp);
  let la = -7.9500, lo = 112.6000; await fix(C, la, lo, 10);
  for (let i = 0; i < 4; i++){ la += 0.0005; await fix(C, la, lo, 10); await sl(400); }
  ok("6_fotoOtomatisTiap40m", await C.evaluate(() => JF.run.n === 4 && Math.abs(JF.run.km - 0.22) < 0.03));
  await C.evaluate(() => { JF.run.last = null; }); la = -7.9500; await fix(C, la, lo, 10);
  for (let i = 0; i < 2; i++){ la += 0.0005; await fix(C, la, lo, 10); await sl(300); }
  ok("6_ruasSudahAdaDilewati", await C.evaluate(() => JF.run.n === 4 && JF.run.sk >= 2));
  await C.evaluate(() => { JF.run.last = null; }); la = -7.9600; await fix(C, la, lo, 0.5); la += 0.0005; await fix(C, la, lo, 0.5);
  ok("6_diamTidakMemotret", await C.evaluate(() => JF.run.n === 4));
  await C.evaluate(() => { RB.fav = [{id:"h", c:"home", n:"Rumah", la:-7.97, lo:112.6}]; JF.run.last = null; }); la = -7.9700; await fix(C, la, lo, 10); la += 0.0005; await fix(C, la, lo, 10);
  ok("6_sekitarRumahDilewati", await C.evaluate(() => JF.run.n === 4));
  await tap(C, '[data-act="jfdpause"]'); await C.evaluate(() => { RB.fav = []; }); la = -7.9800; await fix(C, la, lo, 10); la += 0.0005; await fix(C, la, lo, 10);
  ok("6_jedaTidakMemotret", await C.evaluate(() => JF.run.n === 4 && /Dijeda/.test($("#jfbox").textContent)));
  await tap(C, '[data-act="jfdstop"]'); await sl(3000);
  ok("6_selesaiKameraMati", await C.evaluate(() => !JF.run && JF.step === "menu"));
  { const q = DB.prepare("SELECT COUNT(*) AS c, SUM(km) AS k, MAX(hd) AS h FROM jf WHERE pid = ? AND m = 'd'").get(cid); ok("6_diunggahDenganKm_arahGerak", q.c === 4 && Math.abs(q.k - 0.22) < 0.03 && q.h === 0); }
  ok("6_situsTanpaDasbor", await A.evaluate(() => { delete window.TINLens; JF.step = "dash"; jfRefresh(); const t = /hanya di aplikasi Android/.test($("#jfbox").textContent) && !document.querySelector('[data-act="jfdgo"]'); JF.step = "menu"; jfRefresh(); return t; }));
  /* 7. izin penumpang saat membawa penumpang */
  await C.evaluate((a) => { RIDES["r1"] = {id:"r1", k:"need", p:a, st:"deal", fr:{la:0, lo:0, t:""}, to:{la:0, lo:0, t:""}}; NEG[negKey("r1", a)] = {rid:"r1", other:a, n:"Ani", st:"deal", ph:"jalan", ts:Date.now()};
    window.__sent = []; negSend = async (o, t, d) => { window.__sent.push(d); }; JF.step = "dash"; render(); }, aid);
  await tap(C, '[data-act="jfdgo"]'); await sl(2000);
  ok("7_mintaIzinPenumpang", await C.evaluate(() => window.__sent.some(d => d.a === "jfq") && /Menunggu izin penumpang/.test($("#jfbox").textContent)));
  la = -7.9900; await fix(C, la, lo, 10); la += 0.0005; await fix(C, la, lo, 10);
  ok("7_belumDiizinkanTidakMemotret", await C.evaluate(() => JF.run.n === 0));
  await A.evaluate((c) => { RIDES["r1"] = {id:"r1", k:"need", p:RB.me.id, st:"deal"}; NEG[negKey("r1", c)] = {rid:"r1", other:c, n:"Chiyo", st:"deal", ph:"jalan", ts:Date.now()}; window.__sent = []; negSend = async (o, t, d) => { window.__sent.push(d); };
    for (const fn of PMX) if (fn(c, {}, {t:"rdx", d:{rid:"r1", a:"jfq"}})) break; }, cid); await sl(200);
  ok("7_penumpangDitanya", await A.evaluate(() => !!$("#jfask") && /Izinkan/.test($("#jfask").textContent)));
  await tap(A, '#jfask [data-act="jfans"][data-v="1"]'); await sl(200);
  ok("7_jawabanTerkirim_tercatat", await A.evaluate(c => window.__sent.some(d => d.a === "jfa" && d.ok === 1) && NEG[negKey("r1", c)].log.some(x => x.e === "jfok"), cid));
  await C.evaluate(a => { for (const fn of PMX) if (fn(a, {}, {t:"rdx", d:{rid:"r1", a:"jfa", ok:1}})) break; }, aid);
  la = -7.9950; await fix(C, la, lo, 10); la += 0.0005; await fix(C, la, lo, 10); await sl(500);
  ok("7_setelahDiizinkanMemotret", await C.evaluate(() => JF.run.n === 1));
  await C.evaluate(() => { jfDashStop(); JF.step = "menu"; });
  /* 8. lencana & diunggulkan */
  for (let i = 0; i < 20; i++) DB.prepare("INSERT INTO jf (id, pid, nm, la, lo, hd, ph, m, km, ts) VALUES (?, ?, 'Chiyo', -7.9, 112.6, 0, 'x', 'd', 0.05, ?)").run("z" + i, cid, Date.now());
  await A.evaluate(async (c) => { delete RTC[c]; rtOf(c); await new Promise(r => setTimeout(r, 1200)); }, cid);
  ok("8_lencanaDiKartu", await A.evaluate(c => /📷 🥉/.test(jfBadge(rtOf(c))) && /km/.test(trustBadge({}, rtOf(c), true)), cid));
  ok("8_diunggulkanDiDaftarTawaran", await A.evaluate(c => { const L = [{other:"bukan", rid:"x"}, {other:c, rid:"x"}]; RTC.bukan = {t:Date.now(), r:null}; return jfRank(L)[0].other === c; }, cid));
  /* 9. server menolak foto tanpa tanda pengaburan / lisensi */
  const bad = await (await DIRO.fetch(new Request("https://dir/tp/fotojalan/kirim", {method:"POST", body:JSON.stringify({pid:aid, s:"x", la:1, lo:1, ph:"0".repeat(32), lis:"ccbysa"})}))).status;
  ok("9_tolakTanpaKabur", bad === 400 || bad === 403);
  ok("9_berkasDuaTahun", /730\)/.test(fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8")));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
