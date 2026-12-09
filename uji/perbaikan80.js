// Uji v80: Tumpangan lintas bahasa (kalimat cepat, terjemah catatan), lintas mata uang (kurs), lintas layanan (barang/beli/makan), detail & akses titik, batas antar, ketentuan kartu sepakat, favorit, nebeng searah, foto dari galeri, kuota penyambung. (kerangka uji v79)
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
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
/* v106: tombol bantuan ada di «Detail & bantuan» yang dilipat — buka dulu seperti pengguna */
const clk = async (P, sel, o) => { await P.evaluate(s => { const e = document.querySelector(s); if (e){ let d = e.closest("details"); while (d){ d.open = true; d = d.parentElement && d.parentElement.closest("details"); } e.scrollIntoView({block:"center"}); if (e.matches('[data-act="tjend"],[data-act="tjnoshow"],[data-act="rdcancel"],[data-act="rdrej"],[data-act="rdblock"]')) e.dataset.held = String(Date.now()); } }, sel).catch(() => {}); return P.click(sel, o); };
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t80.mjs", src); const W = await import("/tmp/_wk_t80.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8880, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8880", ["geolocation", "camera", "microphone"]);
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
      /* v97: sensor kantuk tiruan — dianggap sudah aktif agar alur lama tetap teruji */
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => ({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
        if (u.includes("/kurs")) return {ok:true, json: async () => ({r:{USD:1, IDR:16000, JPY:150, THB:35}})};
        if (u.includes("/terjemah")){ const j = JSON.parse(o.body); return {ok:true, json: async () => ({t:"[" + j.g + "] " + j.t})}; }
        if (u.includes("/geo/cari")) return {ok:true, json: async () => ([{n:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}])};
        if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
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
    await p.goto(url || "http://localhost:8880/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);




  /* 0. server: /terjemah, /kurs, kode negara di /geo/balik */
  { globalThis.caches = {default:{match:async () => null, put:async () => {}}};
    const W = await import("/tmp/_wk_t80.mjs"), rf = globalThis.fetch;
    const tr = await (await W.default.fetch(new Request("https://x/terjemah", {method:"POST", body:JSON.stringify({t:"hello", s:"en", g:"id"})}), {AI:{run:async (m, i) => ({translated_text:"halo " + i.source_lang + ">" + i.target_lang})}})).json();
    ok("0_terjemahServer", tr.t === "halo en>id");
    const tr2 = await (await W.default.fetch(new Request("https://x/terjemah", {method:"POST", body:JSON.stringify({t:"hello", s:"en", g:"id"})}), {})).json();
    ok("0_terjemahTanpaAI_aman", !tr2.t);
    globalThis.fetch = async u => ({ok:true, json:async () => String(u).includes("er-api") ? {result:"success", rates:{USD:1, IDR:16100}, time_last_update_utc:"x"} : {display_name:"Sukhumvit, Bangkok", address:{road:"Sukhumvit", country_code:"th"}}});
    const k = await (await W.default.fetch(new Request("https://x/kurs"), {})).json();
    const g = await (await W.default.fetch(new Request("https://x/geo/balik?la=13.7&lo=100.5"), {})).json();
    globalThis.fetch = rf;
    ok("0_kursServer", k.r && k.r.IDR === 16100 && /Exchange Rate API/.test(k.src));
    ok("0_kodeNegara", g.cc === "TH"); }

  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.002, LO);
  /* 1. foto: tidak lagi dipaksa kamera (tanpa atribut capture) */
  ok("1_fotoBisaGaleri", await A.evaluate(() => { let cap = "x"; const o = HTMLInputElement.prototype.click; HTMLInputElement.prototype.click = function(){ cap = this.getAttribute("capture"); }; phPick(true); HTMLInputElement.prototype.click = o; return cap === null; }));
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  /* C: pengemudi asal Jepang, bahasa Jepang, tampilan Inggris, motor dengan helm & jas hujan */
  await C.evaluate(() => { homeC = "JP"; my = "ja"; lang = "en"; RB.me.veh = {t:"motor", mk:"Honda Beat", cl:"Hitam", pl:"N 1234 AB", cap:1, fac:["helm", "jas"]}; saveRB(); });
  for (const P of [A, C]) await P.evaluate(() => { window.__toasts = []; const o = toast; toast = function(s){ window.__toasts.push(String(s)); return o.apply(this, arguments); }; });
  /* 2. A: simpan Rumah sebagai favorit dari pemilih peta */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); }); await sl(300);
  await A.evaluate(() => rpOpen("fr")); await sl(900);
  await clk(A, '[data-act="rpfavadd"]'); await sl(100);
  await A.select("#rpfavc", "home"); await A.type("#rpfavn", "Rumah"); await clk(A, '[data-act="rpfavsave"]'); await sl(900);
  ok("2_favoritTersimpan", await A.evaluate(() => (RB.fav || []).length === 1 && RB.fav[0].c === "home" && RB.fav[0].n === "Rumah"));
  ok("2_favoritDiPemilih", await A.evaluate(() => !!document.querySelector('#rdpick [data-act="rpfav"]')));
  await A.evaluate(() => rpClose()); await A.evaluate(() => closeShow());
  /* 3. formulir: layanan, favorit, detail titik, ketentuan, mata uang */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); }); await sl(400);
  ok("3_pilihLayanan5_termasukTolong", await A.evaluate(() => document.querySelectorAll('input[name="rdsv"]').length === 5));
  ok("3_chipFavoritDiFormulir", await A.evaluate(() => !!document.querySelector('[data-act="favuse"][data-w="fr"]')));
  await clk(A, '[data-act="favuse"][data-w="fr"]'); await sl(300);
  ok("3_favoritMengisiJemput", await A.evaluate(() => /Rumah/.test($("#rdfr").value) && !!RDF.fr));
  await A.evaluate(() => { document.querySelector('input[name="rdsv"][value="beli"]').click(); }); await sl(150);
  ok("3_isianBeli", await A.evaluate(() => !!$("textarea#rdit") && !!$("#rdibuy") && !!$("#rdtln")));
  await A.evaluate(() => { RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(900);
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(500);
  ok("3_daftarBelanjaWajib", await A.evaluate(() => !rdMine() && window.__toasts.some(t => /daftar belanja/.test(t))));
  await A.evaluate(() => { document.querySelector('input[name="rdsv"][value="orang"]').click(); }); await sl(100);
  await A.type("#rdfd", "Blok C-12, pagar hijau"); await A.select("#rdfa", "motor");
  await A.evaluate(() => { document.querySelector('input[name="rdfx"][value="portal"]').checked = true; });
  await A.evaluate(() => { document.querySelector("form[data-rdform] .rdtm").open = true; });
  await A.select("#rdtmtol", "pax"); await A.select("#rdtmpk", "in");
  await A.evaluate(() => { document.querySelectorAll('input[name="rdpay"]').forEach(c => c.checked = ["cash", "qr"].includes(c.value)); document.querySelectorAll('input[name="rdfac"]').forEach(c => c.checked = c.value === "ac"); });
  await A.type("#rdkb", "50000"); await A.select("#rdmood", "q"); await A.select("#rdsmk", "no");
  await A.type("#rdpr", "20000"); await A.type("#rdnote", "Tolong bawa helm");
  ok("3_mataUangRupiah", await A.evaluate(() => $("#rdcu").value === "IDR"));
  /* C memasang tawaran tumpangan searah dulu */
  await C.evaluate(() => { ovPlain(rdFormHTML("give")); RDF.fr = {la:-7.9356, lo:112.6516, t:"Rumah Chiyo"}; RDF.to = {la:-7.88, lo:112.67, t:"Tumpang"}; $("#rdfr").value = "Rumah Chiyo"; $("#rdto").value = "Tumpang"; rdRoute(); }); await sl(800);
  ok("3_pengemudiBatasAntar", await C.evaluate(() => !!$("#rdbd")));
  await C.select("#rdbd", "gang");
  await C.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(1500);
  ok("3_iklanPengemudiTerkirim", await C.evaluate(() => { const m = rdMine(); return !!m && m.k === "give" && m.bd === "gang" && m.cu === "IDR"; }));
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  const mine = await A.evaluate(() => { const m = rdMine(); return m && {sv:m.sv, fd:m.fp.d, fa:m.fp.a, ff:m.fp.f, tol:m.tm.tol, pay:m.tm.pay, kb:m.tm.kb, fac:m.tm.fac, mood:m.tm.mood, cu:m.cu}; });
  ok("3_iklanTerisiLengkap", !!mine && mine.sv === "orang" && mine.fd === "Blok C-12, pagar hijau" && mine.fa === "motor" && mine.ff.includes("portal") && mine.tol === "pax" && mine.pay.join() === "cash,qr" && mine.kb === 50000 && mine.fac.join() === "ac" && mine.mood === "q" && mine.cu === "IDR");
  /* 4. C melihat: searah, detail, ketentuan, bahasa berbeda, kurs ke yen */
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(1200);
  const card = await C.evaluate(() => { const c = document.querySelector("#rdlist .rdcard"); return c ? c.textContent : ""; });
  ok("4_tandaSearah", /On your way/.test(card) && /\+\d/.test(card));
  ok("4_detailTitik", /Blok C-12/.test(card) && /Motorbike only/.test(card));
  ok("4_ketentuanDalamBahasaPembaca", /Tolls: Paid by passenger/.test(card) && /Paying with/.test(card) && /Prefer quiet/.test(card));
  ok("4_kursKeYen", await C.evaluate(() => /≈ ¥/.test((document.querySelector("#rdlist .rdcard .rdfx") || {}).textContent || "")));
  ok("4_bahasaPemasang", /Indonesia/.test(card) && await C.evaluate(() => !!document.querySelector('#rdlist [data-act="rdtr"]')));
  ok("4_pemberitahuanSearah", await C.evaluate(() => window.__toasts.some(t => /order.*route/.test(t))));
  await clk(C, '#rdlist [data-act="rdtr"]'); await sl(600);
  ok("4_catatanTerjemah", await C.evaluate(() => /\[ja\] Tolong bawa helm/.test((document.querySelector("#rdlist .rdtr") || {}).textContent || "")));
  ok("4_urutSearahAda", await C.evaluate(() => !!document.querySelector('[data-act="rdsrt"][data-v="nb"]')));
  await clk(C, '[data-act="rdsrt"][data-v="nb"]'); await sl(200);
  ok("4_saringSearah", await C.evaluate(() => document.querySelectorAll("#rdlist .rdcard").length === 1 && RB.rdSort === "nb"));
  await clk(C, '[data-act="rdsrt"][data-v="rpk"]'); await sl(200);
  /* 5. C menawar: batas antar mulut gang + punya kembalian */
  await clk(C, '#rdlist [data-act="rdoffer"]'); await sl(300);
  ok("5_formTawarBatasKembalian", await C.evaluate(() => !!$("#rdobd") && !!$("#rdokb")));
  await C.select("#rdobd", "gang"); await C.evaluate(() => { $("#rdokb").checked = true; });
  await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  const g = await A.evaluate(() => { const g = Object.values(NEG)[0]; return g && {bd:g.bd, kb:g.kbok, fac:(g.veh || {}).fac}; });
  ok("5_tawaranMembawaBatas", !!g && g.bd === "gang" && g.kb === 1 && (g.fac || []).includes("helm"));
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  await clk(A, '[data-act="rdacc"]'); await sl(2500);
  const deal = await A.evaluate(() => (document.querySelector(".rdneg.deal") || {}).textContent || "");
  ok("6_kesepakatanLengkap", /Kesepakatan/.test(deal) && /Sampai mulut gang/.test(deal) && /pengemudi punya kembalian/.test(deal) && /Ditanggung penumpang/.test(deal));
  ok("6_fasilitasTidakAdaDitandai", await A.evaluate(() => !!document.querySelector(".rdneg.deal .rdbad")));
  /* 7. kalimat cepat: terkirim sebagai kode, tampil dalam bahasa penerima */
  await C.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("7_labelBahasaPengirim", await C.evaluate(() => /in front of the gate/.test((document.querySelector('[data-act="rdqk"][data-q="gate"]') || {}).textContent || "")));
  await clk(C, '[data-act="rdqk"][data-q="gate"]'); await sl(2000);
  ok("7_diterimaDalamBahasaPenerima", await A.evaluate(() => window.__toasts.some(t => /Saya di depan gerbang/.test(t)) && /Saya di depan gerbang/.test((document.querySelector(".rdqlog") || {}).textContent || "")));
  /* 8. kartu kirim barang dari orang lain */
  await A.evaluate(() => rdIn({id:"brg1", p:"zz" + "1".repeat(20), n:"Budi", k:"need", sv:"barang", it:"Dokumen map biru", isz:"m", fr:{t:"Kantor", la:-7.93, lo:112.65}, to:{t:"Pasar", la:-7.95, lo:112.64}, ts:Date.now(), st:"open", pr:"15000", lg:"id"}, "net")); await sl(200);
  ok("8_kartuKirimBarang", await A.evaluate(() => /Kirim barang/.test(document.querySelector('.rdcard[data-id="brg1"]').textContent) && /Dokumen map biru/.test(document.querySelector('.rdcard[data-id="brg1"]').textContent)));
  /* 9. kuota penyambung */

  const gw = await A.evaluate(() => { const h = setPageHTML("net"); RB.gwQ = null; RB.gwMb = 5; const a = gwBudget(6e6); RB.gwMb = 0; RB.gwQ = null; const b = gwBudget(6e8); RB.gwWifi = true; Object.defineProperty(navigator, "connection", {value:{type:"cellular"}, configurable:true}); const c = gwBudget(10); RB.gwWifi = false; const d = gwBudget(10); return {ui:/id="gwmb"/.test(h) && /id="gwwifi"/.test(h), a, b, c, d}; });
  ok("9_pilihanKuota", gw.ui); ok("9_batas5MB", gw.a === false); ok("9_tanpaBatas", gw.b === true); ok("9_hanyaWifi", gw.c === false && gw.d === true);
  ok("9_kirimKeLayananLatar", await A.evaluate(() => String(standbyCfg).includes("gwMb")));
  await C.screenshot({path:"/tmp/s80c.png"}); await A.screenshot({path:"/tmp/s80a.png"});
  ok("10_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
