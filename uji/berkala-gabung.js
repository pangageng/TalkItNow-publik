// Uji v35 di Chrome sungguhan: bagikan grup (tautan, kode, ID pribadi), kirim berkala, pantauan ketua, siaga terpisah.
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

  /* 1. menu ＋ berisi fitur baru */
  await B.evaluate(() => document.querySelector("[data-act=csheet]").click()); await sl(200);
  ok("1_plus_adaKirimBerkala", await B.evaluate(() => !!document.querySelector("#csheet [data-act=bkopen]")));
  ok("1_plus_adaBagikanGrup", await B.evaluate(() => !!document.querySelector("#csheet [data-act=gshare]")));
  ok("1_plus_adaPanduanSOS", await B.evaluate(() => !!document.querySelector("#csheet [data-act=sosguide]")));
  ok("1_plus_ketuaAdaPantau", await A.evaluate(() => { document.querySelector("[data-act=csheet]").click(); return !!document.querySelector("#csheet [data-act=monopen]"); }));
  await B.screenshot({path:__dirname + "/hasil-v35-plus.png"});

  /* 2. bagikan grup */
  await A.evaluate(() => { document.querySelector("#csheet [data-act=gshare]").click(); });
  await sl(200);
  ok("2_bagikan_kodeTampil", await A.evaluate(g => document.querySelector("#ov .gcode").textContent === g.toUpperCase(), gid));
  const link = await A.evaluate(() => joinLink());
  ok("2_bagikan_tautan", /\/gabung#g=[a-z0-9]{6}&n=Tur%20Tokyo&b=Ketua$/.test(link) ? link : "SALAH " + link);
  ok("2_bagikan_pesanBerisiUnduh", await A.evaluate(() => /gabung/.test(joinMsg()) && /unduh/i.test(joinMsg())));
  await A.screenshot({path:__dirname + "/hasil-v35-bagikan.png"});
  await A.evaluate(() => closeShow());

  /* 3. calon anggota tanpa grup membuka tautan → minta gabung → ketua menerima */
  const C = await phone("C", link.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8766"));
  await sl(600);
  ok("3_tautan_tampilUndangan", await C.evaluate(() => !!document.querySelector("#ov [data-act=ivgo]") && /Tur Tokyo/.test($("#ov").textContent)));
  ok("3_tautan_adaUnduhAndroid", await C.evaluate(() => !!document.querySelector('#ov a[href*="TalkItNow.apk"]') && !!document.querySelector('#ov a[href^="intent://gabung"]')));
  await C.screenshot({path:__dirname + "/hasil-v35-undangan.png"});
  await C.evaluate(() => { $("#gjname").value = "Citra"; document.querySelector("#ov [data-act=ivgo]").click(); });
  await sl(800);
  ok("3_ketua_lihatPermintaan", await A.evaluate(() => !!document.querySelector("#monfloat .pill.jr") && /Citra/.test($("#monfloat").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v35-permintaan.png"});
  await A.evaluate(() => document.querySelector("#monfloat [data-act=jryes]").click());
  await sl(1200);
  ok("3_calon_masukGrup", await C.evaluate(g => !!RB.grp && RB.grp.gid === g && !RB.jpend, gid));
  ok("3_ketua_bilahHilang", await A.evaluate(() => !document.querySelector("#monfloat .pill.jr")));
  await C.evaluate(() => { netStart(); }); await sl(6500);
  ok("3_anggotaLain_kenalCitra", await B.evaluate(() => RB.m.some(m => m.name === "Citra")));
  await C.evaluate(() => meshSend("msg", "Halo semua, saya Citra")); await sl(500);
  ok("3_obrolanCitraSampai", await B.evaluate(() => CH.some(c => c.d === "Halo semua, saya Citra")));

  /* 4. gabung lewat kode yang diketik, ketua menolak */
  const E = await phone("E");
  await E.evaluate(g => { openJoinCode(); $("#gjcode").value = g.toUpperCase(); $("#gjname").value = "Eko"; document.querySelector("[data-act=gjgo]").click(); }, gid);
  await sl(800);
  ok("4_kode_ketuaLihat", await A.evaluate(() => /Eko/.test(($("#monfloat") || {}).textContent || "")));
  await A.evaluate(() => document.querySelector("#monfloat [data-act=jrno]").click()); await sl(800);
  ok("4_kode_ditolak", await E.evaluate(() => !RB.grp && !RB.jpend));

  /* 5. undangan lewat ID pribadi → diterima otomatis */
  const D = await phone("D"); await D.evaluate(() => { RB.me.name = "Dewi"; saveRB(); auxTick(); }); await sl(300);
  const did = await D.evaluate(() => RB.me.id);
  await A.evaluate(id => { openGShare(); $("#gsinv").value = id; document.querySelector("[data-act=gsinv]").click(); }, did);
  await sl(900);
  ok("5_idPribadi_undanganMuncul", await D.evaluate(() => !!document.querySelector("#ov [data-act=ivgo]")));
  await D.evaluate(() => document.querySelector("#ov [data-act=ivgo]").click()); await sl(1500);
  ok("5_idPribadi_langsungMasuk", await D.evaluate(g => !!RB.grp && RB.grp.gid === g, gid));
  await A.evaluate(() => closeShow());

  /* 6. kirim berkala dari menu ＋ (lokasi + suara 10 dtk, tiap 1 mnt, selamanya) */
  await B.evaluate(() => { view = "chat"; render(); document.querySelector("[data-act=csheet]").click(); document.querySelector("#csheet [data-act=bkopen]").click(); });
  await sl(200);
  await B.evaluate(() => {
    const c = (f, v) => document.querySelector(`#ov [data-act=bkf][data-f=${f}][data-v="${v}"]`).click();
    c("kinds", "aud"); c("len", 10); c("every", 60); c("dur", 0);
  });
  ok("6_form_pilihanPanjangSuara", await B.evaluate(() => document.querySelectorAll("#ov [data-f=len]").length === 4));
  ok("6_form_pilihanSelamanya", await B.evaluate(() => document.querySelector('#ov [data-f=dur][data-v="0"]').classList.contains("on")));
  await B.screenshot({path:__dirname + "/hasil-v35-berkala.png"});
  const c0 = await A.evaluate(() => CH.length);
  await B.evaluate(() => document.querySelector("#ov [data-act=bkgo]").click());
  await sl(13000);
  ok("6_lokasiSampai", await A.evaluate(n => CH.slice(n).some(c => c.t === "loc" && c.n === "Budi"), c0));
  ok("6_suaraSampai", await A.evaluate(n => CH.slice(n).some(c => c.t === "voice" && c.n === "Budi"), c0));
  ok("6_bilahAktifTampil", await B.evaluate(() => !!document.querySelector("#monfloat [data-act=bkstop]")));
  ok("6_tersimpanSelamanya", await B.evaluate(() => RB.jobs.length === 1 && RB.jobs[0].until === 0 && RB.jobs[0].every === 60));
  await B.reload({waitUntil:"load"}); await sl(5500);
  ok("6_lanjutSetelahDibukaUlang", await B.evaluate(() => !!JOBS.me));
  await B.evaluate(() => document.querySelector("#monfloat [data-act=bkstop]").click()); await sl(300);
  ok("6_berhenti", await B.evaluate(() => !JOBS.me && RB.jobs.length === 0));

  /* 7. pantauan ketua: lokasi + foto belakang sekali; lalu berkala selamanya & dihentikan */
  await B.evaluate(() => { view = "chat"; render(); netStart(); });
  ok("7_anggotaSudahSetuju", await B.evaluate(() => monOK()));
  await sl(600);
  await A.evaluate(b => { openMon(b); const c = (f, v) => document.querySelector(`#ov [data-act=bkf][data-f=${f}][data-v="${v}"]`).click(); c("kinds", "back"); c("every", 0); }, await B.evaluate(() => RB.me.id));
  await A.screenshot({path:__dirname + "/hasil-v35-pantau.png"});
  await A.evaluate(() => document.querySelector("#ov [data-act=mongo]").click());
  await sl(5000);
  ok("7_ketuaTerimaLokasi", await A.evaluate(() => MONR.some(r => r.k === "loc" && r.n === "Budi")));
  ok("7_ketuaTerimaFoto", await A.evaluate(() => MONR.some(r => r.k === "img" && r.n === "Budi")));
  await A.evaluate(() => { const c = (f, v) => document.querySelector(`#ov [data-act=bkf][data-f=${f}][data-v="${v}"]`).click(); c("every", 300); c("dur", 0); document.querySelector("#ov [data-act=mongo]").click(); });
  await sl(1500);
  ok("7_berkalaSelamanya_diAnggota", await B.evaluate(() => Object.values(JOBS).some(x => x.j.id.startsWith("m-") && x.j.until === 0 && x.j.every === 300)));
  await A.evaluate(() => document.querySelector("#ov [data-act=monstop]").click()); await sl(800);
  ok("7_dihentikanKetua", await B.evaluate(() => !Object.keys(JOBS).some(k => k.startsWith("m-"))));
  await A.evaluate(() => closeShow());

  /* 8. siaga terpisah */
  await B.evaluate(() => { view = "chat"; render(); document.querySelector("[data-act=csheet]").click(); document.querySelector('#csheet [data-act=mst][data-v="lost"]').click(); });
  await sl(2500);
  ok("8_yangTerpisah_bilahSaya", await B.evaluate(() => /TERPISAH/.test(($("#monfloat") || {}).textContent || "")));
  ok("8_yangTerpisah_lokasiOtomatis", await B.evaluate(() => !!JOBS.me && JOBS.me.j.lost === 1));
  ok("8_anggotaLain_pilSOS", await C.evaluate(() => !!document.querySelector("#monfloat .pill.sos [data-act=sosguide]")));
  ok("8_tidakMemaksa_tanpaLayarPenuh", await C.evaluate(() => !document.querySelector("#ov .sosbox")));
  await C.evaluate(() => { view = "sos"; render(); }); await sl(300);
  ok("8_gantiBahasaTidakTertutup", await C.evaluate(() => { const b = document.querySelector("[data-act=swap]"); if (!b) return "tidak ada"; const r = b.getBoundingClientRect(); const e = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return b === e || b.contains(e); }));
  await C.screenshot({path:__dirname + "/hasil-v35-siaga.png"});
  await C.evaluate(() => document.querySelector("#monfloat .pill.sos [data-act=sosopen]").click()); await sl(200);
  ok("8_ketukPil_bukaLayarSiaga", await C.evaluate(() => !!document.querySelector("#ov .sosbox")));
  await C.evaluate(() => closeShow());
  await C.evaluate(() => document.querySelector("#monfloat .pill.sos [data-act=pillx]").click()); await sl(200);
  ok("8_bisaDisembunyikan_jadiTombolKecil", await C.evaluate(() => !document.querySelector("#monfloat .pill.sos") && !!document.querySelector("#monfloat .sosmini")));
  await C.screenshot({path:__dirname + "/hasil-v35-siaga-kecil.png"});
  await C.evaluate(() => document.querySelector("#monfloat .sosmini").click()); await sl(200);
  await C.evaluate(() => { closeShow(); sosGuide(); }); await sl(200);
  ok("8_panduanLangkah", await C.evaluate(() => document.querySelectorAll("#ov .sgl li").length >= 12));
  await C.screenshot({path:__dirname + "/hasil-v35-panduan.png", fullPage:true});
  await C.evaluate(() => closeShow()); await sl(300);
  ok("8_tandaTetapAdaSetelahDitutup", await C.evaluate(() => !!document.querySelector("#monfloat .sosmini")));
  await B.evaluate(() => document.querySelector('#monfloat [data-act=mst][data-v="safe"]').click());
  await sl(1200);
  ok("8_sayaAman_bilahHilangDiSemua", await C.evaluate(() => !document.querySelector("#monfloat .pill.sos, #monfloat .sosmini")) && await A.evaluate(() => !document.querySelector("#monfloat .pill.sos, #monfloat .sosmini")));
  ok("8_sayaAman_lokasiOtomatisBerhenti", await B.evaluate(() => !JOBS.me && !RB.meLost));
  /* ketua menandai ditemukan (misalnya HP yang terpisah rusak) */
  await B.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "mst"; b.dataset.v = "lost"; document.body.appendChild(b); b.click(); b.remove(); meshSend("st", "lost"); });
  await sl(2500);
  await A.evaluate(() => { const i = RB.m.findIndex(m => m.st === "lost"); sosAlert(RB.m[i]); const b = document.querySelector("#ov [data-act=sosfound]"); if (b) b.click(); });
  await sl(1200);
  ok("8_ketuaTandaiDitemukan", await B.evaluate(() => !RB.meLost && !JOBS.me) && await C.evaluate(() => !document.querySelector("#monfloat .pill.sos, #monfloat .sosmini")));

  /* 9. kode QR grup = tautan: kamera biasa membuka halaman undangan; aplikasi langsung masuk tanpa internet */
  const qurl = await A.evaluate(() => joinQRurl());
  ok("9_qr_berupaTautan", /^https:\/\/talkitnow\.pangageng\.workers\.dev\/gabung#q=[JZ]/.test(qurl) && qurl.length <= 1100);
  await A.evaluate(() => showJoinQR()); await sl(300);
  ok("9_qr_tergambar", await A.evaluate(() => $("#qrcv").width > 100));
  await A.screenshot({path:__dirname + "/hasil-v36-qr.png"});
  const F = await phone("F", qurl.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8766"));
  await sl(700);
  ok("9_kameraBiasa_halamanUndangan", await F.evaluate(() => !!document.querySelector("#ov [data-act=ivgo]") && /Tur Tokyo/.test($("#ov").textContent)));
  ok("9_kameraBiasa_adaUnduh", await F.evaluate(() => !!document.querySelector('#ov a[href*="TalkItNow.apk"]') && /intent:\/\/gabung\?q=/.test(document.querySelector('#ov a[href^="intent://"]').getAttribute("href"))));
  await F.evaluate(() => { $("#gjname").value = "Fajar"; document.querySelector("#ov [data-act=ivgo]").click(); }); await sl(400);
  ok("9_langsungMasuk_tanpaPersetujuan", await F.evaluate(g => !!RB.grp && RB.grp.gid === g && !!RB.grp.k, gid));
  const G = await phone("G");
  await G.evaluate(async u => { RB.me.name = "Gita"; saveRB(); openScan(); await gotQR(u); }, qurl); await sl(400);
  ok("9_pindaiDalamAplikasi_langsungMasuk", await G.evaluate(g => !!RB.grp && RB.grp.gid === g, gid));
  await G.evaluate(() => { netStart(); }); await sl(4500);
  ok("9_ketuaKenalAnggotaBaru", await A.evaluate(() => RB.m.some(m => m.name === "Gita")));

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.entries(R).filter(([k, v]) => v !== true && !(typeof v === "string" && !v.startsWith("SALAH")));
  console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LOLOS (" + Object.keys(R).length + ")");
  console.log(log.length ? log.join("\n") : "tanpa galat");
  await br.close(); srv.close();
})();
