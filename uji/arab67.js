// Uji v67: simulasi percakapan bahasa Arab + alur terpisah dari rombongan + kategori Haji & Umrah.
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
  await new Promise(r => srv.listen(8803, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8803", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8803/index.html", {waitUntil:"load"});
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
  await A.bringToFront();
  await A.evaluate(() => { setSp("SA", "ar"); view = "home"; render(); }); await sl(400);
  ok("1_bahasaArab_aktif", await A.evaluate(() => tl === "ar" && cvL() === "ar" && CVLANG_OK()));
  await A.evaluate(() => { RB.cvMute = true; cvOpen("toilet"); }); await sl(400);
  const c1 = await A.evaluate(() => { const l = document.querySelector("#cv .cvb.me .cvl"); return {t:l && l.textContent, lang:l && l.lang, dir:l && getComputedStyle(l).direction, ro:($("#cv .cvb.me .cvr") || {}).textContent || "", en:/dipakai bahasa Inggris/.test($("#cv .cvtitle").textContent), chk:!!$("#cv .archk"), ans:[...document.querySelectorAll("#cv .cva b")].map(b => b.textContent)}; });
  ok("2_kalimatArab_bukanInggris", c1.t === "أين دورة المياه؟" && c1.lang === "ar" && !c1.en);
  ok("2_kananKeKiri_danLatin", c1.dir === "rtl" && /Ayna dawrat/.test(c1.ro));
  ok("2_tandaPerluDicek", c1.chk);
  ok("2_jawabanArab", c1.ans.length >= 5 && c1.ans.every(t => /[؀-ۿ]/.test(t)));
  ok("3_suara_kataUtuh", await A.evaluate(() => heardMatch("امشِ على طول ثم يمين", ["straight", "right", "left", "no"]).join() === "straight,right"));
  ok("3_suara_terpanjangMenang", await A.evaluate(() => heardMatch("لا أعرف والله", ["no", "dk", "yes"])[0] === "dk"));
  ok("3_suara_tidakSalahTangkap", await A.evaluate(() => heardMatch("السلام عليكم", ["no", "yes"]).length === 0));
  ok("3_suara_tanpaHarakat", await A.evaluate(() => heardMatch("الصيدليّة هناك", ["pharm", "there"]).includes("pharm")));
  await A.evaluate(() => document.querySelector('#cv [data-act="cvans"][data-k="there"]').click()); await sl(300);
  ok("4_balasanSaya_Arab", await A.evaluate(() => [...document.querySelectorAll("#cv .cvn small[lang]")].some(s => /[؀-ۿ]/.test(s.textContent))));
  ok("4_konfirmasiArab", await A.evaluate(() => { CV.confirm = "near"; cvConfirm(); const m = CV.msgs[CV.msgs.length - 1]; return /^تقصد/.test(lx(m.o)); }));
  ok("4_angkaMenit_Arab", await A.evaluate(() => /دقيقة/.test(lx(numTxt("min", 5)))));
  ok("4_pilihBahasa_tampilArab", await A.evaluate(() => /Arab|العربية/.test(($('#cv [data-act="cvlang"]') || {}).textContent || "")));
  await A.screenshot({path:__dirname + "/hasil-v67-arab.png"});
  await A.evaluate(() => cvClose()); await sl(200);
  /* alur terpisah dari rombongan */
  await A.evaluate(() => cvOpen("sep")); await sl(300);
  ok("5_alurTerpisah_Arab", await A.evaluate(() => /انفصلت عن مجموعتي/.test($("#cv").textContent) && !!document.querySelector('#cv [data-act="cvans"][data-k="lostCtr"]')));
  await A.evaluate(() => cvClose());
  ok("5_cariAlur_jamaah", await A.evaluate(() => flowFor("terpisah rombongan").includes("sep")));
  /* kategori haji */
  ok("6_hajiTampilDiBeranda", await A.evaluate(() => { view = "home"; render(); return catVisible(CATS.find(c => c.k === "haji")) && PH.haji.length >= 40; }));
  await A.evaluate(() => { view = "haji"; render(); }); await sl(300);
  const hj = await A.evaluate(() => ({top:!!$("#app .hjtop"), ar:/المسعى/.test($("#app").textContent), chk:/belum dicek penutur asli/.test($("#app").textContent)}));
  ok("6_halamanHaji_kalimatArab", hj.top && hj.ar && hj.chk);
  await A.screenshot({path:__dirname + "/hasil-v67-haji.png"});
  await A.evaluate(() => { window.__t = []; const ot = toast; toast = m => { window.__t.push(m); return ot(m); }; document.querySelector('[data-act="hjlatih"]').click(); }); await sl(400);
  const pr = await A.evaluate(() => ({n:Object.keys(prDeck().it).filter(k => k.indexOf("haji:") === 0).length, open:!!$(".prw"), toast:window.__t.some(t => /kalimat haji/.test(t))}));
  ok("7_latihHaji_masukSRS", pr.n >= 40 && pr.open && pr.toast);
  await A.evaluate(() => document.querySelector('[data-act="prlihat"]').click()); await sl(200);
  ok("7_kartuLatihan_Arab", await A.evaluate(() => /[؀-ۿ]/.test(($(".prnat") || {}).textContent || "")));
  await A.evaluate(() => closeShow());
  ok("8_cari_tawaf", await A.evaluate(() => { const r = typeof searchAll === "function" ? searchAll("zamzam") : null; return r === null ? "nofn" : JSON.stringify(r).includes("hj_zamzam"); }));
  /* bahasa lain tidak terganggu */
  await A.evaluate(() => { setSp("JP", "ja"); view = "home"; render(); }); await sl(300);
  ok("9_jepang_tanpaHaji", await A.evaluate(() => !PH.haji && !catVisible(CATS.find(c => c.k === "haji"))));
  ok("9_jepang_tetapJepang", await A.evaluate(() => { cvOpen("toilet"); const t = $("#cv .cvb.me .cvl").textContent; cvClose(); return t === "トイレはどこですか？"; }));
  ok("9_jepang_alurTerpisah", await A.evaluate(() => { cvOpen("sep"); const t = $("#cv .cvb.me .cvl").textContent; cvClose(); return /はぐれました/.test(t); }));
  ok("9_jepang_suaraTetap", await A.evaluate(() => heardMatch("わかりません", ["dk", "no"])[0] === "dk"));
  await A.evaluate(() => { setSp("FR", "fr"); }); await sl(200);
  ok("9_prancis_tetapInggris", await A.evaluate(() => cvL() === "en" && !CVLANG_OK()));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
