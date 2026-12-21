// Uji v72: kartu 📶 di Pengaturan → Sambungan & baterai, uji layanan dorong, status Internet terisi,
// juru bahasa mobil: bahasa saya bisa dipilih + tukar + diingat.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const srv = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split("?")[0])); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8872, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox"]});
  const ctx = await br.createBrowserContext(), p = await ctx.newPage(), log = [], R = {}, ok = (k, v) => { R[k] = v; };
  await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
  p.on("pageerror", e => log.push("ERROR: " + e.message));
  p.on("dialog", d => d.accept());
  await p.evaluateOnNewDocument(() => {
    window.__cmd = []; window.__uji = {ok:1, step:"send", code:200}; window.__got = 0; window.__lbl = null;
    window.TINTools = {
      juru(j){ const o = JSON.parse(j); window.__cmd.push(o); if (o.cmd === "on") window.__on = 1; if (o.cmd === "off") window.__on = 0; return true; }, juruState: () => window.__on ? "them" : "off",   /* v113: keadaan layanan mengikuti perintah (aplikasi kini menampilkan juru bahasa yang sedang berjalan) */ juruLog: () => "[]",
      fcmInit(){ return true; }, fcmReady: () => true, fcmTok: () => "tok-uji-1234567890abcdef", fcmGot: () => window.__got, fcmLbl(t, d){ window.__lbl = [t, d]; },
      siagaRunning: () => true, batteryOk: () => true, standby(){}, keepAlive(){}, autostart(){}, takePending: () => ""
    };
    const rf = window.fetch.bind(window);
    window.fetch = async (u, o) => { u = String(u);
      if (u.endsWith("/fcm/uji")){ window.__ujiBody = o && o.body; const r = window.__uji; if (r.ok) setTimeout(() => { window.__got = Date.now(); }, 900); return {ok:true, json: async () => r}; }
      if (u.endsWith("/fcm/cfg")) return {ok:true, json: async () => ({})};
      if (u.startsWith("data:") || u.startsWith("http://localhost")) return rf(u, o);
      return {ok:true, json: async () => ({v:0})}; };
    class FakeWS { constructor(){ this.readyState = 0; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 30); } send(){} close(){ this.readyState = 3; } }
    window.WebSocket = FakeWS;
  });
  await p.goto("http://localhost:8872/index.html", {waitUntil:"load"}); await sl(600);
  await p.evaluate(() => { RB.ct = {x1:{n:"Budi"}}; RB.bgAutoDone = 1; RB.me.name = "Andi"; saveRB(); });

  /* 1. Pengaturan → Sambungan & baterai */
  await p.evaluate(() => { view = "lang"; setPg = "net"; render(); }); await sl(2400);
  ok("1_kartuDiPengaturan", await p.evaluate(() => !!document.querySelector("#setpage .bgcard.bgset")));
  ok("1_kartuTanpaTutup", await p.evaluate(() => !document.querySelector('#setpage [data-act="bgcardx"]')));
  ok("1_tombolUjiAda", await p.evaluate(() => !!document.querySelector('#setpage [data-act="fcmuji"]')));
  ok("1_tidakAdaTombolGanda", await p.evaluate(() => document.querySelectorAll('#setpage [data-act="bgauto"]').length === 0 && document.querySelectorAll('#setpage [data-act="bgbat"]').length <= 1 && !!document.querySelector("#bgon")));
  ok("2_statusInternetTerisi", await p.evaluate(() => { const a = $("#jnet"); return !!a && a.textContent.trim().length > 0; }));
  /* 3. uji layanan dorong berhasil */
  await p.click('#setpage [data-act="fcmuji"]'); await sl(2200);
  const o1 = await p.evaluate(() => ({t:$("#fuout").textContent, c:$("#fuout").className, b:window.__ujiBody, l:window.__lbl}));
  ok("3_ujiBerhasil", /^✅/.test(o1.t) && /ok/.test(o1.c));
  ok("3_kirimTokenSaja", JSON.parse(o1.b).t === "tok-uji-1234567890abcdef" && Object.keys(JSON.parse(o1.b)).length === 1);
  ok("3_labelPemberitahuanBahasaPengguna", !!o1.l && /Uji layanan dorong/.test(o1.l[0]));
  /* 4. gagal: kunci server ditolak */
  await p.evaluate(() => { window.__uji = {ok:0, step:"auth"}; }); await p.click('#setpage [data-act="fcmuji"]'); await sl(600);
  ok("4_pesanGagalJelas", await p.evaluate(() => /^⚠️/.test($("#fuout").textContent) && $("#fuout").textContent.includes(T("fuAuth"))));
  await p.evaluate(() => { window.__uji = {ok:0, step:"send", code:404}; }); await p.click('#setpage [data-act="fcmuji"]'); await sl(600);
  ok("4_tokenKedaluwarsa", await p.evaluate(() => $("#fuout").textContent.includes(T("fuTok"))));
  /* 5. tanpa kontak/grup: keterangan, bukan kartu */
  ok("5_tanpaKontak", await p.evaluate(() => { const c = RB.ct; RB.ct = {}; const h = setPageHTML("net"); RB.ct = c; return h.includes(T("bgNoWant")) && !h.includes("bgset"); }));

  /* 6. juru bahasa: bahasa saya bisa dipilih */
  await p.evaluate(() => { view = "home"; setPg = ""; render(); jmOpen(); }); await sl(300);
  const j1 = await p.evaluate(() => ({me:[...document.querySelectorAll("#jmme option")].map(o => o.value), them:[...document.querySelectorAll("#jmthem option")].map(o => o.value), meSel:$("#jmme").value}));
  ok("6_pilihanBahasaSaya", j1.me.includes("id") && j1.me.includes("en") && j1.me.includes("ar") && j1.meSel === "id");
  ok("6_penumpangBisaIndonesia", j1.them.includes("en") && !j1.them.includes(j1.meSel));
  await p.select("#jmme", "en"); await sl(200);
  await p.select("#jmthem", "ja"); await sl(200);
  const j2 = await p.evaluate(() => ({me:$("#jmme").value, them:$("#jmthem").value, themHasMe:[...document.querySelectorAll("#jmthem option")].some(o => o.value === "en"), rb:[RB.jmMe, RB.jmThem]}));
  ok("6_gantiBahasaSaya", j2.me === "en" && j2.them === "ja" && !j2.themHasMe && j2.rb.join() === "en,ja");
  await p.click('[data-act="jmxchg"]'); await sl(200);
  ok("7_tukar", await p.evaluate(() => $("#jmme").value === "ja" && $("#jmthem").value === "en" && RB.jmMe === "ja" && RB.jmThem === "en"));
  await p.click('[data-act="jmstart"]'); await sl(300);
  const c = await p.evaluate(() => window.__cmd.find(x => x.cmd === "on"));
  ok("8_mulaiPakaiBahasaPilihan", !!c && c.me === "ja-JP" && c.them === "en-US" && /English|Inggris/.test(c.lbl.them));
  ok("8_tampilanBerjalan", await p.evaluate(() => /日本語|Jepang|Japanese/.test($(".jmlang").textContent) && /English|Inggris/.test($(".jmlang").textContent)));
  /* 9. diingat setelah aplikasi dibuka lagi */
  await p.evaluate(() => { jmCmd({cmd:"off"}); jmClose(); });
  await p.reload({waitUntil:"load"}); await sl(600);
  await p.evaluate(() => jmOpen()); await sl(300);
  ok("9_pasanganDiingat", await p.evaluate(() => $("#jmme").value === "ja" && $("#jmthem").value === "en"));
  ok("10_tanpaGalat", log.length === 0);
  console.log(JSON.stringify(R, null, 1)); if (log.length) console.log(log.join("\n"));
  await br.close(); srv.close();
  process.exit(Object.values(R).every(Boolean) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
