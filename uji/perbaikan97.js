// Uji v97: sensor kantuk wajib untuk perjalanan berpenumpang (cek 10 detik, peringatan, penumpang diberi tahu).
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
    fs.writeFileSync("/tmp/_wk_t97.mjs", src); const W = await import("/tmp/_wk_t97.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8897, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8897", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8897/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  await A.evaluate(async () => { RB.me.name = "Dodi"; RB.me.veh = {t:"mobil"}; saveRB();
    window.__kt = []; window.__ns = []; window.TINKantuk = {available:() => true, start(c){ window.__kt.push(JSON.parse(c)); return window.__ktRes || "ok"; }, stop(){ window.__kt.push("stop"); setTimeout(() => kantukIn(JSON.stringify({st:"off"})), 10); }, quiet(){ window.__kt.push("quiet"); }, running:() => false};
    negSend = async (to, t, d) => { window.__ns.push([to, t, d]); return true; }; });
  const kin = (P, o) => P.evaluate(o => kantukIn(JSON.stringify(o)), o);
  /* 1. menyalakan "Sedang menerima order" → cek 10 detik dulu */
  await A.evaluate(() => { document.body.insertAdjacentHTML("beforeend", '<input type="checkbox" id="pfdrvon">'); }); await tap(A, "#pfdrvon"); await sl(200);
  ok("1_tertahanCekDulu", await A.evaluate(() => !$("#pfdrvon").checked && !RB.drvOn && !!$("#ktov") && /Sebelum menerima order penumpang/.test($("#ktov").textContent) && /bukan alat medis/.test($("#ktov").textContent)));
  await tap(A, '[data-act="ktgo"]'); await sl(300);
  ok("1_mulaiCek", await A.evaluate(() => { const c = window.__kt[window.__kt.length - 1]; return c.m === "cek" && c.lanjut === 0 && /Anda tampak mengantuk/.test(c.t2) && !!$("#ktcnt"); }));
  await kin(A, {st:"nf"}); await sl(50);
  ok("1_wajahTakTerlihat", await A.evaluate(() => /Wajah tidak terlihat/.test($("#ktmsg").textContent)));
  await kin(A, {st:"cek_gagal", why:"mata"}); await sl(100);
  ok("1_gagalDenganAlasan", await A.evaluate(() => /Lepas kacamata hitam/.test($("#ktov").textContent) && !!$('#ktov [data-act="ktgo"]') && !$("#pfdrvon").checked));
  await tap(A, '[data-act="ktgo"]'); await sl(100); await kin(A, {st:"cek_ok", m:"cek", b:88}); await sl(1300);
  ok("1_lolosLaluMenyala", await A.evaluate(() => !$("#ktov") && $("#pfdrvon").checked && RB.drvOn === 1 && KT.okTs > 0 && !KT.run));
  /* izin kamera */
  await A.evaluate(() => { window.__ktRes = "izin"; KT.okTs = 0; ktOpen({}); }); await tap(A, '[data-act="ktgo"]'); await sl(100);
  ok("1_mintaIzinKamera", await A.evaluate(() => /Izinkan akses kamera/.test($("#ktov").textContent)));
  await A.evaluate(() => { window.__ktRes = "ok"; ktClose(); });
  /* 2. mulai perjalanan berpenumpang → wajib cek, lalu sensor menemani */
  const key = await A.evaluate(async () => { const rid = "r97a"; RIDES[rid] = {id:rid, k:"need", p:"P1", sv:"orang", fr:{la:-7.93, lo:112.65, t:"Jl. A"}, to:{la:-7.97, lo:112.63, t:"Stasiun"}, ts:Date.now(), st:"open"};
    const k = negKey(rid, "P1"); NEG[k] = {rid, other:"P1", n:"Pani", ph:"tiba", phTs:Date.now(), ch:await sha(rid + "|1234"), log:[], st:"ok"}; rdSave();
    document.body.insertAdjacentHTML("beforeend", `<div id="tjtest">${phPanel(NEG[k])}</div>`); return k; });
  ok("2_panelWajibCek", await A.evaluate(() => !!document.querySelector("#tjtest .ktneed [data-act='ktcek']") && /Wajib sebelum mulai/.test($("#tjtest").textContent)));
  await A.evaluate(() => { $("#tjcode").value = "1234"; }); await tap(A, '#tjtest [data-act="tjstart"]'); await sl(300);
  ok("2_mulaiTertahan", await A.evaluate(k => NEG[k].ph === "tiba" && !!$("#ktov") && /Sebelum mulai mengantar/.test($("#ktov").textContent), key));
  await tap(A, '[data-act="ktgo"]'); await sl(100);
  ok("2_cekLanjutJalan", await A.evaluate(() => window.__kt[window.__kt.length - 1].lanjut === 1));
  await kin(A, {st:"cek_ok", m:"jalan", b:85}); await sl(1800);
  ok("2_lolosLaluMulai", await A.evaluate(k => KT.run === 1 && NEG[k].ph === "jalan" && !$("#ktov"), key));
  ok("2_penumpangDiberiTahu", await A.evaluate(k => window.__ns.some(x => x[0] === "P1" && x[1] === "rdx" && x[2].a === "kt" && x[2].on === 1) && NEG[k].ktSent === 1, key));
  ok("2_panelSensorAktif", await A.evaluate(k => /Sensor kantuk aktif/.test(phPanel(NEG[k])) && !/ktneed/.test(phPanel(NEG[k])), key));
  /* 3. peringatan */
  await kin(A, {st:"l1"}); await sl(50);
  ok("3_tandaLelah", await A.evaluate(() => /Tanda lelah/.test($("#ktwarn").textContent) && !window.__ns.some(x => x[2] && x[2].a === "kt" && x[2].lv)));
  await kin(A, {st:"l2"}); await sl(100);
  ok("3_istirahat_penumpangTahu", await A.evaluate(() => /Berhenti & istirahat/.test($("#ktwarn").textContent) && window.__ns.some(x => x[0] === "P1" && x[2].a === "kt" && x[2].lv === 2)));
  await kin(A, {st:"l3"}); await sl(50);
  ok("3_alarmBangun", await A.evaluate(() => /BANGUN/.test($("#ktwarn").textContent) && !!$('[data-act="ktawake"]')));
  await tap(A, '[data-act="ktawake"]'); await sl(50);
  ok("3_sayaBangun", await A.evaluate(() => !$("#ktwarn") && window.__kt.includes("quiet")));
  await A.evaluate(() => { RB.ktPax = 0; window.__ns = []; }); await kin(A, {st:"l2"}); await sl(50);
  ok("3_penumpangTidakDiberiTahuBilaDimatikan", await A.evaluate(() => !window.__ns.some(x => x[2] && x[2].a === "kt")));
  await A.evaluate(() => { RB.ktPax = 1; ktWarnOff(); });
  /* 4. mode dasbor mengalah */
  ok("4_dasborDitolak", await A.evaluate(() => { jfDashStart(); return !JF.run; }));
  /* 5. perjalanan lain saat sensor aktif: tanpa cek ulang; selesai → sensor berhenti */
  const key2 = await A.evaluate(async () => { const rid = "r97b"; RIDES[rid] = {id:rid, k:"need", p:"P2", sv:"orang", fr:{la:-7.93, lo:112.65, t:"A"}, to:{la:-7.97, lo:112.63, t:"B"}, ts:Date.now()};
    const k = negKey(rid, "P2"); NEG[k] = {rid, other:"P2", n:"Q", ph:"tiba", ch:await sha(rid + "|5555"), log:[], st:"ok"}; $("#tjtest").innerHTML = phPanel(NEG[k]); $("#tjcode").value = "5555"; return k; });
  await tap(A, '#tjtest [data-act="tjstart"]'); await sl(400);
  ok("5_tanpaCekUlang", await A.evaluate(k => NEG[k].ph === "jalan" && !$("#ktov"), key2));
  await A.evaluate(k => { phSet(NEG[k], "selesai"); }, key2); await sl(50);
  ok("5_masihAdaPerjalanan_tetapMenyala", await A.evaluate(() => KT.run === 1 && !window.__kt.includes("stop")));
  await A.evaluate(k => { phSet(NEG[k], "selesai"); }, key); await sl(50);
  ok("5_semuaSelesai_berhenti", await A.evaluate(() => KT.run === 0 && window.__kt.includes("stop")));
  /* 6. order barang tidak memerlukan sensor */
  ok("6_barangBebas", await A.evaluate(async () => { const rid = "r97c"; RIDES[rid] = {id:rid, k:"need", p:"P3", sv:"barang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; const k = negKey(rid, "P3");
    NEG[k] = {rid, other:"P3", ph:"tiba", ch:await sha(rid + "|1111"), log:[], st:"ok"}; KT.okTs = 0; $("#tjtest").innerHTML = phPanel(NEG[k]); const nb = !/ktneed/.test($("#tjtest").innerHTML);
    $("#tjcode").value = "1111"; document.querySelector('#tjtest [data-act="tjstart"]').click(); await new Promise(r => setTimeout(r, 400)); return nb && !$("#ktov") && NEG[k].ph === "jalan"; }));
  /* 7. menerima order penumpang (pengemudi) → cek dulu bila belum segar */
  await A.evaluate(async () => { const rid = "r97d"; RIDES[rid] = {id:rid, k:"need", p:"P4", sv:"orang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; const k = negKey(rid, "P4"); NEG[k] = {rid, other:"P4", ph:"", log:[], hist:[{pr:"10000"}], st:"open"};
    KT.okTs = 0; KT.run = 0; document.body.insertAdjacentHTML("beforeend", `<button id="acc97" data-act="rdacc" data-k="${k}">ok</button>`); });
  await tap(A, "#acc97"); await sl(200);
  ok("7_terimaTertahan", await A.evaluate(() => !!$("#ktov") && /Sebelum menerima order/.test($("#ktov").textContent)));
  await tap(A, '[data-act="ktgo"]'); await kin(A, {st:"cek_ok", m:"cek"}); await sl(1300);
  ok("7_lolosLaluDiteruskan", await A.evaluate(() => !$("#ktov") && !$("#acc97").dataset.kt));
  /* 8. sisi penumpang */
  await A.evaluate(() => { const rid = "r97e"; RIDES[rid] = {id:rid, k:"need", p:RB.me.id, sv:"orang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; NEG[negKey(rid, "D1")] = {rid, other:"D1", ph:"jalan", log:[], st:"ok"};
    pmExtra("D1", {}, {t:"rdx", d:{rid, a:"kt", on:1}}); });
  ok("8_penumpangLihatAktif", await A.evaluate(() => /Sensor kantuk pengemudi aktif/.test(phPanel(NEG[negKey("r97e", "D1")]))));
  await A.evaluate(() => pmExtra("D1", {}, {t:"rdx", d:{rid:"r97e", a:"kt", lv:3}}));
  ok("8_penumpangDiberiTahuMengantuk", await A.evaluate(() => { const h = phPanel(NEG[negKey("r97e", "D1")]); return /Pengemudi tampak mengantuk/.test(h) && /tombol darurat/.test(h); }));
  /* 10. kendala HP: boleh lanjut tanpa sensor, penumpang diberi tahu; wajah/mata tidak terlihat tetap menahan */
  const key5 = await A.evaluate(async () => { const rid = "r97f"; RIDES[rid] = {id:rid, k:"need", p:"P5", sv:"orang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; const k = negKey(rid, "P5");
    NEG[k] = {rid, other:"P5", ph:"tiba", ch:await sha(rid + "|2222"), log:[], st:"ok"}; KT.run = 0; KT.okTs = 0; window.__ns = []; $("#tjtest").innerHTML = phPanel(NEG[k]); $("#tjcode").value = "2222"; return k; });
  await tap(A, '#tjtest [data-act="tjstart"]'); await sl(200); await tap(A, '[data-act="ktgo"]'); await kin(A, {st:"cek_gagal", why:"mata"}); await sl(100);
  ok("10_mataTetapMenahan", await A.evaluate(k => !$('[data-act="ktskip"]') && NEG[k].ph === "tiba", key5));
  await kin(A, {st:"kamera_dipakai"}); await sl(100);
  ok("10_kendalaHPBolehLanjut", await A.evaluate(() => !!$('[data-act="ktskip"]') && /laporkan lewat/.test($("#ktov").textContent)));
  await tap(A, '[data-act="ktskip"]'); await sl(500);
  ok("10_mulaiDanPenumpangTahu", await A.evaluate(k => NEG[k].ph === "jalan" && !$("#ktov") && window.__ns.some(x => x[0] === "P5" && x[2].a === "kt" && x[2].skip === 1) && /kendala HP/.test(phPanel(NEG[k])), key5));
  await A.evaluate(() => { const rid = "r97g"; RIDES[rid] = {id:rid, k:"need", p:RB.me.id, sv:"orang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; NEG[negKey(rid, "D2")] = {rid, other:"D2", ph:"jalan", log:[], st:"ok"}; pmExtra("D2", {}, {t:"rdx", d:{rid, a:"kt", skip:1}}); });
  ok("10_penumpangLihatTidakAktif", await A.evaluate(() => /tidak berjalan di HP pengemudi/.test(phPanel(NEG[negKey("r97g", "D2")]))));
  /* 9. versi situs (tanpa aplikasi Android) */
  await A.evaluate(() => { delete window.TINKantuk; KT.okTs = 0; KT.run = 0; ktOpen({lanjut:1}); });
  ok("9_situsArahkanKeAplikasi", await A.evaluate(() => /hanya ada di aplikasi Android/.test($("#ktov").textContent) && !!$('#ktov a[href$="/unduh/TalkItNow.apk"]')));
  await A.evaluate(() => { ktClose(); RIDES.r97h = {id:"r97h", k:"need", p:"P9", sv:"orang", fr:{la:1, lo:1}, to:{la:2, lo:2}}; RIDES.r97i = {id:"r97i", k:"need", p:"P9", sv:"barang", fr:{la:1, lo:1}, to:{la:2, lo:2}};
    document.body.insertAdjacentHTML("beforeend", '<button id="of97" data-act="rdoffer" data-id="r97h">x</button><button id="of97b" data-act="rdoffer" data-id="r97i">y</button>'); });
  await tap(A, "#of97"); await sl(200);
  ok("9_situsTawarPenumpangDiarahkan", await A.evaluate(() => !!$("#ktov") && /hanya ada di aplikasi Android/.test($("#ktov").textContent)));
  await A.evaluate(() => ktClose()); await tap(A, "#of97b"); await sl(200);
  ok("9_situsTawarBarangBebas", await A.evaluate(() => !$("#ktov")));
  await A.evaluate(() => { ktClose(); closeShow && closeShow(); });
  ok("9_supportTahu", await A.evaluate(() => SUPKB.some(k => k.id === "kantuk")));
  ok("9_riwayat", await A.evaluate(async () => { const j = await (await fetch("/riwayat.json")).json(); return j.r[0].v === +APP_VER; }));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
