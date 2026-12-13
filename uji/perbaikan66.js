// Uji v66: perbaikan masukan pengguna (tautan situs sendiri, latih ucapan, menu ⋮, panah arah, hasil pantau per orang) + kembali gaya WhatsApp, perangkat tertaut, bagikan aplikasi.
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
  await new Promise(r => srv.listen(8802, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8802", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8802/index.html", {waitUntil:"load"});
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
  /* ---- 1. kembali gaya WhatsApp ---- */
  await A.bringToFront();
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); }); await sl(200);
  await A.evaluate(p => openDM(p), pb); await sl(300);
  ok("1_dariGrup_bukaPribadi", await A.evaluate(p => view === "chat" && DMTO === p, pb));
  await A.evaluate(() => tinBack()); await sl(300);
  ok("1_kembali_keDaftarObrolan", await A.evaluate(() => view === "hub" && HUBTAB === "chats" && !DMTO));
  await A.evaluate(p => { view = "group"; render(); openProfile(p); }, pb); await sl(300);
  const msgBtn = await A.evaluate(() => { const b = [...document.querySelectorAll("#ov [data-act]")].find(x => /dmopen|ctmsg|mpm|pmopen|openDM|lcmsg|dm/.test(x.dataset.act)); return b ? b.dataset.act : null; });
  if (msgBtn) await A.evaluate(a => document.querySelector(`#ov [data-act="${a}"]`).click(), msgBtn); else await A.evaluate(p => { closeShow(); openDM(p); }, pb);
  await sl(300);
  await A.evaluate(() => tinBack()); await sl(300);
  ok("1_dariProfilAnggota_pribadi_kembaliKeObrolan", await A.evaluate(() => view === "hub" && HUBTAB === "chats" && !DMTO));
  await A.evaluate(() => { view = "chat"; render(); }); await sl(200);
  await A.evaluate(() => tinBack()); await sl(200);
  ok("1_dariObrolanGrup_keDaftar", await A.evaluate(() => view === "hub"));
  /* ---- 2. menu ⋮ ---- */
  await A.evaluate(() => { view = "home"; render(); }); await sl(300);
  await A.click('[data-act="appmenu"]'); await sl(200);
  ok("2_menuTerbuka", await A.evaluate(() => !!$("#dmenu") && document.querySelector('[data-act="appmenu"]').getAttribute("aria-expanded") === "true"));
  ok("2_menu_perangkatTertaut_bagikanAplikasi", await A.evaluate(() => !!document.querySelector('#dmenu [data-act="lnopen"]') && !!document.querySelector('#dmenu [data-act="shopen"]')));
  await A.click('[data-act="appmenu"]'); await sl(300);
  ok("2_ketukLagi_menuTertutup", await A.evaluate(() => !$("#dmenu")));
  await A.click('[data-act="appmenu"]'); await sl(200);
  await A.evaluate(() => document.querySelector("h1, .hero, main, #app").click()); await sl(200);
  ok("2_ketukDiLuar_tertutup", await A.evaluate(() => !$("#dmenu")));
  /* ---- 3. tautan situs sendiri & tanda versi situs ---- */
  ok("3_versiSitus_adaTanda", await A.evaluate(() => !!document.querySelector("#app .webnote") && /versi situs/.test(document.querySelector("#app .webnote").textContent)));
  const ctx = await br.createBrowserContext(), D = await ctx.newPage();
  await D.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
  D.on("pageerror", e => log.push("D ERROR: " + e.message));
  await D.evaluateOnNewDocument(() => { window.TINTools = {shareApk(){ window.__apk = 1; }}; window.TINApp = {update(){}}; window.WebSocket = class { constructor(){ this.readyState = 0; } send(){} close(){} }; });
  await D.goto("http://localhost:8802/index.html", {waitUntil:"load"}); await sl(800);
  const lk = await D.evaluate(SITE => {
    window.__j = []; window.openJoin = u => window.__j.push(u); window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); };
    const tryA = h => { const a = document.createElement("a"); a.href = h; a.textContent = "x"; document.body.appendChild(a); const ev = new MouseEvent("click", {bubbles:true, cancelable:true}); a.dispatchEvent(ev); a.remove(); return ev.defaultPrevented; };
    return {g:tryA(SITE + "/gabung#g=abc"), root:tryA(SITE + "/"), dl:tryA(SITE + "/unduh/TalkItNow.apk"), j:window.__j.slice(), t:window.__t.slice(), note:!!document.querySelector("#app .webnote")};
  }, "https://talkitnow.pangageng.workers.dev");
  ok("3_aplikasi_undanganDibukaDiDalam", lk.g && lk.j.length === 1 && /gabung#g=abc/.test(lk.j[0]));
  ok("3_aplikasi_tautanSitus_tidakKeChrome", lk.root && lk.t.some(t => /sudah di aplikasi/.test(t)));
  ok("3_aplikasi_unduhanTetapBiasa", !lk.dl);
  ok("3_aplikasi_tanpaTandaSitus", !lk.note);
  /* ---- 4. latih ucapan: keadaan & penyebab gagal ---- */
  await A.evaluate(() => { setSp("JP", "ja"); view = "home"; render(); [["toilet", 0], ["dir", 0], ["water", 0], ["basic", 0], ["food", 0]].forEach(([c, i]) => prAdd(c, i)); prOpen(); document.querySelector('[data-act="prlihat"]').click(); window.webkitSpeechRecognition = window.webkitSpeechRecognition || function(){}; prDraw(); });
  await A.evaluate(() => { window.__rel = null; listen = () => new Promise(r => { window.__rel = r; }); document.querySelector('[data-act="prsay"]').click(); }); await sl(200);
  ok("4_sedangMendengarkan_jelas", await A.evaluate(() => { const b = document.querySelector('[data-act="prsay"]'); return /Mendengarkan/.test(b.textContent) && b.classList.contains("prbusy"); }));
  await A.evaluate(() => window.__rel({err:"9"})); await sl(300);
  ok("4_izinMikrofon_penyebabDanLangkah", await A.evaluate(() => /Mikrofon belum diizinkan/.test($(".prsc").textContent) && /Izin → Mikrofon/.test($(".prsc").textContent)));
  await A.evaluate(() => { listen = async () => ({err:"none"}); document.querySelector('[data-act="prsay"]').click(); }); await sl(300);
  ok("4_pengenalBelumAda_tombolModul", await A.evaluate(() => /Pengenal suara.*belum tersedia/.test($(".prsc").textContent) && !!document.querySelector('.prsc [data-act="setgo"][data-k="pack"]')));
  await A.evaluate(() => { listen = async () => ({text:prFind(PRS.q[PRS.i]).p.ja}); document.querySelector('[data-act="prsay"]').click(); }); await sl(300);
  ok("4_berhasil_tetapJalan", await A.evaluate(() => !!$(".prsc.good")));
  await A.evaluate(() => closeShow());
  /* ---- 5. panah arah ---- */
  await A.evaluate(p => { const m = memOf(p); m.loc = {lat:35.6900, lon:139.7000, acc:10, t:Date.now() - 3 * 60000}; RB.pt = {lat:0, lon:0, name:"Budi", t:Date.now() - 3600000, pid:p}; saveRB(); lastPos = {latitude:35.6812, longitude:139.7671, accuracy:12}; openPoint(); }, pb); await sl(500);
  const pt = await A.evaluate(() => ({lat:RB.pt.lat, when:($(".ptwhen") || {}).textContent || "", arrow:!!$("#ptbox .arrow")}));
  ok("5_sasaranIkutPosisiTerbaru", Math.abs(pt.lat - 35.69) < 1e-6 && pt.arrow);
  ok("5_jamPosisiDitampilkan", /Posisi Budi pukul/.test(pt.when) && /mnt lalu/.test(pt.when));
  await A.evaluate(() => { lastPos = {latitude:35.69002, longitude:139.70001, accuracy:12}; drawPt(); }); await sl(100);
  ok("5_sudahDekat_tanpaPanahMenyesatkan", await A.evaluate(() => !!$(".ptnear") && !$("#ptbox .arrow")));
  await A.evaluate(() => closeShow());
  /* ---- 6. hasil pantau per orang ---- */
  await A.evaluate(([b, c]) => { MONR.length = 0; const n = Date.now();
    MONR.push({f:b, n:"Budi", ts:n - 5000, k:"loc", d:[35.69, 139.70, 10]}, {f:b, n:"Budi", ts:n - 4000, k:"img", face:"front", d:"data:image/png;base64,iVBORw0KGgo="}, {f:c, n:"Citra", ts:n - 3000, k:"loc", d:[35.68, 139.71, 9]}, {f:c, n:"Citra", ts:n - 2000, k:"loc", d:[1, 2, 3], via:"pm"}); saveMONR(); openMon(); }, [pb, pc]); await sl(300);
  const mn = await A.evaluate(() => ({g:document.querySelectorAll("#monres .mongrp").length, rows:document.querySelectorAll("#monres .monit").length, other:/kartu orang itu/.test($("#monres").textContent), chips:document.querySelectorAll('#monres [data-act="monf"]').length}));
  ok("6_dikelompokkanPerOrang", mn.g === 2 && mn.chips === 3);
  ok("6_hasilPerorangan_tidakMasukHalamanGrup", mn.rows === 3 && mn.other);
  await A.evaluate(p => document.querySelector(`#monres [data-act="monf"][data-p="${p}"]`).click(), pb); await sl(200);
  ok("6_saringSatuOrang", await A.evaluate(() => document.querySelectorAll("#monres .mongrp").length === 1 && document.querySelectorAll("#monres .monit").length === 2));
  await A.evaluate(() => closeShow());
  /* ---- 7. perangkat tertaut ---- */
  await A.evaluate(() => lnOpen()); await sl(200);
  ok("7_halamanPerangkatTertaut", await A.evaluate(() => document.querySelectorAll("#ov .lnpick .lnc").length === 2 && /Kalau macet/.test($("#ov").textContent)));
  await A.evaluate(() => document.querySelector('#ov .lnc[data-act="acdev"]').click()); await sl(800);
  ok("7_hpUtama_tampilQR", await A.evaluate(() => !!$("#qrcv") && RB.lnLast > Date.now() - 10000));
  await A.evaluate(() => { closeShow(); onbOpen(0); }); await sl(200);
  ok("7_panduanPertama_adaTautkan", await A.evaluate(() => !!document.querySelector('#ov .lnonb[data-act="lnopen"]')));
  ok("7_pengaturanAkun_adaPintu", await A.evaluate(() => /data-act="lnopen"/.test(setPageHTML("acct"))));
  await A.evaluate(() => closeShow());
  /* ---- 8. bagikan aplikasi ---- */
  await A.evaluate(() => shOpen()); await sl(300);
  const sh = await A.evaluate(() => { const c = $("#shqr"), x = c.getContext("2d").getImageData(0, 0, c.width, c.height).data; let dark = 0; for (let i = 0; i < x.length; i += 4) if (x[i] < 80) dark++;
    const wa = document.querySelector('#ov a[href^="https://wa.me/"]'); return {qr:c.width > 50 && dark > 200, wa:!!wa && decodeURIComponent(wa.href).includes("/pasang"), apk:!!document.querySelector('#ov [data-act="gsapk"]'), how:/Play Protect/.test($("#ov").textContent)}; });
  ok("8_QR_WhatsApp_panduan", sh.qr && sh.wa && sh.how);
  ok("8_situs_tanpaKirimBerkas", !sh.apk);
  await A.screenshot({path:__dirname + "/hasil-v66-bagikan.png"});
  await A.evaluate(() => document.querySelector('[data-act="shcopy"]').click()); await sl(100);
  ok("8_salinTautan", await A.evaluate(() => window.__t.some(t => /disalin/.test(t))));
  await D.evaluate(() => shOpen()); await sl(300);
  ok("8_aplikasi_kirimBerkasTanpaInternet", await D.evaluate(() => { const b = document.querySelector('#ov [data-act="gsapk"]'); if (!b) return false; b.click(); return window.__apk === 1; }));
  await A.evaluate(() => closeShow());
  /* halaman pemasangan untuk penerima */
  const E = await phone("E", 35.68, 139.76, "http://localhost:8802/index.html#unduh"); await sl(900);
  ok("9_halamanPasang", await E.evaluate(() => !$("#ov").hidden && /Pasang TalkItNow/.test($("#ov").textContent) && !!document.querySelector('#ov a[href$="/unduh/TalkItNow.apk"]') && /32-bit/.test($("#ov").textContent) && /Play Protect/.test($("#ov").textContent)));
  await E.screenshot({path:__dirname + "/hasil-v66-pasang.png"});
  ok("10_support", await A.evaluate(() => ["perangkat tertaut tablet", "bagikan aplikasi ajak teman"].map(q => { const r = supFind(q); return (Array.isArray(r) ? r[0] : r).id; }).join() === "tautan,bagiapp"));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
