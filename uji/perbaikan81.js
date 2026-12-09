// Uji v81: tahap Tinjau → Datang jemput → Tiba → Jalan → Selesai, rute alternatif, lokasi pengemudi, kode jemput, uji bayar & QRIS, lapor dua arah + peringatan, bensin, titik berhenti, catatan kejadian. (kerangka uji v80)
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
/* v106: tombol bantuan ada di «Detail & bantuan» yang dilipat — buka dulu seperti pengguna */
const clk = async (P, sel, o) => { await P.evaluate(s => { const e = document.querySelector(s); if (e){ let d = e.closest("details"); while (d){ d.open = true; d = d.parentElement && d.parentElement.closest("details"); } e.scrollIntoView({block:"center"}); if (e.matches('[data-act="tjend"],[data-act="tjnoshow"],[data-act="rdcancel"],[data-act="rdrej"],[data-act="rdblock"]')) e.dataset.held = String(Date.now()); } }, sel).catch(() => {}); return P.click(sel, o); };
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t81.mjs", src); const W = await import("/tmp/_wk_t81.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8881, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8881", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8881/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.02, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  for (const P of [A, C]) await P.evaluate(() => { window.__toasts = []; const o = toast; toast = function(s){ window.__toasts.push(String(s)); return o.apply(this, arguments); };
    phPick = async () => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#36c"; g.fillRect(0, 0, 400, 300); const b = await new Promise(r => c.toBlob(r, "image/png")); return new File([b], "f.png", {type:"image/png"}); }; });
  const backdate = () => DB.prepare("UPDATE au SET ts = ?").run(Date.now() - 3 * 86400000);
  /* 1. profil pengemudi: QRIS dibaca & dicek, rekening, foto kendaraan/STNK/bersama */
  const qi = await C.evaluate(() => { const tlv = (id, v) => id + String(v.length).padStart(2, "0") + v;
    let q = tlv("00", "01") + tlv("01", "11") + tlv("51", tlv("00", "ID.CO.QRIS.WWW") + tlv("02", "ID1020000000001")) + tlv("52", "4121") + tlv("53", "360") + tlv("58", "ID") + tlv("59", "CHIYO MOTOR") + tlv("60", "MALANG") + "6304"; q += crc16(q);
    RB.me.veh = {t:"motor", mk:"Honda Beat", cl:"Hitam", pl:"N 1234 AB", cap:1, fac:["helm"], ft:"bensin"}; RB.pay = {m:["cash", "qr", "tf"], qr:q, bn:"BRI", ac:"0123456789", an:"Chiyo"}; saveRB();
    const bad = qrInfo(q.slice(0, -1) + (q.slice(-1) === "0" ? "1" : "0")); return {i:qrInfo(q), bad:bad && bad.ok}; });
  ok("1_qrisTerbaca", qi.i && qi.i.scheme === "QRIS" && qi.i.n === "CHIYO MOTOR" && qi.i.c === "MALANG" && qi.i.ok === true && qi.i.nmid === "ID1020000000001");
  ok("1_qrisRusakTerdeteksi", qi.bad === false);
  await C.evaluate(() => { view = "set"; setPage = "prof"; try { render(); } catch(e){} }); await sl(200);
  const prof = await C.evaluate(() => setPageHTML("prof"));
  ok("1_profilBayarFoto", /data-act="pfphadd" data-k="v"/.test(prof) && /data-act="pfphadd" data-k="s"/.test(prof) && /pfpay/.test(prof) && /CHIYO MOTOR/.test(prof) && /id="pfkml"/.test(prof));
  await C.evaluate(() => { document.body.insertAdjacentHTML("beforeend", `<div id="__p">${setPageHTML("prof")}</div>`); });
  await clk(C, '#__p [data-act="pfphadd"][data-k="v"]'); await sl(900);
  await C.evaluate(() => document.querySelector('#__p [data-act="pfphadd"][data-k="s"]').click()); await C.waitForSelector("#redact", {timeout:8000}).catch(() => {});
  ok("1_stnkDitutupDulu", await C.evaluate(() => !!$("#redact")));
  await clk(C, '#redact [data-r="ok"]'); await sl(900);
  await C.evaluate(() => { const x = $("#__p"); if (x) x.remove(); });
  ok("1_fotoTersimpan", await C.evaluate(() => /^[0-9a-f]{32}$/.test(RB.me.veh.ph.v) && /^[0-9a-f]{32}$/.test(RB.me.veh.ph.s)));
  /* 2. A: formulir — bensin & titik berhenti */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; RDF.fs = {la:-7.9340, lo:112.6516}; rdRoute(); }); await sl(900);
  await A.type("#rdpr", "1000"); await sl(200);
  ok("2_bensinDiPanel", await A.evaluate(() => /biaya bensin pengemudi/.test(($("#rdfare .rdfuel") || {}).textContent || "")));
  ok("2_peringatanDiBawahBensin", await A.evaluate(() => /di bawah biaya bensin/.test(($("#rdfare .rdfuel") || {}).textContent || "")));
  await A.evaluate(() => { $("#rdpr").value = "20000"; rdFarePanel(); });
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  ok("2_titikBerhentiTersimpan", await A.evaluate(() => { const m = rdMine(); return !!(m && m.fp && m.fp.s && RB.rdEx && RB.rdEx[m.id] && RB.rdEx[m.id].fr); }));
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(800);
  const cc = await C.evaluate(() => (document.querySelector("#rdlist .rdcard") || {}).textContent || "");
  ok("2_kartuBensinBersih", /⛽/.test(cc) && /bersih/.test(cc));
  ok("2_kartuJalanKaki", /kendaraan berhenti ± \d+ m/.test(cc));
  /* 3. tawar → sepakat → Tinjau */
  await clk(C, '#rdlist [data-act="rdoffer"]'); await sl(300);
  await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  await clk(A, '[data-act="rdacc"]'); await sl(3500);
  const st = await Promise.all([A, C].map(P => P.evaluate(() => { const g = Object.values(NEG)[0]; return g && g.ph; })));
  ok("3_keduanyaTinjau", st[0] === "tinjau" && st[1] === "tinjau");
  await A.evaluate(() => { view = "ride"; render(); }); await C.evaluate(() => { view = "ride"; render(); }); await sl(1200);
  const ta = await A.evaluate(() => (document.querySelector(".rdneg.deal") || {}).innerHTML || "");
  ok("3_tahapDanPeta", /tjstep/.test(ta) && /class="tjmap"/.test(ta));
  ok("3_ruteAlternatif", /data-act="tjrt"[^>]*data-i="1"/.test(ta));
  ok("3_fotoKendaraanUntukPenumpang", /data-act="phv"[^>]*data-cap="Foto kendaraan/.test(ta) && /STNK/.test(ta));
  ok("3_caraBayarQrRekening", /data-act="tjqr"/.test(ta) && /0123456789/.test(ta) && /CHIYO MOTOR/.test(ta));
  ok("3_tombolPenumpang", /data-act="tjgo"/.test(ta) && /data-act="tjno"/.test(ta) && /data-act="tjre"/.test(ta));
  { const el = await A.$(".rdneg.deal .tjbox"); if (el) await el.screenshot({path:"/tmp/s81tinjau.png"}); }
  ok("3_belumAdaTombolNilai", !/data-act="rtopen"/.test(ta));
  const tc = await C.evaluate(() => (document.querySelector(".rdneg.deal") || {}).innerHTML || "");
  ok("3_pengemudiMenunggu_izinLokasi", /tjWaitPax|Menunggu penumpang/.test(tc) && /data-act="tjlocok"/.test(tc) && !/data-act="tjgo"/.test(tc));
  /* 4. lokasi pengemudi, pilih rute, uji bayar, tampilkan QR */
  await clk(C, '[data-act="tjlocok"]'); await sl(200);
  await C.evaluate(() => { const g = Object.values(NEG)[0]; rx(g, "loc", {la:-7.95, lo:112.6516}); }); await sl(1500);
  ok("4_posisiPengemudiTerlihat", await A.evaluate(() => /Pengemudi ± /.test((document.querySelector(".tjinfo") || {}).textContent || "")));
  await clk(A, '[data-act="tjrt"][data-i="1"]'); await sl(1500);
  ok("4_ruteTerkirimKePengemudi", await C.evaluate(() => { const g = Object.values(NEG)[0]; return g.rt && g.rt.km === 5.6; }));
  await clk(A, '[data-act="tjqr"]'); await sl(300);
  ok("4_qrDitampilkan", await A.evaluate(() => !!$("#phview .tjqrimg")));
  await clk(A, '#phview [data-act="phx"]'); await sl(100);
  await clk(A, '[data-act="tjuji"]'); await sl(1800);
  await C.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("4_pengemudiDitanyaUji", await C.evaluate(() => !!document.querySelector('[data-act="tjujiok"]')));
  await clk(C, '[data-act="tjujiok"]'); await sl(1800);
  ok("4_ujiMasuk", await A.evaluate(() => /Uji bayar Rp1.000 sudah masuk/.test((document.querySelector(".tjuji") || {}).textContent || "")));
  /* 5. datang jemput → tiba → kode → jalan → selesai */
  await clk(A, '[data-act="tjgo"]'); await sl(1800);
  ok("5_jemput", (await C.evaluate(() => Object.values(NEG)[0].ph)) === "jemput" && await C.evaluate(() => window.__toasts.some(t => /meminta Anda datang menjemput/.test(t))));
  await C.evaluate(() => { const g = Object.values(NEG)[0]; rx(g, "loc", {la:-7.94, lo:112.6516}); }); await sl(1200);
  ok("5_aturanBatalJarak", await A.evaluate(() => /mengganti jarak/.test((document.querySelector(".tjbox") || {}).textContent || "") && Object.values(NEG)[0].dkm > 0));
  await C.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await clk(C, '[data-act="tjarr"]'); await sl(1800);
  const code = await A.evaluate(() => { render(); return Object.values(NEG)[0].code; });
  ok("5_kodeDiPenumpang", /^\d{4}$/.test(code) && await A.evaluate(c => ($(".tjcode b") || {}).textContent === c, code));
  await C.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await C.type("#tjcode", code === "1111" ? "2222" : "1111"); await clk(C, '[data-act="tjstart"]'); await sl(500);
  ok("5_kodeSalahDitolak", await C.evaluate(() => Object.values(NEG)[0].ph === "tiba" && window.__toasts.some(t => /Kode salah/.test(t))));
  await C.evaluate(() => { $("#tjcode").value = ""; }); await C.type("#tjcode", code); await clk(C, '[data-act="tjstart"]'); await sl(1800);
  ok("5_jalan", (await A.evaluate(() => Object.values(NEG)[0].ph)) === "jalan");
  await C.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await clk(C, '[data-act="tjend"]'); await sl(600);
  ok("5_selesaiJauhDitanya", await C.evaluate(() => !!$("#tjfar")));
  await C.select("#tjfar", "macet"); await C.evaluate(() => document.querySelector("form[data-tjend]").requestSubmit()); await sl(2200);
  ok("5_selesaiBerdua", (await A.evaluate(() => Object.values(NEG)[0].ph)) === "selesai" && (await C.evaluate(() => Object.values(NEG)[0].ph)) === "selesai");
  const tj = DB.prepare("SELECT COUNT(*) AS c FROM tj").get().c;
  ok("5_perjalananTercatatServer", tj === 2);
  /* 6. bayar, nilai (≤2 wajib alasan), log */
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await clk(A, '[data-act="tjpaid"]'); await sl(1500);
  ok("6_konfirmasiBayar", await C.evaluate(() => Object.values(NEG)[0].paidT === 1));
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200);
  ok("6_tombolNilaiMuncul", await A.evaluate(() => !!document.querySelector('[data-act="rtopen"],[data-act="rdratego"]')));
  await clk(A, '[data-act="rtopen"],[data-act="rdratego"]'); await sl(200);
  await A.evaluate(() => { document.querySelector('input[name="rtst"][value="2"]').checked = true; document.querySelector("form[data-rtform]").requestSubmit(); }); await sl(600);
  ok("6_nilaiRendahWajibAlasan", await A.evaluate(() => window.__toasts.some(t => /wajib disertai alasan/.test(t)) && !Object.values(NEG)[0].rated));
  await A.evaluate(() => closeShow());
  const lg = await A.evaluate(() => (document.querySelector(".tjlog") || {}).textContent || "");
  ok("6_catatanKejadian", /Sepakat/.test(lg) && /Uji bayar/.test(lg) && /Datang jemput/.test(lg) && /Kode jemput cocok/.test(lg));
  /* 7. lapor + peringatan publik (≥2 pelapor) + tanggapan */
  await A.evaluate(() => document.querySelector('[data-act="tjlap"]').click()); await sl(200);   /* v100: klik langsung — pesan singkat (toast) bisa menutupi tombol */
  await A.select("#lpwhy", "plat"); await A.evaluate(() => document.querySelector("form[data-tjlap]").requestSubmit()); await sl(800);
  ok("7_laporTersimpan", DB.prepare("SELECT COUNT(*) AS c FROM lr").get().c === 1);
  const cpid = await pid(C);
  const fake = async (who) => (await DIRO.fetch(new Request("https://dir/tp/lapor/tambah", {method:"POST", body:JSON.stringify({pid:who, s:"rahasia-" + who, to:cpid, rid:"x" + who, why:"plat"})}))).status;
  ok("7_pelaporKedua", await fake("zz" + "2".repeat(20)) === 200);
  const v1 = await A.evaluate(async p => (await dirPost("tp/nilai/lihat", {p:[p]})).j.r[p], cpid);
  ok("7_belumTampilAkunBaru", !v1 || !v1.w);
  backdate();
  const v2 = await A.evaluate(async p => (await dirPost("tp/nilai/lihat", {p:[p], full:1})).j.r[p], cpid);
  ok("7_peringatanTampil", v2 && v2.wn === 2 && v2.w.plat === 2 && v2.c === 1);
  await C.evaluate(() => { delete RTC[RB.me.id]; rtOf(RB.me.id); }); await sl(800);
  ok("7_dilaporBisaMenanggapi", await C.evaluate(() => /pftgsend/.test(setPageHTML("prof"))));
  await C.evaluate(async () => { document.body.insertAdjacentHTML("beforeend", `<div id="__p">${setPageHTML("prof")}</div>`); $("#pftg").value = "Pelat sudah diganti, STNK baru"; });
  await clk(C, '#__p [data-act="pftgsend"]'); await sl(800);
  const v3 = await A.evaluate(async p => (await dirPost("tp/nilai/lihat", {p:[p]})).j.r[p], cpid);
  ok("7_tanggapanTampil", v3 && /Pelat sudah diganti/.test(v3.tg || ""));
  /* 8. istirahat pengemudi */
  await C.evaluate(() => { RB.drv = null; drvAdd(3.2 * 3600e3); });
  ok("8_pengingatIstirahat", await C.evaluate(() => window.__toasts.some(t => /Istirahat sejenak/.test(t))));
  await A.screenshot({path:"/tmp/s81a.png"}); await C.screenshot({path:"/tmp/s81c.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
