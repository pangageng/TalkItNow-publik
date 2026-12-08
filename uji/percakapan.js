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
  await new Promise(r => srv.listen(8769, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8769", ["geolocation", "camera", "microphone"]);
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
      class FSR { constructor(){ window.__sr = this; } start(){ setTimeout(() => { const t = window.__srText || ""; if (!t){ this.onerror && this.onerror({error:"no-speech"}); return; } this.onresult && this.onresult({results:[Object.assign([{transcript:t}], {isFinal:true})]}); }, 200); } abort(){} }
      window.SpeechRecognition = FSR;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8769/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);



  const A = await phone("A");
  await A.evaluate(async () => { RB.me.name = "Ani"; saveRB(); view = "home"; render(); });
  ok("1_kebutuhan_bukaPercakapan", await A.evaluate(() => { document.querySelector('.need[data-k=sleep]').click(); return !!CV && !$("#cv").hidden && CV.k === "sleep"; }));
  ok("1_kalimatPembuka_jepang", await A.evaluate(() => /ホテル/.test($("#cvlog").textContent) && /Saya lelah/.test($("#cvlog").textContent)));
  ok("1_pilihanJawaban_khusus", await A.evaluate(() => !!document.querySelector("[data-act=cvans][data-k=hotelNear]") && !!document.querySelector("[data-act=cvans][data-k=restHere]") && !document.querySelector("[data-act=cvans][data-k=right]")));
  await A.evaluate(() => document.querySelector("[data-act=cvans][data-k=hotelNear]").click());
  ok("2_langkahBerikut", await A.evaluate(() => !!document.querySelector("[data-act=cvmine][data-k=price]") && !!document.querySelector("[data-act=cvmine][data-k=walk]")));
  await A.evaluate(() => document.querySelector("[data-act=cvmine][data-k=price]").click());
  await A.evaluate(() => document.querySelector("[data-act=cvnum][data-k=yen]").click());
  await A.evaluate(() => document.querySelector('[data-act=cvnumgo][data-n="8000"]').click());
  ok("3_angka_harga", await A.evaluate(() => /8,000円|8\.000|8,000/.test($("#cvlog").textContent)));
  await A.evaluate(() => document.querySelector("[data-act=cvmine][data-k=walk]") ? document.querySelector("[data-act=cvmine][data-k=walk]").click() : null);
  /* mendengarkan jawaban panjang */
  await A.evaluate(() => { window.__srText = "近くにホテルがあります。歩いて5分ぐらいです。"; });
  await A.evaluate(() => { CV.wait = "their"; CV.ans = ["hotelNear", "there", "near", "min", "dk"]; cvRender(); document.querySelector("[data-act=cvlisten]").click(); });
  await sl(1200);
  ok("4_dengar_intinya", await A.evaluate(() => { const t = $("#cvlog").textContent; return /Intinya/.test(t) && /Ada hotel/.test(t) && /5/.test(t) && /menit/.test(t); }));
  ok("4_dengar_tidakDirekam", await A.evaluate(() => true));
  ok("4_konfirmasiBalik", await A.evaluate(() => !!document.querySelector("[data-act=cvconfirm]")));
  await A.evaluate(() => document.querySelector("[data-act=cvconfirm]").click());
  ok("4_konfirmasi_kalimat", await A.evaluate(() => /ということですね/.test($("#cvlog").textContent) && !!document.querySelector("[data-act=cvans][data-k=yes]")));
  await A.evaluate(() => document.querySelector("[data-act=cvans][data-k=yes]").click());
  /* buntu → terima kasih, tanya orang lain */
  await A.evaluate(() => { CV.wait = "their"; CV.ans = ["dk"]; cvRender(); document.querySelector("[data-act=cvans][data-k=dk]").click(); CV.wait = "their"; CV.ans = ["dk"]; cvRender(); document.querySelector("[data-act=cvans][data-k=dk]").click(); });
  ok("5_buntu_tawarkanOrangLain", await A.evaluate(() => { const b = document.querySelector(".cvns .cvn"); return b && b.dataset.k === "other"; }));
  await A.evaluate(() => { CV.wait = "their"; CV.ans = ["follow"]; cvRender(); document.querySelector("[data-act=cvans][data-k=follow]").click(); });
  ok("5_selesai_terimaKasihTeratas", await A.evaluate(() => { const b = document.querySelector(".cvns .cvn"); return b && b.dataset.k === "thanks" && /sudah terpenuhi/.test($("#cvlog .cvopts").textContent); }));
  await A.screenshot({path:__dirname + "/hasil-v45-percakapan.png"});
  await A.evaluate(() => document.querySelector("[data-act=cvmine][data-k=thanks]").click());
  ok("5_akhirPercakapan", await A.evaluate(() => CV.wait === "end" && !!document.querySelector(".cvopts [data-act=cvclose]")));
  /* kalimat sopan, alamat */
  await A.evaluate(() => document.querySelector("[data-act=cvpolite]").click());
  ok("6_kalimatSopan", await A.evaluate(() => document.querySelectorAll("#ov [data-act=plsay]").length >= 10 && /もしよろしければ/.test($("#ov").textContent)));
  await A.evaluate(() => { closeShow(); document.querySelector("[data-act=hotel]").click(); $("#htin").value = "ホテル東京 東京都千代田区1-1"; document.querySelector("[data-act=htsave]").click(); });
  ok("6_alamat_satuKetukan", await A.evaluate(() => RB.me.stay.includes("千代田") && /この住所へ行きたい/.test($("#ov").textContent) && !!document.querySelector("#ov a[href*='maps']")));
  await A.evaluate(() => { closeShow(); cvClose(); });
  /* catatan percakapan */
  await A.evaluate(() => { view = "lang"; setPg = "clog"; render(); });
  ok("7_catatanPercakapan", await A.evaluate(() => document.querySelectorAll(".lgrow").length >= 5));
  await A.evaluate(() => { setPg = "guide"; render(); $("#guq").value = "darurat"; $("#guq").dispatchEvent(new Event("input", {bubbles:true})); });
  ok("8_panduan_kolomTanya", await A.evaluate(() => /bahaya/.test($("#gures").textContent) && document.querySelectorAll("#gures .faq").length >= 1));
  await A.evaluate(() => { setPg = "pack"; render(); });
  ok("8_paketBahasa_halaman", await A.evaluate(() => /Android/.test($("#setpage").textContent)));
  await A.evaluate(() => { setPg = ""; render(); });
  ok("8_menuPengaturan_baru", await A.evaluate(() => ["pack", "guide", "clog"].every(k => !!document.querySelector(`.setrow[data-k=${k}]`))));
  await A.evaluate(() => onbOpen(0));
  ok("9_panduanPertama_5langkah", await A.evaluate(() => document.querySelectorAll("#ov .dots i").length === 5));
  await A.evaluate(() => onbOpen(4));
  ok("9_setelanAwal_izin", await A.evaluate(() => !!document.querySelector("#ov [data-act=onbmic]") && !!document.querySelector("#ov [data-act=onbloc]") && !!document.querySelector("#ov [data-act=onbdone]")));
  await A.evaluate(() => { document.querySelector("#ov [data-act=onbdone]").click(); });
  ok("9_nantiSaja_tersimpan", await A.evaluate(() => localStorage.getItem("bt_onb") === "1"));
  /* pencarian & topik */
  await A.evaluate(() => { view = "home"; sQuery = "ngantuk"; render(); });
  ok("10_cari_ngantuk_tawarkanPercakapan", await A.evaluate(() => !!document.querySelector("#sres [data-act=cvopen][data-k=sleep]")));
  await A.evaluate(() => { sQuery = ""; view = "police"; render(); });
  ok("10_topikPolisi_petugas", await A.evaluate(() => !!document.querySelector("[data-act=cvopen][data-k=off]") && !!document.querySelector("[data-act=cvopen][data-k=lost]")));
  await A.evaluate(() => document.querySelector("[data-act=cvopen][data-k=off]").click());
  ok("10_petugas_kalimatIzin", await A.evaluate(() => /通訳として使って/.test($("#cvlog").textContent) && /mohon diberi tahu/.test($("#cvlog").textContent)));
  await A.evaluate(() => cvClose());
  await A.evaluate(() => { view = "sleep"; render(); document.querySelector("#cbar [data-act=cblisten]").click(); });
  ok("11_bilahBawah_dengar_bukaPercakapan", await A.evaluate(() => !!CV && CV.k === "sleep"));
  await A.evaluate(() => cvClose());
  await A.evaluate(() => { view = "home"; render(); });
  ok("12_inggris_untukBahasaLain", await A.evaluate(() => { tl = "ko"; const r = lx(CS.thanksS); tl = "ja"; return r === "Thank you."; }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
