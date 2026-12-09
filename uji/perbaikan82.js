// Uji v82: obrolan tumpangan otomatis, simpan kontak, bunyikan paksa, bagikan perjalanan, order langsung, catat perjalanan di luar aplikasi, peninjau laporan pemilik. (kerangka uji v81)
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
    fs.writeFileSync("/tmp/_wk_t82.mjs", src); const W = await import("/tmp/_wk_t82.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8882, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8882", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8882/index.html", {waitUntil:"load"});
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
  /* A & D saling kontak (keluarga) */
  await A.evaluate((p, k) => ctAdd(p, "Dewi", k), dP, await D.evaluate(() => RB.me.dk.pub));
  await D.evaluate((p, k) => ctAdd(p, "Ani", k), aP, await A.evaluate(() => RB.me.dk.pub)); await sl(500);
  await C.evaluate(() => { RB.me.veh = {t:"motor", mk:"Honda Beat", cl:"Hitam", pl:"N 1234 AB", cap:1}; saveRB(); });
  /* 1. A pasang, C tawar → obrolan pribadi langsung masuk (bukan permintaan) */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun"}; $("#rdto").value = "Alun-alun"; rdRoute(); }); await sl(800);
  await A.evaluate(() => { $("#rdpr").value = "20000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(2500);
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(500);
  await clk(C, '#rdlist [data-act="rdoffer"]'); await sl(300); await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  await C.evaluate(p => pmSend(p, {t:"msg", d:"Halo, saya dekat", mid:"mx1", lg:"id"}), aP); await sl(1500);
  ok("1_obrolanLangsungMasuk", await A.evaluate(c => !RB.req[c] && DMS.some(m => m.f === c && m.d === "Halo, saya dekat"), cP));
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200); await clk(A, '[data-act="rdacc"]'); await sl(3500);
  for (const P of [A, C]) await P.evaluate(() => { view = "ride"; render(); }); await sl(300);
  const ta = await A.evaluate(() => (document.querySelector(".rdneg.deal") || {}).innerHTML || "");
  ok("2_barisKomunikasi", /data-act="rdct"/.test(ta) && /data-act="rdring"/.test(ta) && !/data-act="rdshare"/.test(ta));
  ok("2_lawanBolehBunyikan", await A.evaluate(c => ringAllow().includes(c), cP) && await A.evaluate(() => String(standbyCfg).includes("ringOk")));
  /* 3. bunyikan paksa */
  await clk(C, '[data-act="rdring"]'); await sl(1500);
  ok("3_berdering", await A.evaluate(() => !!$("#ringov")));
  await clk(A, '#ringov [data-act="ringseen"]'); await sl(1500);
  ok("3_sayaLihat", await A.evaluate(() => !$("#ringov")) && await C.evaluate(() => window.__toasts.some(t => /sudah melihat/.test(t))));
  await C.evaluate(() => { render(); }); await sl(100); await clk(C, '[data-act="rdring"]'); await sl(300);
  ok("3_batasWaktu", await C.evaluate(() => window.__toasts.some(t => /Tunggu \d+ detik/.test(t))));
  await D.evaluate(p => ringSend(p, null), aP); await sl(1500);
  ok("3_orangLainDitolak", await A.evaluate(() => !$("#ringov")));
  await A.evaluate(p => { RB.ringOk = {[p]:1}; saveRB(); }, dP); await D.evaluate(() => { RB.ringT = {}; });
  await D.evaluate(p => ringSend(p, null), aP); await sl(1500);
  ok("3_kontakDiizinkan", await A.evaluate(() => !!$("#ringov"))); await A.evaluate(() => ringStop());
  /* 4. simpan kontak dua arah */
  await clk(A, '[data-act="rdct"]'); await sl(1500);
  ok("4_kontakTersimpan", await A.evaluate(c => !!RB.ct[c], cP));
  await C.evaluate(() => render()); await sl(200);
  ok("4_lawanDitawari", await C.evaluate(() => !!Object.values(NEG)[0].ctAsk && !!document.querySelector('.tip [data-act="rdct"]')));
  await clk(C, '.tip [data-act="rdct"]'); await sl(500);
  ok("4_kontakDuaArah", await C.evaluate(a => !!RB.ct[a], aP));
  /* 5. bagikan perjalanan ke Dewi */
  await clk(A, '[data-act="tjgo"]'); await sl(1800); await A.evaluate(() => render()); await sl(200);
  await clk(A, '[data-act="rdshare"]'); await sl(300);
  ok("5_pilihKontak_tanpaPengemudi", await A.evaluate(c => document.querySelectorAll('input[name="shto"]').length === 1 && !document.querySelector(`input[name="shto"][value="${c}"]`), cP));
  await A.evaluate(() => { document.querySelector('input[name="shto"]').checked = true; document.querySelector("form[data-rdshare]").requestSubmit(); }); await sl(1800);
  await D.evaluate(() => { view = "ride"; render(); }); await sl(300);
  const ds = await D.evaluate(() => (document.querySelector(".rdshr") || {}).textContent || "");
  ok("5_keluargaMelihat", /Ani/.test(ds) && /Chiyo/.test(ds) && /N 1234 AB/.test(ds) && /Datang jemput/.test(ds));
  ok("5_bukanKontakTidakMenerima", await C.evaluate(() => !Object.keys(SHR).length));
  await A.evaluate(() => { const g = Object.values(NEG)[0]; rx(g, "ph", {ph:"batal", why:"lain"}); phSet(g, "batal", "lain"); }); await sl(300);
  await A.evaluate(() => shareTick()); await sl(1500);
  ok("5_berhentiSaatSelesai", await D.evaluate(() => Object.values(SHR)[0].end === 1));
  /* 6. order langsung ke kontak (tidak disiarkan) */
  await A.evaluate(d => { view = "ride"; render(); window.RDDIR = d; ovPlain(rdFormHTML("need")); RDF.to = {la:-7.9, lo:112.66, t:"Pasar"}; $("#rdto").value = "Pasar"; }, dP); await sl(500);
  ok("6_formulirLangsung", await A.evaluate(() => /Order langsung ke Dewi/.test(document.querySelector("form[data-rdform]").parentNode.textContent)));
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  const did = await A.evaluate(() => (rdMine() || {}).id);
  ok("6_sampaiKeKontak", !!did && await D.evaluate(id => !!RIDES[id] && RIDES[id].dirMe === 1, did));
  await sl(1000);
  ok("6_tidakDisiarkan", await C.evaluate(id => !RIDES[id], did));
  /* 7. catat perjalanan di luar aplikasi */
  await A.evaluate(d => manForm(d), dP); await sl(200);
  await A.select("#mnrole", "pax"); await A.type("#mnfr", "Rumah"); await A.type("#mnto", "Kantor"); await A.type("#mnpr", "15000");
  await A.evaluate(() => document.querySelector("form[data-rdman]").requestSubmit()); await sl(1800);
  await D.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("7_dimintaKonfirmasi", await D.evaluate(() => !!document.querySelector('[data-act="manok"]')));
  const tj0 = DB.prepare("SELECT COUNT(*) AS c FROM tj").get().c;
  await clk(D, '[data-act="manok"]'); await sl(2500);
  ok("7_tercatatDuaPihak", DB.prepare("SELECT COUNT(*) AS c FROM tj").get().c === tj0 + 2 && await A.evaluate(() => Object.values(NEG).some(g => g.manual && g.conf && g.ph === "selesai")));
  /* 8. peninjau laporan khusus pemilik */
  await A.evaluate(async c => { const g = Object.values(NEG).find(x => x.other === c); await dirPost("tp/lapor/tambah", Object.assign({to:c, rid:g.rid, why:"aman", tx:"ngebut", sb:1}, svAuth())); }, cP);
  await A.evaluate(() => admOpen()); await sl(200); await A.evaluate(() => { $("#admk").value = "apa"; }); await clk(A, '[data-act="admgo"]'); await sl(800);
  ok("8_belumAdaKunci", await A.evaluate(() => /belum dipasang/.test(($("#admbox") || {}).textContent || "")));
  DIRO.env = {ADMIN_KEY:"kunci-uji-rahasia"};
  await A.evaluate(() => { $("#admk").value = "salah"; }); await clk(A, '[data-act="admgo"]'); await sl(1500);
  ok("8_kunciSalah", await A.evaluate(() => /Kunci salah/.test(($("#admbox") || {}).textContent || "")));
  await A.evaluate(() => { $("#admk").value = "kunci-uji-rahasia"; }); await clk(A, '[data-act="admgo"]'); await sl(800);
  ok("8_daftarSaranBlokir", await A.evaluate(() => /ngebut/.test(($("#admbox") || {}).textContent || "")));
  await clk(A, '[data-act="admput"][data-v="batasi"]'); await sl(100); await clk(A, '[data-act="admput"][data-v="batasi"]'); await sl(1000);
  const rs = await A.evaluate(async c => (await dirPost("tp/nilai/lihat", {p:[c]})).j.r[c], cP);
  ok("8_akunDibatasi", rs && rs.rs === 1);
  await A.screenshot({path:"/tmp/s82a.png"}); await D.evaluate(() => { view = "ride"; render(); }); await D.screenshot({path:"/tmp/s82d.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
