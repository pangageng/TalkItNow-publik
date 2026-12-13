// Uji v43 di Chrome sungguhan: banyak grup + struktur 5 tingkat, kontak & pesan pribadi, status 24 jam,
// Sekitar & minta bantuan dalam radius (internet & estafet Bluetooth/Wi-Fi tiruan), papan pantau, tanda "bagian dari rombongan".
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
  await new Promise(r => srv.listen(8767, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8767", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8767/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const A = await phone("A"), B = await phone("B", 35.682);
  for (const [P, n] of [[A, "Andi Biro"], [B, "Budi"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Biro Wisata"; document.querySelector("[data-act=plansave]").click(); closeShow(); netStart(); });
  await sl(800);
  /* 1. letak tombol impor di Struktur rombongan */
  await A.evaluate(() => { view = "group"; render(); });
  ok("1_tombolImpor_diStruktur", await A.evaluate(() => !!document.querySelector("[data-act=imopen]") && !!document.querySelector("[data-act=mfopen]")));
  await A.evaluate(() => document.querySelector("[data-act=imopen]").click());
  ok("1_templateBisaDiunduh", await A.evaluate(() => !!document.querySelector('#ov a[href*="Template-Peserta"]')));
  if (!fs.existsSync("/tmp/uji-peserta.xlsx")) require("child_process").execFileSync("python3", [path.join(__dirname, "buat-peserta-xlsx.py"), "/tmp/uji-peserta.xlsx"]);
  const inp = await A.$("#imfile"); await inp.uploadFile("/tmp/uji-peserta.xlsx");
  await A.waitForFunction(() => /siap/.test(($("#imres") || {}).textContent || ""), {timeout:8000}).catch(() => {});
  ok("2_bacaXlsx_ringkasan", await A.evaluate(() => /3 siap · 1 perlu diperbaiki · 1 contoh/.test($("#imres").textContent)));
  ok("2_barisSalah_ditandai", await A.evaluate(() => /kode negara/.test($("#imres").textContent)));
  ok("2_kelompokAkanDibuat", await A.evaluate(() => /Bus 1 › Keluarga Budi/.test($("#imres").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v44-impor.png"});
  await A.evaluate(() => document.querySelector("[data-act=imgo]").click()); await sl(1500);
  const bus = await A.evaluate(() => (allGroups().find(g => g.name === "Bus 1") || {}).gid), kel = await A.evaluate(() => (allGroups().find(g => g.name === "Keluarga Budi") || {}).gid);
  ok("3_kelompokTerbentuk", !!bus && !!kel && await A.evaluate((b, k) => grpOf(k).par === b && grpOf(b).par === RB.grp.gid, bus, kel));
  ok("3_daftarPeserta3", await A.evaluate(() => rosOf(RB.grp.gid).length === 3));
  ok("3_halamanDaftar", await A.evaluate(() => (document.querySelectorAll("#ov [data-act=invshow]").length === 3)));
  await A.screenshot({path:__dirname + "/hasil-v44-daftar.png"});
  /* 4. undangan pribadi Budi */
  const tk = await A.evaluate(() => rosOf(RB.grp.gid).find(r => r.n === "Budi Santoso").tk);
  await A.evaluate(tk => invShow(tk), tk); await sl(500);
  ok("4_tombolWhatsApp", await A.evaluate(() => /wa\.me\/6281111111\?text=/.test((document.querySelector("#ov a[href*='wa.me']") || {}).href || "")));
  const link = await A.evaluate(tk => invLink(RB.grp, rosOf(RB.grp.gid).find(r => r.tk === tk)), tk);
  ok("4_tautanTidakMemuatPaspor", !/C1234567/.test(link) && link.length < 2500);
  await A.evaluate(() => { closeShow(); view = "hub"; render(); });
  await B.goto(link.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8767"), {waitUntil:"load"}); await sl(1200);
  await B.evaluate(async () => { await dmKeys(); auxTick(); });
  ok("5_layarUndanganPribadi", await B.evaluate(() => !!document.querySelector("#ov [data-act=invgo]") && /Keluarga Budi/.test($("#ov").textContent)));
  await B.screenshot({path:__dirname + "/hasil-v44-undangan.png"});
  await B.evaluate(() => document.querySelector("#ov [data-act=invgo]").click()); await sl(5000);
  ok("5_masukSemuaTingkat", await B.evaluate((b, k) => !!RB.grp && RB.grp.name === "Biro Wisata" && !!grpOf(b) && !!grpOf(k), bus, kel));
  ok("6_pengimpor_terimaKlaim", await A.evaluate(tk => !!rosOf(RB.grp.gid).find(r => r.tk === tk).pid, tk));
  ok("6_ketuaDiserahkan", await A.evaluate((k, pb) => grpOf(k).lid === pb, kel, await B.evaluate(() => RB.me.id)));
  ok("7_dataPanitia_menunggu_persetujuan", await B.evaluate(() => !!RB.profIn && RB.profIn.d.pass === "C1234567" && !ID.pass));
  await B.screenshot({path:__dirname + "/hasil-v44-datapanitia.png"});
  await B.evaluate(() => { prShow(); document.querySelector("#ov [data-act=prok]").click(); });
  ok("7_kartuIdentitasTerisi", await B.evaluate(() => ID.pass === "C1234567" && ID.blood === "O" && /Siti/.test(ID.em) && RB.me.stay === "Hilton / 1205"));
  await sl(3000);
  ok("8_BudiTahuDiaKetua", await B.evaluate(k => grpOf(k).lid === RB.me.id, kel));
  /* 9. tautan yang sama dipakai orang lain: ditolak */
  const C = await phone("C", 35.69);
  await C.evaluate(async () => { RB.me.name = "Penyusup"; saveRB(); await dmKeys(); auxTick(); });
  await C.goto(link.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8767"), {waitUntil:"load"}); await sl(1000);
  await C.evaluate(() => document.querySelector("#ov [data-act=invgo]").click()); await sl(4000);
  ok("9_tautanDipakaiUlang_dataTidakTerkirim", await C.evaluate(() => !RB.profIn));
  /* 10. tambah manual */
  await A.evaluate(() => { activate(RB.grp.gid); view = "group"; render(); document.querySelector("[data-act=mfopen]").click(); $("#mfn").value = "Tono"; $("#mfp").value = "+6285555555"; $("#mfg").value = "Bus 2"; document.querySelector("[data-act=mfsave]").click(); });
  await sl(800);
  ok("10_manual_jadiUndangan", await A.evaluate(() => rosOf(RB.grp.gid).some(r => r.n === "Tono") && !!allGroups().find(g => g.name === "Bus 2") && !!$("#qrcv")));
  await A.evaluate(() => { closeShow(); document.querySelector("[data-act=mfopen]").click(); $("#mfn").value = "Tanpa Plus"; $("#mfp").value = "0812"; document.querySelector("[data-act=mfsave]").click(); });
  ok("10_manual_validasi", await A.evaluate(() => !rosOf(RB.grp.gid).some(r => r.n === "Tanpa Plus")));
  /* 11. CSV */
  ok("11_csv", await A.evaluate(() => { const r = imParse(readCsv('No;Nama lengkap (sesuai paspor);Nomor HP (+kode negara);Kelompok (pisah dengan >);Peran\n1;"Ani; Bu";628129999;Bus 3;Ketua\n')).rows; return r.length === 1 && r[0].n === "Ani; Bu" && r[0].ph === "+628129999" && r[0].st === "ok"; }));
  ok("12_versi44", await A.evaluate(() => +APP_VER >= 44));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
