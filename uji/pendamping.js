// Uji v56: Mode Pendamping (HP anak), satu arah, Mode Sederhana, jawaban suara dari layanan tampil di obrolan.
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
  await new Promise(r => srv.listen(8786, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8786", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8786/index.html", {waitUntil:"load"});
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
  /* B = HP anak (aplikasi Android tiruan), A = ketua/orang tua, C = anggota biasa */
  await B.evaluate(() => { window.__sb = ""; window.__pt = ""; window.TINTools = {standby:s => { window.__sb = s; }, pendTest:t => { window.__pt = t; return true; }, takeMine:() => { const v = window.__mine || "[]"; window.__mine = ""; return v; }, batteryOk:() => true, headset:() => false}; });
  /* 1. halaman Mode Pendamping */
  await B.evaluate(() => { view = "lang"; setPg = ""; render(); }); await sl(200);
  ok("1_adaDiPengaturan", await B.evaluate(() => !!document.querySelector('.setrow[data-k="pend"]') && !!document.querySelector('.setrow[data-k="simp"]')));
  ok("1_dicariKataAnak", await B.evaluate(() => /pend/.test(setListHTML("anak")) && /simp/.test(setListHTML("lansia"))));
  await B.evaluate(() => document.querySelector('.setrow[data-k="pend"]').click()); await sl(300);
  ok("1_calonTepercaya", await B.evaluate(() => [...document.querySelectorAll(".pdwho")].map(x => nameOfP(x.dataset.p)).sort().join(",")) === "Andi,Citra");
  await B.evaluate(() => { const c = $("#pdon"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(200);
  ok("1_tanpaPilihan_ditolak", await B.evaluate(() => !RB.pend.on && !$("#pdon").checked));
  await B.evaluate(p => { const c = document.querySelector(`.pdwho[data-p="${p}"]`); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }, pa);
  await B.evaluate(() => { const c = $("#pdon"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(800);
  ok("1_menyala", await B.evaluate(p => RB.pend.on && RB.pend.who.join() === p && pendTrust(p) && RB.bgOn === true, pa));
  ok("1_mikrofonDiminta", await B.evaluate(() => RB.pend.mic === 1));
  const cfg = JSON.parse(await B.evaluate(() => window.__sb) || "{}");
  ok("1_layananMenerima_daftar", !!cfg.pend && cfg.pend.who.join() === pa && cfg.pend.ul === "id-ID");
  ok("1_layananMenerima_kunci", !!(cfg.dk && cfg.dk.d) && typeof cfg.dkp === "string" && cfg.dkp.length > 80);
  ok("1_layananMenerima_ketua", !!cfg.pend && Object.values(cfg.pend.boss).some(a => a.includes(pa)));
  ok("1_kalimatSuara", !!cfg.pend && cfg.pend.lbl.askQ === "Apakah kamu ingin menjawab? Katakan ya atau tidak." && cfg.pend.lbl.voice === "Pesan suara dari {p}" && cfg.pend.lbl.ask === "1" && /iya/.test(cfg.pend.lbl.yesW) && /tidak/.test(cfg.pend.lbl.noW));
  await B.evaluate(() => { render(); document.querySelector('[data-act="pdtest"]').click(); }); await sl(200);
  ok("1_ujiDiHP", await B.evaluate(() => /contoh pesan/.test(window.__pt)));
  await B.evaluate(() => { const c = $("#pdask"); c.checked = false; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(200);
  ok("1_hanyaMendengar", JSON.parse(await B.evaluate(() => window.__sb)).pend.lbl.ask === "0");
  await B.evaluate(() => { const c = $("#pdask"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); });
  await B.screenshot({path:__dirname + "/hasil-v56-pendamping.png"});
  /* 2. satu arah: ketua boleh, anggota biasa tidak (di grup), di pribadi boleh */
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); document.querySelector('[data-act="csheet"]').click(); }); await sl(200);
  ok("2_diMenuPlus", await A.evaluate(() => !!document.querySelector('#csheet [data-act="owtog"]')));
  await A.evaluate(() => document.querySelector('#csheet [data-act="owtog"]').click()); await sl(200);
  ok("2_barTerlihat", await A.evaluate(() => !!document.querySelector(".owbar") && owIsOn()));
  await A.screenshot({path:__dirname + "/hasil-v56-satuarah.png"});
  await A.evaluate(() => meshSend("msg", "Semua menuju pintu B sekarang")); await sl(2500);
  ok("2_diterimaBertanda", await B.evaluate(() => { const c = CH.find(x => x.d === "Semua menuju pintu B sekarang"); return !!c && c.ow === 1; }));
  await B.evaluate(() => { DMTO = null; view = "chat"; render(); }); await sl(300);
  ok("2_labelDiGelembung", await B.evaluate(() => [...document.querySelectorAll("#chatlist .owtag")].length >= 1));
  await A.evaluate(() => document.querySelector('.owbar [data-act="owtog"]').click()); await sl(200);
  await A.evaluate(() => meshSend("msg", "Pesan biasa")); await sl(2500);
  ok("2_matiTanpaTanda", await B.evaluate(() => { const c = CH.find(x => x.d === "Pesan biasa"); return !!c && !c.ow; }));
  await C.evaluate(() => { DMTO = null; view = "chat"; render(); window.__t = ""; const ot = toast; toast = m => { window.__t = m; ot(m); }; document.querySelector('[data-act="csheet"]').click(); });
  await C.evaluate(() => document.querySelector('#csheet [data-act="owtog"]').click()); await sl(200);
  ok("2_anggotaBiasaDitolak", await C.evaluate(() => /ketua/.test(window.__t) && !owIsOn()));
  await C.evaluate(p => { DMTO = p; view = "chat"; render(); document.querySelector('[data-act="csheet"]').click(); }, pb); await sl(200);
  await C.evaluate(() => document.querySelector('#csheet [data-act="owtog"]').click()); await sl(200);
  ok("2_pribadiBoleh", await C.evaluate(() => owIsOn()));
  await C.evaluate(() => meshSend("msg", "Pesan pribadi satu arah")); await sl(2500);
  ok("2_pribadiTerkirim", await B.evaluate(() => DMS.some(x => x.d === "Pesan pribadi satu arah")));
  await C.evaluate(() => { document.querySelector('.owbar [data-act="owtog"]').click(); DMTO = null; });
  /* 3. Mode Sederhana */
  await B.evaluate(() => { DMTO = null; view = "lang"; setPg = "simp"; render(); const c = $("#simpon"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); view = "home"; render(); }); await sl(300);
  ok("3_empatTombolBesar", await B.evaluate(() => [...document.querySelectorAll(".sbig")].map(b => b.querySelector("b").textContent).join("|")) === "Darurat|Bicara|Arah & rambu|Keluarga");
  ok("3_tombolCukupBesar", await B.evaluate(() => [...document.querySelectorAll(".sbig")].every(b => b.getBoundingClientRect().height >= 120 && b.getBoundingClientRect().width >= 150)));
  ok("3_tandaPendamping", await B.evaluate(() => /Mode Pendamping aktif/.test(document.querySelector("#app").textContent)));
  await B.screenshot({path:__dirname + "/hasil-v56-sederhana.png"});
  await B.evaluate(() => document.querySelector('.sbig[data-act="simpfam"]').click()); await sl(300);
  ok("3_keluarga_tepercaya", await B.evaluate(p => !$("#ov").hidden && !!document.querySelector(`#ov [data-act="ctcall"][data-p="${p}"]`) && !!document.querySelector(`#ov [data-act="mdm"][data-p="${p}"]`), pa));
  await B.screenshot({path:__dirname + "/hasil-v56-keluarga.png"});
  await B.evaluate(() => closeShow());
  await B.evaluate(() => document.querySelector('.sbig[data-k="sos"]').click()); await sl(200);
  ok("3_daruratTerbuka", await B.evaluate(() => view === "sos"));
  await B.evaluate(() => { view = "home"; render(); document.querySelector('.sbig[data-k="dir"]').click(); }); await sl(200);
  ok("3_arah_adaRambu", await B.evaluate(() => view === "dir" && !!$("#dirsg")));
  await B.evaluate(() => { $("#dirsg").click(); }); await sl(200);
  ok("3_rambuTerbuka", await B.evaluate(() => view === "signs"));
  await B.evaluate(() => { view = "home"; render(); document.querySelector('.sbig[data-k="basic"]').click(); }); await sl(200);
  ok("3_bicaraTerbuka", await B.evaluate(() => view === "basic"));
  await B.evaluate(() => { view = "home"; render(); document.querySelector('[data-act="simpoff"]').click(); }); await sl(300);
    ok("3_kembaliLengkap", await B.evaluate(() => !RB.simple && !document.querySelector(".sbig") && !!document.querySelector('#app [data-act="panic"]')));
  /* 4. jawaban suara yang dikirim layanan saat aplikasi tertutup → tampil di obrolan HP anak */
  const gid = await B.evaluate(() => RB.grp.gid);
  await B.evaluate((g, p) => { window.__mine = JSON.stringify([{t:"voice", d:"data:audio/mp4;base64,AAAA", sec:3, ts:Date.now(), id:"j1abc", g}, {t:"voice", d:"data:audio/mp4;base64,BBBB", sec:2, ts:Date.now(), id:"j2abc", dm:p}]); return takeMine(); }, gid, pa);
  ok("4_jawabanGrupTampil", await B.evaluate(() => CH.some(c => c.id === "j1abc" && c.me === 1 && c.t === "voice")));
  ok("4_jawabanPribadiTampil", await B.evaluate(p => DMS.some(c => c.id === "j2abc" && c.dm === p && c.me === 1), pa));
  ok("4_tidakDobel", await B.evaluate((g) => { window.__mine = JSON.stringify([{t:"voice", d:"x", sec:1, ts:1, id:"j1abc", g}]); takeMine(); return CH.filter(c => c.id === "j1abc").length === 1; }, gid));
  /* 5. mati: kunci tidak dikirim ke layanan bila tidak dibutuhkan */
  await B.evaluate(() => { RB.carOn = false; view = "lang"; setPg = "pend"; render(); const c = $("#pdon"); c.checked = false; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(800);
  const cfg2 = JSON.parse(await B.evaluate(() => window.__sb) || "{}");
  ok("5_mati_tanpaKunci", cfg2.pend === null && cfg2.dk === null && cfg2.dkp === null);
  ok("5_browserBiasa_ada_peringatan", await C.evaluate(() => /aplikasi Android/.test(pendHTML()) && !!pendHTML().match(/id="pdon"[^>]*disabled/)));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
