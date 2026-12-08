// Uji v52: Cari Layanan — Pilihan awal TalkItNow (data bersumber) + poin keunggulan yang bisa dibenarkan/dibantah pengguna.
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
  await new Promise(r => srv.listen(8782, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8782", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8782/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);



  const A = await phone("A", 35.6895, 139.6917);
  const prep = P => P.evaluate(() => { window.__toasts = []; const ot = toast; toast = m => { window.__toasts.push(m); return ot(m); };
    const rf = window.fetch; window.fetch = (u, o) => /layanan-awal\.json/.test(String(u)) ? new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", location.origin + "/layanan-awal.json"); x.onload = () => ok(new Response(x.responseText, {status:x.status})); x.onerror = no; x.send(); }) : rf(u, o); });
  await prep(A);
  await A.evaluate(() => { setSp("JP", "ja"); view = "svc"; render(); }); await sl(1200);
  const rows = await A.evaluate(() => [...document.querySelectorAll("#svlist .svrow")].map(b => ({id:b.dataset.id, t:b.textContent})));
  ok("1_daftar_adaPilihanAwal", rows.some(r => r.id === "a-kbritokyo") && rows.some(r => r.id === "a-stluke"));
  ok("1_tanda_PilihanAwal", await A.evaluate(() => !!document.querySelector('#svlist [data-id="a-stluke"] .svaw')));
  ok("1_poinTeratas_diDaftar", await A.evaluate(() => document.querySelectorAll('#svlist [data-id="a-stluke"] .svptl').length === 2));
  ok("1_seluruhNegeri_untukTanpaTitik", rows.some(r => r.id === "a-jvh" && /Seluruh negeri/.test(r.t)));
  ok("1_tidakAdaDataIndonesia", !rows.some(r => r.id === "a-bimckuta"));
  ok("1_urutJarak_terdekatDulu", rows.findIndex(r => r.id === "a-tvg") >= 0 && rows.findIndex(r => r.id === "a-tvg") < rows.findIndex(r => r.id === "a-stluke"));
  ok("1_yangJauh_tidakIkut", !rows.some(r => r.id === "a-rinku" || r.id === "a-kjriosaka"));
  await A.screenshot({path:__dirname + "/hasil-v52-daftar.png"});
  /* detail + suara */
  await A.evaluate(() => svOpen("a-stluke")); await sl(700);
  ok("2_detail_poinBersumber", await A.evaluate(() => { const p = document.querySelectorAll(".svpt"); return p.length === 3 && [...p].every(x => x.querySelector('a[href^="http"]')) && /dicek/.test(p[0].textContent); }));
  ok("2_tombolTelepon", await A.evaluate(() => !!document.querySelector('a.b[href="tel:0335415151"]')));
  ok("2_situsResmi", await A.evaluate(() => !!document.querySelector('a[href="https://hospital.luke.ac.jp/eng/"]')));
  await A.evaluate(() => document.querySelector('.svpt [data-act="svpv"][data-v="1"]').click()); await sl(700);
  ok("2_suaraTersimpan_server", global.__db.prepare("SELECT COUNT(*) AS k FROM pv WHERE v = 1").get().k === 1);
  ok("2_tombolMenyala", await A.evaluate(() => document.querySelector('.svpt [data-act="svpv"][data-v="1"]').getAttribute("aria-pressed") === "true"));
  ok("2_akunBaru_belumDihitung", await A.evaluate(() => document.querySelector('.svpt [data-act="svpv"][data-v="1"] b').textContent === "0"));
  global.__db.prepare("UPDATE au SET ts = ts - 90000000").run();
  await A.evaluate(() => svOpen("a-stluke")); await sl(600);
  ok("2_setelah24jam_dihitung", await A.evaluate(() => [...document.querySelectorAll('.svpt [data-act="svpv"][data-v="1"] b')].some(b => b.textContent === "1")));
  await A.evaluate(() => document.querySelector('.svpt [data-act="svpv"][aria-pressed="true"]').click()); await sl(700);
  ok("2_tekanLagi_membatalkan", global.__db.prepare("SELECT COUNT(*) AS k FROM pv").get().k === 0);
  /* tambah poin */
  const add = async t => { await A.evaluate(t => { $("#svpi").value = t; document.querySelector('[data-act="svpadd"]').click(); }, t); await sl(700); };
  await add("Staf bisa bahasa Indonesia");
  ok("3_poinBaru_tampilUntukPenulis", await A.evaluate(() => [...document.querySelectorAll(".svpt")].some(p => /bahasa Indonesia/.test(p.textContent) && /Poin Anda/.test(p.textContent) && p.querySelector('[data-act="svpdel"]'))));
  await add("staf bisa bahasa indonesia");
  ok("3_poinKembar_ditolak", await A.evaluate(() => __toasts.some(t => /sudah ada/.test(t))));
  await add("Ada ruang salat"); await add("Antrean pendek pagi hari"); await add("Poin keempat");
  ok("3_batas3poin", await A.evaluate(() => __toasts.some(t => /Batas poin/.test(t))) && global.__db.prepare("SELECT COUNT(*) AS k FROM pt WHERE by != 'talkitnow'").get().k === 3);
  /* poin yang banyak dibantah */
  for (let i = 0; i < 3; i++){ global.__db.prepare("INSERT INTO au (pid, sh, ts) VALUES (?, 'x', 1)").run("uji" + i); global.__db.prepare("INSERT INTO pv (pt, pid, v, ts) VALUES ('a-stluke-2', ?, -1, 1)").run("uji" + i); }
  await A.evaluate(() => svOpen("a-stluke")); await sl(600);
  ok("4_dibantah_ditandai_diBawah", await A.evaluate(() => { const p = [...document.querySelectorAll(".svpt")]; const l = p[p.length - 1]; return l.classList.contains("bad") && /tidak sesuai/i.test(l.querySelector(".svptwarn").textContent); }));
  await A.screenshot({path:__dirname + "/hasil-v52-detail.png"}); await A.evaluate(() => { const o = document.querySelector(".svpt"); o && o.scrollIntoView(); }); await sl(200); await A.screenshot({path:__dirname + "/hasil-v52-poin.png"});
  /* data awal tidak menimpa usaha yang sudah diambil alih pemiliknya */
  global.__db.prepare("UPDATE lay SET n = 'Diubah pemilik', own = 'pemilikX' WHERE id = 'a-trac'").run();
  global.__db.prepare("UPDATE lay SET n = 'Salah' WHERE id = 'a-jvh'").run();
  global.__db.prepare("DELETE FROM kv WHERE k = 'awal'").run();
  await A.evaluate(() => { closeShow(); render(); }); await sl(900);
  ok("5_milikPemilik_tidakDitimpa", global.__db.prepare("SELECT n FROM lay WHERE id = 'a-trac'").get().n === "Diubah pemilik");
  ok("5_dataAwal_dipulihkan", global.__db.prepare("SELECT n FROM lay WHERE id = 'a-jvh'").get().n === "Japan Visitor Hotline (JNTO)");
  ok("5_suaraTetapAda", global.__db.prepare("SELECT COUNT(*) AS k FROM pv WHERE pt = 'a-stluke-2'").get().k === 3);
  /* tanpa internet */
  await A.evaluate(() => { Object.defineProperty(navigator, "onLine", {get:() => false, configurable:true}); closeShow(); view = "svc"; render(); }); await sl(900);
  ok("6_tanpaInternet_tetapAdaDaftar", await A.evaluate(() => /Tanpa internet/.test(document.querySelector("#svlist").textContent) && !!document.querySelector('#svlist [data-id="a-kbritokyo"]')));
  await A.evaluate(() => svOpen("a-kbritokyo")); await sl(500);
  ok("6_tanpaInternet_detail", await A.evaluate(() => document.querySelectorAll(".svpt").length === 4 && [...document.querySelectorAll('[data-act="svpv"]')].every(b => b.disabled) && !!document.querySelector('a[href="tel:+818035068612"]')));
  await A.evaluate(() => { closeShow(); setSp("ID", "id"); view = "svc"; render(); }); await sl(900);
  const idr = await A.evaluate(() => [...document.querySelectorAll("#svlist .svrow")].map(b => b.dataset.id));
  ok("6_negaraIndonesia", idr.includes("a-bimckuta") && idr.includes("a-trac") && !idr.includes("a-kbritokyo"));
  await A.evaluate(() => { lang = "en"; applyLang(); closeShow(); view = "svc"; render(); }); await sl(900);
  ok("7_bahasaInggris", await A.evaluate(() => /starter pick/.test(document.querySelector("#svlist").textContent)));
  await A.evaluate(() => { lang = "id"; applyLang(); }); 
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
