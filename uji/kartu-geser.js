const puppeteer = require("puppeteer-core"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let f = path.join(ROOT, q.url.split("?")[0]); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); }); });
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8768, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]});
  const p = await br.newPage(); const errs = [];
  p.on("pageerror", e => errs.push(e.message));
  await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:1, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) Mobile"});
  await p.evaluateOnNewDocument(() => { localStorage.clear(); window.fetch = async () => ({json: async () => ({v:0})}); window.WebSocket = class { constructor(){} send(){} close(){} }; });
  await p.goto("http://localhost:8768/index.html", {waitUntil:"load"});
  // 1. audit: kartu di luar geser harus 0 di semua menu kalimat
  const aud = await p.evaluate(() => [...document.querySelectorAll("[data-act=cat]")].map(b => b.dataset.k).concat(["sos"]).map(k => { view = k; render(); const a = $("#app"); const all = a.querySelectorAll(".ph:not(.docit):not(.lensit):not(.monit)").length, inD = a.querySelectorAll(".deck .ph").length; return {k, all, inD, decks:a.querySelectorAll(".deck").length, h:a.scrollHeight}; }));
  console.log(aud.map(x => `${x.k}: ${x.inD}/${x.all} kartu geser, ${x.decks} bagian, tinggi ${x.h}`).join("\n"));
  // 2. geser dengan jari di "Kebutuhan 24 jam"
  await p.evaluate(() => { view = "day"; render(); window.scrollTo(0,0); });
  await sl(300);
  const R = {};
  R.tinggiAwal = await p.evaluate(() => document.querySelector(".deck").offsetHeight);
  const b = await p.evaluate(() => { const r = document.querySelector(".deck").getBoundingClientRect(); return [r.left, r.top, r.width]; });
  const y = b[1] + 120;
  await p.touchscreen.touchStart(b[0] + b[2] - 30, y);
  for (let k = 1; k <= 12; k++){ await p.touchscreen.touchMove(b[0] + b[2] - 30 - k * 25, y); await sl(16); }
  await p.touchscreen.touchEnd(); await sl(900);
  R.posisiSetelahGeser = await p.evaluate(() => document.querySelector(".dk .dpos").textContent);
  R.tinggiMenyesuaikan = await p.evaluate(() => { const d = document.querySelector(".deck"); const c = d.children[deckIdx(d)]; return Math.abs(d.offsetHeight - c.offsetHeight - 8) < 3; });
  const nx = await p.$(".dk .dbtn[data-d='1']"); const nb = await nx.boundingBox(); await p.touchscreen.tap(nb.x + nb.width / 2, nb.y + nb.height / 2); await sl(900);
  R.tombolBerikutnya = await p.evaluate(() => document.querySelector(".dk .dpos").textContent);
  R.tombolMundurAktif = await p.evaluate(() => !document.querySelector(".dk .dbtn[data-d='-1']").disabled);
  await p.screenshot({path:__dirname + "/hasil-d-day.png"});
  // 3. mode daftar diingat & bisa kembali
  await p.evaluate(() => document.querySelector("[data-act=dmode]").click()); await sl(200);
  R.modeDaftar = await p.evaluate(() => document.querySelectorAll(".deck").length === 0 && document.querySelectorAll(".ph").length > 5);
  await p.evaluate(() => { view = "they"; render(); });
  R.modeDaftarDiingat = await p.evaluate(() => document.querySelectorAll(".deck").length === 0);
  await p.evaluate(() => document.querySelector("[data-act=dmode]").click()); await sl(200);
  R.kembaliGeser = await p.evaluate(() => document.querySelectorAll(".deck").length > 0);
  for (const k of ["they","basic","air","sos"]){ await p.evaluate(k => { view = k; render(); window.scrollTo(0,0); }, k); await sl(250); await p.screenshot({path:`/tmp/pt/d-${k}.png`}); }
  R.kaki = await p.evaluate(() => { view = "home"; render(); return document.querySelector(".foot").textContent; });
  console.log(JSON.stringify(R, null, 1)); console.log("galat:", errs.length ? errs.join(" | ") : "tidak ada");
  await br.close(); srv.close();
})();
