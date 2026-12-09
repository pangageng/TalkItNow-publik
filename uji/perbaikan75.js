// Uji v75: 🚗 Tumpangan — papan terbuka sekitar, tawar-menawar, sepakat. (kerangka uji v74): pemberitahuan kecil di atas + pesan jarak jauh tanpa kuota lewat HP TalkItNow sekitar yang ada internet (gerbang).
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
const HELD = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (e) e.dataset.held = String(Date.now()); }, sel);   /* v107: tombol wajib-tahan — seperti jari yang menahan 1 detik */
(async () => {
  await new Promise(r => srv.listen(8875, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8875", ["geolocation", "camera", "microphone"]);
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
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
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
    await p.goto(url || "http://localhost:8875/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);



  const A = await phone("A"), B = await phone("B", 35.6815), C = await phone("C", 35.6818);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("2|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  /* pintu masuk */
  await A.evaluate(() => { view = "home"; render(); }); await sl(200);
  ok("1_ubinDiAlatBeranda", await A.evaluate(() => !!document.querySelector('.htools [data-act="cat"][data-k="ride"]')));
  await A.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); }); await sl(300);
  ok("1_pintuDiTabSekitar", await A.evaluate(() => !!document.querySelector('[data-act="rdopen"]')));
  for (const P of [A, B, C]) await P.evaluate(() => { view = "ride"; render(); }); await sl(800);
  ok("1_layarTumpangan", await A.evaluate(() => !!$("#rdbox") && !!document.querySelector('[data-act="rdform"][data-k="need"]') && !!document.querySelector('[data-act="rdform"][data-k="give"]')));
  ok("1_pemberitahuanBawaanMati", await A.evaluate(() => !RB.rdAlert && !$("#rdalert").checked));
  /* A butuh tumpangan */
  await A.click('[data-act="rdform"][data-k="need"]'); await sl(200);
  await A.type("#rdto", "Stasiun Malang Kota Baru"); await A.type("#rdpr", "30000"); await A.select("#rdppl", "2");
  await A.click('form[data-rdform] button[type="submit"]'); await sl(2500);
  ok("2_iklanSaya", await A.evaluate(() => !!rdMine() && /Stasiun Malang/.test($("#rdbox").textContent)));
  ok("2_terlihatPenggunaSekitar", await B.evaluate(() => Object.values(RIDES).some(r => r.k === "need" && r.to.t === "Stasiun Malang Kota Baru" && r.pr === "30.000" && r.ppl === 2)) && await C.evaluate(() => Object.values(RIDES).some(r => r.to.t === "Stasiun Malang Kota Baru")));
  ok("2_tampilDiDaftar", await B.evaluate(() => /Stasiun Malang Kota Baru/.test($("#rdlist").textContent) && !!document.querySelector('#rdlist [data-act="rdoffer"]')));
  /* B & C menawar */
  for (const [P, pr, note] of [[B, "Rp 35.000", "mobil, 5 menit"], [C, "Rp 28.000", "motor"]]){
    await P.click('#rdlist [data-act="rdoffer"]'); await sl(200);
    await P.evaluate((pr, note) => { $("#rdopr").value = pr; $("#rdonote").value = note; }, pr, note);
    await P.click('form[data-rdoffer] button[type="submit"]'); await sl(1500);
  }
  ok("3_tawaranMasuk", await A.evaluate(() => Object.values(NEG).filter(g => g.rid === rdMine().id && g.st === "open").length === 2));
  await A.evaluate(() => render()); await sl(200);
  ok("3_tombolTerimaTawarTolak", await A.evaluate(() => document.querySelectorAll('#rdbox [data-act="rdacc"]').length === 2 && document.querySelectorAll('#rdbox [data-act="rdcnt"]').length === 2));
  ok("3_penawarMenunggu", await B.evaluate(() => /Menunggu jawaban/.test($("#rdbox").textContent)));
  /* A menawar balik B */
  const kB = await A.evaluate(() => Object.values(NEG).find(g => g.n === "Budi").rid + ":" + Object.values(NEG).find(g => g.n === "Budi").other);
  await A.click(`[data-act="rdcnt"][data-k="${kB}"]`); await sl(200);
  await A.type("#rdcpr", "Rp 32.000"); await A.click('form[data-rdcnt] button[type="submit"]'); await sl(1500);
  ok("4_tawarBalikSampai", await B.evaluate(() => { const g = Object.values(NEG)[0]; return g && g.hist[g.hist.length - 1].by === "them" && g.hist[g.hist.length - 1].pr === "Rp 32.000"; }));
  await B.evaluate(() => render()); await sl(200);
  await B.click('[data-act="rdacc"]'); await sl(2000);
  ok("5_sepakatKeduaPihak", await B.evaluate(() => Object.values(NEG)[0].st === "deal") && await A.evaluate(k => NEG[k].st === "deal" && NEG[k].pr === "Rp 32.000", kB));
  ok("5_iklanSelesai_hilangDariPapan", await A.evaluate(() => !rdMine()) && await C.evaluate(() => !Object.values(RIDES).some(r => r.st === "open" && r.to.t === "Stasiun Malang Kota Baru")));
  ok("5_penawarLainDitolakOtomatis", await C.evaluate(() => Object.values(NEG)[0].st === "no"));
  await A.evaluate(() => render()); await sl(200);
  ok("5_tombolSetelahSepakat", await A.evaluate(() => { const d = document.querySelector(".rdneg.deal"); return !!d && !!d.querySelector('[data-act="rdmsg"]') && !!d.querySelector('[data-act="rdcall"]') && !!d.querySelector('[data-act="locopen"]'); }));
  /* B menawarkan tumpangan; C menyalakan pemberitahuan */
  await C.evaluate(() => { RB.rdAlert = true; saveRB(); view = "home"; render(); window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; });
  await A.evaluate(() => { view = "home"; render(); window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; });
  await B.evaluate(() => { const d = document.querySelector(".rdmore"); if (d) d.open = true; });   /* v101: saat ada perjalanan berjalan, pasang order lain ada di "Papan tumpangan & order lain" */
  await B.evaluate(() => { const d = document.querySelector(".rdmore"); if (d) d.open = true; const b = document.querySelector('[data-act="rdform"][data-k="need"]'); if (b) b.click(); else ovPlain(rdFormHTML("need")); }); await sl(300);
  await B.evaluate(() => { $("#rdto").value = "Bandara Abdulrachman Saleh"; }); await B.click('form[data-rdform] button[type="submit"]'); await sl(2500);
  ok("6_pemberitahuanBilaDinyalakan", await C.evaluate(() => window.__t.some(t => /butuh tumpangan ke Bandara/.test(t))));
  ok("6_tidakMenggangguBilaMati", await A.evaluate(() => !window.__t.some(t => /butuh tumpangan/.test(t))));
  /* batalkan */
  await B.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await HELD(B, '[data-act="rdcancel"]'); await B.click('[data-act="rdcancel"]'); await sl(2000);
  ok("7_batal_hilangDariPapan", await B.evaluate(() => !rdMine()) && await A.evaluate(() => !Object.values(RIDES).some(r => r.st === "open" && /Bandara/.test(r.to.t))));
  /* blokir */
  await C.evaluate(() => { view = "ride"; render(); }); await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  await A.evaluate(() => { const d = document.querySelector(".rdmore"); if (d) d.open = true; document.querySelector('[data-act="rdform"][data-k="give"]').click(); }); await sl(300); await A.evaluate(() => { $("#rdto").value = "Batu"; }); await A.click('form[data-rdform] button[type="submit"]'); await sl(2500);
  await C.evaluate(() => { RDTAB = "give"; rdRefresh(); }); await sl(200);
  ok("8_tawaranTumpangan_tabMenawarkan", await C.evaluate(() => /Batu/.test($("#rdlist").textContent) && !!document.querySelector('#rdlist [data-act="rdoffer"]') && /Minta ikut/.test($("#rdlist").textContent)));
  await HELD(C, '#rdlist [data-act="rdblock"]'); await C.click('#rdlist [data-act="rdblock"]'); await sl(300);
  ok("8_blokir", await C.evaluate(() => !/Batu/.test($("#rdlist").textContent)));
  await A.screenshot({path:"/tmp/s75a.png"});
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
