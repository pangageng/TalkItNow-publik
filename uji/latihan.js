// Uji v63: latihan harian (pengulangan berjarak) · latih ucapan · zona aman di HP sendiri.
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
  await new Promise(r => srv.listen(8799, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8799", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8799/index.html", {waitUntil:"load"});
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
  /* ---- 1. latihan harian ---- */
  await A.bringToFront();
  await A.evaluate(() => { setSp("JP", "ja"); view = "home"; render(); }); await sl(500);
  ok("1_jalurBeranda", await A.evaluate(() => { const L = document.querySelectorAll("#app .prstrip"), s = L[0]; return L.length === 1 && !!s && /Belajar bahasa .*Jepang/.test(s.textContent) && /Lanjut unit 1 dari/.test(s.textContent) && !/perlu diulang/.test(s.textContent) && s.getBoundingClientRect().height >= 44; }));
  /* kalimat yang dipakai otomatis masuk */
  await A.evaluate(() => { const b = document.createElement("button"); b.dataset.act = "say"; b.dataset.k = "water"; b.dataset.i = "1"; document.body.appendChild(b); try { b.click(); } catch(e){} b.remove(); });
  ok("1_kalimatDipakai_masuk", await A.evaluate(() => Object.keys(prDeck().it).some(k => k.startsWith("water:"))));
  ok("1_berandaMenunjukUlangan", await A.evaluate(() => { render(); return /1 kalimat perlu diulang/.test(document.querySelector("#app .prstrip").textContent); }));
  /* beberapa kalimat lagi dipakai (seperti pemakaian nyata) supaya sesi berisi */
  await A.evaluate(() => { [["toilet", 0], ["dir", 0], ["food", 0], ["basic", 0], ["basic", 1], ["sick", 0]].forEach(([c, i]) => prAdd(c, i)); render(); });
  ok("1_tombolLatih_diKartu", await A.evaluate(() => /data-act="pradd"/.test(phraseCard(PH.toilet[1], "toilet", 1)) && !/data-act="pradd"/.test(phraseCard(PH.water[1], "water", 1))));
  /* nilai ucapan (unit) */
  const sc = await A.evaluate(() => [prScore("トイレはどこですか？", "といれはどこですか").r, prScore("Where is the toilet?", "where is the toilet").r, prScore("トイレはどこですか？", "トイレ").r, prScore("トイレはどこですか？", "トイレ").miss.filter(Boolean).length, prScore("Hello", "").r, prMark("abc", [false, true, true])]);
  ok("2_nilaiUcapan_kanaSama", sc[0] > .95);
  ok("2_nilaiUcapan_latinSama", sc[1] === 1);
  ok("2_nilaiUcapan_sebagian", sc[2] > .3 && sc[2] < .7 && sc[3] === 6);
  ok("2_nilaiUcapan_kosong", sc[4] === 0 && sc[5] === "a<mark>bc</mark>");
  /* sesi */
  await A.evaluate(() => document.querySelector("#app .prstrip").click()); await sl(300);
  ok("3_menuBelajar_ulanganPalingAtas", await A.evaluate(() => { const d = document.querySelector("#ov .bjdue"), u = document.querySelector("#ov .bjunit:not(.bjdue)"); return !!d && !!u && (d.compareDocumentPosition(u) & 4) && /Ulang 7 kalimat/.test(d.textContent); }));
  await A.evaluate(() => document.querySelector('#ov [data-act="propen"]').click()); await sl(300);
  const s1 = await A.evaluate(() => ({n:PRS.q.length, mean:!!$(".prmean") && $(".prmean").textContent.length > 0, hid:!$(".prnat"), btn:!!document.querySelector('[data-act="prlihat"]'), of:/1 \/ /.test($(".prtop").textContent)}));
  ok("3_sesi_terbuka", s1.n >= 5 && s1.n <= 10 && s1.mean && s1.hid && s1.btn && s1.of);
  await A.evaluate(() => document.querySelector('[data-act="prlihat"]').click()); await sl(200);
  ok("3_lihatJawaban", await A.evaluate(() => !!$(".prnat") && !!document.querySelector('[data-act="prplay"]') && !!document.querySelector('[data-act="pringat"]') && !!document.querySelector('[data-act="prlupa"]')));
  const id0 = await A.evaluate(() => PRS.q[0]);
  await A.evaluate(() => document.querySelector('[data-act="pringat"]').click()); await sl(200);
  ok("3_ingat_naikTingkat_besok", await A.evaluate(id => { const it = prDeck().it[id], t = new Date(); t.setHours(4, 0, 0, 0); return it.b === 1 && it.due === t.getTime() + 86400000 && PRS.i === 1; }, id0));
  /* lupa → diulang di akhir sesi */
  const n0 = await A.evaluate(() => PRS.q.length), id1 = await A.evaluate(() => PRS.q[1]);
  await A.evaluate(() => { document.querySelector('[data-act="prlihat"]').click(); }); await sl(100);
  await A.evaluate(() => document.querySelector('[data-act="prlupa"]').click()); await sl(200);
  ok("3_lupa_diulangAkhirSesi", await A.evaluate(([n, id]) => PRS.q.length === n + 1 && PRS.q[PRS.q.length - 1] === id && prDeck().it[id].b === 0 && PRS.f === 1, [n0, id1]));
  /* latih ucapan: hasil dengar diganti (pengenal suara asli diuji di HP) */
  await A.evaluate(() => { window.__heard = null; listen = async () => ({text:window.__heard}); window.webkitSpeechRecognition = window.webkitSpeechRecognition || function(){}; prDraw(); });
  ok("4_tombolUcapkan", await A.evaluate(() => !!document.querySelector('[data-act="prsay"]') && /tidak disimpan/.test($(".prw").textContent)));
  await A.evaluate(() => { window.__heard = prFind(PRS.q[PRS.i]).p.ja; document.querySelector('[data-act="prsay"]').click(); }); await sl(400);
  ok("4_ucapanJelas", await A.evaluate(() => !!$(".prsc.good") && !!$(".prnat") && /100%/.test($(".prsc").textContent)));
  await A.evaluate(() => { const t = prFind(PRS.q[PRS.i]).p.ja; window.__heard = [...t].slice(0, Math.ceil([...t].length * .6)).join(""); document.querySelector('[data-act="prsay"]').click(); }); await sl(400);
  ok("4_ucapanHampir_ditandai", await A.evaluate(() => !!$(".prsc.near") && !!$(".prsc mark") && !!$(".prnat mark")));
  await A.screenshot({path:__dirname + "/hasil-v63-ucapan.png"});
  await A.evaluate(() => { window.__heard = "zzzz qqqq"; document.querySelector('[data-act="prsay"]').click(); }); await sl(400);
  ok("4_ucapanSalah", await A.evaluate(() => !!$(".prsc.bad")));
  await A.evaluate(() => { listen = async () => ({err:"7"}); document.querySelector('[data-act="prsay"]').click(); }); await sl(300);
  ok("4_tidakTerdengar", await A.evaluate(() => /Belum terdengar/.test($(".prsc").textContent)));
  /* selesaikan sesi */
  for (let k = 0; k < 14; k++){ const more = await A.evaluate(() => { if (!PRS) return false; if (!$(".prnat")) document.querySelector('[data-act="prlihat"]').click(); document.querySelector('[data-act="pringat"]').click(); return !!PRS; }); await sl(80); if (!more) break; }
  ok("5_selesai_ringkasan", await A.evaluate(() => !PRS && /Selesai!/.test($("#ov").textContent) && /diulang besok/.test($("#ov").textContent) && /1 hari berturut-turut/.test($("#ov").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v63-selesai.png"});
  await A.evaluate(() => closeShow()); await sl(300);
  ok("5_kembaliKeMenuBelajar", await A.evaluate(() => !!document.querySelector('#ov [data-act="bjopen"]')));
  ok("5_beranda_selesaiHariIni", await A.evaluate(() => { const t = document.querySelector("#app .prstrip").textContent; return !/perlu diulang/.test(t) && /Lanjut unit 1/.test(t) && /1 hari berturut-turut/.test(t); }));
  ok("5_tersimpan", await A.evaluate(() => { const d = JSON.parse(localStorage.getItem("bt_rb") || localStorage.getItem("rb") || "null"); return Object.keys(RB.srs.ja.it).length >= 7 && Object.values(localStorage).some(v => /"srs":\{"ja"/.test(v)); }));
  /* esok hari: kartu yang jatuh tempo muncul lagi */
  await A.evaluate(() => { Object.values(prDeck().it).forEach(x => { x.due -= 2 * 86400000; }); render(); });
  ok("5_besok_munculLagi", await A.evaluate(() => /kalimat perlu diulang hari ini/.test(document.querySelector("#app .prstrip").textContent)));
  await A.evaluate(() => { lang = "en"; applyLang(); render(); }); await sl(200);
  ok("5_inggris", await A.evaluate(() => /to review today/.test(document.querySelector("#app .prstrip").textContent)));
  await A.evaluate(() => { lang = "id"; applyLang(); render(); });
  /* ---- 6. zona aman di HP anggota ---- */
  await A.evaluate(() => { RB.grp.gf = [{id:"z1", n:"Hotel Sakura", t:"c", w:"out", c:[35.6812, 139.7671], r:300}]; bumpG(); saveRB(); netStart(); }); await give(A, [B]); await sl(2500);
  await B.bringToFront();
  await B.evaluate(() => { DMTO = null; view = "chat"; render(); lcOpen(); }); await sl(400);
  ok("6_pilihan_zonaAman", await B.evaluate(() => { const c = $("#zson"); return !!c && !c.disabled && !c.checked && /Zona aman di HP ini/.test(c.closest("label").textContent); }));
  await B.evaluate(() => { window.__said = []; say = t => { window.__said.push(t); }; const c = $("#zson"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(800);
  ok("6_menyala_adaTanda", await B.evaluate(() => zsActive() && /Zona aman aktif: Hotel Sakura/.test(hrPillsHTML())));
  await B.evaluate(() => { RB.gfSt = {}; gfSelf({latitude:35.6812, longitude:139.7671}); window.__said = []; gfSelf({latitude:35.70, longitude:139.7671}); }); await sl(2500);
  ok("6_menjauh_diingatkanSuara", await B.evaluate(() => window.__said.some(t => /Kamu menjauh dari Hotel Sakura/.test(t))));
  ok("6_ketuaDiberiTahu", await A.evaluate(() => !!$("#gfban") && /keluar dari area "Hotel Sakura"/.test($("#gfban").textContent)));
  await B.evaluate(() => { window.__said = []; gfSelf({latitude:35.6812, longitude:139.7671}); });
  ok("6_kembali_suara", await B.evaluate(() => window.__said.some(t => /sudah kembali/.test(t))));
  /* tetap memeriksa walau tidak berbagi lokasi */
  await B.evaluate(() => { RB.live = null; RB.locOK = ""; saveRB(); RB.gfSt = {}; lastPos = null; window.__said = []; });
  await B.setGeolocation({latitude:35.70, longitude:139.7671, accuracy:10});
  await sl(21500);
  ok("6_periksaBerkala_tanpaBerbagi", await B.evaluate(() => Object.keys(RB.gfSt).length > 0 && (typeof lsActive !== "function" || !lsActive())));
  await B.evaluate(() => { const d = document.createElement("div"); d.innerHTML = hrPillsHTML(); document.body.appendChild(d); d.querySelector('[data-act="zsoff"]').click(); d.remove(); }); await sl(300);
  ok("6_matikan", await B.evaluate(() => !zsActive() && !/Zona aman aktif/.test(hrPillsHTML())));
  await B.evaluate(() => { lcSheet(); }); await sl(200);
  ok("6_ikonBaris_tidakMelebar", await B.evaluate(() => [...document.querySelectorAll("#lcsheet .lcrow .lcic")].every(i => i.getBoundingClientRect().width <= 46)));
  await B.screenshot({path:__dirname + "/hasil-v63-zona.png"});
  ok("7_support", await A.evaluate(() => { const r = supFind("latihan hafal ucapan"); return (Array.isArray(r) ? r[0] : r).id === "latih"; }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
