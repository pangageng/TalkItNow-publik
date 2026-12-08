// Uji v48: modul bahasa (unduh/hapus per bahasa, modul bawaan tetap), verifikasi nomor HP opsional (Twilio/Xendit tiruan).
// Sebelumnya: Uji v47 (Tahap D): Cari Layanan, siaga bencana & tol, obrolan umum sekitar, favorit, mode berhadapan, jalan pintas widget, halaman Dukung.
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
let DIRO = null; const ENV = {};
/* tiruan Twilio & Xendit untuk server */
const realFetch = global.fetch; const TW = {sent:[], code:"246813"};
global.fetch = async (u, o) => { u = String(u);
  if (u.includes("verify.twilio.com")){ const f = new URLSearchParams(o.body); if (u.endsWith("/Verifications")){ TW.sent.push({to:f.get("To"), ch:f.get("Channel")}); return new Response("{}", {status:201}); } return new Response(JSON.stringify({status: f.get("Code") === TW.code ? "approved" : "pending"}), {status:200}); }
  if (u.includes("api.xendit.co")){ const b = JSON.parse(o.body); TW.inv = b; return new Response(JSON.stringify({invoice_url:"https://checkout.xendit.co/uji/" + b.external_id}), {status:200}); }
  return realFetch(u, o); };
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = " + fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/layanan-awal.json"), "utf8") + ";");
    fs.writeFileSync("/tmp/_wk_uji.mjs", src); const W = await import("/tmp/_wk_uji.mjs"), { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(":memory:");
    global.__db = db; DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = db.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, ENV); }
  await new Promise(r => srv.listen(8776, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8776", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8776/index.html", {waitUntil:"load"});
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
  /* 1. Web tanpa penerjemah: modul bawaan tetap, keterangan jujur */
  const W = await phone("W");
  await W.evaluate(() => { setSp("JP", "ja"); view = "lang"; setPg = "pack"; render(); }); await sl(300);
  ok("1_web_keterangan", await W.evaluate(() => /versi situs/.test($("#setpage").textContent)));
  ok("1_web_modulBawaan_selaluAda", await W.evaluate(() => { const c = document.querySelectorAll(".mbcard[open]"); return c.length >= 1 && /Modul bawaan · \d{2,} kalimat/.test(c[c.length - 1].textContent) && /Selalu ada/.test(c[0].textContent) && !c[0].querySelector('[data-act="pkdel"]'); }));
  ok("1_semuaBahasa_terdaftar", await W.evaluate(() => document.querySelectorAll(".mbcard").length === Object.keys(LANGS).length));
  await W.type("#mbq", "kore"); await sl(150);
  ok("1_cariBahasa", await W.evaluate(() => document.querySelectorAll("#mbrest .mbcard").length === 1 && /Korea/.test($("#mbrest").textContent)));
  ok("1_kalimatBawaan_jalan_tanpaInternet", await W.evaluate(() => { view = "day"; render(); return document.querySelectorAll("#app .pc, #app .phrase, #app [data-act=show]").length > 3; }));

  /* 2. Aplikasi Android (penerjemah tiruan): unduh, hapus, bersihkan, mode unduh otomatis */
  const A = await phone("A");
  await A.evaluate(() => {
    window.__tl = {calls:[], dl:[], rm:[], auto:"", have:["en", "ja", "ko", "fr"]};
    window.TINLens = { models: id => setTimeout(() => window.lensModels(id, __tl.have.join(",")), 10), download: l => { __tl.dl.push(l); __tl.have.push(l); setTimeout(() => window.lensDl(l, "ok"), 10); },
      remove: l => { __tl.rm.push(l); __tl.have = __tl.have.filter(x => x !== l); setTimeout(() => window.lensDl(l, "del"), 10); }, setAuto: m => { __tl.auto = m; },
      translateText: (id, t) => { __tl.calls.push(t); setTimeout(() => window.trOut(id, "[tr]" + t), 10); }, read(){}, prepare(){} };
    PKM = null; setSp("JP", "ja"); view = "lang"; setPg = "pack"; render();
  }); await sl(400);
  await A.evaluate(() => render()); await sl(200);
  ok("2_terpasang_terhitung", await A.evaluate(() => /terpasang: 3 bahasa \(± 90 MB\)/.test($("#setpage").textContent)));
  ok("2_dipakai_diAtas", await A.evaluate(() => /Jepang/.test(document.querySelector(".mbcard[open]").parentNode.textContent.split("Sudah diunduh")[0])));
  ok("2_sudahDiunduh_terpisah", await A.evaluate(() => /Sudah diunduh/.test($("#setpage").textContent) && Array.from(document.querySelectorAll(".mbcard")).some(c => /Korea/.test(c.textContent) && c.querySelector('[data-act="pkdel"]'))));
  await A.evaluate(() => { document.querySelector("#mbq").value = "spanyol"; document.querySelector("#mbq").dispatchEvent(new Event("input", {bubbles:true})); }); await sl(100);
  await A.evaluate(() => { const c = document.querySelector("#mbrest .mbcard"); c.open = true; c.querySelector('[data-act="pkdl"]').click(); }); await sl(400);
  ok("2_unduhPerBahasa", await A.evaluate(() => __tl.dl.includes("es")));
  await A.evaluate(() => { MBQ = ""; render(); }); await sl(200);
  await A.click('[data-act="mbclean"]'); await sl(150);
  ok("2_bersihkan_konfirmasiDulu", await A.evaluate(() => /Hapus 3 modul/.test(document.querySelector('[data-act="mbclean"]').textContent) && !__tl.rm.length));
  await A.click('[data-act="mbclean"]'); await sl(1500);
  ok("2_bersihkan_kecualiDipakai", await A.evaluate(() => __tl.rm.sort().join() === "es,fr,ko" && __tl.have.includes("ja") && __tl.have.includes("en")));
  ok("2_modulBawaan_tetapSetelahHapus", await A.evaluate(() => { render(); return /Modul bawaan · \d{2,} kalimat/.test($("#setpage").textContent); }));
  await A.evaluate(() => { document.querySelector(".mbcard").closest("#setpage").querySelector("details.steps").open = true; });
  await A.click('input[name="mbauto"][value="wifi"]'); await sl(150);
  ok("2_modeWifi_keAndroid", await A.evaluate(() => __tl.auto === "wifi" && RB.trAuto === "wifi"));
  await A.evaluate(() => { document.querySelector("#setpage details.steps").open = true; });
  await A.click('input[name="mbauto"][value="ask"]'); await sl(150);
  const ask = await A.evaluate(() => { __tl.calls = []; const r1 = trText("halo", "id", "ko"), n1 = __tl.calls.length; const r2 = trText("halo lagi", "id", "ja"); return {r1, n1, n2:__tl.calls.length}; });
  ok("2_modeUnduhSendiri_tidakDiamDiam", ask.r1 === "" && ask.n1 === 0 && ask.n2 === 0 && await A.evaluate(() => /belum diunduh/.test((($("#tnote") || $("#toast")) || {}).textContent || "")));
  await A.evaluate(() => { RB.trAuto = "all"; saveRB(); __tl.have.push("id"); PKM.push("id"); __tl.calls = []; trText("selamat", "id", "ja"); });
  ok("2_modeSelalu_menerjemahkan", await A.evaluate(() => __tl.calls.length === 1));
  await A.screenshot({path:__dirname + "/hasil-v48-modul.png"});

  /* 3. Verifikasi nomor HP: tersembunyi bila belum dipasang pemilik */
  await A.evaluate(() => { OT.info = null; view = "lang"; setPg = "acct"; render(); }); await sl(600);
  ok("3_mati_tersembunyi", await A.evaluate(() => !/Verifikasi nomor HP/.test($("#setpage").textContent)));
  Object.assign(ENV, {TWILIO_SID:"AC", TWILIO_TOKEN:"t", TWILIO_VERIFY:"VA", OTP_FREE:"1", OTP_PRICE:"5000", XENDIT_KEY:"xk", XENDIT_CB:"cb"});
  /* ketua mendaftarkan undangan untuk nomor peserta */
  const B = await phone("B");
  await A.evaluate(async () => { const h = await otHash("+6281299990000"); await otCall("undangan", {items:[{h, u:"https://talkitnow.pangageng.workers.dev/gabung#u=UJI"}]}); });
  await B.evaluate(() => { OT.info = null; view = "lang"; setPg = "acct"; render(); }); await sl(700);
  ok("3_hidup_tampil_gratis", await B.evaluate(() => /Verifikasi nomor HP/.test($("#setpage").textContent) && /tersisa 1/.test($("#setpage").textContent)));
  await B.evaluate(() => { $("#otph").value = "0812 9999 0000"; }); await B.click('[data-act="otsend"]'); await sl(700);
  ok("3_kodeTerkirim_WhatsApp_E164", TW.sent.length === 1 && TW.sent[0].to === "+6281299990000" && TW.sent[0].ch === "whatsapp");
  await B.type("#otcode", "111111"); await B.click('[data-act="otcheck"]'); await sl(700);
  ok("3_kodeSalah_ditolak", await B.evaluate(() => !RB.me.phV && /salah/.test($("#setpage").textContent)));
  await B.evaluate(() => { $("#otcode").value = ""; }); await B.type("#otcode", "246813"); await B.click('[data-act="otcheck"]'); await sl(900);
  ok("3_terverifikasi", await B.evaluate(() => RB.me.phV === "+6281299990000"));
  ok("3_undanganDitemukan", await B.evaluate(() => !!document.querySelector('[data-act="otjoin"][data-u*="gabung#u=UJI"]')));
  /* kuota gratis habis → bayar */
  const C = await phone("C");
  await C.evaluate(() => { OT.info = null; view = "lang"; setPg = "acct"; render(); }); await sl(700);
  ok("3_kuotaHabis_tombolBayar", await C.evaluate(() => /Rp5\.000/.test($("#setpage").textContent) && !!document.querySelector('[data-act="otpay"]') && !document.querySelector('[data-act="otsend"]')));
  const sendBlocked = await C.evaluate(async () => (await otCall("kirim", {ph:"+6281200001111", ch:"sms"})).st);
  ok("3_tanpaBayar_serverMenolak", sendBlocked === 402);
  await C.evaluate(() => { window.__opened = []; const oc = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function(){ if (this.target === "_blank"){ window.__opened.push(this.href); return; } return oc.call(this); }; }); await C.click('[data-act="otpay"]'); await sl(700);
  ok("3_tagihanDibuat", !!TW.inv && TW.inv.amount === 5000 && TW.inv.currency === "IDR" && await C.evaluate(() => /checkout\.xendit\.co/.test(window.__opened[0] || "")));
  const cpid = await pid(C);
  await DIRO.fetch(new Request("https://dir/otp/lunas", {method:"POST", body:JSON.stringify({k:"salah", ext:TW.inv.external_id, status:"PAID"})}));
  await C.evaluate(async () => { for (let i = 0; i < 40; i++){ const b = document.querySelector('[data-act="otpaid"]'); if (b){ b.click(); return "ok " + i; } await new Promise(r => setTimeout(r, 100)); } return "tidak ada: " + JSON.stringify(OT) + " " + $("#setpage").textContent.slice(-400); }); await sl(700);
  ok("3_tokenPalsu_tidakMenambahKredit", await C.evaluate(() => /belum diterima/.test($("#setpage").textContent)));
  await DIRO.fetch(new Request("https://dir/otp/lunas", {method:"POST", body:JSON.stringify({k:"cb", ext:TW.inv.external_id, status:"PAID"})}));
  await C.evaluate(() => { OT.msg = ""; render(); }); await C.evaluate(async () => { for (let i = 0; i < 40; i++){ const b = document.querySelector('[data-act="otpaid"]'); if (b){ b.click(); return "ok " + i; } await new Promise(r => setTimeout(r, 100)); } return "tidak ada: " + JSON.stringify(OT) + " " + $("#setpage").textContent.slice(-400); }); await sl(700);
  ok("3_setelahBayar_bisaKirim", await C.evaluate(() => !!document.querySelector('[data-act="otsend"]') && /Pembayaran diterima/.test($("#setpage").textContent)));
  await C.screenshot({path:__dirname + "/hasil-v48-verifikasi.png"});

  /* 4. Kontras */
  const kon = {};
  for (const th of ["light", "dark"]){ await A.evaluate(t => { LOOK.th = t; lookApply(); view = "lang"; setPg = "pack"; render(); }, th); await sl(300); kon[th] = await audit(A); }
  console.log("KONTRAS", JSON.stringify(kon));
  ok("4_kontras", !kon.light.length && !kon.dark.length);

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
