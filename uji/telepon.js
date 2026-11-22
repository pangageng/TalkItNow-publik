// Uji obrolan di Chrome sungguhan dengan sentuhan jari (2 "HP"), perantara internet ditiru di sini.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); }); });
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8765, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
  const pages = [], log = [];
  async function phone(name){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error") log.push(name + " console: " + m.text()); });
    await p.exposeFunction("__relay", (r, m) => pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((rr, mm) => window.__wsIn && window.__wsIn(rr, mm), r, m).catch(() => {})));
    await p.evaluateOnNewDocument(() => {
      window.fetch = async () => ({json: async () => ({v:0})});
      /* perantara ditiru per ruang (grup, ruang gabung, kotak masuk pribadi), seperti di Cloudflare */
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this); setTimeout(() => { if (this.readyState === 3) return; this.readyState = 1; this.onopen && this.onopen(); }, 30); }
        send(m){ window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      window.__tones = []; const st0 = OscillatorNode.prototype.start; OscillatorNode.prototype.start = function(t){ window.__tones.push(Math.round(this.frequency.value)); return st0.apply(this, arguments); };
    });
    await p.goto("http://localhost:8765/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const A = await phone("A"), B = await phone("B");
  // rombongan: A ketua, B anggota (lewat kode QR, data dioper langsung)
  await A.evaluate(() => { RB.me.name = "Ketua"; saveRB(); openPlan(); $("#gname").value = "Tur"; document.querySelector("[data-act=plansave]").click(); });
  await B.evaluate(() => { RB.me.name = "Budi"; saveRB(); });
  const pB = await B.evaluate(() => packQR({v:1, t:"p", p:meRec()}));
  for (const x of pB) await A.evaluate(s => gotQR(s), x);
  const gA = await A.evaluate(() => packQR(groupRec()));
  B.on("dialog", d => d.accept()); A.on("dialog", d => d.accept());
  for (const x of gA) await B.evaluate(s => gotQR(s), x);
  await sl(500);
  for (const p of [A, B]) await p.evaluate(() => { closeShow(); netStart(); view = "chat"; render(); });
  await sl(400);
  const R = {};
  const st = p => p.evaluate(() => CALL ? CALL.st + "|" + (document.querySelector("#callst, .cst") || {}).textContent : "tutup");
  const tones = p => p.evaluate(() => window.__tones.filter(f => f === 425).length);
  const tap = async (p, sel) => { const e = await p.$(sel); const b = await e.boundingBox(); await p.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
  const bpid = await B.evaluate(() => RB.me.id);
  await A.evaluate(id => callStart(id), bpid);
  R.a1_segera = await st(A);
  await sl(2500);
  R.a2_setelahHPberdering = await st(A);
  R.a3_nadaTunggu = (await tones(A)) >= 1;
  await B.screenshot({path:__dirname + "/hasil-t-masuk.png"});
  R.b1_penerima = await B.evaluate(() => CALL && CALL.st + " " + document.querySelector("#callov").innerText.replace(/\s+/g, " "));
  await A.screenshot({path:__dirname + "/hasil-t-berdering.png"});
  await sl(5200);
  R.a4_nadaTungguBerulang = (await tones(A)) >= 2;
  await tap(B, "[data-act=callans]"); await sl(4000);
  R.a5_tersambung = await st(A); R.b2_tersambung = await st(B);
  const t0 = await tones(A); await sl(5500);
  R.a6_nadaBerhentiSaatBicara = (await tones(A)) === t0;
  await A.screenshot({path:__dirname + "/hasil-t-bicara.png"});
  await tap(A, "[data-act=callend]"); await sl(500);
  R.a7_setelahTutup = await st(A); R.b3_setelahTutup = await st(B);
  await A.screenshot({path:__dirname + "/hasil-t-berakhir.png"});
  await sl(2500); R.a8_layarTertutup = await st(A); R.b4_layarTertutup = await st(B);
  await A.evaluate(() => { window.__tones = []; });
  await A.evaluate(id => callStart(id), bpid); await sl(2500);
  await tap(B, "[data-act=calldec]"); await sl(600);
  R.c1_ditolak = await st(A); R.c2_nadaSibuk = (await A.evaluate(() => window.__tones.filter(f => f === 425).length)) >= 4;
  await sl(3500); R.c3_layarTertutup = await st(A);
  await B.evaluate(() => { window.__wsIn = () => {}; });
  await A.evaluate(id => callStart(id), bpid); await sl(3000);
  R.d1_tetapMemanggil = await st(A);
  await sl(18500);
  R.d2_keteranganBelumTersambung = await A.evaluate(() => document.querySelector("#callov").innerText.includes("Belum tersambung"));
  await A.screenshot({path:__dirname + "/hasil-t-memanggil.png"});
  await sl(24000); R.d3_tidakTerjangkau = await st(A) + " " + (await A.evaluate(() => CALL && CALL.endMsg));
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 8).join("\n"));
  await br.close(); srv.close();
})().catch(e => { console.log("GAGAL:", e.message); process.exit(1); });
