// Uji v56 (perbaikan laporan pemilik): ＋ Obrolan baru, kembali satu langkah, jenis grup, agenda tautan/berkas, Cari Layanan tidak hilang.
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
  await new Promise(r => srv.listen(8788, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8788", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8788/index.html", {waitUntil:"load"});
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
  /* 1. ＋ → Obrolan baru */
  await A.evaluate(() => { view = "hub"; HUBTAB = "chats"; render(); }); await sl(200);
  await A.evaluate(() => document.querySelector(".hfab").click()); await sl(300);
  ok("1_obrolanBaru_terbuka", await A.evaluate(() => !$("#ov").hidden && /Obrolan baru/.test($("#ov").textContent)));
  ok("1_pilihanTujuan", await A.evaluate(() => ["newgrp", "ctadd", "gjopen", "qrscan", "hubtab"].every(a => !!document.querySelector(`#ov [data-act="${a}"]`))));
  ok("1_daftarKontak", await A.evaluate(() => [...document.querySelectorAll("#ov .ncp b")].map(b => b.textContent).sort().join(",")) === "Budi,Citra");
  ok("1_semuaDalamLayar", await A.evaluate(() => [...document.querySelectorAll("#ov .ncrow")].every(b => { const r = b.getBoundingClientRect(); return r.height >= 44; })));
  await A.screenshot({path:__dirname + "/hasil-v56-obrolan-baru.png"});
  await A.evaluate(() => { const q = $("#ncq"); q.value = "cit"; q.dispatchEvent(new Event("input", {bubbles:true})); }); await sl(100);
  ok("1_cariNama", await A.evaluate(() => [...document.querySelectorAll("#ov .ncp")].filter(b => !b.hidden).map(b => b.textContent).join() === "CCitra"));
  await A.evaluate(() => [...document.querySelectorAll("#ov .ncp")].find(b => !b.hidden).click()); await sl(300);
  ok("1_ketukKontak_bukaPribadi", await A.evaluate(p => view === "chat" && DMTO === p && $("#ov").hidden, pc));
  /* 2. kembali dari pribadi → daftar Obrolan; dari grup → kembali ke grup */
  await A.evaluate(() => (document.querySelector('[data-act="dmback"]') || $("#backBtn")).click()); await sl(200);
  ok("2_pribadi_kembaliKeDaftar", await A.evaluate(() => view === "hub" && !DMTO));
  await A.evaluate(p => { view = "chat"; DMTO = null; render(); openDM(p); }, pb); await sl(200);
  await A.evaluate(() => tinBack()); await sl(200);
  ok("2_dariGrup_kembaliKeDaftarObrolan_v66", await A.evaluate(() => view === "hub" && HUBTAB === "chats" && !DMTO));
  await A.evaluate(() => { view = "hub"; render(); openDM(RB.m[0].pid); }); await sl(100);
  await A.evaluate(() => $("#backBtn").click()); await sl(200);
  ok("2_tombolAtas_samaPerilaku", await A.evaluate(() => view === "hub" && !DMTO));
  /* 3. tombol HP: satu langkah, beranda tekan 2× */
  await A.evaluate(() => { view = "home"; render(); view = "lang"; render(); setPg = "look"; render(); }); await sl(100);
  ok("3_halamanPengaturan_keDaftar", await A.evaluate(() => tinBack() === 1 && view === "lang" && setPg === ""));
  ok("3_pengaturan_keBeranda", await A.evaluate(() => tinBack() === 1 && view === "home"));
  ok("3_beranda_pertamaTidakKeluar", await A.evaluate(() => tinBack() === 1 && /sekali lagi/.test(document.querySelector(".toast") ? document.querySelector(".toast").textContent : document.body.textContent)));
  ok("3_beranda_keduaKeluar", await A.evaluate(() => tinBack() === 0));
  await A.evaluate(() => { ovPlain("<p>x</p>"); });
  ok("3_jendelaDitutupDulu", await A.evaluate(() => tinBack() === 1 && $("#ov").hidden && view === "home"));
  /* 4. Sekitar: ＋ tidak menutupi */
  await A.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); }); await sl(200);
  ok("4_sekitar_tanpaTombolPlus", await A.evaluate(() => !document.querySelector(".hfab")));
  /* 5. grup baru: jenis dulu */
  const before = await C.evaluate(() => RB.grp.gid);
  await C.evaluate(() => { view = "hub"; HUBTAB = "chats"; render(); document.querySelector(".hfab").click(); }); await sl(200);
  await C.evaluate(() => document.querySelector('#ov [data-act="newgrp"]').click()); await sl(300);
  ok("5_pilihJenisDulu", await C.evaluate(() => document.querySelectorAll("#ov .gkb").length === 7 && !$("#gname")));
  await C.screenshot({path:__dirname + "/hasil-v56-jenis-grup.png"});
  await C.evaluate(() => document.querySelector('#ov .gkb[data-k="fam"]').click()); await sl(300);
  ok("5_formKeluarga", await C.evaluate(() => /Keluarga/.test(document.querySelector("#ov h2").textContent) && !!$("#gname") && !document.querySelector('#ov [data-act="planadd"]') && /Nama grup/.test($("#ov").textContent)));
  await C.screenshot({path:__dirname + "/hasil-v56-grup-keluarga.png"});
  await C.evaluate(() => document.querySelector('#ov [data-act="plansave"]').click()); await sl(200);
  ok("5_namaWajib", await C.evaluate(() => !$("#ov").hidden && !!$("#gname")));
  await C.evaluate(() => { document.querySelector('#ov [data-act="gkchange"]').click(); }); await sl(200);
  await C.evaluate(() => document.querySelector('#ov .gkb[data-k="trip"]').click()); await sl(200);
  ok("5_gantiJenis_perjalanan", await C.evaluate(() => /Rombongan perjalanan/.test(document.querySelector("#ov h2").textContent) && !!document.querySelector('#ov [data-act="planadd"]')));
  await C.evaluate(() => { document.querySelector('#ov [data-act="gkchange"]').click(); }); await sl(100);
  await C.evaluate(() => document.querySelector('#ov .gkb[data-k="fam"]').click()); await sl(100);
  await C.evaluate(() => { $("#gname").value = "Keluarga Citra"; document.querySelector('#ov [data-act="plansave"]').click(); }); await sl(800);
  ok("5_grupTersimpan", await C.evaluate(b => RB.grp && RB.grp.gid !== b && RB.grp.name === "Keluarga Citra" && RB.grp.kind === "fam", before));
  ok("5_grupLamaTetapAda", await C.evaluate(b => !!RB.gs[b], before));
  /* 6. agenda: tautan & berkas, sampai ke anggota */
  await A.evaluate(() => { view = "group"; render(); }); await sl(200);
  ok("6_ketuaBisaTambah", await A.evaluate(() => !!document.querySelector('[data-act="aglink"]') && !!$("#agfile")));
  await A.evaluate(() => { document.querySelector('[data-act="aglink"]').click(); $("#agt").value = "Agenda hari 1"; $("#agu").value = "https://docs.google.com/spreadsheets/d/1AbC-xyz_9/edit#gid=0"; document.querySelector('[data-act="aglinksave"]').click(); }); await sl(300);
  ok("6_tautanSheets_unduhExcelPdf", await A.evaluate(() => { const r = document.querySelector(".agrow"); return !!r && /Agenda hari 1/.test(r.textContent) && [...r.querySelectorAll("a")].some(a => /export\?format=xlsx/.test(a.href)) && [...r.querySelectorAll("a")].some(a => /export\?format=pdf/.test(a.href)); }));
  ok("6_tautanOneDrive", await A.evaluate(() => /api\.onedrive\.com\/v1\.0\/shares\/u!/.test(agKind("https://1drv.ms/x/s!AbcDEF").dl[0][1])));
  ok("6_tautanSalah_ditolak", await A.evaluate(() => { document.querySelector('[data-act="aglink"]').click(); $("#agu").value = "docs.google.com/x"; document.querySelector('[data-act="aglinksave"]').click(); const bad = /https/.test($("#agmsg").textContent); closeShow(); return bad; }));
  await A.evaluate(async () => { await agFile(new File(["Hari 1: Kyoto\nHari 2: Osaka"], "agenda.csv", {type:"text/csv"})); }); await sl(4500);
  ok("6_berkasTersimpan", await A.evaluate(() => RB.grp.ag.length === 2 && !!RB.grp.ag[1].f.fid));
  await A.screenshot({path:__dirname + "/hasil-v56-agenda.png"});
  ok("6_sampaiKeAnggota", await B.evaluate(() => (RB.grp.ag || []).length === 2));
  ok("6_anggotaTanpaTombolHapus", await B.evaluate(() => { view = "group"; render(); return document.querySelectorAll(".agrow").length === 2 && !document.querySelector('[data-act="agdel"]') && !document.querySelector('[data-act="aglink"]'); }));
  ok("6_anggotaBukaBerkas", await B.evaluate(async () => { const x = RB.grp.ag[1]; const b = await agGet(x); return !!b && (await b.text()).startsWith("Hari 1: Kyoto"); }));
  ok("6_tersimpanDiHP", await B.evaluate(async () => !!(await IDB.get("ag:" + RB.grp.ag[1].id))));
  ok("6_jenisGrupIkutTersinkron", await B.evaluate(() => RB.grp.kind === "trip"));
  /* 7. Cari Layanan */
  await A.evaluate(() => { view = "svc"; render(); }); await sl(300);
  ok("7_tombolTambahanSaya", await A.evaluate(() => !!document.querySelector('[data-act="svmine"]') && !!document.querySelector('.svtop [data-act="svadd"]')));
  await A.evaluate(() => document.querySelector('[data-act="svadd"]').click()); await sl(200);
  ok("7_pilihNegara", await A.evaluate(() => !!$("#svcc") && $("#svcc").options.length > 5));
  await A.evaluate(() => { const n = $("#svn"); n.value = "Pandawa Royal Residence"; n.dispatchEvent(new Event("input", {bubbles:true})); const d = $("#svd"); d.value = "Perumahan bersubsidi"; d.dispatchEvent(new Event("input", {bubbles:true})); $("#svcc").value = "ID"; $("#svcc").dispatchEvent(new Event("change", {bubbles:true})); closeShow(); }); await sl(100);
  await A.evaluate(() => { location.reload(); }); await sl(1500);
  await A.evaluate(() => { view = "svc"; render(); document.querySelector('[data-act="svadd"]').click(); }); await sl(300);
  ok("7_isianPulihSetelahMuatUlang", await A.evaluate(() => $("#svn").value === "Pandawa Royal Residence" && $("#svd").value === "Perumahan bersubsidi" && $("#svcc").value === "ID" && /dipulihkan/.test($("#svmsg").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v56-layanan-pulih.png"});
  await A.evaluate(() => { const rf = window.fetch; window.fetch = async (u, o) => /lay\/tambah/.test(String(u)) ? {ok:true, status:200, json:async () => ({id:"abc123"})} : /lay\/saya/.test(String(u)) ? {ok:true, status:200, json:async () => ({r:[]})} : /lay\/cari/.test(String(u)) ? {ok:true, status:200, json:async () => ({r:[]})} : rf(u, o); });
  await A.evaluate(() => { $("#svc").value = "lain"; $("#svcx").value = "Real estate"; svSaveNew(true); }); await sl(800);
  ok("7_tersimpan_drafDihapus", await A.evaluate(() => !localStorage.getItem("bt_svdraft") && (RB.svMine || []).some(x => x.id === "abc123" && x.cc === "ID")));
  await A.evaluate(() => { closeShow(); svMine(); }); await sl(500);
  ok("7_tambahanSaya_tampil", await A.evaluate(() => /Pandawa Royal Residence/.test($("#ov").textContent)));
  /* 8. "Saya aman" di obrolan pribadi → hanya ke orang itu */
  await B.evaluate(() => { CH.length = 0; saveCH(); });
  await C.evaluate(p => { view = "home"; render(); if (RB.gs && Object.keys(RB.gs).length){ } openDM(p); }, pb).catch(() => {});
  await A.evaluate(p => { DMTO = null; view = "home"; render(); openDM(p); document.querySelector('[data-act="csheet"]').click(); }, pb); await sl(200);
  ok("8_pribadi_tanpaPeringatanGrup", await A.evaluate(() => !document.querySelector('#csheet [data-act="malert"]')));
  await A.evaluate(() => document.querySelector('#csheet [data-act="mst"][data-v="safe"]').click()); await sl(2500);
  ok("8_tetapDiPribadi", await A.evaluate(p => view === "chat" && DMTO === p, pb));
  ok("8_sampaiKeOrangItu", await B.evaluate(() => DMS.some(c => c.d === "✅ Saya aman")));
  ok("8_tidakKeGrup", await B.evaluate(() => !CH.some(c => c.t === "st" && c.d === "safe")));
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); document.querySelector('[data-act="csheet"]').click(); }); await sl(200);
  ok("8_diGrup_tetapAdaPeringatan", await A.evaluate(() => !!document.querySelector('#csheet [data-act="malert"]')));
  await A.evaluate(() => { sheetOpen = false; render(); });
  /* 9. Sekitar: tampilan sederhana; HP lain yang menyalakan "Tampilkan saya" ditemukan */
  await C.evaluate(() => { RB.nbVis = "no"; saveRB(); view = "hub"; HUBTAB = "nb"; render(); }); await sl(300);
  ok("9_sederhana_satuSakelar", await C.evaluate(() => !!$("#nbvisq") && !$("#nbvisq").checked && !document.querySelector('#app [data-act="nbvis"]') && !!document.querySelector('[data-act="nbopt"]')));
  await C.bringToFront();
  await C.evaluate(() => { const c = $("#nbvisq"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(10000);
  ok("9_menyala_semua", await C.evaluate(() => RB.nbVis === "all" && NBLAST > 0 && !NBERR));
  await B.bringToFront();
  await B.evaluate(() => { RB.nbVis = "no"; view = "hub"; HUBTAB = "nb"; render(); nbScan(true); }); await sl(10000);
  ok("9_ditemukan_dalamKm", await B.evaluate(p => !!NB[p] && /Citra/.test($("#nblist").textContent) && /Dalam|< 1 km/.test($("#nblist").textContent), pc));
  await B.evaluate(() => document.querySelector('[data-act="nbopt"]').click()); await sl(200);
  ok("9_pengaturanDiMenu", await B.evaluate(() => !$("#ov").hidden && document.querySelectorAll('#ov [data-act="nbr"]').length === 3));
  await B.evaluate(() => closeShow());
  await A.evaluate(() => { lastPos = null; view = "hub"; HUBTAB = "nb"; render(); });
  ok("9_tanpaLokasi_mintaIzin", await A.evaluate(() => !!document.querySelector('[data-act="nbpos"]') && !$("#nblist") && !!document.querySelector(".nbpc")));
  await A.screenshot({path:__dirname + "/hasil-v56-sekitar-izin.png"});
  await B.screenshot({path:__dirname + "/hasil-v56-sekitar.png"});
  /* 10. pesan pribadi sampai walau grup pengirim bukan grup aktif di HP penerima (Citra sedang di "Keluarga Citra") */
  await A.bringToFront();
  ok("10_penerimaGrupLainAktif", await C.evaluate(b => RB.grp.name === "Keluarga Citra" && !!RB.gs[b], before));
  await A.evaluate(p => { DMTO = p; view = "chat"; render(); meshSend("msg", "Balasan pribadi lewat kotak masuk"); }, pc); await sl(3000);
  ok("10_sampaiLewatKotakMasuk", await C.evaluate(() => DMS.some(c => c.d === "Balasan pribadi lewat kotak masuk")));
  /* cara lama (lewat grup) dari HP versi lama juga dibuka */
  await A.evaluate(async p => { const key = await dmKey(p); const inner = {t:"msg", d:"Pesan cara lama lewat grup", mid:"old1abc"}; const iv = crypto.getRandomValues(new Uint8Array(12)); const c = new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM", iv}, key, new TextEncoder().encode(JSON.stringify(inner)))); await meshSend("dm", {to:p, pk:RB.me.dk.pub, iv:b64u(iv), c:b64u(c)}, {_g:1}); }, pc); await sl(3000);
  ok("10_caraLamaLewatGrupTetapSampai", await C.evaluate(() => DMS.some(c => c.d === "Pesan cara lama lewat grup")));
  await A.evaluate(() => { DMTO = null; });
  /* 11. setelah "kirim video" lalu kembali, ＋ lampiran tetap bisa dibuka */
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); document.querySelector('[data-act="csheet"]').click(); });
  await A.evaluate(() => { document.querySelector('#csheet [data-act="vopen"]').click(); }); await sl(800);
  await A.evaluate(() => tinBack()); await sl(200);
  await A.evaluate(() => document.querySelector('[data-act="csheet"]').click()); await sl(200);
  ok("11_plusLampiranTetapBisa", await A.evaluate(() => !!$("#csheet") && !$("#csheet").hidden && !!document.querySelector('#csheet [data-act="vopen"]')));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
