// Uji v93: satu tempat untuk semua fitur (Cari Layanan ⇄ Tumpangan).
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/tp/") || u.startsWith("/dir/lay/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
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
    fs.writeFileSync("/tmp/_wk_t93.mjs", src); const W = await import("/tmp/_wk_t93.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8893, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8893", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8893/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.001, LO + 0.001);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); await ambilPos(); }, n);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const aid = await pid(A), cid = await pid(C);
  /* 1. usaha di Cari Layanan muncul di pencarian titik Tumpangan */
  const lid = await A.evaluate(async (la, lo) => { const r = await dirPost("lay/tambah", Object.assign({cc:"ID", cat:"makan", cx:"", n:"Warung Bu Sri", d:"Depan pasar, pagar hijau", mp:"", la, lo, kt:""}, svAuth())); return r.j.id; }, LA, LO + 0.001);
  DB.prepare("UPDATE au SET ts = 0").run();
  const search = async (P, q) => { await P.evaluate(q => { const i = $("#rpq"); i.value = q; i.form.requestSubmit(); }, q); await sl(1500); };
  await A.evaluate(() => { view = "ride"; render(); ovPlain(rdFormHTML("need")); rpOpen("to"); }); await sl(300);
  await search(A, "warung");
  ok("1_usahaMunculDiPencarianTitik", await A.evaluate(() => /Warung Bu Sri/.test($("#rpres").textContent) && !!document.querySelector("#rpres .rplay") && /Cari Layanan/.test($("#rpres").textContent)));
  /* 2. pilih → kartu ringkas → titik menyimpan tautan & patokan */
  await A.evaluate(() => { const i = RP.res.findIndex(r => r.k === "lay"); document.querySelector(`#rpres [data-act="rpres"][data-i="${i}"]`).click(); }); await sl(300);
  ok("2_kartuRingkas", await A.evaluate(() => !!$("#plmini") && /Warung Bu Sri/.test($("#plmini").textContent) && !!document.querySelector('[data-act="plopen"]')));
  await A.evaluate(() => document.querySelector('#rdpick [data-act="rpok"]').click()); await sl(800);
  ok("2_tujuanTertaut", await A.evaluate(id => RDF.to && RDF.to.lid === id && /pagar hijau/.test(RDF.to.d || "") && $("#rdto").value.length > 0, lid));
  /* 3. tempat tambahan kembar (± 80 m, nama mirip) digabung jadi satu baris */
  await C.evaluate(async (la, lo) => { await dirPost("tp/tempat/tambah", Object.assign({n:"Warung Bu Sri", c:"makan", a:"", d:"Masuk gang", la, lo, ph:""}, svAuth())); }, LA + 0.0002, LO + 0.001);
  await A.evaluate(() => { closeShow(); ovPlain(rdFormHTML("need")); rpOpen("to"); }); await sl(300); await search(A, "warung");
  ok("3_gabungSatuBaris", await A.evaluate(() => { const L = RP.res.filter(r => /Warung Bu Sri/.test(r.n)); return L.length === 1 && L[0].k === "usr" && !!L[0].lid && /Cari Layanan/.test($("#rpres").textContent); }));
  ok("3_osmKembarDibuang", await A.evaluate(() => { const L = placeMerge([], [{k:"usr", n:"Masjid Jami", la:-7.9, lo:112.6}], [], [{n:"Masjid Jami, Klojen, Malang", la:-7.9002, lo:112.6001}, {n:"Pasar Besar", la:-7.95, lo:112.63}]); return L.length === 2 && L[1].n === "Pasar Besar"; }));
  await A.evaluate(() => { const p = $("#rdpick"); if (p) p.remove(); closeShow(); });
  /* 4. tambah nama tempat di peta → sekaligus tampil di Cari Layanan (sekali isi) */
  await C.evaluate(() => { view = "ride"; render(); ovPlain(rdFormHTML("need")); rpOpen("to"); RP.lat = -7.9400; RP.lon = 112.6600; }); await sl(300);
  await tap(C, '#rdpick [data-act="tpadd"]'); await sl(300);
  ok("4_pilihanJugaDiLayanan", await C.evaluate(() => !!$("#tplay") && $("#tplay").value === ""));
  await C.evaluate(() => { const c = $("#tpc"); c.value = "makan"; c.dispatchEvent(new Event("change")); }); await sl(50);
  ok("4_otomatisSesuaiJenis", await C.evaluate(() => $("#tplay").value === "makan"));
  await C.evaluate(() => { $("#tpn").value = "Bakso Pak Kumis"; $("#tpd").value = "Sebelah apotek"; document.querySelector("#tpform").requestSubmit(); }); await sl(2500);
  const lay2 = DB.prepare("SELECT * FROM lay WHERE n = 'Bakso Pak Kumis'").all(), tp2 = DB.prepare("SELECT * FROM tpt WHERE n = 'Bakso Pak Kumis'").all();
  ok("4_usahaTerbuat_tempatTertaut", lay2.length === 1 && lay2[0].cat === "makan" && tp2.length === 1 && tp2[0].lid === lay2[0].id && /Sebelah apotek/.test(lay2[0].d));
  /* 5. usaha yang sudah ada tidak dibuat dua kali */
  await C.evaluate(() => { const p = $("#rdpick"); if (p) p.remove(); rpOpen("to"); RP.lat = -7.9336; RP.lon = 112.6526; }); await sl(300);
  await tap(C, '#rdpick [data-act="tpadd"]'); await sl(300);
  await C.evaluate(() => { const c = $("#tpc"); c.value = "makan"; c.dispatchEvent(new Event("change")); $("#tpn").value = "Warung Bu Sri Pasar"; document.querySelector("#tpform").requestSubmit(); }); await sl(2500);
  ok("5_tidakDobelDiLayanan", DB.prepare("SELECT COUNT(*) AS c FROM lay WHERE n LIKE 'Warung Bu Sri%'").get().c === 1 && DB.prepare("SELECT lid FROM tpt WHERE n = 'Warung Bu Sri Pasar'").get().lid === lid);
  /* 6. detail usaha → Pesan tumpangan ke sini */
  await A.evaluate(() => { const p = $("#rdpick"); if (p) p.remove(); closeShow(); view = "svc"; render(); }); await sl(300);
  await A.evaluate(id => svOpen(id), lid); await sl(1500);
  ok("6_tombolPesanTumpangan", await A.evaluate(() => !!document.querySelector('#ov .svdock [data-act="svride"]')));
  await tap(A, '#ov [data-act="svride"]'); await sl(1200);
  ok("6_formulirTerisi", await A.evaluate(id => view === "ride" && !!document.querySelector("form[data-rdform]") && RDF.to && RDF.to.lid === id && $("#rdto").value === "Warung Bu Sri" && !!$(".plto"), lid));
  /* 7. peringatan ulasan buruk */
  ok("7_peringatanUlasanBuruk", await A.evaluate(() => layBad({rn:3, av:2}) && !layBad({rn:2, av:1}) && !layBad({rn:10, av:4.5}) && /Banyak ulasan buruk/.test(layLine({rn:4, av:1.5}))));
  ok("8_namaMirip", await A.evaluate(() => nmLike("Warung Bu Sri", "warung bu sri pasar") && nmLike("RS Saiful Anwar", "Rumah Sakit Saiful Anwar") && !nmLike("Warung Bu Sri", "Bakso Pak Kumis")));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
