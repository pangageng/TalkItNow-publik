// Uji v77: pilihan di Pengaturan & data ke layanan latar
const puppeteer = require("puppeteer-core"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream"}); r.end(d); }); });
(async () => { await new Promise(r => srv.listen(8877, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]}); const p = await br.newPage(), log = [], R = {};
  p.on("pageerror", e => log.push(e.message));
  await p.evaluateOnNewDocument(() => { window.__cfg = []; window.TINTools = {standby(j){ window.__cfg.push(JSON.parse(j)); }, keepAlive(){}, batteryOk:() => true, siagaRunning:() => true, fcmReady:() => true, fcmTok:() => "t", fcmGot:() => 0, fcmLbl(){}, fcmInit(){ return true; }, autostart(){}, takePending:() => ""};
    window.TINMesh = {available:() => true, start(){}, stop(){}, send(){}, notify(){}, peers:() => 0};
    window.fetch = async () => ({ok:true, json: async () => ({})}); class W { constructor(){ this.readyState = 0; } send(){} close(){} } window.WebSocket = W; });
  await p.goto("http://localhost:8877/index.html", {waitUntil:"load"}); await new Promise(r => setTimeout(r, 600));
  await p.evaluate(() => { RB.ct = {x:{n:"B"}}; RB.bgOn = true; saveRB(); view = "lang"; setPg = "net"; render(); }); await new Promise(r => setTimeout(r, 300));
  R.pilihanAda = await p.evaluate(() => !!$("#meshbg") && $("#meshbg").checked && !!$("#gwon"));
  await p.evaluate(() => { standbyLast = ""; standbyCfg(); }); await new Promise(r => setTimeout(r, 800));
  R.cfgBawaan = await p.evaluate(() => { const c = window.__cfg[window.__cfg.length - 1] || {}; return c.gw === true && c.meshBg === true; });
  await p.click("#meshbg"); await p.click("#gwon"); await new Promise(r => setTimeout(r, 800));
  R.cfgDimatikan = await p.evaluate(() => { const c = window.__cfg[window.__cfg.length - 1] || {}; return c.gw === false && c.meshBg === false && RB.meshBg === false && RB.gwOff === true; });
  R.tanpaGalat = log.length === 0; console.log(JSON.stringify(R), log.join("\n")); await br.close(); srv.close(); process.exit(Object.values(R).every(Boolean) ? 0 : 1); })();
