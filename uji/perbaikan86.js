// Uji v86: profil kendaraan (merek→model→seri→varian→tahun, warna baku, tenaga // Uji v85: Tumpangan di layar Android Auto — ringkasan order & perjalanan untuk pengemudi, perintah dari mobil (tawar, tiba, kode, selesai, bunyikan), antrean saat halaman tidak aktif. (kerangka uji v84) biaya energi, kursi per baris, pintu, AC), foto berpanduan + cek otomatis, tanggal lahir → umur, kolom uang/persen, gulir tidak melompat, katalog bersama, data kendaraan ke penumpang.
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
    fs.writeFileSync("/tmp/_wk_t86.mjs", src); const W = await import("/tmp/_wk_t86.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8886, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8886", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8886/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); RB.mesh = true; saveRB(); window.meshPeers("1|bt"); await ambilPos(); }, n);
  for (const x of pages) x.near = pages.filter(y => y !== x).map(y => y.name);
  const chg = (P, id, val) => P.evaluate((id, val) => { const e = $("#" + id); e.value = val; e.dispatchEvent(new Event("change", {bubbles:true})); }, id, val);
  /* 1. halaman Profil saya */
  await C.evaluate(() => { view = "lang"; setPg = "prof"; render(); }); await sl(300);
  await chg(C, "pfvt", "mobil"); await sl(300);
  ok("1_bagianBaru", await C.evaluate(() => !!$("#pfbr") && !!$("#pfvq") && !$("#pfmk") && !!$("#pfbd") && !!document.querySelector('[data-act="pfvadd"]')));
  await chg(C, "pfbr", "wuling"); await sl(250); await chg(C, "pfmd", "air EV"); await sl(300);
  ok("2_katalogIsiOtomatis", await C.evaluate(() => { const v = RB.me.veh; return v.br === "Wuling" && v.md === "Air ev" && v.dr === 2 && v.cap === 3 && /Data contoh dari pemilik/.test($(".vhkat").textContent); }));
  await chg(C, "pfrwq1", "s"); await sl(250);
  ok("2_kursiBisaDiubah", await C.evaluate(() => RB.me.veh.cap === 3 && RB.me.veh.capN === 1 && /1 dewasa nyaman · 2 kursi sempit/.test(document.body.textContent)));
  await chg(C, "pfyr", "2024"); await sl(250);
  for (const c of ["hitam", "putih", "merah"]) { await C.click(`[data-act="pfcol"][data-c="${c}"]`); await sl(200); }
  ok("3_warnaBaku_maks2", await C.evaluate(() => RB.me.veh.cl === "putih+merah" && clName(RB.me.veh.cl) === "Putih / Merah"));
  await chg(C, "pfpl", "n1234ab"); await sl(250);
  ok("4_pelatRapi", await C.evaluate(() => RB.me.veh.pl === "N 1234 AB"));
  /* 5. tidak melompat ke atas setelah mencentang cara bayar */
  const y0 = await C.evaluate(async () => { const el = document.querySelector('input[name="pfpay"][value="cash"]'); el.scrollIntoView(); await new Promise(r => setTimeout(r, 100)); return scrollY; });
  await C.evaluate(() => document.querySelector('input[name="pfpay"][value="cash"]').closest("label").click()); await sl(600);
  const y1 = await C.evaluate(() => scrollY);
  ok("5_gulirTetap", y0 > 300 && Math.abs(y1 - y0) < 5);
  /* 6. energi */
  await C.click('[data-act="pfft"][data-f="ev"]'); await sl(250); await chg(C, "pfkwh", "7"); await sl(200);
  ok("6_biayaListrikRumah", await C.evaluate(() => { const f = fuelCost(10, "mobil", "ID"); return f && Math.round(f.c) === Math.round(10 / 7 * 1444.7) && /PLN/.test(f.src) && /kWh/.test(f.bas); }));
  await chg(C, "pfchg", "spklu"); await sl(250);
  ok("6_biayaSPKLU", await C.evaluate(() => Math.round(fuelCost(10, "mobil", "ID").c) === Math.round(10 / 7 * 2475)));
  await C.click('[data-act="pfft"][data-f="solar"]'); await sl(250); await chg(C, "pfkml", "12"); await sl(200);
  ok("6_biayaSolar", await C.evaluate(() => Math.round(fuelCost(12, "mobil", "ID").c) === 6800));
  await C.click('[data-act="pfft"][data-f="phev"]'); await sl(250); await chg(C, "pfkwh", "8"); await chg(C, "pfep", "50"); await sl(200);
  ok("6_biayaPHEV", await C.evaluate(() => { const f = fuelCost(16, "mobil", "ID"); return Math.round(f.c) === Math.round(8 / 8 * 2475 + 8 / 12 * 10000); }));
  /* 7. tanggal lahir */
  await chg(C, "pfbd", "1990-01-01"); await sl(250);
  ok("7_umurSaja", await C.evaluate(() => ID.born === "1990-01-01" && myPf().ag === new Date().getFullYear() - 1990 - (new Date().getMonth() === 0 && new Date().getDate() < 1 ? 1 : 0) && !JSON.stringify(myPf()).includes("1990")));
  /* 8. kolom uang & persen */
  const typ = async (id, txt) => { await C.evaluate(id => { const e = $("#" + id); e.value = ""; e.focus(); }, id); await C.type("#" + id, txt); return C.evaluate(id => $("#" + id).value, id); };
  await chg(C, "pfkomt", "rp"); await sl(300);
  const kv = await typ("pfkomv", "15a000");
  ok("8_nominalRibuan", kv === "15.000" && await C.evaluate(() => $(".vhunit").dataset.pre === "IDR"));
  await chg(C, "pfkomt", "pct"); await sl(300);
  const kp = await typ("pfkomv", "75");
  ok("8_persenMaks50", kp === "50" && await C.evaluate(() => $(".vhunit").dataset.suf === "%"));
  /* 9. cek foto otomatis */
  ok("9_cekFoto", await C.evaluate(() => { const mk = (fn, w, h) => { const c = document.createElement("canvas"); c.width = w || 800; c.height = h || 600; const x = c.getContext("2d"); fn(x, c); return c; };
    const dark = vphCheck("i1", mk(x => { x.fillStyle = "#050505"; x.fillRect(0, 0, 800, 600); }));
    const noise = mk((x, c) => { const d = x.createImageData(800, 600); for (let i = 0; i < d.data.length; i += 4){ const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } x.putImageData(d, 0, 0); x.fillStyle = "#fff"; x.fillRect(0, 0, 400, 300); });
    const good = vphCheck("v", noise); RB.me.veh.phc = {v:good}; const dup = vphCheck("sd", noise), small = vphCheck("rr", mk(x => {}, 200, 150));
    return dark.w.includes("dark") && good.ok === 1 && dup.w.includes("dup") && small.w.includes("small"); }));
  /* 10. kelengkapan hanya menghitung foto lolos cek */
  ok("10_kelengkapan", await C.evaluate(() => { const v = RB.me.veh; v.ph = {v:"a".repeat(32), sd:"b".repeat(32)}; v.phc = {v:{ok:1}, sd:{ok:0, w:["blur"]}}; const q = vehQ(v);
    return q.miss.includes("ph_sd") && !q.miss.includes("ph_v") && q.q > 0 && q.q < 100; }));
  /* 11. katalog bersama + julukan */
  await C.evaluate(() => { RB.me.veh.sr = "Long Range"; RB.me.veh.vr = "Pro"; saveRB(); render(); }); await sl(300);
  await C.evaluate(() => { document.querySelector(".vhshare").open = true; $("#pfval").value = "air mini"; }); await C.click('[data-act="pfvkshare"]'); await sl(1200);
  const kat = await A.evaluate(async () => (await dirPost("tp/kendaraan/cari", {q:"air mini"})).j);
  ok("11_katalogJulukan", kat.r && kat.r.length === 1 && kat.r[0].dr === 2 && kat.r[0].vr === "Pro" && kat.r[0].al === "air mini");
  ok("11_nilaiSendiriDitolak", (await C.evaluate(async id => (await dirPost("tp/kendaraan/nilai", Object.assign({id, v:1}, svAuth()))).j.err, kat.r[0].id)) === "sendiri");
  await A.evaluate(() => { RB.me.veh = {t:"mobil"}; view = "lang"; setPg = "prof"; render(); }); await sl(300);
  await A.type("#pfvq", "air mini"); await sl(1500);
  ok("11_cariJulukanDiProfil", await A.evaluate(() => /Wuling Air ev Long Range Pro/.test($("#vhres").textContent)));
  await A.evaluate(() => { RB.me.veh = {}; saveRB(); view = "home"; render(); });
  /* 12. data ke penumpang: tawaran tanpa nama pemilik, setelah sepakat lengkap */
  await C.evaluate(() => { const v = RB.me.veh; v.an = "Budi Santoso"; v.ar = "fam"; v.stk = "2027-05"; v.ft = "ev"; v.rng = 3; vhTouch(); });
  await A.evaluate(() => { ovPlain(rdFormHTML("need")); RDF.to = {la:-7.8888, lo:112.665, t:"Alun-alun Tumpang"}; $("#rdto").value = "Alun-alun Tumpang"; rdRoute(); }); await sl(800);
  await A.evaluate(() => { $("#rdpr").value = "20000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(2500);
  ok("12_peringatanSisaBaterai", await C.evaluate(() => { view = "ride"; render(); return /melebihi sisa baterai 3 km/.test(document.body.textContent); }));
  await C.evaluate(() => { window.__q = []; window.TINTools = Object.assign(window.TINTools || {}, {carRide:j => { window.__car = JSON.parse(j); }, carRideQ:() => "[]"}); });
  await sl(3500); const oid = await C.evaluate(() => window.__car && window.__car.orders[0] && window.__car.orders[0].id);
  await C.evaluate(id => window.carRideAct({a:"offer", k:id, ts:Date.now()}), oid); await sl(2500);
  ok("12_tawaranTanpaNamaPemilik", await A.evaluate(() => { const g = Object.values(NEG)[0]; return !!(g && g.veh && g.veh.x && g.veh.x.br === "Wuling" && !g.veh.x.an && g.veh.x.dr === 2); }));
  await A.evaluate(() => { view = "ride"; render(); }); await sl(200); await A.click('[data-act="rdacc"]'); await sl(5000);
  ok("12_sepakatLengkap", await A.evaluate(() => { const g = Object.values(NEG)[0]; return g.veh.x.an === "Budi Santoso" && g.veh.x.stk === "2027-05" && g.veh.pl === "N 1234 AB"; }));
  ok("12_tinjauTampil", await A.evaluate(() => { render(); const t = document.body.textContent; return /Atas nama: Budi Santoso · Keluarga/.test(t) && /Wuling Air ev/.test(t) && /🚪 2/.test(t) && /Putih \/ Merah/.test(t) && /TalkItNow hanya memeriksa kesesuaian/.test(t); }));
  ok("13_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
