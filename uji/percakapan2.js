// Uji v49: layar percakapan satu guliran (tidak ada bagian yang tenggelam), cara baca latin di semua pilihan, pesan pantauan tidak berulang.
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
  await new Promise(r => srv.listen(8778, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8778", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8778/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);


  const A = await phone("A");
  await A.evaluate(() => { setSp("JP", "ja"); });
  const vis = sel => A.evaluate(s => { const lg = $("#cvlog").getBoundingClientRect(), L = document.querySelectorAll(s), e = L[L.length - 1]; if (!e) return "tidak ada"; const r = e.getBoundingClientRect(); return r.top >= lg.top - 1 && r.top < lg.bottom - 20; }, sel);
  for (const k of ["toilet", "water", "sleep"]){
    await A.evaluate(k => { cvClose(); cvOpen(k); }, k); await sl(300);
    ok("1_" + k + "_satuGuliran", await A.evaluate(() => { const f = document.querySelector("#cv .cvfoot"); return f.children.length === 1 && !!f.querySelector("form.cvin") && !!document.querySelector("#cvlog .cvopts .cvas") && f.scrollHeight <= f.clientHeight + 1; }));
    ok("1_" + k + "_kalimatSaya_terlihat", await vis("#cvlog .cvb.me"));
    ok("1_" + k + "_pilihanPertama_terlihat", await vis("#cvlog .cvopts .cva"));
    ok("1_" + k + "_cvr_diKartuJawaban", await A.evaluate(() => Array.from(document.querySelectorAll(".cva")).filter(b => !b.dataset.act.includes("num")).every(b => b.querySelector(".cvr") && /[a-z]/.test(b.querySelector(".cvr").textContent))));
    await A.evaluate(() => document.querySelector('.cva[data-act="cvans"]').click()); await sl(300);
    ok("1_" + k + "_jawabanDia_adaCaraBaca", await A.evaluate(() => { const b = document.querySelectorAll(".cvb.they"); return !!b.length && !!b[b.length - 1].querySelector(".cvr"); }));
    ok("1_" + k + "_jawabanDia_terlihat", await vis("#cvlog .cvb.they"));
    ok("1_" + k + "_langkahSaya_adaCaraBaca", await A.evaluate(() => Array.from(document.querySelectorAll(".cvn[data-act=cvmine]")).every(b => b.querySelector(".cvr"))));
    ok("1_" + k + "_langkahPertama_terlihat", await vis("#cvlog .cvopts .cvn"));
    await A.screenshot({path:__dirname + "/hasil-v49-" + k + ".png"});
  }
  /* giliran panjang: tetap yang terbaru yang tampil */
  await A.evaluate(() => { cvClose(); cvOpen("dir"); for (let i = 0; i < 3; i++){ document.querySelector('.cva[data-act="cvans"]').click(); const n = document.querySelector('.cvn[data-act="cvmine"]:not(.ty)'); if (n) n.click(); } }); await sl(400);
  ok("2_banyakGiliran_terbaruTerlihat", await vis("#cvlog .cvb") && await vis("#cvlog .cvopts > *"));
  await A.evaluate(() => { LOOK.fz = 1.4; lookApply(); cvRender(); }); await sl(400);
  ok("2_hurufBesar_pilihanTerlihat", await vis("#cvlog .cvopts > *"));
  await A.screenshot({path:__dirname + "/hasil-v49-huruf-besar.png"});
  await A.evaluate(() => { LOOK.fz = 1; lookApply(); cvClose(); });
  /* pesan pantauan */
  const t = await A.evaluate(() => { let n = 0; const ot = toast; toast = m => { if (/belum mengizinkan/.test(m)) n++; return ot(m); };
    const me = RB.me.id, x = ts => ({t:"monr", f:"anggota1", n:"Marifah", ts, d:{to:me, k:"deny"}});
    monResIn(x(1000)); monResIn(x(1000)); monResIn(x(2000)); monResIn(x(3000)); toast = ot; return {n, len:MONR.filter(r => r.f === "anggota1").length}; });
  ok("3_pantauan_tidakBerulang", t.n === 1 && t.len === 3);
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
