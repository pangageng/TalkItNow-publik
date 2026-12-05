// Uji v73: pesan galat Sekitar tanpa internet (8007) — (kerangka dari uji v72): kartu 📶 di Pengaturan → Sambungan & baterai, uji layanan dorong, status Internet terisi,
// juru bahasa mobil: bahasa saya bisa dipilih + tukar + diingat.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8873, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]});
  const ctx = await br.createBrowserContext(), p = await ctx.newPage(), log = [], R = {}, ok = (k, v) => { R[k] = v; };
  await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
  p.on("pageerror", e => log.push("ERROR: " + e.message));
  p.on("dialog", d => d.accept());
  await p.evaluateOnNewDocument(() => {
    window.__cmd = []; window.__uji = {ok:1, step:"send", code:200}; window.__got = 0; window.__lbl = null;
    window.TINTools = {
      juru(j){ window.__cmd.push(JSON.parse(j)); return true; }, juruState: () => "them", juruLog: () => "[]",
      fcmInit(){ return true; }, fcmReady: () => true, fcmTok: () => "tok-uji-1234567890abcdef", fcmGot: () => window.__got, fcmLbl(t, d){ window.__lbl = [t, d]; },
      siagaRunning: () => true, openSys(k){ window.__sys = k; }, batteryOk: () => true, standby(){}, keepAlive(){}, autostart(){}, takePending: () => ""
    };
    const rf = window.fetch.bind(window);
    window.fetch = async (u, o) => { u = String(u);
      if (u.endsWith("/fcm/uji")){ window.__ujiBody = o && o.body; const r = window.__uji; if (r.ok) setTimeout(() => { window.__got = Date.now(); }, 900); return {ok:true, json: async () => r}; }
      if (u.endsWith("/fcm/cfg")) return {ok:true, json: async () => ({})};
      if (u.startsWith("data:") || u.startsWith("http://localhost")) return rf(u, o);
      return {ok:true, json: async () => ({v:0})}; };
    window.TINMesh = {available:() => true, start(){ window.__mstart = (window.__mstart||0)+1; }, stop(){ window.__mstop = (window.__mstop||0)+1; }, notify(){}, peers:() => 0, send(){}};
    class FakeWS { constructor(){ this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 30); } send(){} close(){ this.readyState = 3; } }
    window.WebSocket = FakeWS;
  });
  await p.goto("http://localhost:8873/index.html", {waitUntil:"load"}); await sl(600);
  await p.evaluate(() => { RB.ct = {x1:{n:"Budi"}}; RB.gs = RB.gs || {}; RB.mesh = true; RB.bgAutoDone = 1; saveRB(); window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; });
  await p.evaluate(() => meshErr("8007: STATUS_RADIO_ERROR"));
  const t1 = await p.evaluate(() => window.__t.slice());
  ok("1_kalimatJelas_tanpaKodeTeknis", t1.length === 1 && /Bluetooth\/Wi-Fi/.test(t1[0]) && !/STATUS_RADIO/.test(t1[0]) && !/Izinkan Perangkat sekitar/.test(t1[0]) && /tetap jalan/.test(t1[0]));
  await p.evaluate(() => { meshErr("8007: STATUS_RADIO_ERROR"); meshErr("8007: STATUS_RADIO_ERROR"); });
  ok("2_tidakBerulang", await p.evaluate(() => window.__t.length === 1));
  await p.evaluate(() => meshErr("8002: STATUS_ALREADY_ADVERTISING"));
  ok("3_sudahBerjalan_diabaikan", await p.evaluate(() => window.__t.length === 1 && MESHERR.k === "radio"));
  await p.evaluate(() => { view = "lang"; setPg = "net"; render(); }); await sl(500);
  ok("4_kotakPenjelasanDiPengaturan", await p.evaluate(() => !!document.querySelector("#setpage .mrbox") && !!document.querySelector('#setpage .mrbox [data-act="mrsys"][data-k="bt"]') && !!document.querySelector('#setpage .mrbox [data-act="meshoff"]')));
  ok("4_statusSekitarJelas", await p.evaluate(() => /Bluetooth\/Wi-Fi mati/.test($("#jnear").textContent)));
  await p.click('#setpage [data-act="mrsys"]'); await sl(100);
  ok("5_bukaBluetooth", await p.evaluate(() => window.__sys === "bt"));
  await p.click('#setpage [data-act="mrretry"]'); await sl(1000);
  ok("6_cobaLagi", await p.evaluate(() => window.__mstop >= 1 && !document.querySelector("#setpage .mrbox")));
  await p.evaluate(() => meshErr("8032: STATUS_MISSING_PERMISSION_BLUETOOTH")); await p.evaluate(() => render()); await sl(300);
  ok("7_izin_kalimatIzin", await p.evaluate(() => window.__t.some(t => /izin Perangkat sekitar/.test(t)) && !!document.querySelector('#setpage [data-act="mrsys"][data-k="app"]')));
  await p.evaluate(() => window.meshPeers("2|bt")); await p.evaluate(() => render()); await sl(300);
  ok("8_tersambung_kotakHilang", await p.evaluate(() => !document.querySelector("#setpage .mrbox")));
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
