// Uji v113 (usulan pengguna 9, 13 & 15 Des 2026): bahasa juru bahasa mobil bisa diganti (juga saat berjalan & untuk layar Android Auto),
// tujuan tulisan dicarikan titiknya untuk pengemudi, kotak hasil cari tempat tidak menyusut jadi satu baris, catatan teknis tidak dibanjiri tanda "sampai".
const puppeteer = require("puppeteer-core"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream"}); r.end(d); }); });
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => { await new Promise(r => srv.listen(8931, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]}); const R = {}, log = [];
  const p = await br.newPage(); p.on("pageerror", e => log.push(e.message)); p.on("dialog", d => d.accept());
  await p.emulate({viewport:{width:412, height:520, deviceScaleFactor:1, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
  await p.evaluateOnNewDocument(() => {
    window.__juru = []; window.__prep = []; window.__st = "off"; window.__cur = {me:"id-ID", them:"en-US"};
    window.TINTools = {juru(j){ window.__juru.push(JSON.parse(j)); return true; }, juruState:() => window.__st, juruLog:() => "[]", juruPrep(j){ window.__prep.push(JSON.parse(j)); }, juruCur:() => JSON.stringify(window.__cur),
      standby(){}, keepAlive(){}, batteryOk:() => true, siagaRunning:() => true, fcmReady:() => true, fcmTok:() => "t", fcmGot:() => 0, fcmLbl(){}, fcmInit(){ return true; }, autostart(){}, takePending:() => ""};
    window.__geo = 0;
    window.fetch = async u => { u = String(u); if (u.includes("/geo/cari")){ window.__geo++; return {ok:true, json: async () => Array.from({length:8}, (_, i) => ({n:"Perumahan Bulan Terang Utama blok " + (i + 1) + ", Kedungkandang, Kota Malang, Jawa Timur, Indonesia", la:-7.99 - i / 1000, lo:112.66}))}; }
      return {ok:true, json: async () => ({})}; };
    class W { constructor(){ this.readyState = 0; } send(){} close(){} } window.WebSocket = W; });
  await p.goto("http://localhost:8931/index.html", {waitUntil:"load"}); await sl(3800);
  /* 1. juru bahasa: bekal layar mobil berisi daftar bahasa & label */
  R.bekalMobil = await p.evaluate(() => { const b = window.__prep[window.__prep.length - 1]; return !!b && Array.isArray(b.lbl.langs) && b.lbl.langs.length > 5 && b.lbl.langs.some(x => x[0] === "ja-JP") && !!b.lbl.lgThem && !!b.lbl.themB && !("them" in b); });
  /* berjalan (dinyalakan dari mobil) → buka di HP: tampil berjalan + pilihan bahasa tetap ada */
  await p.evaluate(() => { window.__st = "them"; jmOpen(); }); await sl(300);
  R.pilihanSaatBerjalan = await p.evaluate(() => !!document.querySelector("#jmw #jmthem") && !!document.querySelector("#jmw #jmme") && !!document.querySelector('#jmw [data-act="jmstop"]'));
  await p.select("#jmthem", "ja"); await sl(300);
  R.gantiLangsungDipakai = await p.evaluate(() => { const c = window.__juru[window.__juru.length - 1] || {}; return c.cmd === "on" && c.them === "ja-JP" && c.me === "id-ID" && RB.jmThem === "ja"; });
  await p.evaluate(() => { window.__juru = []; document.querySelector('#jmw [data-act="jmxchg"]').click(); }); await sl(300);
  R.tukarLangsungDipakai = await p.evaluate(() => { const c = window.__juru[window.__juru.length - 1] || {}; return c.cmd === "on" && c.them === "id-ID" && c.me === "ja-JP"; });
  /* dipilih di layar mobil → HP ikut */
  await p.evaluate(() => { window.__cur = {me:"id-ID", them:"ar-SA"}; }); await sl(1800);
  R.ikutPilihanMobil = await p.evaluate(() => JM.them === "ar" && jmMeL() === "id" && document.querySelector("#jmthem").value === "ar");
  /* belum berjalan → ganti bahasa disiapkan untuk layar mobil (tanpa menyalakan) */
  await p.evaluate(() => { window.__st = "off"; jmClose(); JM.run = false; window.__juru = []; jmOpen(); }); await sl(300);
  await p.select("#jmthem", "ko"); await sl(300);
  R.belumBerjalanDisiapkan = await p.evaluate(() => { const b = window.__prep[window.__prep.length - 1]; return window.__juru.length === 0 && b.them === "ko-KR" && b.me === "id-ID"; });
  R.bantuan = await p.evaluate(() => /layar mobil/.test(SUPKB.find(x => x.id === "jurumobil").a) && !!document.querySelector("#jmw .jmaa5"));
  await p.evaluate(() => jmClose());
  /* 2. tujuan hanya tulisan → titik dicarikan & dikirim ke pengemudi */
  R.titikTujuan = await p.evaluate(async () => { const sent = []; negSend = async (o, t, d) => { sent.push([t, d]); return true; };
    RIDES.r113 = {id:"r113", k:"need", p:RB.me.id, fr:{t:"Stasiun Malang", la:-7.977, lo:112.637}, to:{t:"Perumahan bulan terang utama"}};
    const g = NEG[negKey("r113", "drv1")] = {rid:"r113", other:"drv1", n:"Pengemudi", st:"deal", ph:"jemput", hist:[]};
    await dstGuess(g); const pt = sent.find(x => x[0] === "rdx" && x[1].a === "pt");
    return !!pt && pt[1].to && Math.abs(pt[1].to.la + 7.99) < .01 && pt[1].fr && pt[1].fr.la === -7.977 && !!exOf(g).dest; });
  R.titikTidakDiulang = await p.evaluate(async () => { const n = window.__geo; await dstGuess(NEG[negKey("r113", "drv1")]); return window.__geo === n; });
  /* 3. kotak hasil cari tempat (layar pendek, mis. papan ketik terbuka) */
  await p.evaluate(() => { rpOpen("to"); $("#rpq").value = "bulan terang"; $("#rpq").focus(); $(".rpq").dispatchEvent(new Event("submit", {bubbles:true, cancelable:true})); }); await sl(800);
  R.hasilCariLega = await p.evaluate(() => { const b = $("#rpres"), h = b.getBoundingClientRect().height, row = b.querySelector(".rprow,.rprowb"); return !b.hidden && !!row && h >= 3 * row.getBoundingClientRect().height - 2 && h > 150; });
  R.papanKetikDitutup = await p.evaluate(() => document.activeElement !== $("#rpq"));
  R.tombolPakaiTetapAda = await p.evaluate(() => { const b = document.querySelector('#rdpick [data-act="rpok"]'); return !!b; });
  await p.evaluate(() => rpClose());
  /* 4. catatan teknis: kejadian kembar diringkas; pesan lama terputar ulang tidak dibalas tanda "sampai" lagi */
  R.catatanRingkas = await p.evaluate(() => { const n = DIAG.length; for (let i = 0; i < 40; i++) diagLog("in:rdak"); diagLog("v:ride"); const t = diagText(); return DIAG.length === n + 2 && /in:rdak ×40/.test(t) && /v:ride/.test(t); });
  R.tanpaBalasanUlang = await p.evaluate(async () => { const out = []; pmSend = async (to, inner) => { out.push(inner.t); return true; };
    const mk = (ak, ts) => [{to:RB.me.id, f:"drv1", n:"P", pk:"", ts}, {t:"rdo", d:{rid:"r113x", ak}, mid:"m" + ak}];
    const old = Date.now() - 3 * 3600e3; pmExtra("drv1", ...mk("lama1", old)); pmExtra("drv1", ...mk("lama1", old)); const a = out.length;    // pertama kali tetap dibalas, kembaran lama tidak
    pmExtra("drv1", ...mk("baru1", Date.now())); pmExtra("drv1", ...mk("baru1", Date.now())); return a === 1 && out.length === 3; });
  R.tanpaGalat = log.length === 0;
  console.log(JSON.stringify(R), log.join("\n")); await br.close(); srv.close(); process.exit(Object.values(R).every(Boolean) ? 0 : 1); })();
