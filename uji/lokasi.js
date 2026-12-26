// Uji v60: lokasi terpadu — layar penuh dari ＋, bagikan lokasi terkini, kirim sekali, minta lokasi, area (geofence) // Uji v56: Mode Pendamping (HP anak), satu arah, Mode Sederhana, jawaban suara dari layanan tampil di obrolan. peringatan, avatar bisa diketuk.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const o = JSON.parse(Buffer.concat(b).toString() || "{}"); let out = {ok:1};
      if (u === "/dir/daftar") DIR[o.h + o.pid] = o; else if (u === "/dir/hapus") Object.keys(DIR).forEach(k => { if (DIR[k].pid === o.pid) delete DIR[k]; }); else if (u === "/dir/cari") out = {r:Object.values(DIR).filter(x => (o.h || []).includes(x.h))};
      r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify(out)); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8796, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8796", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8796/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const A = await phone("A"), B = await phone("B", 35.682), C = await phone("C", 35.683);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  async function give(L, Ms){ const q = await L.evaluate(() => packQR(groupRec())); for (const M of Ms) { for (const x of q) await M.evaluate(s => gotQR(s), x); await M.evaluate(() => { closeShow(); netStart(); }); } }
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Rombongan Uji"; document.querySelector("[data-act=plansave]").click(); });
  for (const M of [B, C]) await join(A, M);
  await A.evaluate(() => { closeShow(); netStart(); });
  await give(A, [B, C]); await sl(1500);
  const [pa, pb, pc] = await Promise.all([A, B, C].map(P => P.evaluate(() => RB.me.id)));
  for (const P of [A, B, C]) await P.evaluate(() => ambilPos());
  /* 1. ＋ → Lokasi membuka layar penuh (tidak langsung mengirim) */
  await A.bringToFront();
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); document.querySelector('[data-act="csheet"]').click(); document.querySelector('#csheet [data-act="mloc"]').click(); }); await sl(600);
  ok("1_layarPenuh", await A.evaluate(() => { const l = $("#lc"); if (!l) return false; const r = l.getBoundingClientRect(); return r.width >= 400 && r.height >= 800 && $("#lcmap").getBoundingClientRect().height >= 300; }));
  ok("1_tidakLangsungKirim", await A.evaluate(() => !CH.some(c => c.t === "loc")));
  ok("1_pilihanSepertiWhatsApp", await A.evaluate(() => document.querySelectorAll('#lcsheet [data-act="lcdur"]').length === 3 && !!document.querySelector('[data-act="lconce"]') && !!document.querySelector('[data-act="lcreq"]') && !!document.querySelector('[data-act="lclive"]')));
  ok("1_ketuaBisaBuatArea", await A.evaluate(() => !!document.querySelector('[data-act="gfnew"]')));
  /* 2. buat area lingkaran 300 m di posisi ketua */
  await A.evaluate(() => document.querySelector('[data-act="gfnew"]').click()); await sl(200);
  ok("2_formArea_tigaBentuk", await A.evaluate(() => document.querySelectorAll('[data-act="gfshape"]').length === 3 && !!$("#gfr")));
  await A.evaluate(() => { $("#gfn").value = "Hotel Sakura"; const r = $("#gfr"); r.value = 300; r.dispatchEvent(new Event("input", {bubbles:true})); document.querySelector('[data-act="gfsave"]').click(); }); await sl(300);
  ok("2_areaTersimpan", await A.evaluate(() => (RB.grp.gf || []).length === 1 && RB.grp.gf[0].n === "Hotel Sakura" && RB.grp.gf[0].r === 300));
  ok("2_tampilDiPeta", await A.evaluate(() => !!document.querySelector("#lcsvg circle.gf")));
  await A.screenshot({path:__dirname + "/hasil-v60-lokasi.png"});
  /* kiriman area ke anggota lewat jaringan: tunggu sampai 20 dtk (di mesin sibuk bisa lebih dari 3 dtk) */
  for (let i = 0; i < 40 && !(await B.evaluate(() => (RB.grp.gf || []).length === 1)); i++) await sl(500);
  ok("2_sampaiKeAnggota", await B.evaluate(() => (RB.grp.gf || []).length === 1 && RB.grp.gf[0].n === "Hotel Sakura"));
  /* bentuk persegi & bebas */
  ok("2_persegiDanBebas", await A.evaluate(() => { GFD = {id:"t1", t:"r", w:"out", n:"x"}; gfTap(35.680, 139.766); gfTap(35.682, 139.768); const r = GFD.p.length === 4 && gfIn(GFD, 35.681, 139.767) && !gfIn(GFD, 35.69, 139.767) && gfMeasure(GFD).a > 30000;
    GFD = {id:"t2", t:"p", w:"out", n:"y"}; gfTap(35.680, 139.766); gfTap(35.682, 139.766); gfTap(35.681, 139.769); const p = GFD.p.length === 3 && gfIn(GFD, 35.681, 139.767) && !gfIn(GFD, 35.679, 139.770); GFD = null; return r && p; }));
  /* 3. Budi berbagi lokasi terkini 15 menit */
  await A.evaluate(() => lcClose());
  await B.bringToFront();
  await B.evaluate(() => { DMTO = null; view = "chat"; render(); lcOpen(); }); await sl(400);
  /* mesin sibuk: tunggu lembar lokasi benar-benar tampil (maks 10 dtk) */
  for (let i = 0; i < 20 && !(await B.evaluate(() => !!document.querySelector('[data-act="lcdur"][data-v="900000"]'))); i++) await sl(500);
  ok("3_anggotaTanpaTombolArea", await B.evaluate(() => !document.querySelector('[data-act="gfnew"]') && /Hotel Sakura/.test($("#lcsheet").textContent)));
  await B.evaluate(() => { document.querySelector('[data-act="lcdur"][data-v="900000"]').click(); $("#lcnote").value = "Saya di lobi"; document.querySelector('[data-act="lclive"]').click(); }); await sl(3000);
  ok("3_berbagiAktif", await B.evaluate(() => !!RB.live && RB.live.u > Date.now() && /tersisa/.test($("#lcsheet").textContent)));
  ok("3_gelembungLangsung", await A.evaluate(() => { const c = CH.find(x => x.t === "loc" && x.lv); return !!c && c.cap === "Saya di lobi"; }));
  await A.bringToFront(); await A.evaluate(() => { view = "chat"; render(); });
  ok("3_tombolLihatLangsung", await A.evaluate(() => /Lokasi langsung/.test($("#chatlist").textContent) && !!document.querySelector('#chatlist [data-act="lcopen"]')));
  /* 4. Budi keluar area → ketua diberi tahu */
  await B.bringToFront();
  await B.setGeolocation({latitude:35.700, longitude:139.7671, accuracy:10});
  await B.evaluate(async () => { RB.gfSt = {}; gfSelf({latitude:35.6812, longitude:139.7671}); lastPos = null; await lcLiveTick(true); }); await sl(1500);
  for (let i = 0; i < 30 && !(await B.evaluate(() => Object.values(RB.gfSt).some(v => v === false))); i++) await sl(500);
  ok("4_budiDiberiTahu", await B.evaluate(() => Object.values(RB.gfSt).some(v => v === false)));
  await A.bringToFront(); await sl(500);
  for (let i = 0; i < 40 && !(await A.evaluate(() => !!$("#gfban") && $("#gfban").classList.contains("bad"))); i++) await sl(500);
  ok("4_ketuaDapatPeringatan", await A.evaluate(() => !!$("#gfban") && $("#gfban").classList.contains("bad") && /Budi keluar dari area "Hotel Sakura"/.test($("#gfban").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v60-peringatan.png"});
  await A.evaluate(() => document.querySelector('#gfban [data-act="lcopen"]').click()); await sl(500);
  ok("5_bukaPeta_fokusBudi", await A.evaluate(p => !!$("#lc") && LCSEL === p && /Budi/.test($("#lcsheet").textContent), pb));
  ok("5_avatarMerah", await A.evaluate(p => !!document.querySelector(`.lcav.warn[data-p="${p}"]`), pb));
  ok("5_kartu_pesanTeleponArahProfil", await A.evaluate(() => ["lcmsg", "lccall", "lcgo", "lcprof"].every(a => !!document.querySelector(`#lcsheet [data-act="${a}"]`))));
  await A.screenshot({path:__dirname + "/hasil-v60-kartu.png"});
  await A.evaluate(() => document.querySelector('[data-act="lcback"]').click()); await sl(100);
  await A.evaluate(p => document.querySelector(`.lcav[data-p="${p}"]`).click(), pb); await sl(200);
  ok("5_ketukAvatar_bukaKartu", await A.evaluate(() => LCMODE === "card" && !!document.querySelector('#lcsheet [data-act="lcmsg"]')));
  await A.evaluate(p => document.querySelector('#lcsheet [data-act="lcmsg"]').click(), pb); await sl(300);
  ok("5_pesan_bukaObrolanPribadi", await A.evaluate(p => !$("#lc") && view === "chat" && DMTO === p, pb));
  /* 6. minta lokasi Citra (pribadi) */
  await A.evaluate(p => { openDM(p); lcOpen(); document.querySelector('[data-act="lcreq"]').click(); }, pc); await sl(3000);
  await C.bringToFront(); await sl(300);
  ok("6_citraDapatPermintaan", await C.evaluate(p => !!(RB.lReqIn || {})[p] && !!document.querySelector('[data-act="lrok"]'), pa));
  await C.evaluate(p => { const cb = document.querySelector(`[data-lralw="${p}"]`); if (cb) cb.checked = true; document.querySelector('[data-act="lrok"]').click(); }, pa); await sl(4000);
  ok("6_lokasiCitraSampai", await A.evaluate(p => DMS.some(c => c.t === "loc" && c.dm === p && !c.me), pc));
  ok("6_selaluIzinkan", await C.evaluate(p => RB.lAllow[p] === 1, pa));
  /* 7. berhenti berbagi */
  await B.bringToFront(); await B.evaluate(() => { lcOpen(); document.querySelector('#lcsheet [data-act="lcstop"]').click(); }); await sl(300);
  ok("7_berhentiBerbagi", await B.evaluate(() => !RB.live));
  ok("8_kembaliMenutup", await B.evaluate(() => tinBack() === 1 && !$("#lc")));
  ok("9_support", await B.evaluate(() => supFind("bagikan lokasi live geofence")[0].id === "loc"));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 400)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
