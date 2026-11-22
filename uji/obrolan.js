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
  const center = async (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel);
  const hit = async (p, sel) => p.evaluate(s => { const r = document.querySelector(s).getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return e === document.querySelector(s) || document.querySelector(s).contains(e); }, sel);
  const voices = () => A.evaluate(() => CH.filter(c => c.t === "voice").length);
  await B.evaluate(() => toast("uji pemberitahuan")); await sl(100);
  R.a_kotakKetikBisaDisentuh_saatAdaPemberitahuan = await hit(B, "#chin");
  R.a_tombolUtamaBisaDisentuh = await hit(B, "#cmain");
  R.a_tombolPlusBisaDisentuh = await hit(B, "[data-act=csheet].cbtn");
  await B.screenshot({path:__dirname + "/hasil-1-chat.png"});
  let [x, y] = await center(B, "#chin"); await B.touchscreen.tap(x, y); await B.keyboard.type("Halo dari Budi"); await sl(150);
  R.b_tombolJadiKirim = await B.evaluate(() => $("#cmain").textContent);
  [x, y] = await center(B, "#cmain"); await B.touchscreen.tap(x, y); await sl(500);
  R.b_teksSampai = await A.evaluate(() => CH.some(c => c.d === "Halo dari Budi"));
  R.b_kotakKosong = await B.evaluate(() => $("#chin").value === "");
  R.b_papanKetikTetapTerbuka = await B.evaluate(() => document.activeElement && document.activeElement.id === "chin");
  R.b_tombolKembaliMikrofon = await B.evaluate(() => $("#cmain").textContent);
  // ketuk mikrofon (terkunci)
  let v0 = await voices();
  [x, y] = await center(B, "#cmain"); await B.touchscreen.tap(x, y); await sl(2200);
  R.c_ketuk_tampilMerekam = await B.evaluate(() => $("#composer").classList.contains("rec") && $("#composer").classList.contains("lock"));
  R.c_ketuk_tombolJadiKirim = await B.evaluate(() => $("#cmain").textContent);
  await B.screenshot({path:__dirname + "/hasil-2-ketuk.png"});
  [x, y] = await center(B, "#cmain"); await B.touchscreen.tap(x, y); await sl(1500);
  R.c_ketuk_suaraSampai = (await voices()) === v0 + 1;
  R.c_ketuk_kembaliNormal = await B.evaluate(() => !$("#composer").classList.contains("rec"));
  // tahan mikrofon
  v0 = await voices();
  [x, y] = await center(B, "#cmain"); await B.touchscreen.touchStart(x, y); await sl(1200);
  R.d_tahan_tampilMerekam = await B.evaluate(() => $("#composer").classList.contains("rec") && !$("#composer").classList.contains("lock"));
  await B.screenshot({path:__dirname + "/hasil-3-tahan.png"});
  await sl(1000); await B.touchscreen.touchEnd(); await sl(1500);
  R.d_tahan_suaraSampai = (await voices()) === v0 + 1;
  // tahan lalu geser ke kiri = batal
  v0 = await voices();
  [x, y] = await center(B, "#cmain"); await B.touchscreen.touchStart(x, y); await sl(1500);
  for (let k = 1; k <= 6; k++){ await B.touchscreen.touchMove(x - k * 25, y); await sl(40); }
  await B.touchscreen.touchEnd(); await sl(1500);
  R.e_geserBatal_tidakTerkirim = (await voices()) === v0;
  R.e_geserBatal_kembaliNormal = await B.evaluate(() => !$("#composer").classList.contains("rec"));
  // ketuk mikrofon lalu ✕ Batal
  v0 = await voices();
  [x, y] = await center(B, "#cmain"); await B.touchscreen.tap(x, y); await sl(1500);
  const can = await B.$(".rcan"); const cb = await can.boundingBox(); await B.touchscreen.tap(cb.x + cb.width / 2, cb.y + cb.height / 2); await sl(1500);
  R.f_tombolBatal_tidakTerkirim = (await voices()) === v0;
  R.f_tombolBatal_kembaliNormal = await B.evaluate(() => !$("#composer").classList.contains("rec"));
  // sedang mengetik, ada pesan masuk → teks tidak hilang
  [x, y] = await center(B, "#chin"); await B.touchscreen.tap(x, y); await B.keyboard.type("sedang mengetik");
  await A.evaluate(() => meshSend("msg", "pesan dari ketua")); await sl(600);
  R.g_teksTetapAda = await B.evaluate(() => $("#chin").value);
  R.g_pesanMasukTerlihat = await B.evaluate(() => $("#chatlist").textContent.includes("pesan dari ketua"));
  // menu ＋
  const pl = await B.$("[data-act=csheet].cbtn"); const pb = await pl.boundingBox(); await B.touchscreen.tap(pb.x + pb.width / 2, pb.y + pb.height / 2); await sl(300);
  R.h_menuPlusTerbuka = await B.evaluate(() => !$("#csheet").hidden && getComputedStyle($("#csheet")).display !== "none");
  R.h_isiMenuBisaDisentuh = await hit(B, "#csheet .sit");
  await B.screenshot({path:__dirname + "/hasil-4-plus.png"});
  await A.screenshot({path:__dirname + "/hasil-5-A.png"});
  R.i_suaraBisaDiputar = await A.evaluate(async () => { const a = document.querySelector("#chatlist audio"); if (!a) return "tidak ada"; a.muted = true; try { await a.play(); } catch(e){ return "gagal: " + e.message; } await new Promise(r => setTimeout(r, 900)); return a.currentTime > 0.3; });
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 8).join("\n"));
  await br.close(); srv.close();
})().catch(e => { console.log("GAGAL:", e.message); process.exit(1); });
