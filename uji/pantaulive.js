// Uji v65: ketua memantau langsung lokasi semua anggota yang sudah setuju (tanpa anggota berbagi lokasi), minta persetujuan, lokasi terus per anggota, sambungan ke layanan latar Android.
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
  await new Promise(r => srv.listen(8801, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8801", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8801/index.html", {waitUntil:"load"});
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
  for (const P of [A, B, C]) await P.evaluate(() => ambilPos());
  for (const P of [A, B, C]) await P.evaluate(() => { window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; });
  /* anggota tidak sedang membagikan lokasi */
  for (const P of [B, C]) await P.evaluate(() => { RB.live = null; if (RB.lvMine) RB.lvMine = null; saveRB(); });
  await A.evaluate(p => { const m = memOf(p); if (m) m.loc = null; RB.lvP = {}; }, pb);
  await A.evaluate(p => { const m = memOf(p); if (m) m.loc = null; }, pc);
  ok("0_pantauanGrupAktif_anggotaSetujuDiHPnya", await A.evaluate(() => RB.grp.mon === 1) && await B.evaluate(() => monOK()) && await C.evaluate(() => monOK()));
  /* B mencabut persetujuan (untuk menguji alur minta persetujuan) */
  await B.evaluate(() => { RB.monOK = ""; saveRB(); });
  await A.evaluate(p => { memOf(p).monok = false; }, pb);
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); lcOpen(); }); await sl(500);
  ok("1_panel_diLokasi", await A.evaluate(() => { const b = $("#lcsheet .mlbox"); return !!b && b === $("#lcsheet").firstElementChild && !!b.querySelector('[data-act="mlstart"]') && b.querySelectorAll(".mlrow").length === 2; }));
  ok("1_statusAwal", await A.evaluate(p => /belum setuju/.test($(`.mlrow [data-p="${p}"]`).textContent) && !!document.querySelector(`.mlrow [data-act="mlask"][data-p="${p}"]`), pb));
  await A.screenshot({path:__dirname + "/hasil-v65-panel.png"});
  await A.evaluate(() => document.querySelector('[data-act="mlstart"]').click()); await sl(4000);
  const st = await A.evaluate(([b, c]) => ({run:!!$("#mlrun"), seen:$("#mlrun") && $("#mlrun").textContent, c:$(`.mlrow [data-p="${c}"]`).textContent, b:$(`.mlrow [data-p="${b}"]`).textContent, mk:lcPeople().map(x => x.pid)}), [pb, pc]);
  ok("2_mulai_berjalan", st.run && /1 dari 2 anggota terlihat/.test(st.seen));
  ok("2_anggotaSetuju_terlihatDiPeta_tanpaBerbagi", /✅/.test(st.c) && st.mk.includes(pc) && await A.evaluate(p => !!document.querySelector(`#lcmk [data-p="${p}"]`), pc) && await C.evaluate(() => !RB.live));
  ok("2_hasilSampai_ketuaMencatatSetuju", await A.evaluate(p => !!memOf(p).monok, pc));
  ok("2_anggotaBelumSetuju_menolak", /menolak|belum setuju/.test(st.b) && !st.mk.includes(pb));
  ok("2_anggotaMelihatTandaPantauanAktif", await C.evaluate(() => /lsbar on/.test(monStatusHTML())));
  /* minta persetujuan dari panel */
  await A.evaluate(p => document.querySelector(`.mlrow [data-act="mlask"][data-p="${p}"]`).click(), pb); await sl(2500);
  ok("3_permintaanSampai", await B.evaluate(() => !!RB.mlAskIn && /meminta persetujuan pantauan darurat/.test(hrPillsHTML())));
  await B.evaluate(() => { const d = document.createElement("div"); d.innerHTML = hrPillsHTML(); document.body.appendChild(d); d.querySelector('[data-act="mlagree"]').click(); d.remove(); }); await sl(3000);
  await A.evaluate(p => { memOf(p).monok = false; meshSend("monask", {to:p}); }, pc); await sl(2500);
  ok("3_sudahSetuju_dimintaLagi_kirimUlangTanda", await A.evaluate(p => !!memOf(p).monok, pc) && await C.evaluate(() => !RB.mlAskIn));
  ok("3_setuju_tercatatDiKetua", await B.evaluate(() => monOK()) && await A.evaluate(p => !!memOf(p).monok, pb));
  /* putaran berikutnya (diulang ± 30 dtk) — dipercepat di uji */
  await A.evaluate(() => mlSend()); await sl(4000);
  await A.evaluate(() => mlRefresh());
  ok("3_keduaAnggotaTerlihat", await A.evaluate(() => /2 dari 2 anggota terlihat/.test($("#mlrun").textContent)) && await A.evaluate(p => lcPeople().some(x => x.pid === p), pb));
  /* posisi bergerak: anggota pindah, pembaruan berikutnya menggeser penanda */
  await C.setGeolocation({latitude:35.6900, longitude:139.7000, accuracy:8});
  await C.evaluate(() => { lastPos = null; });
  await A.evaluate(() => mlSend()); await sl(4000);
  ok("4_penandaBergerak", await A.evaluate(p => { const m = memOf(p); return m.loc && Math.abs(m.loc.lat - 35.69) < 0.001 && Math.abs(m.loc.lon - 139.70) < 0.001; }, pc));
  ok("4_petaMenampilkanAnggotaTerpantau", await A.evaluate(([b, c]) => [b, c].every(p => { const e = document.querySelector(`#lcmk [data-p="${p}"]`), m = $("#lcmap").getBoundingClientRect(); if (!e) return false; const r = e.getBoundingClientRect(); return r.top >= m.top - 5 && r.bottom <= m.bottom + 5; }), [pb, pc]));
  await A.screenshot({path:__dirname + "/hasil-v65-peta.png"});
  /* kartu anggota: lokasi langsung terus-menerus */
  await A.evaluate(p => { lcClose(); lcOpen(p); }, pc); await sl(400);
  ok("5_kartu_lokasiTerus", await A.evaluate(() => !!document.querySelector('.pmbox [data-act="mlone"]') && document.querySelectorAll('.pmbox [data-act="pmk"]').length === 4));
  await A.evaluate(() => document.querySelector('[data-act="mlone"]').click()); await sl(2500);
  ok("5_lokasiTerus_berjalanDiAnggota", await A.evaluate(p => RB.mlOne[p] > Date.now() && /Hentikan lokasi langsung/.test($(".pmbox").parentElement.textContent), pc) && await C.evaluate(p => !!JOBS["m-" + p] && JOBS["m-" + p].j.every === 30, pa));
  /* hentikan semua */
  await A.evaluate(() => { lcClose(); lcOpen(); }); await sl(300);
  await A.evaluate(() => document.querySelector('[data-act="mlstop"]').click()); await sl(2500);
  ok("6_hentikan_semuaBerhenti", await A.evaluate(() => !mlOn() && !!document.querySelector('[data-act="mlstart"]')) && await C.evaluate(() => !Object.keys(JOBS).some(k => k.startsWith("m-"))));
  /* HP anggota dengan layanan latar Android: halaman tersembunyi tidak menjawab (dijawab layanan latar, tidak dobel) */
  await B.evaluate(() => { window.TINTools = window.TINTools || {}; TINTools.standby = s => { window.__sb = s; }; siagaOn = true; Object.defineProperty(document, "visibilityState", {get:() => "hidden", configurable:true}); });
  await A.evaluate(() => mlStart()); await sl(2500);
  ok("7_halamanTersembunyi_diserahkanKeLayananLatar", await B.evaluate(p => !JOBS["m-" + p], pa));
  await B.evaluate(() => { standbyLast = ""; return standbyCfg(); }); await sl(300);
  const sb = await B.evaluate(() => { try { return JSON.parse(window.__sb); } catch(e){ return null; } });
  ok("7_aturanUntukLayananLatar", !!sb && Array.isArray(sb.mo) && sb.mo.length === 1 && Array.isArray(sb.mb[sb.mo[0]]) && sb.mb[sb.mo[0]].includes(pa) && !sb.mb[sb.mo[0]].includes(pb) && /🛡️/.test(sb.lbl.monDid) && sb.mq === 0);
  await B.evaluate(() => { RB.monOK = ""; standbyLast = ""; return standbyCfg(); }); await sl(300);
  ok("7_cabutPersetujuan_layananLatarBerhenti", await B.evaluate(() => JSON.parse(window.__sb).mo.length === 0));
  await A.evaluate(() => mlStop());
  ok("8_bukanKetua_tidakAdaPanel", await C.evaluate(() => { DMTO = null; lcOpen(); const r = !$("#lcsheet .mlbox"); lcClose(); return r; }));
  ok("8_support", await A.evaluate(() => { const r = supFind("pantau langsung lokasi anggota ketua"); return (Array.isArray(r) ? r[0] : r).id === "pantaulive"; }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
