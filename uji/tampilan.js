// Uji v43 di Chrome sungguhan: banyak grup + struktur 5 tingkat, kontak & pesan pribadi, status 24 jam,
// Sekitar & minta bantuan dalam radius (internet & estafet Bluetooth/Wi-Fi tiruan), papan pantau, tanda "bagian dari rombongan".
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
  await new Promise(r => srv.listen(8768, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8768", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8768/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);


  const A = await phone("A");
  await A.evaluate(async () => { RB.me.name = "Ani"; saveRB(); view = "home"; render(); });
  ok("1_tombolDarurat_beranda", await A.evaluate(() => !!document.querySelector(".pnhome") && !!$("#sosHdr")));
  ok("1_kebutuhanCepat", await A.evaluate(() => document.querySelectorAll(".needs .need").length >= 6));
  ok("1_ubinRombongan_kartu_hilang", await A.evaluate(() => !document.querySelector('.tile[data-k=group]') && !document.querySelector('.tile[data-k=ids]')));
  ok("1_ubinObrolan", await A.evaluate(() => /Obrolan/.test((document.querySelector('#app [data-k=chat]') || {}).textContent || "") && !/rombongan/i.test(document.querySelector('#app [data-k=chat]').textContent)));
  ok("2_bilahBawah_beranda", await A.evaluate(() => !$("#cbar").hidden && document.querySelectorAll("#cbar .cbi").length >= 3));
  await A.evaluate(() => document.querySelector('.need[data-k=sleep]').click()); await sl(300);
  ok("2_kebutuhan_buka_percakapan", await A.evaluate(() => !!CV && CV.k === "sleep"));
  await A.evaluate(() => { cvClose(); view = "sleep"; render(); });
  ok("2_topik_adaTombolPercakapan_danBilah", await A.evaluate(() => !!document.querySelector("[data-act=cvopen]") && !$("#cbar").hidden));
  await A.evaluate(() => { view = "hub"; render(); });
  ok("2_bilah_sembunyi_diObrolan", await A.evaluate(() => $("#cbar").hidden));
  await A.evaluate(() => { view = "day"; render(); }); await sl(400);
  ok("3_reel_terbentuk", await A.evaluate(() => !!REEL && REEL.children.length >= 3 && document.body.classList.contains("reelon")));
  ok("3_satuBagian_satuLayar", await A.evaluate(() => { const s = REEL.children[1]; return Math.abs(s.offsetHeight - REEL.clientHeight) < 2; }));
  ok("3_reel_tidakTertutupBilah", await A.evaluate(() => REEL.getBoundingClientRect().bottom <= $("#cbar").getBoundingClientRect().top + 1));
  await A.evaluate(() => document.querySelector("[data-act=rgo][data-d='1']").click()); await sl(900);
  ok("3_tombolTurun_pindahBagian", await A.evaluate(() => reelIdx() === 1 && /2 \/ /.test($(".rpos").textContent)));
  ok("3_petunjuk_dilipat", await A.evaluate(() => !!document.querySelector(".seg .tipd")));
  /* ketik bebas */
  await A.evaluate(() => { $("#cbin").value = "toilet"; $("#cbar").requestSubmit(); }); await sl(500);
  ok("4_ketikBebas_adaHasil", await A.evaluate(() => !$("#ov").hidden && /Kalimat Anda/.test($("#ov").textContent)));
  await A.evaluate(() => closeShow());
  /* mode darurat */
  await A.evaluate(() => $("#sosHdr").click()); await sl(500);
  ok("5_darurat_aktif", await A.evaluate(() => !!PN && !$("#panic").hidden && !!RB.meLost && !!RB.sos));
  ok("5_darurat_nomorTelepon", await A.evaluate(() => document.querySelectorAll("#panic a[href^='tel:']").length >= 1));
  await A.screenshot({path:__dirname + "/hasil-v45-darurat.png"});
  const hb = await A.$("#pnhold"); const bx = await hb.boundingBox();
  await A.mouse.move(bx.x + 20, bx.y + 20); await A.mouse.down(); await sl(1000); await A.mouse.up(); await sl(300);
  ok("5_ketukSingkat_tidakBerhenti", await A.evaluate(() => !!PN));
  await A.mouse.move(bx.x + 20, bx.y + 20); await A.mouse.down(); await sl(3400); await A.mouse.up(); await sl(400);
  ok("5_tahan3detik_berhenti", await A.evaluate(() => !PN && !RB.meLost && !RB.sos && $("#panic").hidden));
  /* kartu & dokumen di Profil */
  await A.evaluate(() => { view = "lang"; setPg = "prof"; render(); });
  ok("6_kartu_diProfil", await A.evaluate(() => !!document.querySelector("[data-act=goids]")));
  await A.evaluate(() => document.querySelector("[data-act=goids]").click()); await sl(400);
  ok("6_bukaKartu", await A.evaluate(() => view === "ids"));
  ok("7_tanpaLuapanHorizontal", await A.evaluate(async () => { const bad = []; for (const v of ["home", "day", "sleep", "sos", "dir", "they", "call", "hub"]){ view = v; render(); await new Promise(r => setTimeout(r, 150)); if (document.documentElement.scrollWidth > window.innerWidth + 1) bad.push(v); } window.__bad = bad; return !bad.length; }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
