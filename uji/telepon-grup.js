// Uji v40 di Chrome sungguhan: telepon grup, tambah orang di tengah telepon, tautan gabung telepon (orang luar grup), tarik kembali, pengaturan tertata.
// Perantara internet ditiru per "ruang" lengkap dengan riwayat, seperti di Cloudflare.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/gabung" || u === "/telpon") u = "/index.html"; let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); }); });
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8766, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
  const pages = [], log = [], hist = {};
  async function phone(name, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8766", ["geolocation", "camera", "microphone"]);
    await p.setGeolocation({latitude:35.6812 + pages.length * 0.001, longitude:139.7671, accuracy:12});
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text())) log.push(name + " console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__relay", (room, m) => { if (m.length <= 12000){ (hist[room] = hist[room] || []).push(m); } pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((r, mm) => window.__wsIn && window.__wsIn(r, mm), room, m).catch(() => {})); });
    await p.exposeFunction("__hist", room => (hist[room] || []).join("\n"));
    await p.evaluateOnNewDocument(() => {
      window.fetch = async () => ({json: async () => ({v:0})});
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3) return; this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
    });
    await p.goto(url || "http://localhost:8766/index.html", {waitUntil:"load"});
    await sl(500);
    pages.push({name, p}); return p;
  }
  const R = {}, ok = (k, v) => { R[k] = v; };
  const A = await phone("A"), B = await phone("B");
  await A.evaluate(() => { RB.me.name = "Ketua"; saveRB(); openPlan(); $("#gname").value = "Tur Tokyo"; document.querySelector("[data-act=plansave]").click(); });
  await B.evaluate(() => { RB.me.name = "Budi"; saveRB(); });
  for (const x of await B.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await A.evaluate(s => gotQR(s), x);
  for (const x of await A.evaluate(() => packQR(groupRec()))) await B.evaluate(s => gotQR(s), x);
  await sl(600);
  for (const p of [A, B]) await p.evaluate(() => { closeShow(); netStart(); auxTick(); view = "chat"; render(); });
  await sl(800);
  const gid = await A.evaluate(() => RB.grp.gid);
  const C = await phone("C");
  await C.evaluate(() => { RB.me.name = "Citra"; saveRB(); });
  for (const x of await C.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await A.evaluate(s => gotQR(s), x);
  for (const x of await A.evaluate(() => packQR(groupRec()))) for (const P of [B, C]) await P.evaluate(s => gotQR(s), x);
  await sl(400); for (const P of [A, B, C]) await P.evaluate(() => { closeShow(); netStart(); view = "chat"; render(); });
  await sl(1500);
  const conn = P => P.evaluate(() => GC ? Object.values(GC.peers).filter(x => x.st === "on").length : -1);

  /* 1. telepon grup dari obrolan */
  ok("1_tombolTeleponGrupDiPlus", await A.evaluate(() => { document.querySelector("[data-act=csheet]").click(); return !!document.querySelector("#csheet [data-act=gcstart]"); }));
  await A.evaluate(() => document.querySelector("#csheet [data-act=gcstart]").click()); await sl(2500);
  ok("1_BdanC_berdering", await B.evaluate(() => !!document.querySelector("#gcov [data-act=gcans]")) && await C.evaluate(() => !!document.querySelector("#gcov [data-act=gcans]")));
  ok("1_pemanggil_lihatMemanggil", await A.evaluate(() => document.querySelectorAll("#gcov .gtile.wait").length === 2));
  await B.screenshot({path:__dirname + "/hasil-v40-masuk.png"});
  await B.evaluate(() => document.querySelector("#gcov [data-act=gcans]").click());
  await C.evaluate(() => document.querySelector("#gcov [data-act=gcans]").click());
  await sl(7000);
  ok("1_A_tersambung2", await conn(A) === 2); ok("1_B_tersambung2", await conn(B) === 2); ok("1_C_tersambung2", await conn(C) === 2);
  ok("1_waktuBerjalan", await A.evaluate(() => /\d\d:\d\d/.test($("#gctime").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v40-grup.png"});
  ok("1_gelembungGabungDiObrolan", await B.evaluate(() => CH.some(c => c.t === "gcall")));

  /* 2. tautan: orang luar grup ikut */
  const link = await A.evaluate(() => gcLink());
  ok("2_tautan", /\/telpon#c=\w+&k=[\w-]+&t=/.test(link));
  const D = await phone("D", link.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8766"));
  await sl(700);
  ok("2_luarGrup_halamanGabung", await D.evaluate(() => !RB.grp && !!document.querySelector("#ov [data-act=gclinkgo]")));
  await D.screenshot({path:__dirname + "/hasil-v40-tautan.png"});
  await D.evaluate(() => { $("#gcname").value = "Dodi (tamu)"; document.querySelector("#ov [data-act=gclinkgo]").click(); });
  await sl(7000);
  ok("2_tamu_tersambung3", await conn(D) === 3);
  ok("2_A_melihatTamu", await A.evaluate(() => Object.values(GC.peers).some(x => x.n === "Dodi (tamu)" && x.st === "on")));
  await A.screenshot({path:__dirname + "/hasil-v40-grup4.png"});
  for (const P of [A, B, C, D]) await P.evaluate(() => GC && gcLeave());
  await sl(1500);
  ok("2_semuaKeluar", (await A.evaluate(() => !GC)) && (await D.evaluate(() => !GC)));

  /* 3. telepon berdua → tambah orang di tengah telepon */
  const bid = await B.evaluate(() => RB.me.id), cid = await C.evaluate(() => RB.me.id);
  await A.evaluate(b => callStart(b), bid); await sl(2500);
  await B.evaluate(() => callAnswer()); await sl(4000);
  ok("3_teleponBerdua", await A.evaluate(() => CALL && CALL.st === "talk"));
  ok("3_tombolTambah", await A.evaluate(() => !!document.querySelector("#callov [data-act=calladd]")));
  await A.screenshot({path:__dirname + "/hasil-v40-tambah.png"});
  await A.evaluate(() => document.querySelector("#callov [data-act=calladd]").click()); await sl(200);
  await A.evaluate(c => document.querySelector(`#ov [data-act=callup][data-p="${c}"]`).click(), cid); await sl(2500);
  ok("3_Citra_berdering", await C.evaluate(() => !!document.querySelector("#gcov [data-act=gcans]")));
  ok("3_Budi_otomatisIkut", await B.evaluate(() => !!GC && GC.st === "on"));
  await C.evaluate(() => document.querySelector("#gcov [data-act=gcans]").click()); await sl(7000);
  ok("3_jadiTeleponGrup_bertiga", await conn(A) === 2 && await conn(B) === 2 && await conn(C) === 2);
  ok("3_teleponBerduaDitutup", await A.evaluate(() => !CALL) && await B.evaluate(() => !CALL));
  for (const P of [A, B, C]) await P.evaluate(() => GC && gcLeave()); await sl(1000);

  /* 4. tarik kembali foto */
  await A.evaluate(() => { view = "chat"; render(); meshSend("img", "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="); }); await sl(800);
  const iid = await A.evaluate(() => CH.filter(c => c.me && c.t === "img").pop().id);
  ok("4_fotoSampai", await B.evaluate(id => CH.some(c => c.id === id && c.t === "img"), iid));
  ok("4_tombolTitikTiga", await A.evaluate(id => !!document.querySelector(`#chatlist .cm[data-cid="${id}"] [data-act=cmx]`), iid));
  await A.evaluate(id => document.querySelector(`#chatlist .cm[data-cid="${id}"] [data-act=cmx]`).click(), iid); await sl(200);
  ok("4_menuTarikKembali", await A.evaluate(() => /Tarik kembali/.test(($("#ov") || {}).textContent || "")));
  await A.screenshot({path:__dirname + "/hasil-v40-tarik.png"});
  await A.evaluate(() => document.querySelector("#ov [data-act=mmdelall]").click()); await sl(800);
  ok("4_fotoHilangDiHPLain", await B.evaluate(id => { const c = CH.find(x => x.id === id); return !!c && c.del === 1 && !c.d && c.t === "msg"; }, iid));

  /* 5. pengaturan tertata */
  ok("5_plusTanpaPengaturan", await A.evaluate(() => { view = "chat"; sheetOpen = true; render(); return !document.querySelector("#csheet #jtr") && !document.querySelector("#csheet #jalur") && !document.querySelector("#csheet #bgon"); }));
  await A.evaluate(() => { document.querySelector("[data-act=lang]").click(); }); await sl(300);
  ok("5_daftarKelompok", await A.evaluate(() => document.querySelectorAll("#setlist .setrow").length === 8));
  await A.screenshot({path:__dirname + "/hasil-v40-pengaturan.png"});
  await A.type("#setq", "baterai"); await sl(200);
  ok("5_cari_baterai", await A.evaluate(() => [...document.querySelectorAll("#setlist .setrow")].map(r => r.dataset.k).join() === "net"));
  await A.evaluate(() => document.querySelector("#setlist .setrow").click()); await sl(300);
  ok("5_halamanSambungan", await A.evaluate(() => !!document.querySelector("#setpage #jalur")));
  await A.evaluate(() => { setPg = "prof"; render(); }); 
  ok("5_halamanProfil", await A.evaluate(() => !!document.querySelector("#setpage #mename")));
  for (const k of ["lang", "chat", "priv", "grp", "det", "about"]) ok("5_halaman_" + k, await A.evaluate(k => { setPg = k; render(); return document.querySelector("#setpage").textContent.length > 30; }, k));
  await A.evaluate(() => { setPg = "lang"; render(); }); await A.screenshot({path:__dirname + "/hasil-v40-bahasa.png", fullPage:true});

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.entries(R).filter(([k, v]) => v !== true);
  console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LOLOS (" + Object.keys(R).length + ")");
  console.log(log.length ? log.join("\n") : "tanpa galat");
  await br.close(); srv.close();
})();
