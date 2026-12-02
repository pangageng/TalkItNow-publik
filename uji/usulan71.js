// Uji v71: usulan pengguna 26–27 Nov 2026 — kalimat "Maaf, saya tidak tahu", paket bahasa Turki, laporan masalah terstruktur + foto layar,
// arti per kata untuk semua kalimat (+ sorotan ikut suara), tanpa mengganggu bahasa lain.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]); if (u === "/") u = "/index.html";
  fs.readFile(path.join(ROOT, u), (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": u.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAEklEQVR4nGP4z8CAFWEXHbQKADNTB/l2Fh8XAAAAAElFTkSuQmCC";
(async () => {
  await new Promise(r => srv.listen(8871, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]});
  const log = [], R = {}, ok = (k, v) => { R[k] = v; };
  const CLOUD = {}, GFP = [];
  async function page(hash, android){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:1, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push("ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404|Failed to load|ERR_/.test(m.text())) log.push("console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__cloudPut", b64 => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = b64; return id; });
    await p.exposeFunction("__cloudGet", id => CLOUD[id] || "");
    await p.exposeFunction("__gf", body => { GFP.push(body); });
    await p.evaluateOnNewDocument(android => {
      const rf = window.fetch.bind(window);
      const b64 = u8 => { let s = ""; u8.forEach(b => s += String.fromCharCode(b)); return btoa(s); };
      window.fetch = async (u, o) => {
        u = String(u);
        if (u.startsWith("data:")) return rf(u, o);
        if (u.includes("docs.google.com/forms")){ await window.__gf(String(o && o.body)); return {ok:true, status:0}; }
        if (/\/berkas(\?|$)/.test(u) && o && o.method === "POST"){ const id = await window.__cloudPut(b64(new Uint8Array(o.body))); return {ok:true, json:async () => ({id})}; }
        const m = /\/berkas\/([0-9a-f]{32})/.exec(u);
        if (m){ const d = await window.__cloudGet(m[1]); if (!d) return {ok:false, status:404}; const raw = Uint8Array.from(atob(d), c => c.charCodeAt(0)); return {ok:true, arrayBuffer:async () => raw.buffer}; }
        return {ok:true, json:async () => ({}), text:async () => ""};
      };
      window.WebSocket = class { constructor(){ this.readyState = 0; } send(){} close(){} };
      if (android){
        /* aplikasi Android tiruan: foto layar & penerjemah tanpa internet */
        window.TINTools = {shot:() => "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHR8eHR0fHRwcICQuJyAiLCMcHCg3KSwwMTQ0NBwfOT04MjwuMzQy/8AACwgAAQABAQERAP/EABQAAQAAAAAAAAAAAAAAAAAAAAn/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/9oACAEBAAA/AFT/2Q==" + "".padEnd(300, "A")};
        window.TINLens = {translateText:(id, t, s, g) => setTimeout(() => window.trOut(id, "«" + t + "»"), 20)};
      }
    }, !!android);
    await p.goto("http://localhost:8871/index.html" + (hash || ""), {waitUntil:"load"});
    await sl(700);
    return p;
  }

  /* ---------- 1. kalimat "Maaf, saya tidak tahu" + paket Turki ---------- */
  const P = await page("");
  const lang = await P.evaluate(() => {
    const out = {};
    for (const l of ["ja", "en", "tr", "hi", "ar", "id", "ko", "es"]){ tl = l; applyLang(); out[l] = {idk:LIB.idk && LIB.idk.ja, ask:!!LIB.askother, n:Object.values(PH).flat().length, cats:Object.keys(PH).length}; }
    tl = "ja"; applyLang(); return out;
  });
  ok("1_idk_semuaBahasaUji", ["ja","en","tr","hi","ar","id","ko","es"].every(l => lang[l].idk && lang[l].ask));
  ok("1_idk_jepangSopan", /分かりません/.test(lang.ja.idk));
  ok("1_idk_turki", lang.tr.idk === "Kusura bakmayın, bilmiyorum. Buralı değilim.");
  ok("1_cari_tidakTau", await P.evaluate(() => { const r = searchAll("tidak tau"); return !!(r && r.ph && r.ph.some(x => x.o && x.o.k === "idk")); }));
  ok("1_jawabanPenduduk_tidakTahu", await P.evaluate(() => { tl = "tr"; applyLang(); const r = ANS.dir.some(a => a.ja === "Bilmiyorum") && ANS.yn.some(a => a.ja === "Bilmiyorum"); tl = "ja"; applyLang(); return r; }));
  ok("2_turki_aktif", await P.evaluate(() => !!LANGS.tr && LANGS.tr.code === "tr-TR" && !LANGS_SOON.tr));
  ok("2_turki_lengkapSepertiJepang", lang.tr.n === lang.ja.n && lang.tr.cats === lang.ja.cats);
  ok("2_turki_adaBandara", await P.evaluate(() => { tl = "tr"; applyLang(); const r = !!(PH.ap1 && PH.ap8 && LIB.checkin && LIB.claim); tl = "ja"; applyLang(); return r; }));
  ok("2_turki_negara112", await P.evaluate(() => CTRY.TR.calls[0][0] === "112" && CTRY.TR.langs[0] === "tr" && CTRY.TR.kbri.n === "KBRI Ankara"));
  ok("2_turki_mataUang", await P.evaluate(() => { tl = "tr"; const s = curOfL().s; tl = "ja"; return s === "₺ "; }));
  ok("2_hindi_mataUangDiperbaiki", await P.evaluate(() => { tl = "hi"; const s = curOfL().s; tl = "ja"; return s === "₹ "; }));
  ok("2_turki_pilihNegaraBahasa", await P.evaluate(async () => { setSp("TR", "tr"); view = "home"; render(); await new Promise(r => setTimeout(r, 150)); return tl === "tr" && locC === "TR" && /Türkiye|Turki/.test(document.body.textContent); }));
  ok("2_turki_kenaliTulisan", await P.evaluate(() => detectLang("Çıkış yasak, giriş burada")[0][0] === "tr"));
  ok("2_turki_kartuKalimat", await P.evaluate(async () => { tl = "tr"; applyLang(); openShow(LIB.help); await new Promise(r => setTimeout(r, 50)); const b = document.querySelector("#ov .big"), t = b ? b.textContent : document.querySelector("#ov").innerHTML.slice(0, 300); closeShow(); return /Yardım edin/.test(t) || t; }));
  await P.evaluate(() => { tl = "ja"; applyLang(); try { localStorage.setItem("bt_tl", "ja"); } catch(e){} view = "home"; render(); });

  /* ---------- 3. laporan masalah terstruktur + foto layar (versi situs: pilih dari galeri) ---------- */
  await P.evaluate(() => { lastMenu = "Latihan harian"; openUsul("", "fix"); });
  await sl(150);
  const form = await P.evaluate(() => ({j:!!$("#ujudul"), l:$("#uletak") && $("#uletak").value, k:!!$("#ukeb"), f:!!$("#ufoto"), shotBtn:!!document.querySelector("[data-act=ufotoshot]")}));
  ok("3_form_judulLetakPenjelasanFoto", form.j && form.l === "Latihan harian" && form.k && form.f);
  ok("3_situs_tanpaFotoOtomatis", !form.shotBtn);
  await P.evaluate(() => { $("#ujudul").value = "Tombol dengar tidak bisa ditekan"; $("#ukeb").value = "Di latih ucapan, tombol tidak bereaksi."; });
  const fpath = path.join(require("os").tmpdir(), "tin-uji71.png"); fs.writeFileSync(fpath, Buffer.from(PNG, "base64"));
  const inp = await P.$("#ufoto"); await inp.uploadFile(fpath); await sl(700);
  const after = await P.evaluate(() => ({img:!!document.querySelector(".ufoto img"), j:$("#ujudul").value, k:$("#ukeb").value}));
  ok("3_fotoGaleri_tampil_isianTetap", after.img && after.j === "Tombol dengar tidak bisa ditekan" && /latih ucapan/.test(after.k));
  /* ganti jenis lalu kembali: isian tidak hilang */
  await P.evaluate(() => { document.querySelector('[data-act=ujenis][data-v=kal]').click(); });
  await sl(80);
  await P.evaluate(() => { document.querySelector('[data-act=ujenis][data-v=fix]').click(); });
  await sl(80);
  ok("3_gantiJenis_isianTetap", await P.evaluate(() => $("#ujudul").value === "Tombol dengar tidak bisa ditekan" && !!document.querySelector(".ufoto img")));
  await P.evaluate(() => document.querySelector("[data-act=usend]").click());
  await sl(2500);
  const uq = await P.evaluate(() => UQ.slice(-1)[0]);
  ok("3_terkirim", uq && uq.st === "ok" && uq.judul === "Tombol dengar tidak bisa ditekan" && uq.letak === "Latihan harian");
  const body = GFP.slice(-1)[0] || "", det = new URLSearchParams(body).get("entry.1178511958") || "", hal = new URLSearchParams(body).get("entry.327880960") || "";
  ok("3_isiSpreadsheet_terstruktur", /^Judul: Tombol dengar tidak bisa ditekan · Letak: Latihan harian · Di latih ucapan/.test(det) && /^Latihan harian/.test(hal));
  const link = (/\[foto layar: (\S+)\]/.exec(det) || [])[1] || "";
  ok("3_tautanFoto", /^https:\/\/talkitnow\.pangageng\.workers\.dev\/#lapor-foto=[0-9a-f]{32}\.[\w-]+\.[\w-]+$/.test(link));
  ok("3_jenisPerbaikan", new URLSearchParams(body).get("entry.590822317") === "Bug Report / Something isn't working");
  ok("3_server_hanyaTerkunci", (() => { const id = /=([0-9a-f]{32})\./.exec(link); if (!id) return false; const raw = Buffer.from(CLOUD[id[1]], "base64"); return raw.length > 16 && raw.slice(1, 4).toString() !== "PNG" && raw.slice(0, 2).toString("hex") !== "ffd8"; })());
  /* pengembang membuka tautan foto */
  const V = await page(link.slice(link.indexOf("#")));
  await sl(800);
  ok("3_pengembang_bukaFoto", await V.evaluate(() => { const i = document.querySelector("#ov #lfimg img"); return !!(i && i.naturalWidth > 0); }));
  const W = await page("#lapor-foto=" + "0".repeat(32) + ".AAAA.BBBB"); await sl(500);
  ok("3_tautanRusak_pesanJelas", await W.evaluate(() => /tidak bisa dibuka|can't be opened/.test(($("#lfst") || {}).textContent || "")));
  /* usulan kalimat biasa tetap seperti sebelumnya */
  await P.evaluate(() => { openUsul("Paket bahasa Turki"); });
  await sl(100);
  ok("3_usulanBiasa_tetap", await P.evaluate(() => !$("#ujudul") && $("#ukata").value === "Paket bahasa Turki"));

  /* ---------- 3b. aplikasi Android: foto layar diambil otomatis sebelum formulir dibuka ---------- */
  const A = await page("", true);
  await A.evaluate(() => { lastMenu = "Obrolan"; openUsul("", "fix"); });
  await sl(150);
  ok("3b_android_fotoOtomatis", await A.evaluate(() => !!document.querySelector(".ufoto img") && usulDraft.foto === usulDraft.shotAuto));
  await A.evaluate(() => document.querySelector("[data-act=ufotox]").click()); await sl(80);
  ok("3b_android_fotoBisaDihapus_lalu_dipakaiLagi", await A.evaluate(() => !document.querySelector(".ufoto img") && !!document.querySelector("[data-act=ufotoshot]")));

  /* ---------- 4. arti per kata + sorotan ---------- */
  await P.evaluate(() => { closeShow(); tl = "tr"; applyLang(); try { localStorage.setItem("bt_kw", "0"); } catch(e){} KW_ON = false; openShow(LIB.idk); });
  await sl(100);
  ok("4_tombolArtiPerKata", await P.evaluate(() => !!document.querySelector("#ov [data-act=kw71]")));
  await P.evaluate(() => document.querySelector("#ov [data-act=kw71]").click()); await sl(80);
  const kw = await P.evaluate(() => [...document.querySelectorAll("#ov .kwc")].map(c => [c.querySelector("b").textContent, c.querySelector("small").textContent]));
  ok("4_situs_kataTerpisah", kw.length === 5 && kw[0][0] === "Kusura" && kw[2][0] === "bilmiyorum");
  ok("4_situs_catatanJujur", await P.evaluate(() => /aplikasi Android/.test(document.querySelector("#ov .kw71").textContent)));
  ok("4_kamusData_satuKata", await P.evaluate(() => { KWX = null; return kwMean("Evet") === "Ya" || kwMean("evet") === M(LIB.hai); }));
  ok("4_pilihanDiingat", await P.evaluate(() => { closeShow(); openShow(LIB.help); return !!document.querySelector("#ov .kw71"); }));
  /* sorotan mengikuti posisi suara dari HP (onRangeStart) */
  const hl = await P.evaluate(async () => {
    closeShow(); openShow(LIB.idk); say(curPh.ja, $("#ov"), tl);
    const K = kCur; await new Promise(r => setTimeout(r, 300)); K.done = false; K.f = 0; K.dur = 1e9;   /* peramban uji tanpa suara: anggap masih berbicara */
    const txt = curPh.ja, at = w => txt.indexOf(w), on = () => [...document.querySelectorAll("#ov .kwc")].findIndex(c => c.classList.contains("on"));
    window.__ttsRange("x", at("bilmiyorum"), at("bilmiyorum") + 10); await new Promise(r => setTimeout(r, 150)); const a = on(); window.__dbg = {same:kCur === K, f:K.f, len:K.len, n:document.querySelectorAll("#ov .kwc").length, done:K.done};
    window.__ttsRange("x", at("değilim"), at("değilim") + 7); await new Promise(r => setTimeout(r, 150)); const b = on();
    return {a, b, dur:K.dur, d:window.__dbg};
  });
  ok("4_sorotan_ikutSuara", hl.a === 2 && hl.b === 4 && hl.dur === 1e9);
  /* Jepang: 20 kalimat dengan data lengkap tetap memakai tampilan lama */
  ok("4_jepang_dataLengkapTetap", await P.evaluate(() => { closeShow(); tl = "ja"; applyLang(); my = "id"; openShow(LIB.help); return !!document.querySelector("#ov .glw") && !document.querySelector("#ov [data-act=kw71]"); }));
  ok("4_jepang_kalimatLain_dapatArtiPerKata", await P.evaluate(() => { closeShow(); openShow(LIB.idk); return document.querySelectorAll("#ov .kwc").length >= 3; }));
  /* aplikasi Android: kata yang belum ada di data diterjemahkan penerjemah tanpa internet */
  await A.evaluate(() => { closeShow(); tl = "tr"; applyLang(); KW_ON = true; openShow(LIB.idk); });
  await sl(400);
  ok("4_android_artiDariPenerjemah", await A.evaluate(() => [...document.querySelectorAll("#ov .kwc small")].map(s => s.textContent).join("|") === "«Kusura»|«bakmayın»|Tidak tahu|«Buralı»|«değilim»"));

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? log.join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(bad.length || log.length ? 1 : 0);
})();
