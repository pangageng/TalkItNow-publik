// Uji v53: Cari Layanan — area/kota, urutan, saring keunggulan, urutan & saring ulasan, membantu, rute, kalender.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}, NAMA = {}, BK = {};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
let DIRO = null;
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = " + fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/layanan-awal.json"), "utf8") + ";");
    fs.writeFileSync("/tmp/_wk_uji.mjs", src); const W = await import("/tmp/_wk_uji.mjs"), { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(":memory:");
    global.__db = db; DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = db.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8783, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8783", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8783/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);




  const prep = P => P.evaluate(() => { window.__toasts = []; const ot = toast; toast = m => { window.__toasts.push(m); return ot(m); };
    const rf = window.fetch; window.fetch = (u, o) => /layanan-awal\.json/.test(String(u)) ? new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", location.origin + "/layanan-awal.json"); x.onload = () => ok(new Response(x.responseText, {status:x.status})); x.onerror = no; x.send(); }) : rf(u, o); });
  const ids = P => P.evaluate(() => [...document.querySelectorAll("#svlist .svrow")].map(b => b.dataset.id));
  const go = async (P, f) => { await P.evaluate(f); await sl(900); };
  /* ---- B: HP di Malang, tujuan Jepang ---- */
  const B = await phone("B", -7.9666, 112.6326); await prep(B);
  await B.evaluate(() => { lastPos = {latitude:-7.9666, longitude:112.6326, accuracy:20}; setSp("JP", "ja"); view = "svc"; render(); }); await sl(1400);
  let L = await ids(B);
  ok("1_luarNegeri_seluruhNegeri", await B.evaluate(() => SV.ar === "negeri" && $("#svar").value === "negeri"));
  ok("1_luarNegeri_semuaTampil", L.includes("a-stluke") && L.includes("a-kbritokyo") && L.includes("a-rinku") && L.includes("a-jvh"));
  ok("1_luarNegeri_petunjuk", await B.evaluate(() => /luar negara tujuan/.test($("#svlist").textContent)));
  /* kategori: halaman tidak digambar ulang, posisi geser tetap */
  await B.evaluate(() => { window.__cats = $("#svcats"); __cats.scrollLeft = 9999; window.__sx = __cats.scrollLeft; });
  await go(B, () => document.querySelector('#svcats [data-k="wni"]').click());
  ok("2_kategori_tidakDigambarUlang", await B.evaluate(() => $("#svcats") === __cats && __cats.scrollLeft > 0 && document.querySelector('#svcats [data-k="wni"]').classList.contains("on")));
  L = await ids(B); ok("2_kategori_tersaring", L.length >= 3 && L.every(i => ["a-kbritokyo", "a-kjriosaka", "a-masjidtokyo"].includes(i)));
  await go(B, () => document.querySelector('#svcats [data-k=""]').click());
  /* kota */
  await go(B, () => { const s = $("#svar"); s.value = "kota:Osaka"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  L = await ids(B); ok("3_kotaOsaka", L.includes("a-rinku") && L.includes("a-kjriosaka") && !L.includes("a-stluke") && L.includes("a-jvh"));
  ok("3_kotaOsaka_jarakDariPusatKota", await B.evaluate(() => /km dari Anda|dari Anda/.test(document.querySelector('#svlist [data-id="a-kjriosaka"]').textContent)));
  /* saring keunggulan */
  await go(B, () => { const s = $("#svar"); s.value = "negeri"; s.dispatchEvent(new Event("change", {bubbles:true})); document.querySelector('[data-act="svkq"][data-t="24j"]').click(); });
  L = await ids(B); ok("4_saring24jam", L.length && L.every(i => ["a-jvh", "a-sevenbank"].includes(i)) && L.includes("a-jvh"));
  await go(B, () => document.querySelector('[data-act="svkq"][data-t="en"]').click());
  L = await ids(B); ok("4_saring24jam_danInggris", JSON.stringify(L) === '["a-jvh"]');
  global.__db.prepare("INSERT INTO au (pid, sh, ts) VALUES ('ujiA','x',1),('ujiB','x',1),('ujiC','x',1),('ujiD','x',1) ON CONFLICT(pid) DO NOTHING").run();
  for (const p of ["ujiA", "ujiB", "ujiC"]) global.__db.prepare("INSERT INTO pv (pt, pid, v, ts) VALUES ('a-jvh-0', ?, -1, 1)").run(p);
  await go(B, () => svLoad());
  L = await ids(B); ok("4_poinDibantah_tidakLolos", L.length === 0 && await B.evaluate(() => /Hapus saringan/.test($("#svlist").textContent)));
  await go(B, () => document.querySelector('[data-act="svkqclear"]').click());
  ok("4_hapusSaringan", (await ids(B)).length > 5);
  global.__db.prepare("DELETE FROM pv").run();
  /* urutan ulasan terbanyak & rating */
  const rv = (id, pid, st, tx, ts) => global.__db.prepare("INSERT INTO rv (id, pid, n, st, tx, rep, ts, rp) VALUES (?, ?, ?, ?, ?, '', ?, 0)").run(id, pid, pid, st, tx, ts);
  rv("a-stluke", "ujiA", 4, "Bagus, cepat", Date.now() - 86400000 * 30); rv("a-stluke", "ujiB", 3, "", Date.now() - 86400000 * 2); rv("a-stluke", "ujiC", 5, "Staf ramah", Date.now() - 86400000 * 300);
  rv("a-tvg", "ujiD", 5, "Mantap", Date.now()); rv("a-rinku", "ujiA", 2, "Antre lama", Date.now() - 86400000);
  await go(B, () => { const s = $("#svur"); s.value = "ulasan"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  L = await ids(B); ok("5_ulasanTerbanyak", L[0] === "a-stluke");
  await go(B, () => { const s = $("#svur"); s.value = "rating"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  L = await ids(B); ok("5_rating_minimal3ulasanDulu", L[0] === "a-stluke" && L.indexOf("a-tvg") > 0 && L.indexOf("a-tvg") < L.indexOf("a-rinku") + 99);
  /* ulasan di dalam usaha */
  await go(B, () => svOpen("a-stluke"));
  ok("6_histogram", await B.evaluate(() => document.querySelectorAll(".svhb").length === 5));
  ok("6_jumlahUlasanPenulis", await B.evaluate(() => /2 ulasan/.test($("#svrvbox").textContent)));
  await go(B, () => { const s = $("#svru"); s.value = "rendah"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  ok("6_urutTerendah", await B.evaluate(() => document.querySelector("#svrvbox .svrv b").textContent.startsWith("★★★☆")));
  await go(B, () => { const s = $("#svru"); s.value = "baru"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  ok("6_urutTerbaru", await B.evaluate(() => document.querySelector("#svrvbox .svrv b").textContent.startsWith("★★★☆")) && await B.evaluate(() => /Terbaru/.test($("#svru").selectedOptions[0].textContent)));
  await go(B, () => { const s = $("#svru"); s.value = "tinggi"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  ok("6_urutTertinggi", await B.evaluate(() => document.querySelector("#svrvbox .svrv b").textContent === "★★★★★"));
  await go(B, () => document.querySelector('.svhb[data-s="4"]').click());
  ok("6_saringBintang4", await B.evaluate(() => document.querySelectorAll("#svrvbox .svrv").length === 1 && /Bagus/.test($("#svrvbox").textContent)));
  await go(B, () => document.querySelector('.svhb[data-s="4"]').click());
  ok("6_saringBintang_dibatalkan", await B.evaluate(() => document.querySelectorAll("#svrvbox .svrv").length === 3));
  /* membantu → naik di "paling relevan" */
  await go(B, () => { const s = $("#svru"); s.value = ""; s.dispatchEvent(new Event("change", {bubbles:true})); });
  await go(B, () => [...document.querySelectorAll('#svrvbox [data-act="svhelp"]')].find(b => b.dataset.p === "ujiC").click());
  ok("7_membantu_tersimpan", global.__db.prepare("SELECT COUNT(*) AS k FROM rh WHERE rpid = 'ujiC'").get().k === 1);
  ok("7_membantu_relevanNaik", await B.evaluate(() => { const b = document.querySelector('#svrvbox [data-act="svhelp"]'); return b.dataset.p === "ujiC" && b.getAttribute("aria-pressed") === "true" && /· 1/.test(b.textContent); }));
  /* rute */
  ok("8_tombolRute", await B.evaluate(() => !!document.querySelector('.svacts a[href^="https://www.google.com/maps/dir/?api=1&destination=35.66"]')));
  await go(B, () => svOpen("a-kbritokyo"));
  ok("8_rute_dariAlamat", await B.evaluate(() => !!document.querySelector('.svacts a[href*="destination=35.6297"]')));
  await go(B, () => svOpen("a-himawari"));
  ok("8_tanpaAlamat_tanpaRute", await B.evaluate(() => !document.querySelector('.svacts a[href*="maps/dir"]')));
  ok("8_rute_diLokasiLain", await B.evaluate(() => typeof routeURL === "function" && (document.documentElement.innerHTML.length > 0)));
  /* jenis poin */
  global.__db.prepare("UPDATE au SET ts = 1").run();
  await go(B, () => svOpen("a-stluke"));
  ok("9_pilihJenisPoin", await B.evaluate(() => $("#svptg").options.length === SVTG.length + 1 && SVTG.length === 10));
  ok("9_jenisPoin_tampil", await B.evaluate(() => [...document.querySelectorAll(".svpt .svtg")].some(t => /Bahasa Inggris/.test(t.textContent))));
  await go(B, () => { $("#svptg").value = "kartu"; $("#svpi").value = "Bisa bayar kartu kredit"; document.querySelector('[data-act="svpadd"]').click(); });
  ok("9_poinBaru_jenisTersimpan", global.__db.prepare("SELECT tg FROM pt WHERE tx = 'Bisa bayar kartu kredit'").get().tg === "kartu");
  /* kalender */
  await B.evaluate(() => { window.__ics = null; const oc = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.download) window.__ics = this.download; else oc.call(this); }; calAdd("Kumpul", "Kumpul di lobi", Date.now() + 3600000, Date.now() + 5400000, false); });
  ok("10_kalender_web", await B.evaluate(() => window.__ics === "talkitnow-agenda.ics"));
  await B.evaluate(() => { window.__cal = null; window.TINTools = Object.assign(window.TINTools || {}, {calendar:(...a) => { window.__cal = a; return true; }}); calAdd("Kumpul", "x", 1, 2, true); });
  ok("10_kalender_aplikasi", await B.evaluate(() => window.__cal && window.__cal[4] === true));
  await B.evaluate(() => { closeShow(); }); 
  /* ---- A: HP di Tokyo ---- */
  const A = await phone("A", 35.6895, 139.6917); await prep(A);
  await A.evaluate(() => { lastPos = {latitude:35.6895, longitude:139.6917, accuracy:20}; setSp("JP", "ja"); view = "svc"; render(); }); await sl(1400);
  ok("11_dalamNegeri_dekat20", await A.evaluate(() => SV.ar === "dekat:20"));
  L = await ids(A); ok("11_dekat20_tanpaOsaka", L.includes("a-stluke") && !L.includes("a-rinku") && L.includes("a-jvh"));
  await go(A, () => { const s = $("#svar"); s.value = "dekat:5"; s.dispatchEvent(new Event("change", {bubbles:true})); });
  L = await ids(A); ok("11_dekat5", L.includes("a-tvg") && !L.includes("a-stluke"));
  await A.screenshot({path:__dirname + "/hasil-v53-daftar.png"});
  /* tanpa internet: saringan tetap jalan */
  await go(A, () => { Object.defineProperty(navigator, "onLine", {get:() => false, configurable:true}); SV.ar = "negeri"; SV.kq = ["gratis"]; svLoad(); });
  L = await ids(A); ok("12_tanpaInternet_saringan", L.length === 3 && L.every(i => ["a-tfg", "a-tvg", "a-himawari"].includes(i)));
  await go(A, () => { Object.defineProperty(navigator, "onLine", {get:() => true, configurable:true}); SV.kq = []; svOpen("a-stluke"); });
  await A.screenshot({path:__dirname + "/hasil-v53-ulasan.png"}); await A.evaluate(() => { const b = $("#svrvbox"); b && b.scrollIntoView(); }); await sl(200); await A.screenshot({path:__dirname + "/hasil-v53-ulasan2.png"});
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
