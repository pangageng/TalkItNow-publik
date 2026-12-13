// Uji v95: riwayat pembaruan, apa yang baru, ringkasan sesudah diperbarui, pasang versi sebelumnya.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/tp/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const o = JSON.parse(Buffer.concat(b).toString() || "{}"); let out = {ok:1};
      if (u === "/dir/daftar") DIR[o.h + o.pid] = o; else if (u === "/dir/hapus") Object.keys(DIR).forEach(k => { if (DIR[k].pid === o.pid) delete DIR[k]; }); else if (u === "/dir/cari") out = {r:Object.values(DIR).filter(x => (o.h || []).includes(x.h))};
      r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify(out)); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
    fs.writeFileSync("/tmp/_wk_t95.mjs", src); const W = await import("/tmp/_wk_t95.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8895, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8895", ["geolocation", "camera", "microphone"]);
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
      window.__upd = []; window.TINApp = {update(u){ window.__upd.push("u"); }, cancel(){ window.__upd.push("c"); }, busy(){ return false; }};
      const rf = window.fetch.bind(window);
      window.fetch = async (u, o) => { u = String(u); if (u.includes("/rute?")) return {ok:true, json: async () => Object.assign({km:4.8, mn:13, g:[[-7.9336, 112.6516], [-7.9774, 112.637]]}, u.includes("alt=1") ? {alt:[{km:5.6, mn:15, g:[[-7.9336, 112.6516], [-7.95, 112.66], [-7.9774, 112.637]]}]} : {})};
        if (u.includes("/geo/balik")) return {ok:true, json: async () => ({s:"Jalan Lingkar Blimbing Indah", n:"Jalan Lingkar Blimbing Indah, Malang"})};
        if (u.includes("/kurs")) return {ok:true, json: async () => ({r:{USD:1, IDR:16000, JPY:150, THB:35}})};
        if (u.includes("/terjemah")){ const j = JSON.parse(o.body); return {ok:true, json: async () => ({t:"[" + j.g + "] " + j.t})}; }
        if (u.includes("/geo/cari")) return {ok:true, json: async () => ([{n:"Stasiun Malang Kota Baru, Klojen, Malang", la:-7.9774, lo:112.637}])};
        if (u.includes("riwayat.json")) return window.__rw ? {ok:true, json: async () => window.__rw} : rf("/riwayat.json"); if (u.includes("/unduh/lama/daftar.json")) return {ok:true, json: async () => ({r:[{v:94, f:"TalkItNow-v94.apk", mb:11}]})}; if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3 || window.__off){ if (window.__off){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); setTimeout(() => this.onclose && this.onclose(), 50); } return; } this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ if (window.__off) return; window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
      /* Bluetooth/Wi-Fi tiruan, perilakunya seperti Mesh.java: baris diterima tetangga lalu baris umum diteruskan (estafet) */
      const seen = new Set();
      window.TINMesh = {available:() => true, start(){}, stop(){}, notify(){}, peers:() => 0, send(l){ seen.add(l.split("|")[0]); window.__meshOut(l); }};
      window.__meshRecv = l => { const id = l.split("|")[0]; if (seen.has(id)) return; seen.add(id); window.meshIn(l, "near"); if (l.split("|")[1] === "pub") window.__meshOut(l); };
    });
    await p.goto(url || "http://localhost:8895/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  await A.evaluate(async () => { RB.me.name = "Ani"; saveRB(); });
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  /* 1. riwayat pembaruan di Pengaturan → Tentang */
  ok("1_entriDiTentang", await A.evaluate(() => /Riwayat pembaruan/.test(setPageHTML("about")) && setPageHTML("about").includes("Versi Anda: " + APP_VER)));
  await A.evaluate(() => rwOpen()); await sl(1500);
  ok("1_daftarLengkap", await A.evaluate(() => { const t = $("#rwl").textContent; return /v95/.test(t) && /v17/.test(t) && /v1–16/.test(t) && document.querySelectorAll("#rwl .rwv").length >= 79; }));
  ok("1_versiSayaDitandai", await A.evaluate(() => (($("#rwl .rwv.me") || {}).textContent || "").includes("v" + APP_VER) && /versi Anda/.test($("#rwl .rwv.me").textContent)));
  ok("1_tandaPenting", await A.evaluate(() => [...document.querySelectorAll("#rwl .rwv")].some(v => /v92/.test(v.textContent) && /Penting/.test(v.textContent))));
  await A.evaluate(() => { const q = $("#rwq"); q.value = "Arab"; q.dispatchEvent(new Event("input")); }); await sl(100);
  ok("1_cari", await A.evaluate(() => { const L = document.querySelectorAll("#rwl .rwv"); return L.length >= 1 && L.length < 10 && [...L].some(x => /v67/.test(x.textContent)) && [...L].every(x => /Arab/.test(x.textContent)); }));
  /* 2. pasang versi sebelumnya */
  ok("2_versiLamaDanLangkah", await A.evaluate(() => /v94/.test($("#rwold").textContent) && !!document.querySelector('#rwold a[href$="/unduh/lama/TalkItNow-v94.apk"]') && /Hapus aplikasi TalkItNow/.test($("#rwold").textContent) && /cadangan bersandi/.test($("#rwold").textContent)));
  await tap(A, '[data-act="rwacct"]'); await sl(300);
  ok("2_bukaCadangan", await A.evaluate(() => view === "lang" && setPg === "acct"));
  /* 3. apa yang baru sebelum memperbarui */
  await A.evaluate(() => { const V = +APP_VER; window.__rw = {r:[{v:V + 2, d:"2026-12-20", p:[["✨", "Fitur A", "Feature A"]]}, {v:V + 1, d:"2026-12-15", k:1, p:[["🛡️", "Perbaikan keamanan B", "Safety fix B"], ["🐞", "Perbaikan C", "Fix C"]]}].concat(RWLC.r)}; updV = V + 2; view = "home"; render(); }); await sl(200);
  await tap(A, "[data-act=appupd]"); await sl(800);
  ok("3_kartuApaYangBaru", await A.evaluate(() => { const t = $("#ov").textContent; return t.includes("Yang baru di versi " + (+APP_VER + 2)) && /perbaikan penting/.test(t) && /Perbaikan keamanan B/.test(t) && /Fitur A/.test(t) && /2 pembaruan/.test(t); }));
  ok("3_belumMengunduh", await A.evaluate(() => window.__upd.length === 0));
  ok("3_keamananPalingAtas", await A.evaluate(() => /Perbaikan keamanan B/.test(document.querySelector(".rwnew li").textContent)));
  await tap(A, '[data-act="rwgo"]'); await sl(300);
  ok("3_perbaruiSekarang", await A.evaluate(() => window.__upd.join("") === "u" && $("#ov").hidden));
  await A.evaluate(() => { updBtnSet(T("updPct").replace("{p}", 12)); }); await tap(A, "[data-act=appupd]"); await sl(300);
  ok("3_saatMengunduhTanpaKartu", await A.evaluate(() => $("#ov").hidden));
  /* 4. ringkasan sesudah diperbarui (sekali saja) */
  await A.evaluate(() => { RB.verSeen = 93; saveRB(); window.__rw = null; });
  await A.reload({waitUntil:"load"}); await sl(3500);
  ok("4_ringkasanSekali", await A.evaluate(() => { const b = $("#rwdone"); return !!b && b.textContent.includes("Sudah versi " + APP_VER) && b.querySelectorAll("li").length >= 2 && RB.verSeen === +APP_VER; }));
  await tap(A, '[data-act="rwdonex"]'); await sl(100);
  await A.reload({waitUntil:"load"}); await sl(3500);
  ok("4_tidakMunculLagi", await A.evaluate(() => !$("#rwdone")));
  await A.evaluate(() => { delete RB.verSeen; saveRB(); }); await A.reload({waitUntil:"load"}); await sl(3500);
  ok("4_pasangBaruTanpaRingkasan", await A.evaluate(() => !$("#rwdone") && RB.verSeen === +APP_VER));
  ok("5_supportTahu", await A.evaluate(() => SUPKB.some(k => k.id === "riwayat")));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
