// Uji v64: tur semua fitur — dijalankan seperti pengguna (ketuk Coba → kembali → nilai), mencatat ketukan & waktu per bab; laporan & kirim ke pengembang.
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
  await new Promise(r => srv.listen(8800, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8800", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8800/index.html", {waitUntil:"load"});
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
  await A.bringToFront();
  await A.evaluate(() => { setSp("JP", "ja"); view = "lang"; setPg = "guide"; render(); }); await sl(400);
  ok("1_pintuMasuk_Panduan", await A.evaluate(() => { const b = document.querySelector('#app [data-act="tuopen"]'); return !!b && /Tur semua fitur/.test(b.textContent) && b.getBoundingClientRect().height >= 44; }));
  await A.evaluate(() => document.querySelector('#app [data-act="tuopen"]').click()); await sl(300);
  ok("1_kartuBab1", await A.evaluate(() => /Bab 1 dari 16/.test($("#ov").textContent) && /Gunanya/.test($("#ov").textContent) && /Cara pakai/.test($("#ov").textContent) && !!document.querySelector('[data-act="tutry"]')));
  await A.screenshot({path:__dirname + "/hasil-v64-tur.png"});
  /* simulasi pengguna: tiap bab ketuk Coba → lihat fitur → Kembali ke tur → Ya */
  const sim = [];
  for (let i = 0; i < 16; i++){
    const t0 = Date.now(); let taps = 0;
    const kode = await A.evaluate(() => TOUR[RB.tour.i][0]);
    await A.click('[data-act="tutry"]'); taps++; await sl(1100);
    const pill = await A.evaluate(() => !!$("#tupill") && $("#tupill").getBoundingClientRect().height >= 44);
    if (i === 6) await A.screenshot({path:__dirname + "/hasil-v64-coba-lokasi.png"});
    await A.click("#tupill"); taps++; await sl(300);
    const r = await A.evaluate(k => RB.tour.r[k] || {}, kode);
    const probe = await A.evaluate(() => !!document.querySelector(".tuprobe.ok"));
    await A.click('[data-act="tuyes"]'); taps++; await sl(250);
    sim.push({bab:i + 1, kode, terbuka:r.o === true && probe, tombolKembali:pill, ketuk:taps, detik:+((Date.now() - t0) / 1000).toFixed(1)});
  }
  console.log("SIMULASI " + JSON.stringify(sim));
  ok("2_semuaBab_terbuka", sim.every(x => x.terbuka));
  ok("2_tombolKembali_selaluAda", sim.every(x => x.tombolKembali));
  ok("2_darurat_tidakMengirimApaPun", await A.evaluate(() => !CH.some(c => c.t === "alert" || c.t === "sos") && !(RB.sos && RB.sos.on)));
  ok("3_ringkasan", await A.evaluate(() => /16 berjalan · 0 bermasalah · 0 belum dicoba/.test($("#ov").textContent) && document.querySelectorAll(".turow").length === 16));
  await A.screenshot({path:__dirname + "/hasil-v64-ringkasan.png"});
  /* satu bab bermasalah + catatan */
  await A.evaluate(() => document.querySelectorAll('[data-act="tujump"]')[2].click()); await sl(200);
  await A.evaluate(() => document.querySelector('[data-act="tuno"]').click()); await sl(200);
  await A.evaluate(() => { $("#tunote").value = "Papan ketik tidak muncul"; document.querySelector('[data-act="tusum"]').click(); }); await sl(200);
  ok("4_bermasalah_tercatat", await A.evaluate(() => /15 berjalan · 1 bermasalah/.test($("#ov").textContent) && /Papan ketik tidak muncul/.test($("#ov").textContent)));
  ok("4_laporan_tanpaDataPribadi", await A.evaluate(() => { const t = tuReport(); return new RegExp("Laporan uji fitur TalkItNow v" + APP_VER).test(t) && /3\. Mode berhadapan: ❌ bermasalah — Papan ketik tidak muncul/.test(t) && !t.includes(RB.me.id) && !t.includes(RB.me.name || "@@"); }));
  await A.evaluate(() => document.querySelector('[data-act="tusend"]').click()); await sl(500);
  ok("4_kirimKePengembang_lewatUsulan", await A.evaluate(() => view === "usul" && /Laporan uji fitur/.test(($("#ukeb") || {}).value || "") && /\n2\. /.test($("#ukeb").value) && usulDraft.jenis === "fix" && /Hasil tur/.test($("#ukata").value)));
  await A.evaluate(() => closeShow()); await sl(200);
  ok("4_tombolKembali_hilangSetelahSelesai", await A.evaluate(() => !$("#tupill")));
  /* pintu lain */
  await A.evaluate(() => { onbOpen(4); }); await sl(200);
  ok("5_panduanPertama_adaTur", await A.evaluate(() => !!document.querySelector('#ov .onbset [data-act="tuopen"]')));
  await A.evaluate(() => closeShow());
  ok("5_support", await A.evaluate(() => { const r = supFind("tur semua fitur"); return (Array.isArray(r) ? r[0] : r).id === "tur"; }));
  await A.evaluate(() => { lang = "en"; applyLang(); RB.tour.i = 0; tuCard(); }); await sl(200);
  ok("5_inggris", await A.evaluate(() => /Chapter 1 of 16/.test($("#ov").textContent)));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
