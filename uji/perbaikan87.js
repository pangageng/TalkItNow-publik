// Uji v87: ketentuan perjalanan diputuskan di awal — rombongan // Uji v86: profil kendaraan (merek→model→seri→varian→tahun, warna baku, tenaga // Uji v85: Tumpangan di layar Android Auto — ringkasan order & perjalanan untuk pengemudi, perintah dari mobil (tawar, tiba, kode, selesai, bunyikan), antrean saat halaman tidak aktif. (kerangka uji v84) biaya energi, kursi per baris, pintu, AC), foto berpanduan + cek otomatis, tanggal lahir → umur, kolom uang/persen, gulir tidak melompat, katalog bersama, data kendaraan ke penumpang. batas motor, isi bensin/daya, makan // Uji v86: profil kendaraan (merek→model→seri→varian→tahun, warna baku, tenaga // Uji v85: Tumpangan di layar Android Auto — ringkasan order & perjalanan untuk pengemudi, perintah dari mobil (tawar, tiba, kode, selesai, bunyikan), antrean saat halaman tidak aktif. (kerangka uji v84) biaya energi, kursi per baris, pintu, AC), foto berpanduan + cek otomatis, tanggal lahir → umur, kolom uang/persen, gulir tidak melompat, katalog bersama, data kendaraan ke penumpang. penginapan, kotor/tilang/mogok, mengantuk // Uji v86: profil kendaraan (merek→model→seri→varian→tahun, warna baku, tenaga // Uji v85: Tumpangan di layar Android Auto — ringkasan order & perjalanan untuk pengemudi, perintah dari mobil (tawar, tiba, kode, selesai, bunyikan), antrean saat halaman tidak aktif. (kerangka uji v84) biaya energi, kursi per baris, pintu, AC), foto berpanduan + cek otomatis, tanggal lahir → umur, kolom uang/persen, gulir tidak melompat, katalog bersama, data kendaraan ke penumpang. istirahat, ketentuan umum daerah sekali klik.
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
    fs.writeFileSync("/tmp/_wk_t87.mjs", src); const W = await import("/tmp/_wk_t87.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8887, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8887", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8887/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), B = await phone("B", LA - 0.01, LO), C = await phone("C", LA - 0.01, LO + 0.01);
  for (const [P, n] of [[A, "Ani"], [B, "Bayu"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  await B.evaluate(() => { RB.me.veh = {t:"motor", mk:"Honda BeAT", cl:"hitam", pl:"N 1 A", cap:1}; saveRB(); });
  await C.evaluate(() => { RB.me.veh = {t:"mobil", br:"Toyota", md:"Avanza", mk:"Toyota Avanza", cl:"putih", pl:"N 2 B", cap:6}; RB.drvLocOk = 1; saveRB();
    window.TINTools = Object.assign(window.TINTools || {}, {carRide:j => { window.__car = JSON.parse(j); }, carRideQ:() => "[]"}); });
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const chg = (P, id, val) => P.evaluate((id, val) => { const e = $("#" + id); e.value = val; e.dispatchEvent(new Event("change", {bubbles:true})); }, id, val);
  /* 1. rombongan + peringatan motor */
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  ok("1_isianRombongan", await A.evaluate(() => !!$("#rdga") && !!$("#rdgb") && !!$("#rdtmen") && !!$("#rdtmfd") && !!document.querySelector('[data-act="rdkt"]')));
  await chg(A, "rdvt", "motor"); await chg(A, "rdgc", "1"); await chg(A, "rdgca", "4"); await chg(A, "rdgb", "1"); await sl(200);
  ok("1_peringatanMotor", await A.evaluate(() => $("#rdppl").value === "3" && /UU 22\/2009 Pasal 106 ayat \(9\)/.test($("#rdgw").textContent) && /tidak disarankan/.test($("#rdgw").textContent)));
  await tap(A, '[data-act="rdvtto"][data-v="mobil"]'); await sl(200);
  ok("1_gantiKendaraanSekaliTekan", await A.evaluate(() => $("#rdvt").value === "mobil" && !$("#rdgw").textContent.trim()));
  /* 2. ketentuan bawaan netral (data daerah belum cukup) */
  await A.evaluate(() => document.querySelector(".rdtm").open = true); await tap(A, '[data-act="rdkt"]'); await sl(800);
  ok("2_bawaanNetral", await A.evaluate(() => /usulan bawaan/.test($("#rdktn").textContent) && $("#rdtmen").value === "ok" && $("#rdtmbk").value === "km"));
  await chg(A, "rdtmen", "no"); await chg(A, "rdtmfd", "sep"); await chg(A, "rdtmlg", "own"); await chg(A, "rdtmdm", "max");
  await A.evaluate(() => { $("#rdtmdmm").value = "50000"; }); await chg(A, "rdtmtl", "pax"); await chg(A, "rdtmbk", "swap");
  await tap(A, '[data-act="rdktsave"]'); await sl(200);
  ok("2_ketentuanSayaDisimpan", await A.evaluate(() => RB.myTm && RB.myTm.fd === "sep" && RB.myTm.dmm === 50000));
  await A.evaluate(() => { $("#rdpr").value = "25000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(3000);
  /* 3. motor biasa tidak ditawari; mobil melihat rombongan & ketentuan */
  ok("3_motorTidakDitawari", await B.evaluate(() => { view = "ride"; RDTAB = "need"; render(); const r = Object.values(RIDES).find(x => x.k === "need"); return !!r && r.ppl === 3 && !document.querySelector(`.rdcard[data-id="${r.id}"]`); }));
  ok("3_mobilMelihatRombongan", await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); return /1 dewasa \+ 1 anak \(4 th\) \+ 1 bayi digendong/.test(document.body.textContent); }));
  ok("3_ketentuanLengkap", await C.evaluate(() => { const r = Object.values(RIDES).find(x => x.k === "need"), h = tmFull(r); return /Dibelikan, makan terpisah/.test(h) && /pengemudi atur & bayar sendiri/.test(h) && /Isi dulu sebelum menjemput/.test(h) && /Pengemudi mencarikan kendaraan pengganti/.test(h) && /Maksimal/.test(h) && /selalu boleh/.test(h); }));
  /* 4. sepakat → jalan: berhenti isi, istirahat, usul istirahat, mogok */
  await sl(3000); const oid = await C.evaluate(() => window.__car && window.__car.orders[0] && window.__car.orders[0].id);
  await C.evaluate(id => window.carRideAct({a:"offer", k:id, ts:Date.now()}), oid); await sl(2500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200); await tap(A, '[data-act="rdacc"]'); await sl(4500);
  for (const P of [A, C]) await P.evaluate(() => { const g = Object.values(NEG)[0]; g.ph = "jalan"; g.jt = Date.now() - 5 * 3600e3; rdSave(); view = "ride"; render(); }); await sl(300);
  ok("4_tombolSaatJalan", await C.evaluate(() => !!document.querySelector('[data-act="tjfuel"]') && !!document.querySelector('[data-act="tjrest"]') && !!document.querySelector('[data-act="tjbrk"]')) && await A.evaluate(() => !!document.querySelector('[data-act="tjrestq"]')));
  await tap(C, '[data-act="tjfuel"]'); await sl(1500);
  ok("4_berhentiIsiTerlihatBerdua", await A.evaluate(() => { const g = Object.values(NEG)[0]; render(); return g.stp && g.stp.on && g.stp.k === "fuel" && /Tidak sesuai kesepakatan isi/.test(document.body.textContent); }));
  await tap(C, '[data-act="tjstpgo"]'); await sl(1200);
  ok("4_lanjut", await A.evaluate(() => !Object.values(NEG)[0].stp.on && Object.values(NEG)[0].log.some(x => x.e === "stp_go")));
  await tap(A, '[data-act="tjrestq"]'); await sl(1500);
  ok("4_usulIstirahatSampai", await C.evaluate(() => Object.values(NEG)[0].log.some(x => x.e === "stp_ask")));
  await C.evaluate(() => { window.open = () => null; }); await tap(C, '[data-act="tjrest"]'); await sl(1200);
  ok("4_istirahatTanpaTurunNilai", await A.evaluate(() => { render(); return /tidak menurunkan nilai siapa pun/.test(document.body.textContent); }));
  await tap(A, '[data-act="tjbrk"]'); await sl(300);
  ok("5_layarMogok", await A.evaluate(() => /Pengemudi mencarikan kendaraan pengganti/.test($("#ov").textContent) && !!$("#ov [data-act=\"panic\"]")));
  await tap(A, '#ov [data-act="tjbrklog"]'); await sl(1200);
  ok("5_kejadianTercatatBerdua", await C.evaluate(() => Object.values(NEG)[0].log.some(x => x.e === "brk")));
  /* 6. ketentuan umum daerah dari kesepakatan nyata */
  const n1 = await A.evaluate(async () => (await dirPost("tp/ketentuan/umum", {la:-7.9336, lo:112.6516, vt:"mobil"})).j.n || 0);
  DB.prepare("UPDATE au SET ts = 0").run();
  const n2 = await A.evaluate(async () => (await dirPost("tp/ketentuan/umum", {la:-7.9336, lo:112.6516, vt:"mobil"})).j.n || 0);
  ok("6_kesepakatanTercatat_akunBaruDitahan", n1 === 0 && n2 === 1);
  await B.evaluate(async () => { for (let i = 0; i < 11; i++) await dirPost("tp/ketentuan/catat", Object.assign({la:-7.9336, lo:112.6516, vt:"mobil", km:5, pr:20000, cur:"IDR", tm:{tol:"pax", en:"ok", fd:"own"}}, svAuth())); });
  DB.prepare("UPDATE au SET ts = 0").run();
  await A.evaluate(() => { closeShow(); ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  await A.evaluate(() => document.querySelector(".rdtm").open = true); await tap(A, '[data-act="rdkt"]'); await sl(900);
  ok("6_ketentuanUmumDaerah", await A.evaluate(() => /dari 12 kesepakatan nyata/.test($("#rdktn").textContent) && $("#rdtmtol").value === "pax" && $("#rdtmfd").value === "own" && $("#rdpr").value === (Math.round(4000 * RDF.km / 500) * 500).toLocaleString("id-ID")));
  await chg(A, "rdtmtol", "no"); await sl(100);
  ok("6_tandaBerbeda", await A.evaluate(() => /Berbeda dari kebiasaan: Tol/.test($("#rdkth").textContent)));
  await tap(A, '[data-act="rdktme"]'); await sl(200);
  ok("7_ketentuanSayaSekaliKlik", await A.evaluate(() => $("#rdtmfd").value === "sep" && $("#rdtmbk").value === "swap"));
  ok("8_strukUntukTitipBeli", await A.evaluate(() => /Foto struk wajib/.test(tmFull({sv:"beli", tm:{}, cu:"IDR"}))));
  ok("9_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
