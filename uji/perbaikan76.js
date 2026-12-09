// Uji v76: Tumpangan 2 — peta, ongkos wajar, data pengguna, kendaraan, kepercayaan, nilai, hanya perempuan. (kerangka uji v75): 🚗 Tumpangan — papan terbuka sekitar, tawar-menawar, sepakat. (kerangka uji v74): pemberitahuan kecil di atas + pesan jarak jauh tanpa kuota lewat HP TalkItNow sekitar yang ada internet (gerbang).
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
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t76.mjs", src); const W = await import("/tmp/_wk_t76.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8876, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8876", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8876/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);




  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), B = await phone("B", LA + 0.002, LO), C = await phone("C", LA - 0.002, LO);
  for (const [P, n] of [[A, "Ani"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("2|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  const backdate = () => DB.prepare("UPDATE au SET ts = ?").run(Date.now() - 3 * 86400000);
  /* 1. profil: jenis kelamin + kendaraan + nilai kepercayaan */
  await B.evaluate(() => { view = "lang"; setPg = "prof"; render(); }); await sl(300);
  ok("1_profil_kendaraan_jenisKelamin", await B.evaluate(() => !!$("#pfgd") && !!$("#pfvt") && /Nilai kepercayaan/.test($("#setpage").textContent)));
  await B.select("#pfgd", "l"); await B.select("#pfvt", "mobil"); await sl(300); for (const [id, v] of [["#pfbr", "Toyota"], ["#pfmd", "Avanza"], ["#pfpl", "N 1234 AB"]]){ await B.evaluate((i, v) => { $(i).value = v; $(i).dispatchEvent(new Event("change", {bubbles:true})); }, id, v); await sl(250); } await B.click('[data-act="pfcol"][data-c="putih"]'); await sl(250);   /* v86: merek→model & warna baku */
  ok("1_tersimpanOtomatis_kapasitas", await B.evaluate(() => RB.me.gd === "l" && RB.me.veh.t === "mobil" && RB.me.veh.mk === "Toyota Avanza" && RB.me.veh.pl === "N 1234 AB" && RB.me.veh.cap === 4));
  const tB = await B.evaluate(() => trustOf(myPf(), null, true)), tA0 = await A.evaluate(() => trustOf(myPf(), null, false));
  ok("1_lebihLengkap_lebihPercaya", tB.s > tA0.s);
  for (const [P, g] of [[A, "p"], [C, "p"]]) await P.evaluate(g => { RB.me.gd = g; saveRB(); }, g);
  /* 2. formulir: peta, jarak, ongkos wajar */
  for (const P of [A, B, C]) await P.evaluate(() => { view = "ride"; render(); }); await sl(500);
  await A.click('[data-act="rdform"][data-k="need"]'); await sl(300);
  ok("2_panelMintaTujuan", await A.evaluate(() => /Pilih tujuan/.test($("#rdfare").textContent)));
  await A.click('[data-act="rpopen"][data-k="to"]'); await sl(300);
  ok("2_pemilihPeta", await A.evaluate(() => !!$("#rdpick") && !!$("#rpmap") && !!document.querySelector(".rppin")));
  await A.type("#rpq", "stasiun malang"); await A.evaluate(() => document.querySelector("form[data-rpq]").requestSubmit()); await sl(400);
  await A.click('[data-act="rpres"]'); await sl(200); await A.click('[data-act="rpok"]'); await sl(1500);
  const f1 = await A.evaluate(() => ({to:$("#rdto").value, km:RDF.km, src:RDF.src, txt:$("#rdfare").textContent}));
  ok("2_tujuanTerisi_jarakJalan", /Stasiun Malang Kota Baru/.test(f1.to) && f1.km === 4.8 && f1.src === "rute" && /4,8 km/.test(f1.txt));
  ok("2_batasWajarResmi_ojekZona1", /Rp 9\.500–12\.000/.test(f1.txt) && /KP 667\/2022/.test(await A.evaluate(() => $("#rdfare").innerHTML)));
  ok("2_batasWajarResmi_taksi", /Rp 17\.000–29\.000/.test(f1.txt));
  await A.select("#rdvt", "mobil"); await A.type("#rdpr", "Rp 50.000"); await sl(200);
  ok("3_hargaDiAtasKisaran", await A.evaluate(() => /Di atas kisaran/.test($("#rdfare").textContent)));
  await A.evaluate(() => { $("#rdpr").value = "Rp 20.000"; $("#rdpr").dispatchEvent(new Event("input", {bubbles:true})); }); await sl(200);
  ok("3_hargaWajar", await A.evaluate(() => /Harga wajar/.test($("#rdfare").textContent)));
  /* 4. sumbang data ongkos angkot untuk rute ini (lalu muncul di perbandingan angkutan umum) */
  await A.click('#rdfare [data-act="rfgive"]'); await sl(300);
  await A.select("#rfvt", "angkot"); await A.type("#rfpr", "5000"); await A.type("#rfnote", "angkot AL"); await A.evaluate(() => document.querySelector("form[data-rfform]").requestSubmit()); await sl(800);
  await C.evaluate(() => ovPlain(rdFormHTML("need"))); await sl(200);
  await C.evaluate(() => { RDF.to = {la:-7.9774, lo:112.637, t:"Stasiun"}; }); backdate();
  await C.evaluate(() => rdRoute()); await sl(1200);
  ok("4_dataPenggunaMuncul_angkutanUmum", await C.evaluate(() => /Angkot/.test($("#rdfare").textContent) && /Rp 5\.000/.test($("#rdfare").textContent)));
  await C.evaluate(() => closeShow());
  /* 5. hanya perempuan */
  await A.evaluate(() => ovPlain(rdFormHTML("need"))); await sl(200);
  await A.evaluate(() => { RDF.to = {la:-7.9774, lo:112.637, t:"Stasiun Malang Kota Baru"}; $("#rdto").value = "Stasiun Malang Kota Baru"; $("#rdvt").value = "mobil"; $("#rdpr").value = "Rp 20.000"; $("#rdwo").checked = true; });
  await A.evaluate(() => rdRoute()); await sl(1000);
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  ok("5_hanyaPerempuan_tidakTampilUntukLaki", !(await B.evaluate(() => Object.values(RIDES).some(r => /Stasiun/.test(r.to.t) && r.st === "open"))));
  ok("5_hanyaPerempuan_tampilUntukPerempuan", await C.evaluate(() => Object.values(RIDES).some(r => /Stasiun/.test(r.to.t) && r.wo === 1)) && await C.evaluate(() => /Hanya perempuan/.test($("#rdlist").textContent)));
  await A.evaluate(() => { const m = rdMine(); m.st = "x"; rdPost(m); rdSave(); render(); }); await sl(1500);
  /* 6. iklan biasa: kartu lengkap */
  await A.evaluate(() => ovPlain(rdFormHTML("need"))); await sl(200);
  await A.evaluate(() => { RDF.to = {la:-7.9774, lo:112.637, t:"Stasiun Malang Kota Baru"}; $("#rdto").value = "Stasiun Malang Kota Baru"; $("#rdvt").value = "mobil"; $("#rdpr").value = "Rp 20.000"; });
  await A.evaluate(() => rdRoute()); await sl(1000);
  await A.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(2500);
  await B.evaluate(() => rdRefresh()); await sl(300);
  const card = await B.evaluate(() => $("#rdlist").textContent);
  ok("6_kartu_kendaraan_jarak_wajar_kepercayaan", /Mobil/.test(card) && /4,8 km/.test(card) && /Harga wajar/.test(card) && /🛡️/.test(card));
  /* 7. B menawar sebagai pengemudi → A menerima → pelat dikirim hanya setelah sepakat */
  await B.click('#rdlist [data-act="rdoffer"]'); await sl(200); await B.click('form[data-rdoffer] button[type="submit"]'); await sl(1500);
  const offerVeh = await A.evaluate(() => { const g = Object.values(NEG)[0]; return g && g.veh; });
  ok("7_tawaranMembawaKendaraan_tanpaPelat", !!offerVeh && offerVeh.mk === "Toyota Avanza" && !offerVeh.pl);
  await A.evaluate(() => render()); await sl(200); await A.click('[data-act="rdacc"]'); await sl(5000);
  await A.evaluate(() => render()); await sl(300);
  ok("7_pelatSetelahSepakat", await A.evaluate(() => /N 1234 AB/.test(document.querySelector(".rdneg.deal").textContent) && /Toyota Avanza/.test(document.querySelector(".rdneg.deal").textContent)));
  ok("7_pelatTidakDisiarkan", await C.evaluate(() => !JSON.stringify(RIDES).includes("N 1234 AB")));
  /* v104: kartu selesai memakai bintang langsung (sama-sama membuka formulir nilai) */
  /* 8. beri nilai → nilai muncul di kartu orang itu (v81: tombol nilai muncul setelah perjalanan selesai) */
  await A.evaluate(() => { const g = Object.values(NEG)[0]; g.ph = "selesai"; rdSave(); render(); }); await sl(200);
  await A.click('[data-act="rtopen"],[data-act="rdratego"]'); await sl(300);
  await A.evaluate(() => { document.querySelector('input[name="rtst"][value="5"]').checked = true; $("#rttx").value = "ramah, tepat waktu"; document.querySelector("form[data-rtform]").requestSubmit(); }); await sl(800);
  ok("8_nilaiTerkirim", await A.evaluate(() => Object.values(NEG)[0].rated === 5));
  backdate();
  const rt = await C.evaluate(async p => { delete RTC[p]; rtOf(p); await new Promise(r => setTimeout(r, 1200)); return RTC[p] && RTC[p].r; }, await B.evaluate(() => RB.me.id));
  ok("8_rataRataTampil", !!rt && rt.n === 1 && rt.av === 5);
  await A.screenshot({path:"/tmp/s76a.png"});
  await A.evaluate(() => ovPlain(rdFormHTML("need"))); await sl(100); await A.evaluate(() => { RDF.to = {la:-7.9774, lo:112.637, t:"Stasiun Malang Kota Baru"}; $("#rdto").value = "Stasiun Malang Kota Baru"; $("#rdpr").value = "Rp 20.000"; rdRoute(); }); await sl(1500);
  await A.screenshot({path:"/tmp/s76b.png", fullPage:true});
  await A.evaluate(() => closeShow()); await A.click('[data-act="rdform"][data-k="need"]').catch(() => {}); await sl(200); await A.click('[data-act="rpopen"][data-k="fr"]').catch(() => {}); await sl(600); await A.screenshot({path:"/tmp/s76c.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
