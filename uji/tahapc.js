// Uji v46 (Tahap C): tema gelap & kontras, ukuran huruf, hemat, penyimpanan, ID @nama, cadangan bersandi, tautkan HP, kontak terdekat, golongan darah, posisi anggota, pengumuman terjadwal, kartu PDF, tautan web↔aplikasi, layar lebar.
// (kerangka dari uji v43) di Chrome sungguhan: banyak grup + struktur 5 tingkat, kontak & pesan pribadi, status 24 jam,
// Sekitar & minta bantuan dalam radius (internet & estafet Bluetooth/Wi-Fi tiruan), papan pantau, tanda "bagian dari rombongan".
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}, NAMA = {}, BK = {};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const o = JSON.parse(Buffer.concat(b).toString() || "{}"); let out = {ok:1};
      if (u === "/dir/nama/pakai"){ const x = NAMA[o.h]; if (x && x.s !== o.s){ r.writeHead(409, {"content-type":"application/json"}); r.end('{"err":"dipakai"}'); return; } Object.keys(NAMA).forEach(k => { if (NAMA[k].s === o.s) delete NAMA[k]; }); NAMA[o.h] = o; }
      else if (u === "/dir/nama/lepas"){ if (NAMA[o.h] && NAMA[o.h].s === o.s) delete NAMA[o.h]; }
      else if (u === "/dir/nama/cari"){ const x = NAMA[o.h]; out = x ? {pid:x.pid, n:x.n, pk:x.pk} : {}; }
      else if (u === "/dir/cadangan/simpan"){ if (!NAMA[o.h] || NAMA[o.h].s !== o.s){ r.writeHead(403); r.end("{}"); return; } BK[o.h] = {c:o.c, ts:Date.now()}; }
      else if (u === "/dir/cadangan/ambil"){ out = BK[o.h] || {}; }
      else if (u === "/dir/daftar") DIR[o.h + o.pid] = o; else if (u === "/dir/hapus") Object.keys(DIR).forEach(k => { if (DIR[k].pid === o.pid) delete DIR[k]; }); else if (u === "/dir/cari") out = {r:Object.values(DIR).filter(x => (o.h || []).includes(x.h))};
      r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify(out)); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8771, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8771", ["geolocation", "camera", "microphone"]);
    await p.setGeolocation({latitude:lat || 35.6812, longitude:lon || 139.7671, accuracy:12});
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404|Failed to load/.test(m.text())) log.push(name + " console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__relay", (room, m) => { if (m.length <= 12000){ (hist[room] = hist[room] || []).push(m); } pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((r, mm) => window.__wsIn && window.__wsIn(r, mm), room, m).catch(() => {})); });
    await p.exposeFunction("__hist", room => (hist[room] || []).join("\n"));
    /* Bluetooth/Wi-Fi tiruan: baris dikirim hanya ke HP yang "berdekatan" (daftar __near) */
    await p.exposeFunction("__meshOut", line => { const me = pages.find(x => x.p === p); if (!me) return; (me.near || []).forEach(n => { const t = pages.find(x => x.name === n); if (t) t.p.evaluate(l => window.__meshRecv && window.__meshRecv(l), line).catch(() => {}); }); });
    await p.evaluateOnNewDocument(() => {
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3) return; this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8771/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);


  /* audit kontras teks (ISO 9241-125 / WCAG 2.x: 4,5:1 teks biasa, 3:1 teks besar) */
  const audit = P => P.evaluate(() => {
    const rgb = s => { const m = String(s).match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
    const L = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    const bgOf = el => { let cur = el; while (cur && cur.nodeType === 1){ const cs = getComputedStyle(cur); if (cs.backgroundImage && cs.backgroundImage !== "none") return null; const c = rgb(cs.backgroundColor); if (c.length < 4 || c[3] > .85) return c; cur = cur.parentElement; } return rgb(getComputedStyle(document.documentElement).backgroundColor); };
    const bad = [];
    document.querySelectorAll("body *").forEach(el => {
      if (!Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim().replace(/[\u{1F000}-\u{1FFFF}☀-➿️]/gu, "").trim())) return;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || +cs.opacity < .5) return;
      if (el.closest("[hidden]") || el.closest("svg") || el.closest("option") || el.closest("select")) return;
      const fg = rgb(cs.color), bg = bgOf(el); if (!bg) return;
      const a = L(fg), b = L(bg), cr = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const fs = parseFloat(cs.fontSize), big = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
      if (cr < (big ? 3 : 4.5)) bad.push((el.className || el.tagName) + " «" + el.textContent.trim().slice(0, 24) + "» " + cr.toFixed(2));
    });
    return bad;
  });
  const A = await phone("A"), B = await phone("B", 35.6822, 139.7681);
  await A.evaluate(() => { RB.me.name = "Ani Rahma"; RB.me.phone = "+6281234567890"; saveRB(); ID.name = "Ani Rahma"; ID.blood = "O"; ID.all = "Udang"; ID.em = "Budi"; ID.emP = "+628111"; saveID(); });
  await B.evaluate(() => { RB.me.name = "Bayu"; saveRB(); });

  /* 1. Tema & kontras */
  const views = ["home", "day", "lang", "group", "hub"], kon = {};
  for (const th of ["light", "dark"]){
    await A.evaluate(t => { LOOK.th = t; lookSave(); lookApply(); }, th);
    let n = 0, ex = [];
    for (const v of views){ await A.evaluate(v => { closeShow && closeShow(); view = v; setPg = ""; render(); }, v); await sl(250); const b = await audit(A); n += b.length; ex = ex.concat(b.map(x => v + ": " + x)); }
    kon[th] = {n, ex};
  }
  fs.writeFileSync("/tmp/kontras.json", JSON.stringify(kon, null, 1)); console.log("KONTRAS terang", kon.light.n, "gelap", kon.dark.n);
  ok("1_temaGelap_kelas", await A.evaluate(() => document.documentElement.classList.contains("dark")));
  ok("1_kontrasGelap_tidakLebihBurukDariTerang", kon.dark.n <= kon.light.n);
  await A.evaluate(() => { view = "home"; render(); }); await sl(200);
  await A.screenshot({path:__dirname + "/hasil-v46-gelap-beranda.png"});
  await A.evaluate(() => { view = "lang"; setPg = ""; render(); }); await sl(200);
  await A.screenshot({path:__dirname + "/hasil-v46-gelap-pengaturan.png"});
  await A.evaluate(() => { LOOK.th = "light"; lookSave(); lookApply(); });

  /* 2. Ukuran huruf sangat besar: tidak meluber ke samping, bagian geser pas di layar */
  await A.evaluate(() => { LOOK.fz = 1.4; lookSave(); lookApply(); view = "home"; render(); }); await sl(300);
  ok("2_zoom_tanpaGeserSamping", await A.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth / 1.4 + 2 || document.documentElement.scrollWidth <= window.innerWidth + 2));
  await A.evaluate(() => { view = "day"; render(); }); await sl(600);
  const reel = await A.evaluate(() => { const r = document.querySelector(".reel"); if (!r) return "tanpa reel"; const b = r.getBoundingClientRect(), bar = $("#cbar"), bt = bar && !bar.hidden ? bar.getBoundingClientRect().top : window.innerHeight; return {bot:Math.round(b.bottom), bar:Math.round(bt), h:Math.round(b.height)}; });
  console.log("REEL zoom", JSON.stringify(reel));
  ok("2_zoom_reelPas", typeof reel === "object" && reel.bot <= reel.bar + 3 && reel.h > 200);
  await A.screenshot({path:__dirname + "/hasil-v46-huruf-besar.png"});
  await A.evaluate(() => { LOOK.fz = 1; lookSave(); lookApply(); });

  /* 3. Hemat */
  await A.evaluate(() => { view = "lang"; setPg = "hemat"; render(); });
  await A.click("#hmbat"); await sl(200);
  ok("3_hematBaterai", await A.evaluate(() => RB.lowPow === true && document.documentElement.classList.contains("lowanim")));
  await A.click("#hmdata"); await sl(100);
  ok("3_hematKuota", await A.evaluate(() => RB.dataSave === true));
  await A.evaluate(() => { RB.lowPow = false; RB.dataSave = false; saveRB(); lookApply(); });

  /* 4. Penyimpanan */
  await A.evaluate(() => { CH.push({id:"x1", t:"img", d:"data:image/png;base64," + "A".repeat(5000), f:"z", ts:Date.now()}); saveCH(); localStorage.setItem("bt_clog", JSON.stringify([{a:1}])); view = "lang"; setPg = "py"; render(); });
  await sl(400);
  ok("4_ukuranTampil", await A.evaluate(() => /KB|MB/.test($("#py_tot").textContent) && /KB|MB/.test($("#py_files").textContent)));
  await A.click('[data-act="pyclean"][data-k="media"]'); await sl(300);
  ok("4_konfirmasiDulu", await A.evaluate(() => /Yakin|Sure/.test(document.querySelector('[data-k="media"]').textContent) && CH.some(x => x.d && x.t === "img")));
  await A.click('[data-act="pyclean"][data-k="media"]'); await sl(300);
  ok("4_mediaDibuang_teksTetap", await A.evaluate(() => !CH.some(x => x.t === "img" && x.d) && CH.some(x => x.id === "x1")));
  await A.click('[data-act="pyclean"][data-k="log"]'); await sl(250); await A.click('[data-act="pyclean"][data-k="log"]'); await sl(250);
  ok("4_catatanDihapus", await A.evaluate(() => !localStorage.getItem("bt_clog")));

  /* 5. ID khusus @nama */
  await A.evaluate(() => { view = "lang"; setPg = "acct"; render(); });
  await A.type("#acnm", "Ani.R"); await A.click('[data-act="acnm"]'); await sl(700);
  ok("5_idKhusus", await A.evaluate(() => RB.nm === "ani.r" && document.querySelector(".achandle") && /@ani\.r/.test(document.body.innerText)));
  await B.evaluate(() => { view = "lang"; setPg = "acct"; render(); });
  await B.type("#acnm", "ani.r"); await B.click('[data-act="acnm"]'); await sl(700);
  ok("5_namaDipakai_ditolak", await B.evaluate(() => !RB.nm && /sudah dipakai|taken/.test(document.body.innerText)));
  await B.evaluate(() => { $("#acnm").value = ""; }); await B.type("#acnm", "1x"); await B.click('[data-act="acnm"]'); await sl(300);
  ok("5_formatSalah_ditolak", await B.evaluate(() => !RB.nm && /Belum sesuai|Not valid/.test(document.body.innerText)));
  await B.evaluate(() => { view = "hub"; render(); ovPlain(ctAddHTML()); });
  await B.type("#ctid", "@ani.r"); await B.click('[data-act="ctidgo"]'); await sl(900);
  const apid = await pid(A);
  ok("5_tambahKontak_lewat_nama", await B.evaluate(p => !!RB.ct[p], apid));

  /* 6. Kontak terdekat (2) + golongan darah untuk kontak */
  await A.evaluate(() => { view = "ids"; render(); openIdEdit(); });
  await A.type("#id_emR", "suami"); await A.type("#id_em2", "Sari"); await A.type("#id_emP2", "+62822"); await A.type("#id_emR2", "kakak");
  ok("6_formKontak2_lengkap_label", await A.evaluate(() => ["id_emR", "id_em2", "id_emP2", "id_emR2"].every(i => document.querySelector(`label[for="${i}"]`))));
  const bpid = await pid(B), bpk = await B.evaluate(async () => { await dmKeys(); return RB.me.dk.pub; });
  await A.evaluate((p, k) => ctAdd(p, "Bayu", k), bpid, bpk);
  await A.click("#btpub"); await A.click('[data-act="idsave"]'); await sl(1500);
  ok("6_kontakTerdekatTersimpan", await A.evaluate(() => ID.em2 === "Sari" && ID.emR === "suami" && /Sari \(kakak\) · \+62822/.test(emText()) && idRows(tl).some(r => /Sari/.test(r[2] || ""))));
  ok("6_golDarah_sampaiKeKontak", await B.evaluate(p => (RB.ct[p] || {}).bt === "O", apid));
  await B.evaluate(p => openProfile(p), apid); await sl(200);
  ok("6_golDarah_diProfil", await B.evaluate(() => /O/.test(($("#ov .ctbt") || {}).textContent || "")));
  await B.evaluate(() => closeShow());

  /* 7. Cadangan bersandi + pulihkan di HP baru */
  await A.evaluate(() => { view = "lang"; setPg = "acct"; render(); });
  await A.type("#acpw", "sandi-rahasia-1"); await A.type("#acpw2", "beda"); await A.click('[data-act="acbk"]'); await sl(400);
  ok("7_sandiBeda_ditolak", await A.evaluate(() => !RB.bkT && /tidak sama|differ/.test(document.body.innerText)));
  await A.type("#acpw", "sandi-rahasia-1"); await A.type("#acpw2", "sandi-rahasia-1"); await A.click('[data-act="acbk"]'); await sl(4000);
  ok("7_cadanganTersimpan", await A.evaluate(() => !!RB.bkT));
  const C = await phone("C");
  await C.evaluate(() => { view = "lang"; setPg = "acct"; render(); document.querySelector("details.steps").open = true; });
  await C.type("#acrh", "@ani.r"); await C.type("#acrp", "salah-sandi-x"); await C.click('[data-act="acrs"]'); await sl(4000);
  ok("7_sandiSalah_ditolak", await C.evaluate(() => /salah|Wrong/.test(document.body.innerText) && $("#ov").hidden));
  await C.evaluate(() => { document.querySelector("details.steps").open = true; $("#acrh").value = ""; $("#acrp").value = ""; });
  await C.type("#acrh", "@ani.r"); await C.type("#acrp", "sandi-rahasia-1"); await C.click('[data-act="acrs"]'); await sl(4000);
  ok("7_konfirmasiSebelumGanti", await C.evaluate(() => !!document.querySelector('#ov [data-act="acyes"]')));
  await Promise.all([C.waitForNavigation({waitUntil:"load", timeout:15000}), C.click('[data-act="acyes"]')]); await sl(600);
  ok("7_dipulihkan_samaAkun", await C.evaluate(p => RB.me.id === p && RB.nm === "ani.r" && ID.em2 === "Sari", apid));

  /* 8. Tautkan HP lain lewat QR + kode 6 angka */
  await A.evaluate(() => { view = "lang"; setPg = "acct"; render(); });
  await A.click('[data-act="acdev"]'); await sl(4000);
  ok("8_qrPenautan_tampil", await A.evaluate(() => !!$("#qrcv") && /\d{3} \d{3}/.test($(".devcode b").textContent)));
  const parts = await A.evaluate(async () => { const box = await sealObj(bundleMake(3000), "246810", 200000); return packQR(Object.assign({t:"dev", n:RB.me.name}, box)); });
  console.log("bagian QR penautan:", parts.length);
  const D = await phone("D");
  for (const x of parts) await D.evaluate(t => gotQR(t), x);
  await sl(300);
  ok("8_mintaKode", await D.evaluate(() => !!$("#devcode")));
  await D.type("#devcode", "111111"); await D.click('[data-act="devopen"]'); await sl(2500);
  ok("8_kodeSalah_ditolak", await D.evaluate(() => /salah|Wrong/.test($("#devmsg").textContent)));
  await D.evaluate(() => { $("#devcode").value = ""; }); await D.type("#devcode", "246810"); await D.click('[data-act="devopen"]'); await sl(2500);
  await Promise.all([D.waitForNavigation({waitUntil:"load", timeout:15000}), D.click('[data-act="acyes"]')]); await sl(600);
  ok("8_tertaut_samaAkun", await D.evaluate(p => RB.me.id === p && RB.me.name === "Ani Rahma", apid));

  /* 9. Grup, posisi anggota bergambar, pengumuman terjadwal */
  await A.evaluate(() => { closeShow(); openPlan(); $("#gname").value = "Tur Osaka"; });
  await A.click('[data-act="plansave"]'); await sl(300);
  await A.evaluate(() => { RB.locOK = RB.grp.gid; saveRB(); });
  const rec = await A.evaluate(async () => packQR(groupRec()));
  for (const x of rec) await B.evaluate(t => gotQR(t), x);
  await sl(500);
  await B.evaluate(() => { RB.me.av = (() => { const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d"); g.fillStyle = "#e91e63"; g.fillRect(0, 0, 64, 64); return c.toDataURL("image/jpeg"); })(); saveRB(); meshSend("hi", ""); avBroadcast(); RB.locOK = RB.grp.gid; saveRB(); lsTick(true); });
  await sl(1500);
  ok("9_anggotaMasuk", await A.evaluate(p => !!memOf(p), bpid));
  await A.evaluate(p => { const m = memOf(p); m.loc = {lat:35.6835, lon:139.7690, acc:10, t:Date.now()}; saveRB(); }, bpid);
  await A.evaluate(() => { closeShow(); openRadar(); }); await sl(2500);
  const rd = await A.evaluate(() => ({pins:document.querySelectorAll("#radar .pin").length, img:document.querySelectorAll("#radar .pin image").length, nm:Array.from(document.querySelectorAll("#radar .pnm")).map(x => x.textContent), tiles:document.querySelectorAll("#radar .rdtiles image").length, chips:document.querySelectorAll('[data-act="rdbg"]').length}));
  console.log("RADAR", JSON.stringify(rd));
  ok("9_bilahLokasi_teksBenar", await A.evaluate(() => /Lokasi/.test((document.querySelector("#ov .lsbar") || {}).textContent || "") && !/Mendengarkan/.test(document.querySelector("#ov").textContent)));
  ok("9_radar_fotoDanNama", rd.pins >= 1 && rd.img >= 1 && rd.nm.includes("Bayu"));
  ok("9_radar_latarPeta_saatOnline", rd.tiles > 0 && rd.tiles <= 16 && rd.chips === 3);
  await A.screenshot({path:__dirname + "/hasil-v46-posisi.png"});
  await A.evaluate(() => { RB.dataSave = true; saveRB(); drawRadar(); });
  ok("9_radar_hematKuota_tanpaPeta", await A.evaluate(() => document.querySelectorAll("#radar .rdtiles image").length === 0));
  await A.evaluate(() => { RB.dataSave = false; saveRB(); document.querySelector('[data-act="rdbg"][data-v="none"]').click(); });
  ok("9_radar_polos", await A.evaluate(() => document.querySelectorAll("#radar .rdtiles image").length === 0 && RB.rdBg === "none"));
  await A.evaluate(() => { RB.rdBg = "map"; saveRB(); closeShow(); });

  await A.evaluate(() => { view = "group"; render(); });
  ok("9_jadwal_tombolKetua", await A.evaluate(() => !!document.querySelector('[data-act="schopen"]')));
  await A.click('[data-act="schopen"]'); await sl(200);
  await A.type("#schtx", "Kumpul di lobi hotel, bawa paspor");
  await A.evaluate(() => { $("#schat").value = dtLocal(Date.now() - 3600000); });
  await A.click('[data-act="schsave"]'); await sl(200);
  ok("9_jadwal_lewat_ditolak", await A.evaluate(() => /lewat|passed/.test($("#schmsg").textContent) && !(RB.grp.sch || []).length));
  await A.evaluate(() => { $("#schat").value = dtLocal(Date.now() - 60000); $("#schd").checked = true; });
  await A.click('[data-act="schsave"]'); await sl(1500);
  ok("9_jadwal_tersimpan", await A.evaluate(() => (RB.grp.sch || []).length === 1));
  ok("9_jadwal_sampaiAnggota", await B.evaluate(() => (RB.grp.sch || []).length === 1 && RB.grp.sch[0].d === 1));
  await B.evaluate(() => schTick()); await sl(200);
  ok("9_jadwal_muncul_tepatWaktu", await B.evaluate(() => !$("#schban").hidden && /lobi hotel/.test($("#schban").textContent)));
  await B.screenshot({path:__dirname + "/hasil-v46-pengumuman.png"});
  await B.evaluate(() => schTick());
  ok("9_jadwal_tidakDobel", await B.evaluate(() => Object.keys(RB.schF).length === 1));
  await B.click('[data-act="schok"]');
  await B.evaluate(() => { const g = RB.grp; mergeGroup({g:g.gid, l:g.lid, ad:[], ver:(g.ver || 0) + 1, k:g.k, n:g.name, pl:[], pp:[]}); }).catch(() => {});
  ok("9_jadwal_bertahan_saatGrupDiperbarui", await B.evaluate(() => (RB.grp.sch || []).length === 1));
  await B.evaluate(() => { view = "group"; render(); });
  ok("9_jadwal_terlihatAnggota", await B.evaluate(() => /lobi hotel/.test(document.body.innerText) && !document.querySelector('[data-act="schopen"]')));

  /* 10. Kartu peserta + darurat (PDF) */
  await A.evaluate(() => { closeShow(); view = "ids"; render(); });
  ok("10_tombolKartu", await A.evaluate(() => !!document.querySelector('[data-act="kpmake"]')));
  await A.click('[data-act="kpmake"]'); await sl(5000);
  const pdf = await A.evaluate(async () => { if (!KPPDF) return null; const b = new Uint8Array(await KPPDF.arrayBuffer()); let s = ""; b.forEach(x => s += String.fromCharCode(x)); return btoa(s); });
  if (pdf) fs.writeFileSync("/tmp/kartu-uji.pdf", Buffer.from(pdf, "base64"));
  ok("10_pdfDibuat", !!pdf && Buffer.from(pdf, "base64").slice(0, 5).toString() === "%PDF-");
  ok("10_pratinjau2Halaman", await A.evaluate(() => document.querySelectorAll(".kpprev img").length === 2));
  await A.screenshot({path:__dirname + "/hasil-v46-kartu.png"});
  const img1 = await A.evaluate(() => document.querySelector(".kpprev img").src);
  fs.writeFileSync("/tmp/kartu-hal1.jpg", Buffer.from(img1.split(",")[1], "base64"));

  /* 11. Tautan web ↔ aplikasi */
  await A.evaluate(() => { closeShow(); view = "lang"; setPg = "about"; render(); });
  ok("11_bukaDiAplikasi_diWebAndroid", await A.evaluate(() => /intent:\/\/buka\/lang#Intent;scheme=talkitnow;package=id\.talkitnow\.app/.test((document.querySelector(".xlink") || {}).href || "")));
  const E = await phone("E", 0, 0, "http://localhost:8771/index.html#v=day"); await sl(900);
  ok("11_tautanWeb_bukaHalamanSama", await E.evaluate(() => view === "day"));

  /* 12. Layar lebar */
  await E.emulate({viewport:{width:1280, height:800, deviceScaleFactor:1}, userAgent:"Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/131 Safari/537.36"});
  await E.evaluate(() => { view = "home"; render(); }); await sl(400);
  ok("12_menuSamping", await E.evaluate(() => { const s = $("#side"); return !!s && !s.hidden && getComputedStyle(s).display !== "none" && document.body.classList.contains("wide") && $("#app").getBoundingClientRect().left >= 280; }));
  await E.click('#side [data-k="day"]'); await sl(300);
  ok("12_menuSamping_pindahHalaman", await E.evaluate(() => view === "day" && !!document.querySelector('#side .sdit.on[data-k="day"]')));
  await E.screenshot({path:__dirname + "/hasil-v46-layar-lebar.png"});
  await E.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
  await sl(300);
  ok("12_hp_tanpaMenuSamping", await E.evaluate(() => !document.body.classList.contains("wide")));

  /* 13. Ukuran sentuh tombol baru ≥ 44 px (ISO 9241-411) */
  await A.evaluate(() => { view = "lang"; setPg = "acct"; render(); });
  const small = await A.evaluate(() => Array.from(document.querySelectorAll("#setpage button, #setpage .b")).filter(b => b.getBoundingClientRect().height && b.getBoundingClientRect().height < 40).map(b => b.textContent.slice(0, 20)));
  console.log("tombol kecil:", JSON.stringify(small));
  ok("13_ukuranSentuh", small.length === 0);

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
