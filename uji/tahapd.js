// Uji v47 (Tahap D): Cari Layanan, siaga bencana & tol, obrolan umum sekitar, favorit, mode berhadapan, jalan pintas widget, halaman Dukung.
// Server /dir/* memakai kode worker asli (src/worker.js) dengan SQLite bawaan Node (jalankan dengan --experimental-sqlite).
// Sebelumnya: Uji v46 (Tahap C): tema gelap & kontras, ukuran huruf, hemat, penyimpanan, ID @nama, cadangan bersandi, tautkan HP, kontak terdekat, golongan darah, posisi anggota, pengumuman terjadwal, kartu PDF, tautan web↔aplikasi, layar lebar.
// (kerangka dari uji v43) di Chrome sungguhan: banyak grup + struktur 5 tingkat, kontak & pesan pribadi, status 24 jam,
// Sekitar & minta bantuan dalam radius (internet & estafet Bluetooth/Wi-Fi tiruan), papan pantau, tanda "bagian dari rombongan".
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}, NAMA = {}, BK = {};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
let DIRO = null;
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = " + fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/layanan-awal.json"), "utf8") + ";");
    fs.writeFileSync("/tmp/_wk_uji.mjs", src); const W = await import("/tmp/_wk_uji.mjs"), { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(":memory:");
    global.__db = db; DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = db.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8774, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8774", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8774/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);


  /* audit kontras teks (ISO 9241-125 / WCAG 2.x: 4,5:1 teks biasa, 3:1 teks besar) */
  const audit = P => P.evaluate(() => {
    const rgb = s => { const m = String(s).match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
    const L = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    const bgOf = el => { let cur = el; while (cur && cur.nodeType === 1){ const cs = getComputedStyle(cur); if (cs.backgroundImage && cs.backgroundImage !== "none") return null; const c = rgb(cs.backgroundColor); if (c.length < 4 || c[3] > .85) return c; cur = cur.parentElement; } return rgb(getComputedStyle(document.documentElement).backgroundColor); };
    const bad = [];
    document.querySelectorAll("body *").forEach(el => {
      if (!Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim().replace(/[\u{1F000}-\u{1FFFF}☀-➿️]/gu, "").trim())) return;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || +cs.opacity < .5) return;
      if (el.closest("[hidden]") || el.closest("svg") || el.closest("option") || el.closest("select")) return;
      const fg = rgb(cs.color), bg = bgOf(el); if (!bg) return;
      const a = L(fg), b = L(bg), cr = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const fs = parseFloat(cs.fontSize), big = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
      if (cr < (big ? 3 : 4.5)) bad.push((el.className || el.tagName) + " «" + el.textContent.trim().slice(0, 24) + "» " + cr.toFixed(2));
    });
    return bad;
  });
  const A = await phone("A"), B = await phone("B", 35.6815, 139.7675);
  pages.find(x => x.name === "A").near = ["B"]; pages.find(x => x.name === "B").near = ["A"];
  await A.evaluate(() => { RB.me.name = "Ani"; saveRB(); setSp("JP", "ja"); lastPos = {latitude:35.6812, longitude:139.7671, accuracy:10, speed:null}; });
  await B.evaluate(() => { RB.me.name = "Bayu"; saveRB(); setSp("JP", "ja"); lastPos = {latitude:35.6815, longitude:139.7675, accuracy:10, speed:null}; });

  /* 1. Cari Layanan */
  await A.evaluate(() => { view = "home"; render(); });
  ok("1_ubinCariLayanan_diBeranda", await A.evaluate(() => !!document.querySelector('#app [data-k="svc"]') && !!document.querySelector('#app [data-k="safe"]')));
  await A.evaluate(() => { view = "svc"; render(); }); await sl(500);
  ok("1_halaman_kategori", await A.evaluate(() => document.querySelectorAll('[data-act="svcat"]').length === 13 && (!!document.querySelector("#svlist .svrow") || /Belum ada/.test($("#svlist").textContent))));
  await A.click('[data-act="svadd"]'); await sl(200);
  await A.type("#svn", "Hotel Sakura Tokyo"); await A.select("#svc", "hotel"); await A.type("#svm", "https://www.google.com/maps/place/x/@35.6820,139.7680,17z"); await A.type("#svk", "WA +81 90 1234");
  await A.click('[data-act="svsave"]'); await sl(900);
  ok("1_usahaDitambah_detailTerbuka", await A.evaluate(() => !!SVCUR && SVCUR.n === "Hotel Sakura Tokyo" && SVCUR.la === 35.682 && /Ditambahkan pengguna/.test($("#ov").textContent) && /di luar tanggung jawab/.test($("#ov").textContent)));
  const lid = await A.evaluate(() => SVCUR.id);
  await A.evaluate(() => closeShow()); await A.click('[data-act="svadd"]'); await sl(200);
  await A.type("#svn", "Sakura"); await A.click('[data-act="svsave"]'); await sl(800);
  ok("1_cegahDobel", await A.evaluate(() => /maksud Anda/.test($("#ov").textContent) && !!document.querySelector('#ov [data-act="svaddforce"]')));
  await A.evaluate(() => closeShow());
  await B.evaluate(() => { view = "svc"; render(); }); await sl(900);
  ok("1_terlihatPenggunaLain_denganJarak", await B.evaluate(() => /Hotel Sakura Tokyo/.test($("#svlist").textContent) && /m dari Anda/.test($("#svlist").textContent)));
  await B.evaluate(() => { SV.cat = "makan"; render(); }); await sl(700);
  ok("1_saringKategori", await B.evaluate(() => !/Hotel Sakura/.test($("#svlist").textContent)));
  await B.evaluate(id => svOpen(id), lid); await sl(700);
  await B.click('.svtab[data-t="rv"]'); await sl(150);   /* v61: detail usaha bertab — pengguna membuka tab Ulasan */
  await B.click('[data-act="svrevsave"]'); await sl(200);
  ok("1_ulasan_wajibBintang", await B.evaluate(() => !document.querySelector(".svrv")));
  await B.click('.svstar[data-v="4"]'); await B.type("#svrt", "Bersih dan ramah"); await B.click('[data-act="svrevsave"]'); await sl(900);
  ok("1_ulasanBaru_ditahan24jam", await B.evaluate(() => !document.querySelector(".svrv") && (SVCUR.mine || {}).st === 4));
  await sl(100); global.__db.prepare("UPDATE au SET ts = ts - 90000000").run();
  await A.evaluate(id => svOpen(id), lid); await sl(700);
  ok("1_ulasanTampil_setelah24jam", await A.evaluate(() => document.querySelectorAll(".svrv").length === 1 && /Bersih dan ramah/.test($("#ov").textContent) && /4\.0/.test($("#ov").textContent)));
  await A.click('.svtab[data-t="ab"]'); await sl(150);
  await A.click('[data-act="svclaim"]'); await sl(200); await A.click('[data-act="acyes"]'); await sl(900);
  ok("1_iniUsahaSaya", await A.evaluate(p => SVCUR.own === p && /Dikelola pemiliknya/.test($("#ov").textContent) && !!document.querySelector('[data-act="svedit"]'), await pid(A)));
  await A.click('.svtab[data-t="rv"]'); await sl(150);
  await A.click('[data-act="svreply"]'); await sl(200); await A.type("#svry", "Terima kasih!"); await A.click('[data-act="svreplysave"]'); await sl(900);
  ok("1_balasanPemilik", await A.evaluate(() => /Balasan pemilik/.test($("#ov").textContent) && /Terima kasih!/.test($("#ov").textContent)));
  await B.evaluate(id => svOpen(id), lid); await sl(700);
  ok("1_klaimKedua_tidakAdaTombol", await B.evaluate(() => !document.querySelector('[data-act="svclaim"]')));
  await A.screenshot({path:__dirname + "/hasil-v47-layanan.png"});
  await B.evaluate(() => closeShow());

  /* 2. Siaga bencana & tol */
  await A.evaluate(() => { closeShow(); view = "safe"; render(); }); await sl(600);
  ok("2_jepang_musim_langkah_resmi", await A.evaluate(() => { const t = $("#app").textContent; return /Gempa/.test(t) && /Safety tips/.test(t) && /050-3816-2787/.test(t) && document.querySelectorAll(".sfst").length >= 3; }));
  ok("2_gempaTerkini_aman", await A.evaluate(() => /Tidak ada gempa|Perlu internet/.test($("#sfq").textContent)));
  await A.click('[data-act="sftoll"]'); await sl(200);
  ok("2_tol_jepang_9910", await A.evaluate(() => /#9910/.test($("#app").textContent)));
  await A.evaluate(() => { SFTOLL = false; lastPos = Object.assign({}, lastPos, {speed:25}); setSp("ID", "id"); view = "safe"; render(); }); await sl(400);
  ok("2_tol_indonesia_133_otomatisSaatCepat", await A.evaluate(() => /133 · Jasa Marga/.test($("#app").textContent) && /kendaraan cepat/.test($("#app").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v47-siaga.png"});
  await A.evaluate(() => { lastPos = Object.assign({}, lastPos, {speed:null}); setSp("JP", "ja"); });

  /* 3. Obrolan umum sekitar */
  await A.evaluate(() => { RB.mesh = true; saveRB(); view = "hub"; HUBTAB = "nb"; render(); });
  await B.evaluate(() => { RB.mesh = true; saveRB(); view = "hub"; HUBTAB = "nb"; render(); });
  ok("3_bawaanMati", await A.evaluate(() => !RB.pubChat && !$("#pcin")));
  for (const P of [A, B]) await P.evaluate(() => { const d = document.querySelector(".nbpc"); if (d) d.open = true; });
  await A.click("#pcon"); await B.click("#pcon"); await sl(300);
  await A.type("#pcin", "Ada yang tahu tempat berteduh?"); await A.evaluate(() => document.querySelector('[data-pcform]').requestSubmit()); await sl(700);
  ok("3_pesanSampai_sekitar", await B.evaluate(() => PC.some(x => /berteduh/.test(x.tx)) && /berteduh/.test(($("#pclist") || {}).textContent || "")));
  await A.type("#pcin", "lagi"); await A.evaluate(() => document.querySelector('[data-pcform]').requestSubmit()); await sl(300);
  ok("3_batasKirim", await A.evaluate(() => PC.filter(x => x.p === RB.me.id).length === 1));
  await B.click('[data-act="pcblock"]'); await sl(200);
  ok("3_blokir", await B.evaluate(() => !/berteduh/.test(($("#pclist") || {}).textContent || "")));

  /* 4. Favorit */
  await A.evaluate(() => { view = "day"; render(); }); await sl(500);
  await A.evaluate(() => document.querySelector('[data-act="fav"]').click()); await sl(200);
  ok("4_simpanFavorit", await A.evaluate(() => FAV.length === 1 && document.querySelector('[data-act="fav"]').textContent === "★"));
  await A.evaluate(() => { const b = document.querySelectorAll('[data-act="fav"]'); b[1] && b[1].click(); view = "home"; render(); }); await sl(200);
  ok("4_stripBeranda", await A.evaluate(() => document.querySelectorAll(".fvstrip .fvc").length === 2));
  const first = await A.evaluate(() => favList()[0].f);
  await A.evaluate(() => { document.querySelector('[data-act="favman"]').click(); }); await sl(200);
  await A.evaluate(() => document.querySelectorAll('[data-act="favmv"][data-d="1"]')[0].click()); await sl(200);
  ok("4_ubahUrutan", await A.evaluate(f => favList()[1].f === f, first));
  await A.evaluate(() => closeShow());

  /* 5. Mode berhadapan */
  await A.evaluate(() => { view = "they"; render(); }); await sl(300);
  ok("5_tombolDiTopikDiaBertanya", await A.evaluate(() => !!document.querySelector('#app [data-act="ffopen"]')));
  await A.click('#app [data-act="ffopen"]'); await sl(200);
  ok("5_layarTerbelah", await A.evaluate(() => !!$("#ff") && getComputedStyle(document.querySelector(".fftop")).transform !== "none" && /どうぞ/.test($("#fftop").textContent)));
  await A.type("#ffin", "Di mana stasiun?"); await A.evaluate(() => document.querySelector('[data-ffform]').requestSubmit()); await sl(400);
  ok("5_kalimatSaya_tampilUntukDia", await A.evaluate(() => /Di mana stasiun/.test($("#fftop").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v47-berhadapan.png"});
  await A.click('[data-act="ffx"]');
  ok("5_tutup", await A.evaluate(() => !$("#ff")));

  /* 6. Jalan pintas widget */
  await A.evaluate(() => window.openView("cari")); await sl(500);
  ok("6_cari_fokus", await A.evaluate(() => view === "home" && document.activeElement && document.activeElement.id === "sq"));
  await A.evaluate(() => window.openView("alamat")); await sl(300);
  ok("6_alamat", await A.evaluate(() => !$("#ov").hidden || !!document.querySelector("#cv")));
  await A.evaluate(() => { closeShow && closeShow(); try { cvClose(); } catch(e){} });
  await A.evaluate(() => window.openView("panik")); await sl(500);
  ok("6_panik", await A.evaluate(() => !!$("#panic") && !$("#panic").hidden));
  await A.evaluate(() => { try { panicStop(); } catch(e){} });
  await A.evaluate(() => window.openView("day")); await sl(200);
  ok("6_menuBiasa_tetap", await A.evaluate(() => view === "day"));

  /* 7. Dukung */
  await A.evaluate(() => { view = "lang"; setPg = "dukung"; render(); }); await sl(600);
  ok("7_halamanDukung", await A.evaluate(() => /gratis penuh/.test($("#setpage").textContent) && /Segera dibuka/.test($("#dkbox").textContent)));
  ok("7_kameraLangsung_webAman", await A.evaluate(() => { lvOpen(); return !$("#lv"); }));

  /* 8. Kontras */
  const kon = {};
  for (const th of ["light", "dark"]){
    await A.evaluate(t => { LOOK.th = t; lookApply(); }, th); let n = 0, ex = [];
    for (const v of ["svc", "safe", "hub"]){ await A.evaluate(v => { closeShow(); view = v; HUBTAB = "nb"; render(); }, v); await sl(500); const b = await audit(A); n += b.length; ex = ex.concat(b.map(x => v + ": " + x)); }
    kon[th] = {n, ex};
  }
  console.log("KONTRAS", JSON.stringify(kon));
  ok("8_kontras", kon.light.n === 0 && kon.dark.n === 0);
  await A.evaluate(() => { LOOK.th = "light"; lookApply(); });

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
