// Uji v37 di Chrome sungguhan: profil anggota, obrolan pribadi terkunci, ubah & hapus pesan, sinkron nama, tanda ⏱️ otomatis.
// Perantara internet ditiru per "ruang" lengkap dengan riwayat, seperti di Cloudflare.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/gabung") u = "/index.html"; let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); }); });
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
  await C.evaluate(() => { RB.me.name = ""; saveRB(); });
  for (const x of await C.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await A.evaluate(s => gotQR(s), x);
  for (const x of await A.evaluate(() => packQR(groupRec()))) await C.evaluate(s => gotQR(s), x);
  await sl(400); await C.evaluate(() => { closeShow(); netStart(); view = "chat"; render(); });
  await sl(9500); // kabar nama & kunci pribadi (tiap 8 detik)

  /* 1. sinkron nama: C bergabung tanpa nama, lalu mengubah nama di HP-nya */
  ok("1_awalTanpaNama", await A.evaluate(() => RB.m.some(m => !m.name)));
  await C.evaluate(() => { RB.me.name = "Citra"; saveRB(); });
  await sl(9000);
  ok("1_namaBaruSampaiKeKetua", await A.evaluate(() => RB.m.some(m => m.name === "Citra")));
  ok("1_namaBaruSampaiKeAnggota", await B.evaluate(() => RB.m.some(m => m.name === "Citra")));
  ok("1_kunciPribadiTersebar", await B.evaluate(() => RB.m.filter(m => m.pid).every(m => !!m.pk)));

  /* 2. ketuk nama pengirim → profil → obrolan pribadi */
  await B.evaluate(() => meshSend("msg", "Halo dari Budi")); await sl(500);
  await A.evaluate(() => { view = "chat"; render(); }); await sl(200);
  ok("2_namaBisaDiketuk", await A.evaluate(() => !!document.querySelector('#chatlist .cwho[data-act=mprof]')));
  await A.evaluate(() => [...document.querySelectorAll("#chatlist .cwho")].find(b => /Budi/.test(b.textContent)).click()); await sl(200);
  ok("2_profilTampil", await A.evaluate(() => !!document.querySelector("#ov .prof") && /Budi/.test($("#ov").textContent) && !!document.querySelector("#ov [data-act=mdm]")));
  await A.screenshot({path:__dirname + "/hasil-v37-profil.png"});
  await A.evaluate(() => document.querySelector("#ov [data-act=mdm]").click()); await sl(300);
  ok("2_masukObrolanPribadi", await A.evaluate(b => DMTO === b && /Budi/.test(document.querySelector(".chathead").textContent), await B.evaluate(() => RB.me.id)));
  await A.evaluate(() => { $("#chin").value = "Rahasia untuk Budi saja"; chatDraft = $("#chin").value; sendText(); }); await sl(800);
  ok("3_pribadi_sampaiKeBudi", await B.evaluate(() => CH.some(c => c.dm && c.d === "Rahasia untuk Budi saja")));
  ok("3_pribadi_tidakSampaiKeCitra", await C.evaluate(() => !CH.some(c => c.d === "Rahasia untuk Budi saja")));
  ok("3_pribadi_tidakTampilDiGrup", await A.evaluate(() => { DMTO = null; render(); return !/Rahasia untuk Budi/.test($("#chatlist").textContent); }));
  ok("3_daftarPribadiDiGrup", await B.evaluate(() => { view = "chat"; render(); return !!document.querySelector("#dmchips [data-act=mdm]"); }));
  await B.screenshot({path:__dirname + "/hasil-v37-daftar-pribadi.png"});
  await B.evaluate(() => document.querySelector("#dmchips [data-act=mdm]").click()); await sl(200);
  await B.evaluate(() => { $("#chin").value = "Siap, Ketua"; chatDraft = $("#chin").value; sendText(); }); await sl(800);
  ok("3_balasanPribadiSampai", await A.evaluate(() => CH.some(c => c.dm && c.d === "Siap, Ketua" && !c.me)));
  await B.screenshot({path:__dirname + "/hasil-v37-pribadi.png"});
  await B.evaluate(() => { DMTO = null; render(); });

  /* 4. ubah & hapus pesan (tekan lama) */
  await A.evaluate(() => { view = "chat"; render(); meshSend("msg", "Kumpul jam 9"); }); await sl(600);
  const cid = await A.evaluate(() => CH.filter(c => c.me && c.d === "Kumpul jam 9").pop().id);
  const box = await A.evaluate(id => { const r = document.querySelector(`#chatlist .cm[data-cid="${id}"]`).getBoundingClientRect(); return {x:r.left + r.width / 2, y:r.top + r.height / 2}; }, cid);
  await A.mouse.move(box.x, box.y); await A.mouse.down(); await sl(800); await A.mouse.up(); await sl(200);
  ok("4_tekanLama_menuMuncul", await A.evaluate(() => !!document.querySelector("#ov [data-act=mmedit]") && !!document.querySelector("#ov [data-act=mmdelall]")));
  await A.screenshot({path:__dirname + "/hasil-v37-menu.png"});
  await A.evaluate(() => document.querySelector("#ov [data-act=mmedit]").click()); await sl(200);
  ok("4_ubah_kotakTerisi", await A.evaluate(() => $("#chin").value === "Kumpul jam 9" && !!$("#editbar")));
  await A.evaluate(() => { $("#chin").value = "Kumpul jam 10"; chatDraft = $("#chin").value; sendText(); }); await sl(800);
  ok("4_ubah_sampaiKeSemua", await B.evaluate(id => { const c = CH.find(x => x.id === id); return !!c && c.d === "Kumpul jam 10" && c.ed === 1; }, cid) && await C.evaluate(id => (CH.find(x => x.id === id) || {}).d === "Kumpul jam 10", cid));
  ok("4_ubah_tandaDiubah", await B.evaluate(() => { view = "chat"; render(); return /diubah|edited/.test($("#chatlist").textContent); }));
  await A.evaluate(id => msgMenu(id), cid); await A.evaluate(() => document.querySelector("#ov [data-act=mmdelall]").click()); await sl(800);
  ok("4_hapusUntukSemua", await B.evaluate(id => { const c = CH.find(x => x.id === id); return !!c && c.del === 1 && !c.d; }, cid) && await C.evaluate(id => (CH.find(x => x.id === id) || {}).del === 1, cid));
  await B.screenshot({path:__dirname + "/hasil-v37-dihapus.png"});
  ok("4_pesanOrangLain_tidakBisaDiubah", await B.evaluate(() => { const c = CH.find(x => x.d === "Halo dari Budi"); return true; }) && await C.evaluate(() => { const c = CH.find(x => x.d === "Halo dari Budi"); msgMenu(c.id); const r = !document.querySelector("#ov [data-act=mmedit]") && !document.querySelector("#ov [data-act=mmdelall]") && !!document.querySelector("#ov [data-act=mmdm]"); closeShow(); return r; }));
  /* pesan pribadi juga bisa diubah */
  await B.evaluate(() => openDM(RB.grp.lid)); const did = await B.evaluate(() => CH.filter(c => c.me && c.dm && c.d === "Siap, Ketua").pop().id);
  await B.evaluate(id => { msgMenu(id); document.querySelector("#ov [data-act=mmedit]").click(); $("#chin").value = "Siap, Ketua 👍"; chatDraft = $("#chin").value; sendText(); }, did); await sl(800);
  ok("4_ubahPesanPribadi", await A.evaluate(id => (CH.find(x => x.id === id) || {}).d === "Siap, Ketua 👍", did));

  /* 5. kirim berkala: hasil masuk obrolan grup dengan tanda ⏱️ otomatis, termasuk foto depan */
  await B.evaluate(() => { DMTO = null; view = "chat"; render(); });
  const n0 = await A.evaluate(() => CH.length);
  await B.evaluate(() => { bkSel = {kinds:["front", "live"], every:0, len:10, dur:15, at:""}; openBk(); document.querySelector("#ov [data-act=bkgo]").click(); });
  await sl(6000);
  ok("5_fotoDepanMasukObrolan", await A.evaluate(n => CH.slice(n).some(c => c.t === "img" && c.auto === 1 && !c.dm), n0));
  ok("5_lokasiMasukObrolan", await A.evaluate(n => CH.slice(n).some(c => c.t === "loc" && c.auto === 1), n0));
  ok("5_tandaOtomatisTampil", await A.evaluate(() => { DMTO = null; view = "chat"; render(); return /otomatis|automatic/.test($("#chatlist").textContent); }));
  ok("5_pengirimJugaMelihatHasilnya", await B.evaluate(() => CH.some(c => c.me && c.t === "img" && c.auto === 1)));
  await A.screenshot({path:__dirname + "/hasil-v37-otomatis.png"});

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.entries(R).filter(([k, v]) => v !== true);
  console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LOLOS (" + Object.keys(R).length + ")");
  console.log(log.length ? log.join("\n") : "tanpa galat");
  await br.close(); srv.close();
})();
