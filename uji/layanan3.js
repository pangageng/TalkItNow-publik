// Uji v61: tautan di pesan · Cari Layanan gaya peta (bilah saringan, saringan halaman penuh, peta, telusuri area) · detail bertab · jam buka.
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
  await new Promise(r => srv.listen(8797, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8797", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8797/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);




  const prep = P => P.evaluate(() => { window.__toasts = []; const ot = toast; toast = m => { window.__toasts.push(m); return ot(m); };
    const rf = window.fetch; window.fetch = (u, o) => /layanan-awal\.json/.test(String(u)) ? new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", location.origin + "/layanan-awal.json"); x.onload = () => ok(new Response(x.responseText, {status:x.status})); x.onerror = no; x.send(); }) : rf(u, o); });
  const ids = P => P.evaluate(() => [...document.querySelectorAll("#svlist .svrow")].map(b => b.dataset.id));
  const go = async (P, f, ms) => { await P.evaluate(f); await sl(ms || 900); };
  const db = global.__db;
  /* ---- 1. tautan di pesan ---- */
  const A = await phone("A", 35.6895, 139.6917); await prep(A);
  const lk = await A.evaluate(() => {
    const m = d => { const box = document.createElement("div"); box.innerHTML = msgBody({t:"msg", d, lg:lang, id:"t" + Math.random()}); return box; };
    const a = m("Jadwal: https://docs.google.com/spreadsheets/d/ABC_123/edit?usp=sharing&x=1. Cek <b>ya</b>");
    const b = m('Bahaya https://evil.example.com/"onmouseover="alert(1) & www.tanpa-skema.com');
    const c = m("Tanpa tautan sama sekali");
    const d = m("(lihat https://contoh.com/a_(b))");
    const L = a.querySelector("a.clink");
    return {href:L && L.getAttribute("href"), txt:L && L.textContent, blank:L && L.target === "_blank" && /noopener/.test(L.rel), bold:!!a.querySelector("b"), xl:!!a.querySelector('a[href$="export?format=xlsx"]'), pdf:!!a.querySelector('a[href$="export?format=pdf"]'),
      evil:[...b.querySelectorAll("*")].some(e => e.hasAttribute("onmouseover")), evilN:b.querySelectorAll("a.clink").length, evilH:(b.querySelector("a.clink") || {}).href || "", plain:c.innerHTML === "Tanpa tautan sama sekali", par:(d.querySelector("a.clink") || {}).textContent};
  });
  ok("1_tautan_bisaDitekan", lk.href === "https://docs.google.com/spreadsheets/d/ABC_123/edit?usp=sharing&x=1" && lk.blank);
  ok("1_tautan_titikAkhirTidakIkut", lk.txt === "https://docs.google.com/spreadsheets/d/ABC_123/edit?usp=sharing&amp;x=1".replace("&amp;", "&"));
  ok("1_tautan_htmlTetapAman", !lk.bold);
  ok("1_tautan_sheets_unduhExcelPdf", lk.xl && lk.pdf);
  ok("1_tautan_tidakBisaDisusupi", !lk.evil && lk.evilN === 1 && lk.evilH === "https://evil.example.com/");
  ok("1_pesanTanpaTautan_tetap", lk.plain);
  ok("1_tutupKurungTidakIkut", lk.par === "https://contoh.com/a_(b");
  /* ---- 2. tata letak Cari Layanan ---- */
  await A.evaluate(() => { lastPos = {latitude:35.6895, longitude:139.6917, accuracy:20}; setSp("JP", "ja"); view = "svc"; render(); }); await sl(1500);
  ok("2_bilahMengambang_lengkap", await A.evaluate(() => { const b = $("#svfb"); return !!b && b.getAttribute("role") === "toolbar" && ["svf", "svmr", "svmn", "svbuka", "svkq"].every(a => b.querySelector(`[data-act="${a}"]`)) && !!b.querySelector("#svar") && !!b.querySelector("#svur") && getComputedStyle(b).position === "sticky"; }));
  ok("2_bilah_satuBaris", await A.evaluate(() => { const b = $("#svfb"), t = [...b.children].map(c => c.getBoundingClientRect().top); return Math.max(...t) - Math.min(...t) < 4 && b.scrollWidth > b.clientWidth; }));
  ok("2_tombolSentuh44", await A.evaluate(() => [...document.querySelectorAll("#svfb > *, .svvwb, .svtop .b")].every(e => e.getBoundingClientRect().height >= 43.5)));
  ok("2_tabDaftarPeta", await A.evaluate(() => document.querySelectorAll('.svvw [role="tab"]').length === 2 && document.querySelector('.svvwb[data-v="list"]').getAttribute("aria-selected") === "true" && $("#svmapw").hidden));
  ok("2_jenisKeunggulanBaru", await A.evaluate(() => ["kursi", "wifi", "halal", "parkir"].every(t => document.querySelector(`#svfb [data-act="svkq"][data-t="${t}"]`))));
  ok("2_urutRelevanTersedia", await A.evaluate(() => [...$("#svur").options].some(o => o.value === "relevan")));
  await A.screenshot({path:__dirname + "/hasil-v61-daftar.png"});
  /* ulasan contoh (akun lama) */
  db.prepare("INSERT INTO au (pid, sh, ts) VALUES ('ujiA','x',1),('ujiB','x',1),('ujiC','x',1),('ujiD','x',1),('ujiE','x',1) ON CONFLICT(pid) DO NOTHING").run();
  const rv = (id, pid, st) => db.prepare("INSERT INTO rv (id, pid, n, st, tx, rep, ts, rp) VALUES (?, ?, ?, ?, 'ok', '', ?, 0)").run(id, pid, pid, st, Date.now() - 86400000 * 3);
  rv("a-stluke", "ujiA", 4); rv("a-stluke", "ujiB", 3); rv("a-stluke", "ujiC", 5); rv("a-tvg", "ujiD", 5); rv("a-kbritokyo", "ujiE", 2);
  await go(A, () => { const s = $("#svar"); s.value = "negeri"; s.dispatchEvent(new Event("change", {bubbles:true})); }, 1300);
  /* ---- 3. saringan cepat ---- */
  await go(A, () => document.querySelector('[data-act="svmr"]').click(), 1200);
  let L = await ids(A);
  ok("3_rating4plus", L.length === 2 && L.includes("a-stluke") && L.includes("a-tvg") && await A.evaluate(() => document.querySelector('[data-act="svmr"]').getAttribute("aria-pressed") === "true"));
  await go(A, () => document.querySelector('[data-act="svmn"]').click(), 1200);
  L = await ids(A); ok("3_ulasan10plus_kosong_adaHapus", L.length === 0 && await A.evaluate(() => !!document.querySelector('#svlist [data-act="svkqclear"]')));
  ok("3_hitunganSaringan", await A.evaluate(() => /· 2/.test(document.querySelector(".svfbtn").textContent)));
  await go(A, () => document.querySelector('#svlist [data-act="svkqclear"]').click(), 1300);
  ok("3_hapusSaringan", (await ids(A)).length > 8 && await A.evaluate(() => SV.mr === 0 && SV.mn === 0 && !/·/.test(document.querySelector(".svfbtn").textContent)));
  /* ---- 4. saringan halaman penuh ---- */
  await go(A, () => document.querySelector('[data-act="svf"]').click(), 400);
  ok("4_halamanPenuh", await A.evaluate(() => { const d = $("#svf"), r = d && d.getBoundingClientRect(); return !!d && d.getAttribute("role") === "dialog" && r.height >= innerHeight - 1 && r.width >= innerWidth - 1 && document.activeElement === d.querySelector('[data-act="svfx"]'); }));
  ok("4_isiLengkap", await A.evaluate(() => { const d = $("#svf"); return d.querySelectorAll('[role="radiogroup"]').length === 3 && !!d.querySelector('[data-k="buka"]') && !!$("#svfar") && d.querySelectorAll('[data-k="kq"]').length === 10 && d.querySelectorAll(".svfg").length === 5 && !!d.querySelector('[data-act="svfclr"]') && !!d.querySelector('[data-act="svfok"]'); }));
  await A.screenshot({path:__dirname + "/hasil-v61-saringan.png"});
  await go(A, () => { document.querySelector('#svf [data-k="ur"][data-v="relevan"]').click(); document.querySelector('#svf [data-k="mn"][data-v="3"]').click(); }, 200);
  ok("4_pilihanBelumDiterapkan", await A.evaluate(() => SV.ur === "jarak" && SV.mn === 0 && document.querySelector('#svf [data-k="mn"][data-v="3"]').getAttribute("aria-checked") === "true"));
  await go(A, () => document.querySelector('#svf [data-act="svfok"]').click(), 1300);
  L = await ids(A);
  ok("4_terapkan", !(await A.evaluate(() => !!$("#svf"))) && L.length === 1 && L[0] === "a-stluke" && await A.evaluate(() => SV.ur === "relevan" && $("#svur").value === "relevan"));
  await go(A, () => { document.querySelector('[data-act="svf"]').click(); }, 300);
  await go(A, () => document.querySelector('#svf [data-act="svfclr"]').click(), 200);
  ok("4_hapusSemua_diDraf", await A.evaluate(() => document.querySelector('#svf [data-k="mn"][data-v="0"]').getAttribute("aria-checked") === "true" && SV.mn === 3));
  await A.evaluate(() => tinBack()); await sl(300);
  ok("4_tombolKembali_tutupSaringan", await A.evaluate(() => !$("#svf") && SV.mn === 3));
  await go(A, () => { SV.mn = 0; SV.ur = "relevan"; svLoad(); }, 1300);
  L = await ids(A); ok("4_relevan_ulasanBanyakDiAtas", L.indexOf("a-stluke") >= 0 && L.indexOf("a-stluke") < L.indexOf("a-himawari"));
  /* ---- 5. jam buka ---- */
  const js = await A.evaluate(() => {
    const W = [[], [[540, 1020]], [[540, 1020]], [[540, 1020]], [[540, 1020]], [[540, 1020]], [[1320, 120]]], x = {cc:"JP", jb:{v:{w:W}}};
    const at = (d, h, m) => jbStatus(x, Date.UTC(2026, 10, 29 + d, h - 9, m || 0));   /* 29 Nov 2026 = Minggu, waktu Tokyo = UTC+9 */
    return [at(1, 10).tx, at(1, 16, 30).tx, at(1, 18).tx, at(5, 18).tx, at(7, 1).tx, at(7, 0, 30).tx, at(6, 21).tx, jbStatus({cc:"JP", jb:{v:{h24:1}}}).tx, jbStatus({cc:"JP", jb:{v:{w:W}, bad:1}}), jbStatus({cc:"JP", jb:{v:{w:[[], [], [], [[540, 1020]], [], [], []]}}}, Date.UTC(2026, 10, 29, 1)).tx,
      tzOf("ID", -8.65, 115.2), tzOf("ID", -7.97, 112.63), tzOf("ID", -2.5, 140.7), tzOf("JP"), tzOf("MY")];
  });
  ok("5_buka_tutupPukul", js[0] === "Buka · tutup 17.00");
  ok("5_segeraTutup", js[1] === "Segera tutup · 17.00");
  ok("5_tutup_bukaBesok", js[2] === "Tutup · buka besok 09.00");
  ok("5_tutupJumat_bukaBesokMalam", js[3] === "Tutup · buka besok 22.00");
  ok("5_tutup_bukaHariLain", js[9] === "Tutup · buka Rabu 09.00");
  ok("5_lewatTengahMalam", js[4] === "Segera tutup · 02.00" && js[5] === "Buka · tutup 02.00" && js[6] === "Tutup · buka hari ini 22.00");
  ok("5_buka24jam_danDiragukan", js[7] === "Buka 24 jam" && js[8] === null);
  ok("5_zonaWaktu", js[10] === "Asia/Makassar" && js[11] === "Asia/Jakarta" && js[12] === "Asia/Jayapura" && js[13] === "Asia/Tokyo" && js[14] === "Asia/Kuala_Lumpur");
  /* isi jam lewat penyunting (usaha belum diambil alih: pengguna boleh mengisi) */
  await go(A, () => svOpen("a-stluke"), 1200);
  await go(A, () => document.querySelector('[data-act="svtab"][data-t="ab"]').click(), 200);
  ok("5_belumDiisi_adaTombolIsi", await A.evaluate(() => /belum diisi/.test($("#svp-ab").textContent) && !!document.querySelector('#svp-ab [data-act="jbedit"]')));
  await go(A, () => document.querySelector('[data-act="jbedit"]').click(), 300);
  ok("5_penyunting", await A.evaluate(() => document.querySelectorAll("#jbdays .jbrow").length === 7 && document.querySelectorAll("#jbdays .jbon:checked").length === 5 && !!$("#jball")));
  await A.evaluate(() => { const f = document.querySelector('#jbdays .jbrow[data-d="1"]'); f.querySelector(".jbo").value = "08:30"; f.querySelector(".jbc").value = "20:00"; f.querySelector('[data-act="jb2"]').click(); });
  await go(A, () => { document.querySelector('[data-act="jbsame"]').click(); document.querySelector('[data-act="jbsave"]').click(); }, 600);
  ok("5_rentangBertumpuk_ditolak", await A.evaluate(() => /bertumpuk/.test($("#jbmsg").textContent)) && !db.prepare("SELECT 1 AS k FROM jb WHERE id = 'a-stluke'").get());
  await A.evaluate(() => { document.querySelectorAll('#jbdays .jbrow[data-d="1"] .jbc')[0].value = "12:00"; });
  ok("5_rentangKedua", await A.evaluate(() => document.querySelectorAll('#jbdays .jbrow[data-d="1"] .jbr').length === 2));
  await A.evaluate(() => document.querySelector('[data-act="jbsame"]').click());
  ok("5_samakanSemuaHari_ikutSenin", await A.evaluate(() => [...document.querySelectorAll("#jbdays .jbrow")].every(f => f.querySelector(".jbon").checked && f.querySelectorAll(".jbr").length === 2 && f.querySelector(".jbo").value === "08:30")));
  await A.screenshot({path:__dirname + "/hasil-v61-jam-isi.png"});
  await go(A, () => document.querySelector('[data-act="jbsave"]').click(), 1400);
  const jr = db.prepare("SELECT v, by FROM jb WHERE id = 'a-stluke'").get();
  ok("5_tersimpanDiServer", !!jr && JSON.parse(jr.v).w[3][0][0] === 510 && JSON.parse(jr.v).w[3][1][0] === 1080);
  ok("5_kembaliKeTabTentang_tabel", await A.evaluate(() => !$("#svp-ab").hidden && document.querySelectorAll("#svp-ab .jbtab tr").length === 7 && /08\.30 – 12\.00, 18\.00 – 22\.00/.test($("#svp-ab .jbtab").textContent) && !!document.querySelector('#svp-ab .jbtab tr[aria-current="date"]') && /Diisi pengguna/.test($("#svp-ab").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v61-jam.png"});
  ok("5_pengisiTidakMenilaiSendiri", await A.evaluate(() => !document.querySelector('#svp-ab [data-act="jbv"]')));
  /* hanya pemilik bila usaha sudah diambil alih */
  db.prepare("INSERT INTO lay (id, cat, cx, n, d, mp, la, lo, kt, by, own, ts, rp, cc) VALUES ('milik1', 'makan', '', 'Warung Milik', '', '', 35.69, 139.70, '', 'ujiB', 'ujiB', 1, 0, 'JP')").run();
  const st403 = await A.evaluate(async () => { const r = await dirPost("lay/jam", Object.assign({id:"milik1", v:{h24:1}}, svAuth())); return r.st; });
  ok("5_usahaBerpemilik_hanyaPemilik", st403 === 403 && !db.prepare("SELECT 1 AS k FROM jb WHERE id = 'milik1'").get());
  const bad = await A.evaluate(async () => { const r = await dirPost("lay/jam", Object.assign({id:"a-tvg", v:{w:[[[600, 600]], [], [], [], [], [], []]}}, svAuth())); return r.st; });
  ok("5_jamTidakSah_ditolak", bad === 400);
  /* pengguna lain menilai */
  const B = await phone("B", 35.6895, 139.6917); await prep(B);
  await B.evaluate(async () => { await dirPost("lay/saya", svAuth()); });
  await B.evaluate(() => { lastPos = {latitude:35.6895, longitude:139.6917, accuracy:20}; setSp("JP", "ja"); });
  db.prepare("UPDATE au SET ts = 1").run();
  await go(B, () => svOpen("a-stluke", "ab"), 1200);
  ok("5_orangLain_bisaMenilai", await B.evaluate(() => document.querySelectorAll('#svp-ab [data-act="jbv"]').length === 2 && /sesuai\?/.test($("#svp-ab").textContent)));
  await go(B, () => document.querySelector('#svp-ab [data-act="jbv"][data-v="-1"]').click(), 1400);
  ok("5_bantahanTersimpan", db.prepare("SELECT v FROM jv WHERE id = 'a-stluke'").get().v === -1 && await B.evaluate(() => document.querySelector('#svp-ab [data-act="jbv"][data-v="-1"]').getAttribute("aria-pressed") === "true"));
  for (const p of ["ujiD", "ujiE"]) db.prepare("INSERT INTO jv (id, pid, v, ts) VALUES ('a-stluke', ?, -1, 1)").run(p);
  await go(B, () => svOpen("a-stluke", "ab"), 1200);
  ok("5_banyakDibantah_diragukan", await B.evaluate(() => /tidak sesuai/.test($("#svp-ab .svptwarn").textContent) && !document.querySelector("#svp-ab .jbnow")));
  /* buka sekarang: usaha 24 jam (dari keunggulan bersumber & isian) tampil, usaha yang tutup tidak */
  db.prepare("DELETE FROM jv").run();
  const nowJ = await A.evaluate(() => jbNow("Asia/Tokyo")), far = (nowJ.d + 3) % 7, W = [[], [], [], [], [], [], []]; W[far] = [[600, 660]];
  db.prepare("UPDATE jb SET v = ? WHERE id = 'a-stluke'").run(JSON.stringify({w:W}));
  db.prepare("INSERT INTO jb (id, v, by, ts) VALUES ('a-tvg', '{\"h24\":1}', 'ujiD', 1)").run();
  await go(A, () => { closeShow(); SV.ur = "jarak"; SV.ar = "negeri"; svLoad(); }, 1300);
  ok("5_tandaJamDiDaftar", await A.evaluate(() => /Tutup · buka/.test(document.querySelector('#svlist [data-id="a-stluke"]').textContent) && /Buka 24 jam/.test(document.querySelector('#svlist [data-id="a-jvh"]').textContent)));
  await go(A, () => document.querySelector('[data-act="svbuka"]').click(), 1300);
  L = await ids(A); ok("5_bukaSekarang", L.includes("a-tvg") && L.includes("a-jvh") && !L.includes("a-stluke") && L.length === new Set(L).size);
  await go(A, () => document.querySelector('[data-act="svbuka"]').click(), 1300);
  /* ---- 6. peta ---- */
  await go(A, () => document.querySelector('[data-act="svvw"][data-v="map"]').click(), 800);
  const mp = await A.evaluate(() => ({vis:!$("#svmapw").hidden, sel:document.querySelector('.svvwb[data-v="map"]').getAttribute("aria-selected"), mk:document.querySelectorAll("#svmk .svmk").length,
    pts:SV.list.filter(x => x.la != null).length, inb:[...document.querySelectorAll("#svmk .svmk")].every(b => { const r = b.getBoundingClientRect(), m = $("#svmap").getBoundingClientRect(); return r.left >= m.left - 30 && r.right <= m.right + 30 && r.top >= m.top - 50 && r.bottom <= m.bottom + 30; }),
    h:$("#svmap").getBoundingClientRect().height, big:[...document.querySelectorAll("#svmk .svmk")].every(b => b.getBoundingClientRect().height >= 44)}));
  ok("6_petaTampil_semuaPenanda", mp.vis && mp.sel === "true" && mp.mk > 3 && mp.mk === mp.pts && mp.inb && mp.h >= 260);
  ok("6_penandaSentuh44", mp.big);
  await go(A, () => document.querySelector('#svmk .svmk[data-id="a-stluke"]').click(), 300);
  ok("6_ketukPenanda_kartu", await A.evaluate(() => !$("#svmcard").hidden && $("#svmcard [data-id]").dataset.id === "a-stluke" && document.querySelector('#svmk .svmk[data-id="a-stluke"]').classList.contains("sel")));
  await A.screenshot({path:__dirname + "/hasil-v61-peta.png"});
  await A.evaluate(() => tinBack()); await sl(200);
  ok("6_kembali_lepasPilihan", await A.evaluate(() => $("#svmcard").hidden && view === "svc"));
  /* geser peta (pointer) → Telusuri area ini */
  const box = await A.evaluate(() => { const r = $("#svmap").getBoundingClientRect(); return {x:r.left + r.width / 2, y:r.top + r.height / 2}; });
  ok("6_telusuri_tersembunyiAwal", await A.evaluate(() => $("#svmhere").hidden));
  await A.mouse.move(box.x - 60, box.y + 40); await A.mouse.down(); for (let i = 1; i <= 8; i++) await A.mouse.move(box.x - 60 + i * 25, box.y + 40 - i * 4); await A.mouse.up(); await sl(300);
  ok("6_geser_munculTelusuri", await A.evaluate(() => !$("#svmhere").hidden));
  for (let i = 0; i < 2; i++) await A.evaluate(() => document.querySelector('[data-act="smz"][data-v="1"]').click());
  await A.evaluate(() => { SM.lat = 35.681; SM.lon = 139.767; SM.z = 12; svMapDraw(); });
  const ctr = await A.evaluate(() => [SM.lat, SM.lon, SM.z]);
  await go(A, () => $("#svmhere").click(), 1400);
  ok("6_telusuriAreaIni", await A.evaluate(() => SV.ar.startsWith("peta:") && $("#svar").value === SV.ar && /Area peta/.test($("#svar").selectedOptions[0].textContent) && $("#svmhere").hidden));
  ok("6_telusuri_petaTidakLompat", await A.evaluate(c => Math.abs(SM.lat - c[0]) < 1e-6 && SM.z === c[2], ctr));
  const rr = +(await A.evaluate(() => SV.ar.split(",")[2]));
  L = await ids(A); ok("6_hasilDalamArea", rr >= 1 && rr <= 30 && L.includes("a-stluke") && !L.includes("a-rinku") && !L.includes("a-kjriosaka") && await A.evaluate(r => SV.list.every(x => x.km == null || x.km <= r), rr));
  /* id unik: centang "pakai posisi saya" di formulir Tambah usaha tetap terbaca walau peta sudah digambar */
  await go(A, () => document.querySelector('.svtop [data-act="svadd"]').click(), 400);
  ok("6_formTambah_posisiSaya_terbaca", await A.evaluate(() => { const c = document.querySelector('#ov #svhere'); if (!c) return false; c.checked = true; $("#svn").value = "Uji posisi"; const r = svRead(); closeShow(); return r.la != null && Math.abs(r.la - lastPos.latitude) < 0.001 && document.querySelectorAll("#svhere").length === 1; }));
  await A.evaluate(() => svDraftClear());
  /* tanpa internet: peta kisi */
  await go(A, () => { Object.defineProperty(navigator, "onLine", {get:() => false, configurable:true}); SV.ar = "negeri"; svLoad(); }, 1200);
  ok("6_tanpaInternet_kisi", await A.evaluate(() => $("#svtiles").classList.contains("grid") && !$("#svtiles img") && document.querySelectorAll("#svmk .svmk").length > 3));
  await A.evaluate(() => Object.defineProperty(navigator, "onLine", {get:() => true, configurable:true}));
  await go(A, () => document.querySelector('[data-act="svvw"][data-v="list"]').click(), 300);
  ok("6_kembaliKeDaftar", await A.evaluate(() => $("#svmapw").hidden));
  /* ---- 7. detail bertab ---- */
  await go(A, () => svOpen("a-stluke"), 1300);
  const tb = await A.evaluate(() => ({n:document.querySelectorAll('.svtabs [role="tab"]').length, on:document.querySelector('.svtab[aria-selected="true"]').dataset.t, vis:[...document.querySelectorAll(".svtp-p")].filter(p => !p.hidden).map(p => p.id),
    cnt:document.querySelector('.svtab[data-t="rv"] small') && document.querySelector('.svtab[data-t="rv"] small').textContent, dock:!!document.querySelector('.svdock a[href*="maps/dir"]') && !!document.querySelector('.svdock [data-act="svshare"]'),
    sticky:getComputedStyle(document.querySelector(".svdock")).position, h:[...document.querySelectorAll(".svtab")].every(t => t.getBoundingClientRect().height >= 44)}));
  ok("7_empatTab_ringkasanDulu", tb.n === 4 && tb.on === "sum" && JSON.stringify(tb.vis) === '["svp-sum"]' && tb.cnt === "3" && tb.h);
  ok("7_tombolBawahSelaluAda", tb.dock && tb.sticky === "sticky");
  await A.screenshot({path:__dirname + "/hasil-v61-detail.png"});
  await go(A, () => document.querySelector('.svtab[data-t="pt"]').click(), 200);
  ok("7_tabKeunggulan_dikelompokkan", await A.evaluate(() => !$("#svp-pt").hidden && $("#svp-sum").hidden && [...document.querySelectorAll("#svp-pt .svpg")].some(h => /Bahasa/.test(h.textContent)) && !!$("#svpi") && $("#svptg").options.length === 11));
  await A.screenshot({path:__dirname + "/hasil-v61-keunggulan.png"});
  await A.evaluate(() => { const t = document.querySelector('.svtab[data-t="pt"]'); t.focus(); t.dispatchEvent(new KeyboardEvent("keydown", {key:"ArrowRight", bubbles:true})); });
  ok("7_tab_panahKanan", await A.evaluate(() => document.activeElement.dataset.t === "ab" && !$("#svp-ab").hidden));
  /* nilai poin → tetap di tab yang sama */
  await go(A, () => { document.querySelector('.svtab[data-t="pt"]').click(); document.querySelector('#svp-pt [data-act="svpv"][data-v="1"]').click(); }, 1500);
  ok("7_setelahMenilai_tetapDiTab", await A.evaluate(() => !$("#svp-pt").hidden && document.querySelector('.svtab[data-t="pt"]').getAttribute("aria-selected") === "true"));
  await A.evaluate(() => { window.__bagi = null; bagiTeks = t => { window.__bagi = t; }; document.querySelector('[data-act="svshare"]').click(); });
  ok("7_bagikan", await A.evaluate(() => /St\. Luke|Luke/.test(window.__bagi || "") && /tanpa iklan/.test(window.__bagi) && /google\.com\/maps|maps/.test(window.__bagi)));
  await A.evaluate(() => closeShow());
  /* ---- 8. bahasa Inggris & tema gelap ---- */
  await go(A, () => { lang = "en"; applyLang(); view = "svc"; render(); }, 1300);
  ok("8_inggris", await A.evaluate(() => /Filters/.test(document.querySelector(".svfbtn").textContent) && /Map/.test(document.querySelector('.svvwb[data-v="map"]').textContent)));
  console.log(JSON.stringify(R, null, 1));
  const badK = Object.keys(R).filter(k => R[k] !== true);
  console.log(badK.length ? "GAGAL: " + badK.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
