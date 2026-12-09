// Uji v83: rangkaian perjalanan (singgahan, 3 cara hitung, tunggu per singgahan), minta tolong di jalan, rekomendasi & komisi perantara (dua jalur), rute rutin, peninjau (teks kosong & tanda anomali). (kerangka uji v82)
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
    fs.writeFileSync("/tmp/_wk_t83.mjs", src); const W = await import("/tmp/_wk_t83.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8883, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8883", ["geolocation", "camera", "microphone"]);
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
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => Object.assign({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]}, u.includes("alt=1") ? {alt:[{km:5.6, mn:15, g:[[-7.9336, 112.6516], [-7.95, 112.66], [-7.9774, 112.637]]}]} : {})};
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
    await p.goto(url || "http://localhost:8883/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.02, LO), D = await phone("D", LA + 0.01, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"], [D, "Dewi"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  for (const P of [A, C, D]) await P.evaluate(() => { window.__toasts = []; const o = toast; toast = function(s){ window.__toasts.push(String(s)); return o.apply(this, arguments); }; });
  const [aP, cP, dP] = [await pid(A), await pid(C), await pid(D)];
  const pkOf = P => P.evaluate(() => RB.me.dk.pub);
  await D.evaluate((p, k) => ctAdd(p, "Chiyo", k), cP, await pkOf(C)); await C.evaluate((p, k) => ctAdd(p, "Dewi", k), dP, await pkOf(D)); await sl(400);
  await C.evaluate(() => { RB.me.veh = {t:"motor", mk:"Honda Beat", cl:"Hitam", pl:"N 1234 AB", cap:1}; saveRB(); });
  /* 1. A: rangkaian dengan 2 singgahan, cara hitung jeda tunggu */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; }); await sl(300);
  await clk(A, '[data-act="stadd"]'); await sl(100); await clk(A, '[data-act="stadd"]'); await sl(100);
  ok("1_duaSinggahan", await A.evaluate(() => document.querySelectorAll("[data-sti]").length === 2 && !!document.querySelector('input[name="rdpm"]')));
  await A.evaluate(() => { RDF.sg[0] = {t:"Pasar Tumpang", la:-7.92, lo:112.655, w:30}; RDF.sg[1] = {t:"Apotek", la:-7.905, lo:112.66, w:10}; stRefresh(); document.querySelector('input[name="rdpm"][value="tunggu"]').click(); }); await sl(200);
  await A.type("#rdwr", "20000"); await A.evaluate(() => rdRoute()); await sl(1500);
  const ch = await A.evaluate(() => (document.querySelector(".rdchain") || {}).textContent || "");
  ok("1_perkiraanTigaCara", /Rangkaian 3 ruas/.test(ch) && /Per ruas: ±/.test(ch) && /Jeda tunggu: ±/.test(ch) && /Borongan/.test(ch));
  await A.evaluate(() => { $("#rdpr").value = "60000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(2500);
  const m = await A.evaluate(() => { const m = rdMine(); return m && {st:(m.sg || []).length, pm:m.pm, lk:(m.lk || []).length, wr:m.wr}; });
  ok("1_iklanRangkaian", m && m.st === 2 && m.pm === "tunggu" && m.lk === 3 && m.wr === 20000);
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(600);
  ok("1_kartuMenampilkanSinggahan", await C.evaluate(() => /Pasar Tumpang/.test((document.querySelector("#rdlist .rdchainc") || {}).textContent || "") && /tunggu/.test(document.querySelector("#rdlist .rdchainc").textContent)));
  /* 2. komisi pengemudi; D mengenalkan C ke A, A minta C menawar */
  await C.evaluate(() => { RB.me.veh.kom = {t:"pct", v:10}; saveRB(); });
  ok("2_pengaturanKomisi", await C.evaluate(() => /id="pfkomt"/.test(setPageHTML("prof"))));
  await D.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(500);
  await clk(D, '#rdlist [data-act="rdrec"]'); await sl(200);
  await D.select("#recmode", "pax"); await D.evaluate(() => document.querySelector("form[data-rdrec]").requestSubmit()); await sl(1800);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("2_pemesanMenerimaKenalan", await A.evaluate(() => /Dewi merekomendasikan pengemudi Chiyo/.test(document.body.textContent) && !!document.querySelector('[data-act="introask"]')));
  await clk(A, '[data-act="introask"]'); await sl(1800);
  ok("2_pengemudiMenerimaRekomendasi", await C.evaluate(() => { const r = rdMine() || Object.values(RIDES).find(x => x.recBy); return !!r && r.recBy && window.__toasts.some(t => /merekomendasikan sebuah order/.test(t)); }));
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(300);
  ok("2_tandaRekomendasi", await C.evaluate(() => /Direkomendasikan oleh Dewi/.test((document.querySelector("#rdlist .rdcard") || {}).textContent || "")));
  await clk(C, '#rdlist [data-act="rdoffer"]'); await sl(300); await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  await A.evaluate(() => { render(); }); await sl(200); await clk(A, '[data-act="rdacc"]'); await sl(3500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("3_perantaraDiKesepakatan", await A.evaluate(() => /Perantara/.test(document.querySelector(".rdneg.deal").textContent) && /Dewi · komisi 10%/.test(document.querySelector(".rdneg.deal").textContent)));
  ok("3_perantaraDikabari", await D.evaluate(() => (RB.recs || []).some(z => z.st === "deal" && z.kom.t === "pct" && z.kom.v === 10)));
  /* 4. jalan: tiba & lanjut di singgahan */
  await clk(A, '[data-act="tjgo"]'); await sl(1800);
  await C.evaluate(() => { view = "ride"; render(); }); await sl(200); await clk(C, '[data-act="tjarr"]'); await sl(1800);
  const code = await A.evaluate(() => Object.values(NEG)[0].code);
  await C.evaluate(() => render()); await sl(200); await C.type("#tjcode", code); await clk(C, '[data-act="tjstart"]'); await sl(1800);
  await C.evaluate(() => render()); await sl(200);
  ok("4_tombolSinggahan", await C.evaluate(() => !!document.querySelector('[data-act="stat"][data-i="0"]') && !document.querySelector('[data-act="stat"][data-i="1"]')));
  await clk(C, '[data-act="stat"][data-i="0"]'); await sl(1500);
  ok("4_penumpangTahuTunggu", await A.evaluate(() => window.__toasts.some(t => /tiba di singgahan 1/.test(t)) && !!Object.values(NEG)[0].sts[0].a));
  await C.evaluate(() => render()); await sl(200); await clk(C, '[data-act="stgo"][data-i="0"]'); await sl(1500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200);
  ok("4_daftarSinggahan", await A.evaluate(() => { const t = (document.querySelector(".rdchainrun") || {}).textContent || ""; return /Pasar Tumpang/.test(t) && /tunggu 0 mnt ✓/.test(t) && /tunggu berbayar/.test(t); }));
  /* 5. minta tolong di jalan */
  await D.evaluate(() => { view = "ride"; render(); }); await sl(200); await clk(D, '[data-act="rdhelp"]'); await sl(300);
  ok("5_formulirTolong", await D.evaluate(() => !!$("#rdhl") && document.querySelector('input[name="rdsv"][value="tolong"]').checked));
  await D.evaluate(() => { $("#rdit").value = "Motor matic di depan minimarket"; RDF.to = {la:-7.88, lo:112.67, t:"Bengkel"}; $("#rdto").value = "Bengkel"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(2500);
  ok("5_sekitarDiberiTahu", await A.evaluate(() => window.__toasts.some(t => /minta tolong: Ban bocor/.test(t))));
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(300);
  ok("5_kartuTolong", await C.evaluate(() => { const c = document.querySelector("#rdlist .rdcard.rdhelp"); return !!c && /Saya bantu/.test(c.textContent) && /Ban bocor/.test(c.textContent); }));
  /* 6. rute rutin pengemudi */
  await C.evaluate(() => { RB.fav = [{id:"f1", c:"home", n:"Rumah", la:-7.9236, lo:112.6516}, {id:"f2", c:"work", n:"Kantor", la:-7.875, lo:112.672}]; saveRB(); render(); }); await sl(300);
  ok("6_formRuteRutin", await C.evaluate(() => !!document.querySelector("form[data-rutform]")));
  await C.evaluate(() => { $("#ruth1").value = "00:00"; $("#ruth2").value = "23:59"; document.querySelectorAll('input[name="rutd"]').forEach(c => c.checked = true); document.querySelector("form[data-rutform]").requestSubmit(); }); await sl(500);
  ok("6_ruteTersimpan_aktif", await C.evaluate(() => (RB.rutin || []).length === 1 && rtActive().length === 1));
  await C.evaluate(() => render()); await sl(300);
  ok("6_orderSearahRuteRutin", await C.evaluate(() => /Searah rute rutin/.test((document.querySelector("#rdlist .rdcard.rdhelp") || {}).textContent || "")));
  /* 7. peninjau: teks kosong & tanda anomali */
  DIRO.env = {ADMIN_KEY:"kunciUji123"};
  for (let i = 0; i < 5; i++) await A.evaluate(async () => { await dirPost("tp/admin/lapor", {k:"salah"}); });
  await A.evaluate(() => { RB.adminK = "kunciUji123"; admOpen(); }); await sl(200);
  await A.evaluate(() => { $("#admall").checked = true; }); await clk(A, '[data-act="admgo"]'); await sl(1500);
  const ad = await A.evaluate(() => $("#admbox").textContent);
  ok("7_teksSemuaLaporan", /Belum ada laporan/.test(ad));
  ok("7_tandaAnomali", /5 percobaan kunci salah/.test(ad));
  await A.evaluate(() => closeShow());
  await A.screenshot({path:"/tmp/s83a.png"}); await C.screenshot({path:"/tmp/s83c.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
