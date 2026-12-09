// Uji v107: alur pengemudi seperti di jalan — order berbunyi, ambil, tujuan & navigasi jelas, kabar menjelang & saat tiba.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}; let DIRO = null, DB = null;
const ROOMS = {}; let W98 = null; global.__failKirim = 0;
function mkRoom(){ const st = new Map(); return new W98.Room({storage:{get:async k => st.get(k), put:async (k, v) => { if (typeof k === "object") for (const [x, y] of Object.entries(k)) st.set(x, y); else st.set(k, v); }, setAlarm:async () => {}, getAlarm:async () => null, deleteAll:async () => st.clear()}, getWebSockets:() => [], waitUntil:() => {}, acceptWebSocket:() => {}}, {}); }
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/relay/kirim" || u === "/relay/ambil"){ const qs = new URL(q.url, "http://x").searchParams, room = qs.get("r"); const b = []; q.on("data", c => b.push(c)); q.on("end", async () => {
      if (u.endsWith("kirim") && global.__failKirim){ r.writeHead(503); r.end("{}"); return; }
      const R0 = ROOMS[room] = ROOMS[room] || mkRoom(); const res = await R0.fetch(new Request("https://room" + u.slice(6) + (u.endsWith("ambil") ? "?s=" + (qs.get("s") || 0) : ""), u.endsWith("kirim") ? {method:"POST", body:Buffer.concat(b).toString()} : {}));
      r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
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
    fs.writeFileSync("/tmp/_wk_t107.mjs", src); const W = W98 = await import("/tmp/_wk_t107.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8907, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8907", ["geolocation", "camera", "microphone"]);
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
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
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
    await p.goto(url || "http://localhost:8907/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const has = (P, sel) => P.evaluate(s => !!document.querySelector(s), sel);
  const pull = P => P.evaluate(async () => { IBP.t = 0; IBP.busy = 0; await inboxPull("uji"); });
  const setup = async (P, n, drv) => P.evaluate(async (n, drv) => { RB.me.name = n; RB.mesh = false; if (drv) RB.me.veh = {t:"mobil", mk:"Avanza", cl:"Hitam", pl:"N 1 AB", cap:4}; saveRB(); await dmKeys(); auxTick(); await ambilPos();
    window.TINKantuk = {available:() => true, start(){ setTimeout(() => kantukIn(JSON.stringify({st:"cek_ok", m:"cek"})), 50); return "ok"; }, stop(){}, quiet(){}, restReset(){}, running:() => false, uji(){}}; }, n, drv);
  const ph = (P, other) => P.evaluate(o => { const g = Object.values(NEG).find(x => x.n === o && !negEnd(x)) || Object.values(NEG).filter(x => x.n === o).sort((a, b) => b.ts - a.ts)[0]; return g ? (negEnd(g) ? "AKHIR:" + negEnd(g) : g.st + "/" + (g.ph || "")) : "-"; }, other);
  const until = async (fn, ms) => { const t = Date.now(); while (Date.now() - t < ms){ for (const P of PH) await pull(P).catch(() => {}); if (await fn()) return true; await sl(700); } return false; };
  const order = (P, o) => P.evaluate(async o => { view = "ride"; render(); document.querySelector('[data-act="rdform"][data-k="need"]').click(); await new Promise(r => setTimeout(r, 300));
    $("#rdto").value = o.to; RDF.to = {t:o.to, la:-7.9774, lo:112.637}; if (o.pr) $("#rdpr").value = o.pr; const a = $("#rdatk"); if (a && o.atk === false){ a.checked = false; a.dispatchEvent(new Event("change", {bubbles:true})); }
    document.querySelector("form[data-rdform]").requestSubmit(); await new Promise(r => setTimeout(r, 800)); return !!rdMine(); }, o);
  const cardOf = (P, to) => P.evaluate(to => { view = "ride"; render(); const r = Object.values(RIDES).find(x => x.to && x.to.t === to && x.st === "open"); return r ? {id:r.id, take:!!document.querySelector(`[data-act="rdtake"][data-id="${r.id}"]`), offer:!!document.querySelector(`[data-act="rdoffer"][data-id="${r.id}"]`)} : null; }, to);
  const offer = (P, id, pr) => P.evaluate(async (id, pr) => { document.querySelector(`[data-act="rdoffer"][data-id="${id}"]`).click(); await new Promise(r => setTimeout(r, 400)); const i = document.querySelector("#ropr,#rdopr"); if (i) i.value = pr;
    const f = (i && i.closest("form")) || document.querySelector("#ov form"); f.requestSubmit(); await new Promise(r => setTimeout(r, 500)); return true; }, id, pr);
  const accept = (P, who) => P.evaluate(w => { view = "ride"; render(); const g = Object.values(NEG).find(x => x.n === w && x.st === "open"); if (!g) return "tak ada nego"; const b = document.querySelector(`[data-act="rdacc"][data-k="${CSS.escape(negKey(g.rid, g.other))}"]`); if (!b) return "tak ada tombol terima"; b.click(); return "ok"; }, who);
  const L = []; const lapor = (sk, hasil, ket) => { L.push([sk, hasil, ket]); console.log(`${hasil ? "✅ TUNTAS " : "⛔ GANTUNG"} ${sk} — ${ket}`); };
  let PH = [];
  const fresh = async (names) => { for (const P of PH) await P.close().catch(() => {}); pages.length = 0; Object.keys(hist).forEach(k => delete hist[k]); PH = [];
    for (const [n, drv, la, lo] of names){ const P = await phone(n, la, lo); await setup(P, n, drv); PH.push(P); }
    await sl(3500); return PH; };

  /* S1 harga diisi, Langsung sepakat menyala, pengemudi Ambil */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    const od = await order(A, {to:"Tujuan S1", pr:"25000"}); await sl(1500); const c = await cardOf(B, "Tujuan S1");
    if (c && c.take){ await tap(B, `[data-act="rdtake"][data-id="${c.id}"]`); }
    const ok = await until(async () => (await ph(A, "Budi")) === "deal/jemput" && (await ph(B, "Andi")) === "deal/jemput", 40000);
    lapor("S1 harga+Langsung sepakat → Ambil", ok && c && c.take, `kartu pengemudi: ${JSON.stringify(c)} · akhir: ${await ph(A, "Budi")} | ${await ph(B, "Andi")}`); }
  /* S2 harga diisi, Langsung sepakat DIMATIKAN */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S2", pr:"25000", atk:false}); await sl(1500); const c = await cardOf(B, "Tujuan S2");
    lapor("S2a tanpa Langsung sepakat → pengemudi tidak diberi tombol Ambil", c && !c.take && c.offer, JSON.stringify(c));
    if (c && c.offer){ await offer(B, c.id, "25000"); await until(async () => (await ph(A, "Budi")).startsWith("open"), 15000);
      const a = await accept(A, "Budi"); const ok = await until(async () => (await ph(A, "Budi")) === "deal/jemput" && (await ph(B, "Andi")) === "deal/jemput", 45000);
      lapor("S2b Tawar → penumpang Terima → langsung jemput", ok, `terima: ${a} · akhir: ${await ph(A, "Budi")} | ${await ph(B, "Andi")}`); } }
  /* S3 harga kosong */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S3"}); await sl(1500); const c = await cardOf(B, "Tujuan S3");
    lapor("S3a harga kosong → hanya Tawar", c && !c.take && c.offer, JSON.stringify(c));
    if (c && c.offer){ await offer(B, c.id, "30000"); await until(async () => (await ph(A, "Budi")).startsWith("open"), 15000);
      const a = await accept(A, "Budi"); const ok = await until(async () => (await ph(A, "Budi")) === "deal/jemput" && (await ph(B, "Andi")) === "deal/jemput", 45000);
      lapor("S3b Tawar 30.000 → Terima → jemput", ok, `terima: ${a} · akhir: ${await ph(A, "Budi")} | ${await ph(B, "Andi")}`); } }
  /* S5 dua pengemudi mengambil bersamaan */
  { const [A, B, C] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656], ["Cici", 1, -7.938, 112.654]]);
    await order(A, {to:"Tujuan S5", pr:"25000"}); await sl(1500); const cb = await cardOf(B, "Tujuan S5"), cc = await cardOf(C, "Tujuan S5");
    await Promise.all([tap(B, `[data-act="rdtake"][data-id="${cb.id}"]`), tap(C, `[data-act="rdtake"][data-id="${cc.id}"]`)]);
    const ok = await until(async () => { const b = await ph(B, "Andi"), c = await ph(C, "Andi"); return [b, c].filter(x => x === "deal/jemput").length === 1 && [b, c].some(x => x.startsWith("AKHIR")); }, 45000);
    const b = await ph(B, "Andi"), c = await ph(C, "Andi"); const loser = b.startsWith("AKHIR") ? C : B;
    lapor("S5 dua pengemudi berebut → satu jalan, yang kalah diberi tahu & kartunya ditutup", ok, `Budi: ${b} · Cici: ${c}`); }
  /* S6 penumpang menutup order saat tawaran pengemudi menunggu */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S6"}); await sl(1500); const c = await cardOf(B, "Tujuan S6"); await offer(B, c.id, "30000"); await until(async () => (await ph(A, "Budi")).startsWith("open"), 15000);
    const cx = await A.evaluate(() => { view = "ride"; render(); const b = document.querySelector('[data-act="rdclose"],[data-act="rddel"],[data-act="rdcancel"]'); if (!b) return "tak ada tombol tutup order"; b.click(); return b.dataset.act; });
    const ok = await until(async () => (await ph(B, "Andi")).startsWith("AKHIR"), 30000);
    lapor("S6 penumpang menutup order → tawaran pengemudi ikut berakhir", ok, `tombol: ${cx} · pengemudi: ${await ph(B, "Andi")}`); }
  /* S7 pengemudi membatalkan saat menjemput */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S7", pr:"25000"}); await sl(1500); const c = await cardOf(B, "Tujuan S7"); await tap(B, `[data-act="rdtake"][data-id="${c.id}"]`);
    await until(async () => (await ph(B, "Andi")) === "deal/jemput", 40000);
    await B.evaluate(() => { const g = Object.values(NEG).find(x => x.n === "Andi"); view = "ride"; render(); document.querySelector(`[data-act="tjno"][data-k="${CSS.escape(negKey(g.rid, g.other))}"]`).click(); });
    await sl(600); await B.evaluate(() => { const f = document.querySelector("#ov form"); if (f){ const r = f.querySelector("input[type=radio]"); if (r) r.checked = true; f.requestSubmit(); } else { const b = [...document.querySelectorAll("#ov button")].find(x => /Batal|Ya/.test(x.textContent)); if (b) b.click(); } });
    const ok = await until(async () => (await ph(A, "Budi")).startsWith("AKHIR"), 30000);
    const mine = await A.evaluate(() => { const m = rdMine(); return m ? "order dibuka lagi: " + m.to.t : "order TIDAK dibuka lagi"; });
    lapor("S7a pengemudi batal saat jemput → penumpang tahu", ok, `penumpang: ${await ph(A, "Budi")}`);
    const ag = await A.evaluate(() => { view = "ride"; render(); const b = document.querySelector('.rdnow [data-act="rdagain"]'); if (!b) return "tak ada tombol"; b.click(); return "ok"; }); await sl(1500);
    const again = await A.evaluate(() => { const m = rdMine(); return m ? m.to.t + "/" + m.pr : ""; });
    const seen = await until(async () => !!(await cardOf(B, "Tujuan S7")), 15000);
    lapor("S7b satu tekan «Cari pengemudi lain» → order sama terpasang lagi & terlihat pengemudi", ag === "ok" && again === "Tujuan S7/25000" && seen, `tombol: ${ag} · order: ${again} · terlihat: ${seen}`); }
  /* S8 order kedaluwarsa saat tawaran pengemudi menunggu */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S8"}); await sl(1500); const c = await cardOf(B, "Tujuan S8"); await offer(B, c.id, "30000"); await until(async () => (await ph(A, "Budi")).startsWith("open"), 15000);
    await A.evaluate(() => { const m = rdMine(); m.st = "x"; m.ts = Date.now(); rdPost(m); rdSave(); });
    const ok = await until(async () => (await ph(B, "Andi")).startsWith("AKHIR"), 20000);
    lapor("S8 order kedaluwarsa → tawaran pengemudi ditutup, tidak menunggu", ok, `pengemudi: ${await ph(B, "Andi")}`); }
  /* S9 tombol yang harus ditahan mengatakannya */
  { const A = PH[0]; const t = await A.evaluate(() => { view = "ride"; render(); document.querySelector('[data-act="rdform"][data-k="need"]').click(); $("#rdto").value = "Tujuan S9"; document.querySelector("form[data-rdform]").requestSubmit(); return new Promise(r => setTimeout(() => { view = "ride"; render(); const b = document.querySelector('[data-act="rdcancel"]'); r(b ? b.textContent : "tak ada"); }, 800)); });
    lapor("S9 tombol tutup order bertuliskan «tahan 1 detik»", /tahan 1 detik/.test(t), t); }
  /* S10 ketukan cepat pada tombol berisiko tidak menjalankannya; ditahan baru jalan */
  { const [A, B] = await fresh([["Andi", 0, -7.9336, 112.6516], ["Budi", 1, -7.94, 112.656]]);
    await order(A, {to:"Tujuan S10"}); await sl(1500); const c = await cardOf(B, "Tujuan S10"); await offer(B, c.id, "30000"); await until(async () => (await ph(A, "Budi")).startsWith("open"), 15000);
    const bx = async sel => { await A.evaluate(() => { view = "ride"; render(); }); const h = await A.$(sel); if (!h) return null; await h.evaluate(e => { let d = e.closest("details"); while (d){ d.open = true; d = d.parentElement && d.parentElement.closest("details"); } e.scrollIntoView({block:"center"}); }); return h.boundingBox(); };
    let b = await bx('[data-act="rdrej"]'); if (b) await A.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sl(500);
    const still = (await ph(A, "Budi")).startsWith("open");
    b = await bx('[data-act="rdcancel"]'); if (b) await A.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sl(500);
    const still2 = await A.evaluate(() => !!rdMine());
    b = await bx('[data-act="rdcancel"]'); if (b){ await A.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await A.mouse.down(); await sl(1100); await A.mouse.up(); } await sl(600);
    const gone = await A.evaluate(() => !rdMine());
    lapor("S10 ketuk cepat Tolak/Batalkan iklan tidak menjalankan; ditahan 1 detik menjalankan", still && still2 && gone, `tolak bertahan: ${still} · iklan bertahan: ${still2} · ditahan → tutup: ${gone}`); }
  require("fs").writeFileSync("/tmp/matriks.json", JSON.stringify(L));
  await br.close(); srv.close(); process.exit(L.every(x => x[1]) ? 0 : 1);
})().catch(e => { console.error(e); process.exit(2); });
