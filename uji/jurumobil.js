// Uji v68: juru bahasa mobil (layar, perintah ke layanan latar tiruan, catatan giliran), mode berhadapan membacakan terjemahan, pemberitahuan versi lama.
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
  await new Promise(r => srv.listen(8805, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8805", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8805/index.html", {waitUntil:"load"});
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
  /* layanan latar Android tiruan: menyimpan perintah, menjalankan giliran palsu */
  const D = await (async () => { const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push("D ERROR: " + e.message));
    await p.evaluateOnNewDocument(() => { window.__jc = []; let st = "off", L = [];
      window.TINTools = {juru(j){ const o = JSON.parse(j); window.__jc.push(o); if (o.cmd === "on"){ st = o.first === 1 ? "them" : "me"; L = [{w:"listen", t:"them", ts:Date.now()}]; } else if (o.cmd === "pause") st = "pause"; else if (o.cmd === "resume") st = "them"; else if (o.cmd === "swap") st = st === "them" ? "me" : "them"; else if (o.cmd === "them" || o.cmd === "me") st = o.cmd; else if (o.cmd === "off"){ st = "off"; L.push({w:"stop", ts:Date.now()}); } return true; },
        juruLog(){ return JSON.stringify(L); }, juruState(){ return st; }, __turn(w, t, tr){ L.push({w, t, tr, ts:Date.now()}); }, standby(){}, keepAlive(){}, shareApk(){}};
      window.WebSocket = class { constructor(){ this.readyState = 0; } send(){} close(){} }; });
    await p.goto("http://localhost:8805/index.html", {waitUntil:"load"}); await sl(800); return p; })();
  await D.bringToFront();
  await D.evaluate(() => { setSp("JP", "ja"); view = "home"; render(); document.querySelector('[data-act="appmenu"]').click(); }); await sl(200);
  ok("1_menu_juruBahasaMobil", await D.evaluate(() => !!document.querySelector('#dmenu [data-act="jmopen"]')));
  await D.evaluate(() => document.querySelector('#dmenu [data-act="jmopen"]').click()); await sl(300);
  ok("2_layarPengaturan", await D.evaluate(() => !!$("#jmw") && $("#jmthem").value === "ja" && !!document.querySelector('[data-act="jmstart"]') && /Sumber tidak dikenal/.test($("#jmw").textContent)));
  await D.screenshot({path:__dirname + "/hasil-v68-juru1.png"});
  await D.evaluate(() => { document.querySelector('[data-act="jmfirst"][data-v="0"]').click(); }); await sl(100);
  await D.evaluate(() => document.querySelector('[data-act="jmstart"]').click()); await sl(1200);
  const c = await D.evaluate(() => window.__jc[0]);
  ok("3_perintahMulai_kelayanan", c && c.cmd === "on" && c.them === "ja-JP" && c.me === "id-ID" && c.first === 0 && /Penumpang/.test(c.lbl.them) && !!c.lbl.paused);
  ok("3_statusMendengarkan", await D.evaluate(() => /Mendengarkan Anda/.test($(".jmst").textContent)));
  await D.evaluate(() => { TINTools.__turn("them", "駅はどこですか？", "Di mana stasiun?"); TINTools.__turn("me", "Lurus lalu belok kanan", "まっすぐ行って右です"); }); await sl(1200);
  const lg = await D.evaluate(() => [...document.querySelectorAll(".jmit")].map(x => x.textContent));
  ok("4_catatanGiliran_terbaruDiAtas", lg.length === 2 && /まっすぐ/.test(lg[0]) && /Di mana stasiun/.test(lg[1]));
  await D.screenshot({path:__dirname + "/hasil-v68-juru2.png"});
  await D.evaluate(() => document.querySelector('[data-act="jmpause"]').click()); await sl(900);
  ok("5_jeda", await D.evaluate(() => window.__jc.some(o => o.cmd === "pause") && /Dijeda/.test($(".jmst").textContent)));
  await D.evaluate(() => document.querySelector('[data-act="jmwho"][data-v="them"]').click()); await sl(900);
  ok("5b_pilihPenumpangBicara", await D.evaluate(() => window.__jc.some(o => o.cmd === "them") && /Mendengarkan penumpang/.test($(".jmst").textContent)));
  await D.evaluate(() => { TINTools.__turn("err", "them", "13"); }); await sl(1000);
  ok("5c_pengenalTakAda_penjelasan", await D.evaluate(() => /belum tersedia/.test(($(".jmerr") || {}).textContent || "") && /Inggris|Jepang/.test($(".jmerr").textContent)));
  await D.evaluate(() => tinBack()); await sl(200);
  ok("6_kembali_tutupLayar_tetapJalan", await D.evaluate(() => !$("#jmw") && !window.__jc.some(o => o.cmd === "off")));
  await D.evaluate(() => jmOpen()); await sl(300);
  await D.evaluate(() => document.querySelector('[data-act="jmstop"]').click()); await sl(900);
  ok("7_selesai", await D.evaluate(() => window.__jc.some(o => o.cmd === "off") && !!document.querySelector('[data-act="jmstart"]')));
  await D.evaluate(() => jmClose());
  /* versi situs: butuh aplikasi */
  await A.bringToFront();
  await A.evaluate(() => jmOpen()); await sl(200);
  ok("8_situs_arahkanPasangAplikasi", await A.evaluate(() => !document.querySelector('[data-act="jmstart"]') && /aplikasi Android/.test($("#jmw").textContent)));
  await A.evaluate(() => jmClose());
  /* mode berhadapan: ucapan lawan bicara diterjemahkan lalu dibacakan */
  await D.bringToFront();
  await D.evaluate(() => { window.__said = []; const o = say; say = (t, b, l) => { window.__said.push([t, l]); }; trP = async () => "Di mana stasiun?"; ffOpen(); }); await sl(200);
  ok("9_berhadapan_adaPintuMobil", await D.evaluate(() => !!document.querySelector('#ff [data-act="jmopen"]')));
  await D.evaluate(() => ffTheirs("駅はどこですか")); await sl(300);
  ok("9_berhadapan_terjemahanDibacakan", await D.evaluate(() => window.__said.some(x => x[0] === "Di mana stasiun?" && x[1] === trSrc())));
  await D.evaluate(() => ffClose());
  /* topik Arah: pintu juru bahasa */
  ok("10_topikArah_adaPintu", await D.evaluate(() => { view = "dir"; render(); return !!document.querySelector('#app .jmentry'); }));
  ok("11_support", await D.evaluate(() => { const r = supFind("terjemah dengan penumpang di mobil"); return (Array.isArray(r) ? r[0] : r).id === "jurumobil"; }));
  /* pemberitahuan versi lama di obrolan grup */
  await A.bringToFront();
  await A.evaluate(p => { memOf(p).av = -1; DMTO = null; view = "chat"; render(); }, pb); await sl(300);
  ok("12_bannerVersiLama", await A.evaluate(() => /Budi/.test(($(".avban") || {}).textContent || "")));
  await A.screenshot({path:__dirname + "/hasil-v68-banner.png"});
  await A.evaluate(() => { window.__sent = []; const o = meshSend; meshSend = (t, d) => { window.__sent.push([t, d]); }; document.querySelector('.avban [data-act="avsend"]').click(); });
  ok("12_kirimTautanPembaruan", await A.evaluate(() => window.__sent.some(x => x[0] === "msg" && /\/pasang/.test(x[1]))));
  await A.evaluate(() => document.querySelector('.avban [data-act="avhide"]').click());
  ok("12_bisaDitutup", await A.evaluate(() => !$(".avban")));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 500)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
