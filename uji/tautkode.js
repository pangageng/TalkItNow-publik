// Uji v69: tautkan perangkat tanpa kamera (kode ketik 10 huruf) memakai kode server asli (Direktori di src/worker.js).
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
  await new Promise(r => srv.listen(8806, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8806", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8806/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);




  const db = global.__db;
  const A = await phone("A"), B = await phone("B");   // A = HP utama, B = layar mobil (versi web, tanpa kamera)
  await A.evaluate(() => { RB.me.name = "Ageng"; saveRB(); newGroup && 0; });
  const aid = await pid(A);
  await A.evaluate(() => { view = "home"; render(); document.querySelector('[data-act="appmenu"]').click(); }); await sl(200);
  await A.evaluate(() => document.querySelector('#dmenu [data-act="lnopen"]').click()); await sl(300);
  ok("1_perangkatTertaut_adaKetikKode", await A.evaluate(() => !!document.querySelector('#ov [data-act="lkin"]')));
  await A.evaluate(() => document.querySelector('#ov .lnc[data-act="acdev"]').click()); await sl(4000);
  const code = await A.evaluate(() => (($(".lkcode") || {}).textContent || ""));
  ok("2_hpUtama_kodeKetikTampil", /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{2}$/.test(code));
  ok("2_qrTetapAda", await A.evaluate(() => !!$("#qrcv")));
  ok("2_serverHanyaSidik", (() => { const rows = db.prepare("SELECT k, c FROM tt").all(); return rows.length === 1 && /^[0-9a-f]{64}$/.test(rows[0].k) && !rows[0].c.includes("Ageng"); })());
  await A.screenshot({path:__dirname + "/hasil-v69-kode.png"});
  /* layar mobil */
  await B.evaluate(() => lnOpen()); await sl(200);
  await B.evaluate(() => document.querySelector('#ov [data-act="lkin"]').click()); await sl(200);
  await B.type("#lkcode", "ZZZZZZZZZZ"); await B.evaluate(() => document.querySelector('[data-act="lkgo"]').click()); await sl(1500);
  ok("3_kodeSalah_pesanJelas", await B.evaluate(() => /tidak cocok/.test($("#lkmsg").textContent)));
  await B.evaluate(() => { $("#lkcode").value = ""; }); await B.type("#lkcode", code.replace(/-/g, "").toLowerCase());
  ok("3_ketikHurufKecil_diformat", await B.evaluate(c => $("#lkcode").value === c, code));
  await B.screenshot({path:__dirname + "/hasil-v69-ketik.png"});
  await B.evaluate(() => { window.__rl = 0; location.reload = () => { window.__rl = 1; }; document.querySelector('[data-act="lkgo"]').click(); }); await sl(3500);
  ok("4_konfirmasiNamaPemilik", await B.evaluate(() => /Ageng/.test($("#ov").textContent) && !!document.querySelector('[data-act="acyes"]')));
  await B.evaluate(() => document.querySelector('[data-act="acyes"]').click()); await sl(1500);
  ok("4_profilTersalin", await B.evaluate(a => RB.me.id === a && RB.me.name === "Ageng", aid));
  ok("5_sekaliPakai_terhapusDiServer", db.prepare("SELECT COUNT(*) n FROM tt").all()[0].n === 0);
  /* kode lewat 15 menit terhapus */
  db.prepare("INSERT INTO tt (k, c, ts) VALUES (?, ?, ?)").run("a".repeat(64), "x", Date.now() - 16 * 60000);
  const r6 = await DIRO.fetch(new Request("https://dir/tautan/ambil", {method:"POST", body:JSON.stringify({k:"a".repeat(64)})}));
  ok("6_kodeKedaluwarsa_ditolak", !(await r6.json()).c);
  ok("7_pengaturanAkun_adaKetikKode", await B.evaluate(() => /data-act="lkin"/.test(acctHTML())));
  ok("8_support", await B.evaluate(() => { const r = supFind("layar mobil tidak bisa scan barcode"); return (Array.isArray(r) ? r[0] : r).id === "tautan"; }));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 500)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
