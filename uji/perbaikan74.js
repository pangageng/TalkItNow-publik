// Uji v74: pemberitahuan kecil di atas + pesan jarak jauh tanpa kuota lewat HP TalkItNow sekitar yang ada internet (gerbang).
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
  await new Promise(r => srv.listen(8874, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8874", ["geolocation", "camera", "microphone"]);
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
          setTimeout(async () => { if (this.readyState === 3 || window.__off){ if (window.__off){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); setTimeout(() => this.onclose && this.onclose(), 50); } return; } this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ if (window.__off) return; window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8874/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);


  const A = await phone("A"), B = await phone("B", 35.682), C = await phone("C", 35.70), D = await phone("D", 35.701);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"], [D, "Dodi"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); meListen && meListen(); }, n);
  /* 1. pemberitahuan kecil di atas */
  await A.evaluate(() => { view = "home"; render(); toast("📌 Titik tersimpan"); }); await sl(400);
  const tn = await A.evaluate(() => { const t = $("#tnote"), r = t.getBoundingClientRect(), bar = document.querySelector(".bar, #bar, .inbar, footer"); return {top:r.top, bottom:r.bottom, h:innerHeight, shown:t.className === "show", txt:t.textContent}; });
  ok("1_diAtas_tidakMenutupiBawah", tn.shown && tn.top < 200 && tn.bottom < tn.h * 0.35 && tn.txt === "📌 Titik tersimpan");
  ok("1_tidakAdaToastLamaDiBawah", await A.evaluate(() => !document.querySelector("#toast.show")));
  await sl(3200);
  ok("1_hilangSendiriSingkat", await A.evaluate(() => $("#tnote").className === ""));
  await A.evaluate(() => { toast("Sama"); $("#tnote").className = ""; toast("Sama"); }); await sl(100);
  ok("1_kalimatSamaTidakDiulang", await A.evaluate(() => $("#tnote").className === ""));
  await A.evaluate(() => toast("Ketuk untuk tutup")); await sl(100); await A.click("#tnote"); await sl(100);
  ok("1_ketukUntukTutup", await A.evaluate(() => $("#tnote").className === ""));

  /* grup A + D (B dan C orang asing) */
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Keluarga Jauh"; document.querySelector("[data-act=plansave]").click(); });
  await join(A, D); await A.evaluate(() => { closeShow(); netStart(); });
  const q = await A.evaluate(() => packQR(groupRec())); for (const x of q) await D.evaluate(s => gotQR(s), x); await D.evaluate(() => { closeShow(); netStart(); }); await sl(1500);
  const [pa, pd] = await Promise.all([A, D].map(P => P.evaluate(() => RB.me.id)));
  /* kontak A ⇄ D */
  const pkA = await A.evaluate(() => RB.me.dk.pub), pkD = await D.evaluate(() => RB.me.dk.pub);
  await A.evaluate((p, k) => { RB.ct[p] = {n:"Dodi", pk:k}; saveRB(); }, pd, pkD);
  await D.evaluate((p, k) => { RB.ct[p] = {n:"Andi", pk:k}; saveRB(); }, pa, pkA);
  /* A & D kehabisan kuota; B dekat A, C dekat D; semua Bluetooth/Wi-Fi menyala */
  for (const P of [A, B, C, D]) await P.evaluate(() => { RB.mesh = true; saveRB(); window.meshPeers("1|bt"); allGroups().forEach(g => gwRoomOf(g)); });
  pages.find(x => x.name === "A").near = ["B"]; pages.find(x => x.name === "B").near = ["A"];
  pages.find(x => x.name === "C").near = ["D"]; pages.find(x => x.name === "D").near = ["C"];
  for (const P of [A, D]) await P.evaluate(() => { window.__off = true; netStop(); Object.keys(AUX).forEach(k => auxClose(k)); (window.__wss || []).forEach(w => w.close()); NET_OKT = 0; });
  await sl(800);
  ok("2_AdanD_tanpaInternet", await A.evaluate(() => netDown()) && await D.evaluate(() => netDown()));
  ok("2_BdanC_adaInternet", await B.evaluate(() => netReach()) && await C.evaluate(() => netReach()));
  /* D minta gerbang mendengarkan ruangnya */
  await D.evaluate(() => gwAsk()); await sl(1500);
  ok("3_gerbangC_mendengarkanRuangD", await C.evaluate(() => Object.keys(GWL).length >= 2));
  /* pesan pribadi A → D */
  await A.evaluate(p => dmSend(p, "msg", "Halo dari jauh tanpa kuota"), pd); await sl(2500);
  ok("4_pesanPribadi_sampaiLewatDuaGerbang", await D.evaluate(() => DMS.some(c => c.d === "Halo dari jauh tanpa kuota" && !c.me)));
  ok("4_gerbangTidakBisaMembaca", await B.evaluate(() => !DMS.some(c => c.d === "Halo dari jauh tanpa kuota")) && await C.evaluate(() => !DMS.some(c => c.d === "Halo dari jauh tanpa kuota")));
  ok("4_kuotaGerbangTercatat", await B.evaluate(() => RB.gwQ && RB.gwQ.n >= 1));
  /* pesan grup A → D */
  await A.evaluate(() => { view = "chat"; DMTO = null; render(); $("#chin").value = "Pesan grup tanpa kuota"; sendText(); }); await sl(2500);
  ok("5_pesanGrup_sampai", await D.evaluate(() => CH.some(c => c.d === "Pesan grup tanpa kuota" && !c.me)));
  ok("5_orangAsingTidakBisaMembaca", await C.evaluate(() => !CH.some(c => c.d === "Pesan grup tanpa kuota")));
  /* balasan D → A */
  await D.evaluate(p => dmSend(p, "msg", "Diterima, terima kasih"), pa); await sl(600);
  await A.evaluate(() => gwAsk()); await sl(1500);
  await D.evaluate(p => dmSend(p, "msg", "Balasan kedua"), pa); await sl(2500);
  ok("6_balasanSampai", await A.evaluate(() => DMS.some(c => c.d === "Diterima, terima kasih" && !c.me) && DMS.some(c => c.d === "Balasan kedua" && !c.me)));
  /* gerbang dimatikan */
  await B.evaluate(() => { RB.gwOff = true; saveRB(); });
  await A.evaluate(p => dmSend(p, "msg", "Tidak lewat B"), pd); await sl(2000);
  ok("7_gerbangMati_tidakMeneruskan", !(await D.evaluate(() => DMS.some(c => c.d === "Tidak lewat B"))));
  await B.evaluate(() => { view = "lang"; setPg = "net"; render(); }); await sl(300);
  ok("7_pilihanDiPengaturan", await B.evaluate(() => !!$("#gwon") && $("#gwon").checked === false));
  ok("8_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
