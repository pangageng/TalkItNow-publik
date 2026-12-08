// Uji v62: pantau terpadu di layar Lokasi — radar & panah arah kembali, foto depan/belakang, suara sekitar, lokasi; grup (ketua/wakil) & perorangan (izin).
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
  await new Promise(r => srv.listen(8798, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8798", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8798/index.html", {waitUntil:"load"});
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
  /* suara sekitar: rekaman dipercepat di uji (perekam asli diuji di HP sungguhan) */
  for (const P of [A, B, C]) await P.evaluate(() => { window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; recClip = async () => "data:audio/webm;base64,GkXfo0AgQoaBAUL3gQFC8oEEQvOBCEKC"; });
  /* ---- 1. radar & panah arah kembali ---- */
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); lcOpen(); }); await sl(500);
  ok("1_tombolRadar_diLokasi", await A.evaluate(() => { const b = document.querySelector('#lcsheet [data-act="lcradar"]'); return !!b && /Radar & panah arah/.test(b.textContent) && /tanpa internet/.test(b.textContent); }));
  await A.evaluate(() => document.querySelector('[data-act="lcradar"]').click()); await sl(500);
  ok("1_radarTerbuka", await A.evaluate(() => !$("#lc") && !$("#ov").hidden && !!$("#radar") && document.querySelectorAll("#radarl .posrow").length >= 1));
  ok("1_radar_panahArah", await A.evaluate(() => document.querySelectorAll('#radarl [data-act="mgo"]').length >= 1));
  await A.evaluate(() => document.querySelector('#radarl [data-act="mgo"]').click()); await sl(500);
  ok("1_panahArah_terbuka", await A.evaluate(() => !!RB.pt && view !== "chat" || !!document.querySelector(".arrow,#arrow,.parrow,[class*=arr]")));
  await A.evaluate(() => { view = "chat"; render(); openRadar(); }); await sl(400);
  await A.evaluate(() => $("#rdmap").click()); await sl(500);
  ok("1_radar_kembaliKePeta", await A.evaluate(() => !!$("#lc") && $("#ov").hidden));
  await A.evaluate(() => lcClose());
  /* ---- 2. grup: kartu orang, aktifkan pantauan dari layar Lokasi ---- */
  ok("2_rombonganPerjalanan_pantauanBawaanAktif", await A.evaluate(() => RB.grp.mon === 1));
  await A.evaluate(() => { RB.grp.mon = 0; saveRB(); });
  await A.evaluate(p => { DMTO = null; lcOpen(p); }, pb); await sl(500);
  ok("2_kartu_adaPantau", await A.evaluate(() => { const b = $(".pmbox"); return !!b && b.querySelectorAll('[data-act="pmk"]').length === 0 && /belum aktif/.test(b.textContent) && !!b.querySelector('[data-act="monturnon"]'); }));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="monturnon"]').click()); await sl(400);
  ok("2_aktifkan_tetapDiLokasi", await A.evaluate(() => RB.grp.mon === 1 && !!$("#lc") && $("#ov").hidden && document.querySelectorAll('.pmbox [data-act="pmk"]').length === 4));
  await A.evaluate(() => { closeShow(); netStart(); }); await give(A, [B, C]); await sl(2500);
  ok("2_anggotaMenyetujui", await A.evaluate(p => { const m = memOf(p); return !!m && !!m.monok; }, pb) && await B.evaluate(() => monOK()));
  await A.evaluate(p => lcOpen(p), pb); await sl(400);
  ok("2_kartu_statusSetuju", await A.evaluate(() => /menyetujui pantauan/.test($(".pmbox").textContent) && !!document.querySelector('.pmbox [data-act="monopen"]')));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="live"]').click()); await sl(2500);
  ok("2_lokasiSekarang_hasil", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "loc") && /📍/.test($("#pmrl").textContent), pb));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="front"]').click()); await sl(4000);
  ok("2_fotoDepan_hasil", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "img" && r.face === "front") && !!$("#pmrl img"), pb));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="back"]').click()); await sl(4000);
  ok("2_fotoBelakang_hasil", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "img" && r.face === "back"), pb));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="aud"]').click()); await sl(2500);
  ok("2_suaraSekitar_hasil", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "aud") && !!$("#pmrl audio"), pb));
  ok("2_yangDipantau_diberiTahu", await B.evaluate(() => window.__t.some(t => /🛡️|pantau|diambil|dikirim/i.test(t))));
  await A.screenshot({path:__dirname + "/hasil-v62-pantau.png"});
  await A.evaluate(() => document.querySelector('.pmbox [data-act="monopen"]').click()); await sl(400);
  ok("2_aturBerkala_formulirLama_diAtas", await A.evaluate(() => !$("#ov").hidden && !!$("#monwho") && +getComputedStyle($("#ov")).zIndex > 10002));
  await A.evaluate(() => closeShow()); await sl(200);
  ok("2_tutup_lapisanKembali", await A.evaluate(() => $("#ov").style.zIndex === ""));
  await A.evaluate(() => lcClose());
  /* bukan ketua: tidak bisa memantau anggota */
  await B.evaluate(p => { DMTO = null; lcOpen(p); }, pa); await sl(400);
  ok("2_bukanKetua_tidakBisa", await B.evaluate(() => /ketua & wakil/.test($(".pmbox").textContent) && !document.querySelector('.pmbox [data-act="pmk"]')));
  await B.evaluate(() => lcClose());
  /* orang tanpa lokasi tetap bisa dipilih */
  await A.evaluate(p => { const m = memOf(p); if (m) m.loc = null; delete RB.lvP[p]; DMTO = null; lcOpen(); }, pc); await sl(400);
  ok("2_tanpaLokasi_daftarPantauOrang", await A.evaluate(p => !!document.querySelector(`#lcsheet [data-act="lcsel"][data-p="${p}"]`) && /Pantau orang/.test($("#lcsheet").textContent), pc));
  await A.evaluate(p => document.querySelector(`#lcsheet [data-act="lcsel"][data-p="${p}"]`).click(), pc); await sl(300);
  ok("2_tanpaLokasi_kartu", await A.evaluate(() => /Lokasi belum diketahui/.test($("#lcsheet").textContent) && document.querySelectorAll('.pmbox [data-act="pmk"]').length === 4 && !!document.querySelector('[data-act="lcmsg"]')));
  await A.evaluate(() => lcClose());
  /* ---- 3. perorangan (obrolan pribadi): yang dipantau memutuskan ---- */
  await A.evaluate(p => { openDM(p); lcOpen(p); }, pc); await sl(500);
  ok("3_perorangan_belumDiizinkan", await A.evaluate(() => /belum mengizinkan/.test($(".pmbox").textContent) && document.querySelectorAll('.pmbox [data-act="pmk"]').length === 4));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="front"]').click()); await sl(3000);
  ok("3_ditanyakanKeYangDipantau", await C.evaluate(p => !!(RB.pmReqIn || {})[p] && /foto kamera depan/.test(hrPillsHTML()), pa));
  ok("3_belumAdaHasil", await A.evaluate(p => !MONR.some(r => r.f === p), pc));
  await C.evaluate(p => { const d = document.createElement("div"); d.innerHTML = hrPillsHTML(); document.body.appendChild(d); d.querySelector(`[data-act="pmall"][data-p="${p}"]`).click(); d.remove(); }, pa); await sl(5000);
  ok("3_selaluIzinkan_tersimpan", await C.evaluate(p => !!RB.pmAllow[p] && !(RB.pmReqIn || {})[p], pa) && await A.evaluate(p => !!RB.pmOkBy[p], pc));
  ok("3_fotoTerkirim_berkasTersandi", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "img" && /^data:image\//.test(r.d)), pc));
  ok("3_kartu_statusDiizinkan", await A.evaluate(() => /mengizinkan Anda memantau/.test($(".pmbox").textContent)));
  await A.evaluate(() => document.querySelector('.pmbox [data-act="pmk"][data-k="live"]').click()); await sl(3500);
  ok("3_lokasi_otomatis_diPeta", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "loc") && !!RB.lvP[p] && lcPeople().some(x => x.pid === p) && !/Lokasi belum diketahui/.test($("#lcsheet").textContent) && /dari Anda/.test($("#lcsheet").textContent), pc));
  ok("3_yangDipantau_diberiTahu", await C.evaluate(() => window.__t.filter(t => /🛡️|foto|lokasi/i.test(t)).length >= 2));
  await A.screenshot({path:__dirname + "/hasil-v62-perorangan.png"});
  /* cabut lewat Pengaturan → Privasi, lalu tolak */
  ok("3_privasi_daftarIzin", await C.evaluate(() => /Izin pantau perorangan/.test(setPageHTML("priv")) && /data-act="pmrevoke"/.test(setPageHTML("priv"))));
  await C.evaluate(p => { const d = document.createElement("div"); d.innerHTML = setPageHTML("priv"); document.body.appendChild(d); d.querySelector(`[data-act="pmrevoke"][data-p="${p}"]`).click(); d.remove(); }, pa); await sl(3000);
  ok("3_izinDicabut", await C.evaluate(p => !RB.pmAllow[p], pa) && await A.evaluate(p => !RB.pmOkBy[p], pc));
  await A.evaluate(() => { lcSheet(); document.querySelector('.pmbox [data-act="pmk"][data-k="aud"]').click(); }); await sl(3000);
  await C.evaluate(p => { const d = document.createElement("div"); d.innerHTML = hrPillsHTML(); document.body.appendChild(d); d.querySelector(`[data-act="pmno"][data-p="${p}"]`).click(); d.remove(); }, pa); await sl(3000);
  ok("3_ditolak_peminraDiberiTahu", await A.evaluate(p => MONR.some(r => r.f === p && r.k === "deny") && window.__t.some(t => /menolak/.test(t)), pc) && !(await A.evaluate(p => MONR.some(r => r.f === p && r.k === "aud"), pc)));
  /* centang izin di kartu orang (sisi yang dipantau) */
  await C.evaluate(p => { openDM(p); lcOpen(p); }, pa); await sl(400);
  await C.evaluate(p => { const c = document.querySelector(`[data-pmgrant="${p}"]`); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }, pa); await sl(2500);
  ok("3_centangIzin_diKartu", await C.evaluate(p => !!RB.pmAllow[p], pa) && await A.evaluate(p => !!RB.pmOkBy[p], pc));
  await C.evaluate(() => lcClose());
  /* ---- 4. jalur lama tetap ada ---- */
  ok("4_jalurLama_masihAda", await A.evaluate(() => typeof openMon === "function" && typeof openRadar === "function" && typeof openPoint === "function" && typeof openBk === "function"));
  ok("4_support_pantau", await A.evaluate(() => supFind("foto kamera depan pantau").id === "pantau" || (supFind("foto kamera depan pantau")[0] || {}).id === "pantau"));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
