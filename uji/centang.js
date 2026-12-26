// Uji v54: daftar Obrolan dari beranda, tab gaya WhatsApp, centang ✓/✓✓/biru, antrean tanpa sinyal, riwayat panggilan, bacakan pesan.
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
(async () => {
  await new Promise(r => srv.listen(8784, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8784", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8784/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const A = await phone("A"), B = await phone("B", 35.682), C = await phone("C", 35.683);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  async function give(L, Ms){ const q = await L.evaluate(() => packQR(groupRec())); for (const M of Ms) { for (const x of q) await M.evaluate(s => gotQR(s), x); await M.evaluate(() => { closeShow(); netStart(); }); } }
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Rombongan Uji"; document.querySelector("[data-act=plansave]").click(); });
  for (const M of [B, C]) await join(A, M);
  await A.evaluate(() => { closeShow(); netStart(); });
  await give(A, [B, C]); await sl(1500);
  const [pa, pb, pc] = await Promise.all([A, B, C].map(P => P.evaluate(() => RB.me.id)));
  /* 1. Obrolan dari beranda → daftar Obrolan */
  await A.evaluate(() => { view = "home"; render(); }); await sl(300);
  await A.evaluate(() => document.querySelector('#dock .dk[data-k="hub"]').click()); await sl(400);
  ok("1_berandaObrolan_keDaftar", await A.evaluate(() => view === "hub" && document.querySelectorAll(".htabs.h5 .htab").length === 5));
  ok("1_tabNama", await A.evaluate(() => [...document.querySelectorAll(".htabs .htab")].map(b => b.textContent.trim()).join("|")) === "💬Obrolan|🟢Pembaruan|📞Panggilan|👤Kontak|📡Sekitar");
  await A.screenshot({path:__dirname + "/hasil-v54-daftar.png"});
  /* 2. pesan grup: ✓ → ✓✓ → ✓✓ biru */
  for (const P of [B, C]) await P.evaluate(() => { view = "home"; render(); });
  await A.evaluate(() => { view = "chat"; render(); meshSend("msg", "Kumpul jam 7 di lobi"); }); await sl(300);
  const tk = () => A.evaluate(() => { const b = [...document.querySelectorAll("#chatlist .cm.me")].pop(); const t = b && b.querySelector(".tk"); return t ? t.className.replace("tk ", "") : ""; });
  ok("2_terkirim_centang1", await tk() === "tks");
  await sl(3500);
  ok("2_diterima_centang2", await tk() === "tkd");
  await B.evaluate(() => { view = "chat"; render(); }); await sl(3500);
  ok("2_baruSebagianBaca_masihAbu", await tk() === "tkd");
  await C.evaluate(() => { view = "chat"; render(); }); await sl(3500);
  ok("2_semuaBaca_biru", await tk() === "tkr");
  ok("2_labelAksesibel", await A.evaluate(() => [...document.querySelectorAll("#chatlist .cm.me .tk")].pop().getAttribute("aria-label") === "Dibaca"));
  /* 3. pesan pribadi */
  await A.evaluate(p => { DMTO = p; view = "chat"; render(); meshSend("msg", "Budi, sudah di bus?"); }, pb); await sl(300);
  await B.evaluate(() => { view = "home"; render(); }); await sl(3500);
  ok("3_pribadi_diterima", await tk() === "tkd");
  await B.evaluate(p => { DMTO = p; view = "chat"; render(); }, pa); await sl(3500);
  ok("3_pribadi_dibaca", await tk() === "tkr");
  /* 4. laporan dibaca dimatikan */
  await C.evaluate(() => { RB.rcptOff = true; saveRB(); view = "home"; render(); });
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); meshSend("msg", "Cek laporan baca"); }); await sl(3500);
  await B.evaluate(() => { DMTO = null; view = "chat"; render(); }); await C.evaluate(() => { view = "chat"; render(); }); await sl(3500);
  ok("4_lapBacaMati_tidakBiru", await tk() === "tkd");
  /* 5. tanpa sinyal: menunggu → terkirim otomatis */
  await A.evaluate(() => { window.__mesh = RB.mesh; RB.mesh = false; wsOK = false; meshSend("msg", "Pesan saat tanpa sinyal"); }); await sl(300);
  ok("5_menunggu_berputar", await tk() === "tkp" && await A.evaluate(() => RB.outq.length === 1 && !!document.querySelector("#chatlist .cm.me:last-child .tkp i") || [...document.querySelectorAll("#chatlist .cm.me .tkp")].length > 0));
  ok("5_tidakAdaPesanGagal", await A.evaluate(() => !document.querySelector(".toast") || !/Belum tersambung|tersambung/.test((document.querySelector(".toast") || {}).textContent || "")));
  await A.screenshot({path:__dirname + "/hasil-v54-centang.png"});
  await A.evaluate(() => { wsOK = true; RB.mesh = window.__mesh; }); await sl(4000);
  ok("5_terkirimOtomatis", await A.evaluate(() => RB.outq.length === 0) && ["tks", "tkd"].includes(await tk()));
  ok("5_sampaiPenerima", await B.evaluate(() => CH.some(c => c.d === "Pesan saat tanpa sinyal")));
  /* 6. riwayat panggilan */
  await A.evaluate(p => { CALL = {cid:"x1", peer:p, name:"Budi", dir:"out", st:"talk", t0:Date.now() - 65000}; callStop(false); CALL = {cid:"x2", peer:p, name:"Budi", dir:"in", st:"ring"}; callStop(false); }, pb);
  await A.evaluate(() => { DMTO = null; view = "hub"; HUBTAB = "chats"; render(); });
  ok("6_tandaTakTerjawab", await A.evaluate(() => /📞Panggilan1/.test(document.querySelector('.htab[data-k="cl"]').textContent.replace(/\s/g, ""))));
  await A.evaluate(() => document.querySelector('.htab[data-k="cl"]').click()); await sl(300);
  ok("6_riwayatPanggilan", await A.evaluate(() => document.querySelectorAll(".clrow").length === 2 && /Tak terjawab/.test(document.querySelector(".clrow").textContent) && /1:05/.test(document.querySelectorAll(".clrow")[1].textContent)));
  ok("6_tombolTeleponLagi", await A.evaluate(() => !!document.querySelector('.clrow [data-act="clcall"]')));
  await A.screenshot({path:__dirname + "/hasil-v54-panggilan.png"});
  /* 7. bacakan pesan */
  await C.evaluate(() => { RB.readAloud = "all"; window.__said = []; say = (t, b, l) => window.__said.push(t); view = "home"; render(); });
  await A.evaluate(() => { view = "chat"; render(); meshSend("msg", "Bus berangkat 10 menit lagi"); }); await sl(3500);
  ok("7_dibacakan", await C.evaluate(() => __said.some(t => /Andi\. Bus berangkat/.test(t))));
  await C.evaluate(() => { __said = []; RB.readAloud = "off"; });
  await A.evaluate(() => meshSend("msg", "Pesan kedua")); await sl(3500);
  ok("7_matiTidakDibacakan", await C.evaluate(() => __said.length === 0));
  await C.evaluate(() => { RB.readAloud = "all"; view = "chat"; render(); });
  await A.evaluate(() => meshSend("msg", "Pesan ketiga")); await sl(3500);
  ok("7_sedangDibukaTidakDibacakan", await C.evaluate(() => __said.length === 0));
  await C.evaluate(() => { view = "lang"; render(); }); await sl(200);
  ok("7_pengaturan", await C.evaluate(() => { const o = (window.setPageHTML || (() => ""))("chat"); return /rdmode/.test(o) && /rcpt/.test(o); }));
  ok("7_siagaMembawaMode", await C.evaluate(async () => { let got = ""; window.TINTools = Object.assign(window.TINTools || {}, {standby:s => got = s}); standbyLast = ""; await standbyCfg(); return /"spk":"all"/.test(got) && /spkDm/.test(got) && /"dk":\{[^}]*"d":"/.test(got); }));
  ok("7_modeMati_tanpaKunci", await C.evaluate(async () => { let got = ""; RB.readAloud = "off"; RB.carOn = false; window.TINTools.standby = s => got = s; standbyLast = ""; await standbyCfg(); RB.readAloud = "all"; RB.carOn = true; return /"dk":null/.test(got); }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
