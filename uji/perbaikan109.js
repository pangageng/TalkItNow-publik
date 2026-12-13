// Uji v109: 🎓 Belajar sebelum berangkat — tiap bahasa: unit berurutan, soal sah (4 pilihan berbeda, jawaban benar ada), ujian lulus/gagal sesuai nilai, unit berikutnya terbuka, ujian kelulusan percakapan, tanda lulus, kalimat masuk Latihan harian.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const ROOMS = {}; let W98 = null; global.__failKirim = 0;
function mkRoom(){ const st = new Map(); return new W98.Room({storage:{get:async k => st.get(k), put:async (k, v) => { if (typeof k === "object") for (const [x, y] of Object.entries(k)) st.set(x, y); else st.set(k, v); }, setAlarm:async () => {}, getAlarm:async () => null, deleteAll:async () => st.clear()}, getWebSockets:() => [], waitUntil:() => {}, acceptWebSocket:() => {}}, {}); }
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/relay/kirim" || u === "/relay/ambil"){ const qs = new URL(q.url, "http://x").searchParams, room = qs.get("r"); const b = []; q.on("data", c => b.push(c)); q.on("end", async () => {
      if (u.endsWith("kirim") && global.__failKirim){ r.writeHead(503); r.end("{}"); return; }
      const R0 = ROOMS[room] = ROOMS[room] || mkRoom(); const res = await R0.fetch(new Request("https://room" + u.slice(6) + (u.endsWith("ambil") ? "?s=" + (qs.get("s") || 0) : ""), u.endsWith("kirim") ? {method:"POST", body:Buffer.concat(b).toString()} : {}));
      r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/tp/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const o = JSON.parse(Buffer.concat(b).toString() || "{}"); let out = {ok:1};
      if (u === "/dir/daftar") DIR[o.h + o.pid] = o; else if (u === "/dir/hapus") Object.keys(DIR).forEach(k => { if (DIR[k].pid === o.pid) delete DIR[k]; }); else if (u === "/dir/cari") out = {r:Object.values(DIR).filter(x => (o.h || []).includes(x.h))};
      r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify(out)); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t109.mjs", src); const W = W98 = await import("/tmp/_wk_t108.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8909, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8909", ["geolocation", "camera", "microphone"]);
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
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
      window.__upd = []; window.TINApp = {update(u){ window.__upd.push("u"); }, cancel(){ window.__upd.push("c"); }, busy(){ return false; }};
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => Object.assign({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]}, u.includes("alt=1") ? {alt:[{km:5.6, mn:15, g:[[-7.9336, 112.6516], [-7.95, 112.66], [-7.9774, 112.637]]}]} : {})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
        if (u.includes("/kurs")) return {ok:true, json: async () => ({r:{USD:1, IDR:16000, JPY:150, THB:35}})};
        if (u.includes("/terjemah")){ const j = JSON.parse(o.body); return {ok:true, json: async () => ({t:"[" + j.g + "] " + j.t})}; }
        if (u.includes("/geo/cari")) return {ok:true, json: async () => ([{n:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}])};
        if (u.includes("riwayat.json")) return window.__rw ? {ok:true, json: async () => window.__rw} : rf("/riwayat.json"); if (u.includes("/unduh/lama/daftar.json")) return {ok:true, json: async () => ({r:[{v:94, f:"TalkItNow-v94.apk", mb:11}]})}; if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3 || window.__off){ if (window.__off){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); setTimeout(() => this.onclose && this.onclose(), 50); } return; } this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ if (window.__off) return; window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8909/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  /* murid yang menjawab benar semua / sengaja salah: klik tombol sungguhan di layar */
  await A.evaluate(() => {
    window.__right = () => { const q = BLS.q[BLS.i]; const f = q.t === "pilih" || q.t === "ucap" ? q.x.ja : q.x.m; return q.t === "lanjut" ? q.ok : [f]; };
    window.__answer = good => {
      const q = BLS.q[BLS.i];
      if (q.t === "ucap" && BLS.pick == null){ document.querySelector('[data-act="bjnomic"]').click(); }
      const r = __right(), btns = [...document.querySelectorAll('[data-act="bjpick"]')];
      const b = btns.find(x => good ? r.includes(q.o[+x.dataset.i]) : !r.includes(q.o[+x.dataset.i]));
      if (!b) return "tanpa tombol " + q.t; b.click();
      const fb = document.querySelector(".bjfb"); if (!fb || !fb.classList.contains(good ? "ok" : "bad")) return "umpan balik salah " + q.t;
      document.querySelector('[data-act="bjnext"]').click(); return "";
    };
    window.__check = () => { const bad = []; (BLS.q || []).forEach((q, i) => {
      if (new Set(q.o).size !== q.o.length) bad.push(i + ":dobel");
      if (q.o.length < 2) bad.push(i + ":pilihan<2");
      const r = q.t === "lanjut" ? q.ok : [q.t === "pilih" || q.t === "ucap" ? q.x.ja : q.x.m];
      if (!q.o.some(o => r.includes(o))) bad.push(i + ":tanpa jawaban benar " + q.t);
      if (q.t === "lanjut" && q.o.filter(o => r.includes(o)).length !== 1) bad.push(i + ":lanjut ganda");
      if (q.t !== "angka" && /undefined|null/.test(q.o.join("|") + q.x.m + q.x.ja)) bad.push(i + ":undefined");
    }); return bad; };
  });
  const LS = await A.evaluate(() => Object.keys(LANGS));
  for (const L of LS){
    const r = await A.evaluate(async L => {
      const sl = ms => new Promise(r => setTimeout(r, ms)), out = {err:[]};
      RB.blj = {}; RB.srs = {}; setSp(countryOfLang(L), L); closeShow(); if (typeof goHome === "function") goHome(); render(); await sl(150);
      const strip = document.querySelector("#app .prstrip"); if (!strip){ out.err.push("tidak ada pintu 📚 di beranda"); return out; }
      strip.click(); await sl(100);
      const ov = () => document.querySelector(".prw") ? document.querySelector(".prw").innerText : "";
      if (/undefined|\{[a-z]+\}/.test(ov())) out.err.push("menu: teks rusak");
      const us = bljUnits(); out.units = us.length; out.miss = BLJU.length - us.length;
      if (document.querySelectorAll(".bjunit.lock").length !== us.length) out.err.push("kunci awal: " + document.querySelectorAll(".bjunit.lock").length + " ≠ " + us.length);
      for (let ui = 0; ui < us.length; ui++){
        const u = us[ui];
        /* unit terkunci tidak bisa dibuka lewat tombol */
        if (ui + 1 < us.length && document.querySelector(`[data-act="bjgo"][data-k="${us[ui + 1].k}"]`)) out.err.push(u.k + ": unit berikutnya sudah terbuka sebelum lulus");
        document.querySelector(`[data-act="bjgo"][data-k="${u.k}"][data-m="kenali"]`).click(); await sl(30);
        if (document.querySelectorAll(".bjli").length !== bljItems(u).length) out.err.push(u.k + ": jumlah kenali");
        document.querySelector('[data-act="bjgo"][data-m="latih"]').click(); await sl(30);
        out.err.push(...__check().map(x => u.k + " latih " + x));
        /* latihan: dua salah → diulang di akhir */
        let n0 = BLS.q.length, wrong = 0;
        while (BLS.mode === "latih" && BLS.i < BLS.q.length){ const e = __answer(wrong >= 2); if (wrong < 2) wrong++; if (e) { out.err.push(u.k + " latih " + e); break; } await sl(5); }
        if (BLS.q.length !== n0 + 2) out.err.push(u.k + ": soal salah tidak diulang (" + BLS.q.length + "/" + n0 + ")");
        if (!/Ujian|test/i.test(ov())) out.err.push(u.k + ": akhir latihan tanpa ajakan ujian");
        /* ujian gagal dulu (salah 3 dari 10 → 70%) */
        document.querySelector(`[data-act="bjgo"][data-k="${u.k}"][data-m="ujian"]`).click(); await sl(30);
        out.err.push(...__check().map(x => u.k + " ujian " + x));
        let k = 0; while (BLS.i < BLS.q.length){ const e = __answer(k++ >= 3); if (e){ out.err.push(u.k + " ujian " + e); break; } }
        if (bljSt().u[u.k].pass) out.err.push(u.k + ": lulus padahal nilai " + Math.round(bljSt().u[u.k].best * 100));
        if (!/80%/.test(ov())) out.err.push(u.k + ": layar gagal tanpa syarat 80%");
        document.querySelector(`[data-act="bjgo"][data-k="${u.k}"][data-m="latih"]`).click(); await sl(20);
        document.querySelector('[data-act="bjmenu"]').click(); await sl(20);
        if (document.querySelector(`[data-act="bjgo"][data-k="${(us[ui + 1] || {}).k}"]`)) out.err.push(u.k + ": unit berikut terbuka setelah gagal");
        document.querySelector(`[data-act="bjgo"][data-k="${u.k}"][data-m="ujian"]`).click(); await sl(20);
        while (BLS.i < BLS.q.length){ const e = __answer(true); if (e){ out.err.push(u.k + " ujian2 " + e); break; } }
        if (!bljSt().u[u.k].pass) out.err.push(u.k + ": tidak lulus padahal benar semua");
        document.querySelector('[data-act="bjmenu"]').click(); await sl(20);
      }
      out.deck = Object.keys(prDeck().it).length;
      if (!out.deck) out.err.push("kalimat unit tidak masuk Latihan harian");
      const fb = document.querySelector('[data-act="bjgo"][data-m="fin"]'); if (!fb){ out.err.push("ujian kelulusan tidak terbuka"); return out; }
      fb.click(); await sl(30);
      out.fin = BLS.q.length; out.finT = [...new Set(BLS.q.map(q => q.t))].join(",");
      out.err.push(...__check().map(x => "fin " + x));
      if (BLS.q.length < 9) out.err.push("ujian kelulusan terlalu sedikit: " + BLS.q.length);
      while (BLS.i < BLS.q.length){ const e = __answer(true); if (e){ out.err.push("fin " + e); break; } }
      if (!bljSt().fin || !bljSt().fin.pass) out.err.push("tidak lulus kelulusan");
      if (!document.querySelector(".bjcert")) out.err.push("tanpa tanda lulus");
      document.querySelector('[data-act="bjmenu"]').click(); await sl(20);
      if (!/🏅/.test(ov())) out.err.push("menu tanpa tanda lulus");
      closeShow(); await sl(50); render(); await sl(50);
      const s2 = document.querySelector("#app .prstrip"); if (!s2 || !s2.classList.contains("done")) out.err.push("beranda belum menandai lulus");
      return out;
    }, L);
    ok(L, r.err.length ? "⛔ " + r.err.slice(0, 6).join(" | ") : `✅ ${r.units} unit (kurang ${r.miss}), ${r.fin} soal kelulusan [${r.finT}], ${r.deck} kalimat ke latihan`);
  }
  /* bahasa antarmuka Inggris tidak memuat teks Indonesia */
  const en = await A.evaluate(async () => { lang = "en"; RB.blj = {}; setSp(countryOfLang("ja"), "ja"); render(); bljOpen(); await new Promise(r => setTimeout(r, 60)); const t = document.querySelector(".prw").innerText; closeShow(); lang = "id"; render(); return /Kenali|Latihan|Ujian|Belajar/.test(t) ? "⛔ teks Indonesia di antarmuka Inggris" : "✅ antarmuka Inggris"; });
  ok("antarmuka_en", en);
  /* ucapan: pengenal suara tiruan mendengar kalimat yang benar → dinilai benar */
  const sp = await A.evaluate(async () => { RB.blj = {}; setSp(countryOfLang("ms"), "ms"); render();
    window.listen = async () => ({text:BLS.q[BLS.i].x.ja});
    bljStart("u2", "ujian"); let i = BLS.q.findIndex(q => q.t === "ucap"); if (i < 0) return "⛔ tidak ada soal ucap"; BLS.i = i; bljDraw();
    document.querySelector('[data-act="bjmic"]').click(); await new Promise(r => setTimeout(r, 200));
    const r = document.querySelector(".bjfb"); closeShow(); return r && r.classList.contains("ok") ? "✅ ucapan benar dinilai benar" : "⛔ ucapan benar tidak diterima"; });
  ok("ucapan", sp);
  /* v110: satu pintu belajar — tidak ada kartu ganda, ulangan hanya berisi yang pernah ditemui, lulus unit dijadwalkan besok, tur membuka pintu yang sama, ikon tidak bentrok dengan tur */
  const v110 = await A.evaluate(async () => { const sl = ms => new Promise(r => setTimeout(r, ms)), e = [];
    RB.blj = {}; RB.srs = {}; setSp(countryOfLang("ja"), "ja"); closeShow(); view = "home"; render(); await sl(100);
    const cards = document.querySelectorAll("#app .prstrip"); if (cards.length !== 1) e.push("kartu belajar di beranda: " + cards.length);
    if (cards[0] && cards[0].dataset.act !== "bjopen") e.push("kartu tidak membuka Belajar");
    if (prDueN() !== 0 || prDueList().length !== 0) e.push("ulangan berisi kalimat yang belum pernah ditemui");
    if (!/Lanjut unit 1 dari/.test(cards[0] ? cards[0].textContent : "")) e.push("kartu tidak menunjukkan langkah berikutnya");
    bljStart("u1", "ujian"); while (BLS.i < BLS.q.length){ __answer(true); } 
    if (!Object.keys(prDeck().it).length) e.push("lulus unit tidak mengisi ulangan"); if (prDueN() !== 0) e.push("kalimat yang baru diuji langsung disuruh ulang hari ini");
    closeShow(); render(); await sl(50); if (!/Lanjut unit 2 dari/.test(document.querySelector("#app .prstrip").textContent)) e.push("kartu tidak maju ke unit 2");
    Object.values(prDeck().it).forEach(x => x.due -= 2 * 86400000); render();
    if (!/perlu diulang hari ini/.test(document.querySelector("#app .prstrip").textContent)) e.push("besok kartu tidak menunjukkan ulangan");
    document.querySelector("#app .prstrip").click(); await sl(80);
    const d = document.querySelector("#ov .bjdue"); if (!d) e.push("menu tanpa blok ulangan"); else { d.querySelector('[data-act="propen"]').click(); await sl(80); if (!PRS || !PRS.q.length) e.push("tombol ulangan tidak membuka sesi"); }
    if (/🎓/.test(document.querySelector("#ov").textContent)) e.push("ikon 🎓 (milik tur) dipakai di Belajar");
    closeShow(); await sl(50);
    const st = TOUR.find(x => x[0] === "pr"); if (st && st[2] !== "act:bjopen") e.push("tur menunjuk pintu lama");
    return e.length ? "⛔ " + e.join(" | ") : "✅ satu pintu, tanpa kalimat asing, jadwal benar, tur sama"; });
  ok("v110_satuPintu", v110);
  const errs = log.filter(x => /ERROR/.test(x)); ok("galat_halaman", errs.length ? "⛔ " + errs.slice(0, 3).join(" | ") : "✅ tidak ada");
  let bad = 0; for (const [k, v] of Object.entries(R)){ console.log(k.padEnd(14), v); if (/⛔/.test(v)) bad++; }
  console.log(bad ? "GAGAL " + bad : "SEMUA LULUS");
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
