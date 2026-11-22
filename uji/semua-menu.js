const puppeteer = require("puppeteer-core"), http = require("http"), fs = require("fs"), path = require("path");
const ROOT = path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let f = path.join(ROOT, q.url.split("?")[0]); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); }); });
(async () => {
  await new Promise(r => srv.listen(8766, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]});
  const p = await br.newPage(); const errs = [];
  await p.emulate({viewport:{width:412, height:860, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) Mobile"});
  p.on("pageerror", e => errs.push(e.message));
  await p.evaluateOnNewDocument(() => { window.fetch = async () => ({json: async () => ({v:0})}); window.WebSocket = class { constructor(){ this.readyState = 0; } send(){} close(){} }; });
  await p.goto("http://localhost:8766/index.html", {waitUntil:"load"});
  const cats = await p.evaluate(() => [...document.querySelectorAll("[data-act=cat]")].map(b => b.dataset.k));
  const res = [];
  for (const k of cats){
    const r = await p.evaluate(k => { view = k; render(); const app = $("#app"); return {k, h:app.scrollHeight, txt:app.innerText.trim().length}; }, k);
    res.push(r.k + ":" + (r.txt > 20 ? "ok" : "KOSONG"));
  }
  for (const k of ["sos", "lang", "usul"]) { const r = await p.evaluate(k => { try { view = k; render(); return $("#app").innerText.trim().length > 20 ? "ok" : "KOSONG"; } catch(e){ return "GALAT " + e.message; } }, k); res.push(k + ":" + r); }
  console.log(res.join("  ")); console.log("galat:", errs.length ? errs.join(" | ") : "tidak ada");
  await br.close(); srv.close();
})();
