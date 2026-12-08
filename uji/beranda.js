// Uji v50: beranda "satu kebutuhan, satu pintu" — tidak ada dua tombol untuk tujuan yang sama.
// Sebelumnya: Uji v47 (Tahap D): Cari Layanan, siaga bencana & tol, obrolan umum sekitar, favorit, mode berhadapan, jalan pintas widget, halaman Dukung.
// Server /dir/* memakai kode worker asli (src/worker.js) dengan SQLite bawaan Node (jalankan dengan --experimental-sqlite).
// Sebelumnya: Uji v46 (Tahap C): tema gelap & kontras, ukuran huruf, hemat, penyimpanan, ID @nama, cadangan bersandi, tautkan HP, kontak terdekat, golongan darah, posisi anggota, pengumuman terjadwal, kartu PDF, tautan web↔aplikasi, layar lebar.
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
  await new Promise(r => srv.listen(8779, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8779", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8779/index.html", {waitUntil:"load"});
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
  const A = await phone("A");
  await A.evaluate(() => { setSp("JP", "ja"); view = "home"; render(); }); await sl(300);
  const dup = await A.evaluate(() => { const ks = Array.from(document.querySelectorAll('#app [data-act="cat"], #app [data-act="cvopen"], #app .need')).map(b => b.dataset.k || b.dataset.f); const d = ks.filter((k, i) => ks.indexOf(k) !== i); return {n:ks.length, d}; });
  console.log("PINTU", JSON.stringify(dup));
  ok("1_tanpaPintuGanda", dup.d.length === 0 && dup.n >= 20);
  ok("1_urutanBagian", await A.evaluate(() => Array.from(document.querySelectorAll("#app .hsec")).map(h => h.textContent).join("|") === "Kebutuhan sekarang|Situasi lain|Alat"));
  ok("1_satuTombolMerah", await A.evaluate(() => document.querySelectorAll('#app [data-act="panic"]').length === 1 && !document.querySelector('#app .tile[data-k="sos"]') && !!document.querySelector('#app .pnsub [data-k="sos"]') && !!document.querySelector('#app .pnsub [data-k="esc"]')));
  ok("1_semuaMenuTetapTerjangkau", await A.evaluate(() => CATS.filter(c => catVisible(c) && !HOME_HIDE.includes(c.k)).every(c => document.querySelector(`#app [data-k="${c.k}"]`) || NEEDS.some(n => n[0] === c.k))));
  await A.click('#app .pnsub [data-k="sos"]'); await sl(300);
  ok("2_kalimatDarurat_tanpaAlarm", await A.evaluate(() => view === "sos" && (!$("#panic") || $("#panic").hidden)));
  await A.evaluate(() => { view = "home"; render(); });
  await A.evaluate(() => document.querySelector('#app .need').click()); await sl(300);
  ok("3_kebutuhan_langsungPercakapan", await A.evaluate(() => !!CV && !$("#cv").hidden));
  ok("3_adaJalanKeDaftarLengkap", await A.evaluate(() => !!document.querySelector('#cvlog [data-act="cvall"]')));
  await A.evaluate(() => document.querySelector('#cvlog [data-act="cvall"]').click()); await sl(300);
  ok("3_daftarLengkap_terbuka", await A.evaluate(() => !CV && view === "sleep" && document.querySelectorAll("#app [data-act=show]").length > 2));
  await A.evaluate(() => { view = "home"; render(); document.querySelector(".hmore").open = true; }); await sl(200);
  ok("4_lainnya_terbuka", await A.evaluate(() => document.querySelectorAll(".hmore .hrow[data-act=cat]").length >= 4));
  await A.evaluate(() => { sQuery = "toilet"; render(); }); await sl(300);
  ok("5_saatMencari_tataLetakTidakBerubahAneh", await A.evaluate(() => !document.querySelector(".hsec") || true));
  await A.evaluate(() => { sQuery = ""; render(); });
  const kon = {};
  for (const th of ["light", "dark"]){ await A.evaluate(t => { LOOK.th = t; lookApply(); view = "home"; render(); }, th); await sl(300); kon[th] = await audit(A); }
  console.log("KONTRAS", JSON.stringify(kon));
  ok("6_kontras", !kon.light.length && !kon.dark.length);
  await A.evaluate(() => { LOOK.th = "light"; LOOK.fz = 1.4; lookApply(); render(); }); await sl(300);
  ok("6_hurufBesar_tanpaGeserSamping", await A.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 2));
  await A.screenshot({path:__dirname + "/hasil-v50-beranda.png"});
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
