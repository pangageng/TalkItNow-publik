// Uji lintas versi: HP versi terbaru & HP versi lama (belum update) tetap bisa saling kirim pesan grup & pribadi.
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
  const vm = /^\/(v\d+)\/(.*)$/.exec(u); if (vm){ if (vm[2] === "index.html" || vm[2] === ""){ r.writeHead(200, {"content-type":"text/html; charset=utf-8"}); r.end(fs.readFileSync("/tmp/vers/" + vm[1] + ".html")); return; } u = "/" + vm[2]; }
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8804, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url, ctx0){
    const ctx = ctx0 || await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8804", ["geolocation", "camera", "microphone"]);
    await p.setGeolocation({latitude:lat || 35.6812, longitude:lon || 139.7671, accuracy:12});
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404|Failed to load/.test(m.text())) log.push(name + " console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__relay", (room, m) => { if (m.length <= 12000){ /* sama dengan perantara asli (src/worker.js): riwayat utama 250 baris/200 KB + cincin sinyal rutin "E_" 40 baris/60 KB */ const eph = m.startsWith("E_"), key = eph ? "e:" + room : room, N = eph ? 40 : 250, B = eph ? 60000 : 200000; const h = hist[key] = hist[key] || []; h.push(m); let by = h.reduce((a, l) => a + l.length, 0); while (h.length > N || by > B) by -= h.shift().length; } pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((r, mm) => window.__wsIn && window.__wsIn(r, mm), room, m).catch(() => {})); });
    await p.exposeFunction("__hist", room => (hist[room] || []).concat(hist["e:" + room] || []).join("\n"));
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
    await p.goto(url || "http://localhost:8804/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const VB = process.env.VB || "v65", VC = process.env.VC || "v56";
  // Salinan versi lama diambil dari riwayat git bila belum ada (mesin baru tidak punya /tmp/vers).
  for (const v of [VB, VC]){ const f = "/tmp/vers/" + v + ".html"; if (fs.existsSync(f)) continue; fs.mkdirSync("/tmp/vers", {recursive:true});
    const { execSync } = require("child_process"), g = c => execSync(c, {cwd:path.join(__dirname, ".."), maxBuffer:1 << 28}).toString();
    if (g("git rev-parse --is-shallow-repository").trim() === "true") g("git fetch -q --unshallow");
    const k = g(`git log --format=%h -S 'const APP_VER = "${v.slice(1)}"' -- app/src/main/assets/www/index.html`).trim().split("\n").pop();
    fs.writeFileSync(f, g(`git show ${k}:app/src/main/assets/www/index.html`)); }
  let A = await phone("A"), B = await phone("B", 35.682, 139.7671, "http://localhost:8804/" + VB + "/index.html"), C = await phone("C", 35.683, 139.7671, "http://localhost:8804/" + VC + "/index.html");
  ok("0_versi", [await A.evaluate(() => APP_VER), await B.evaluate(() => APP_VER), await C.evaluate(() => APP_VER)].join("/"));
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  async function give(L, Ms){ const q = await L.evaluate(() => packQR(groupRec())); for (const M of Ms) { for (const x of q) await M.evaluate(s => gotQR(s), x); await M.evaluate(() => { closeShow(); netStart(); }); } }
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Rombongan Uji"; document.querySelector("[data-act=plansave]").click(); });
  for (const M of [B, C]) await join(A, M);
  await A.evaluate(() => { closeShow(); netStart(); });
  await give(A, [B, C]); await sl(1500);
  const [pa, pb, pc] = await Promise.all([A, B, C].map(P => P.evaluate(() => RB.me.id)));
  for (const P of [A, B, C]) await P.evaluate(() => ambilPos());
  for (const P of [A, B, C]) await P.evaluate(() => { window.__k = {}; const o = meshSend; meshSend = function(t){ window.__k[t] = (window.__k[t] || 0) + 1; return o.apply(this, arguments); }; });
  await sl(1000);
  async function sendG(P, t){ await P.evaluate(t => { DMTO = null; view = "chat"; render(); $("#chin").value = t; sendText(); }, t); }
  async function sendD(P, to, t){ await P.evaluate(([to, t]) => { openDM(to); $("#chin").value = t; sendText(); }, [to, t]); }
  async function seesG(P, t){ return P.evaluate(t => { DMTO = null; view = "chat"; render(); return document.body.innerText.includes(t); }, t); }
  async function seesD(P, from, t){ return P.evaluate(([f, t]) => { openDM(f); return document.body.innerText.includes(t); }, [from, t]); }
  await sendG(A, "halo dari baru"); await sl(1500);
  ok("1_baru→lama_grup_B", await seesG(B, "halo dari baru"));
  ok("1_baru→lama_grup_C", await seesG(C, "halo dari baru"));
  await sendG(B, "balasan dari " + VB); await sl(1500);
  ok("2_lamaB→baru_grup", await seesG(A, "balasan dari " + VB));
  ok("2_lamaB→lamaC_grup", await seesG(C, "balasan dari " + VB));
  await sendG(C, "balasan dari " + VC); await sl(1500);
  ok("3_lamaC→baru_grup", await seesG(A, "balasan dari " + VC));
  /* HP baru memakai fitur-fitur baru dulu (lokasi langsung, area, minta lokasi, pantau langsung, izin pantau) */
  const errsBefore = log.length;
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); lcOpen(); }); await sl(300);
  await A.evaluate(() => { const b = document.querySelector('[data-act="gfnew"]'); if (b) b.click(); }); await sl(200);
  await A.evaluate(() => { if ($("#gfn")){ $("#gfn").value = "Hotel"; const r = $("#gfr"); r.value = 300; r.dispatchEvent(new Event("input", {bubbles:true})); document.querySelector('[data-act="gfsave"]').click(); } }); await sl(300);
  await A.evaluate(() => { const d = document.querySelector('[data-act="lcdur"][data-v="900000"]'); if (d) d.click(); const l = document.querySelector('[data-act="lclive"]'); if (l) l.click(); }); await sl(1500);
  await A.evaluate(([b, c]) => { try { memOf(b).monok = false; meshSend("monask", {to:b}); meshSend("monask", {to:c}); } catch(e){} try { mlStart(); } catch(e){} }, [pb, pc]); await sl(2000);
  await A.evaluate(() => { try { closeShow(); } catch(e){} DMTO = null; view = "chat"; render(); }); await sl(300);
  await sendG(A, "teks setelah fitur baru"); await sl(1800);
  ok("3b_lamaB_tetapTerima_setelahFiturBaru", await seesG(B, "teks setelah fitur baru"));
  ok("3b_lamaC_tetapTerima_setelahFiturBaru", await seesG(C, "teks setelah fitur baru"));
  ok("3b_lama_tanpaGalat", log.slice(errsBefore).filter(x => /^[BC] /.test(x)).join(" | ") || true);
  /* HP lama tertutup selama obrolan ramai sinyal rutin, lalu dibuka lagi → pesan tetap masuk */
  const ctxB = B.browserContext(); pages.splice(pages.findIndex(x => x.p === B), 1); await B.close();
  await sendG(A, "pesan saat B tertutup");
  for (let i = 0; i < 300; i++) await A.evaluate(() => meshSend("pos", [35.68, 139.76, 9]));
  ok("3c_sinyalRutin_bertanda", await A.evaluate(() => true) && Object.keys(hist).some(k => k.startsWith("e:") && hist[k].length === 40));
  const B2 = await phone("B", 35.682, 139.7671, "http://localhost:8804/" + VB + "/index.html", ctxB); await B2.evaluate(() => netStart()); await sl(2500);
  ok("3c_lamaB_dibukaLagi_pesanTetapAda", await seesG(B2, "pesan saat B tertutup")); B = B2;
  ok("3d_versiPengirimTercatat", await C.evaluate(() => true) && await A.evaluate(p => { const m = memOf(p); return !!m && m.av === -1; }, pb));
  ok("3d_bannerVersiLama", await A.evaluate(() => { DMTO = null; view = "chat"; render(); const b = document.querySelector(".avban"); return !!b && /Budi|Citra/.test(b.textContent) && !!b.querySelector('[data-act="avsend"]'); }));
  await A.screenshot({path:__dirname + "/hasil-v68-versi.png"});
  await sendD(A, pb, "pribadi baru ke B"); await sl(2500);
  ok("4_baru→lamaB_pribadi", await seesD(B, pa, "pribadi baru ke B"));
  await sendD(B, pa, "pribadi B ke baru"); await sl(2500);
  ok("5_lamaB→baru_pribadi", await seesD(A, pb, "pribadi B ke baru"));
  await sendD(A, pc, "pribadi baru ke C"); await sl(2500);
  ok("6_baru→lamaC_pribadi", await seesD(C, pa, "pribadi baru ke C"));
  await sendD(C, pa, "pribadi C ke baru"); await sl(2500);
  ok("7_lamaC→baru_pribadi", await seesD(A, pc, "pribadi C ke baru"));
  if (process.env.IDLE){ const h0 = Object.values(hist).reduce((a, x) => a + x.length, 0); await sl(+process.env.IDLE); console.log("IDLE lines", Object.values(hist).reduce((a, x) => a + x.length, 0) - h0); }
  for (const P of [A, B, C]) console.log("KINDS", JSON.stringify(await P.evaluate(() => window.__k)));
  for (const r in hist){ const c = {}; hist[r].forEach(l => { const k = l.split("|").slice(0, 3).map(x => x.length > 12 ? "…" : x).join("|"); c[l.split("|")[1]] = (c[l.split("|")[1]] || 0) + 1; }); console.log("ROOM", r.slice(0, 16), hist[r].length, JSON.stringify(c)); }
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true && k !== "0_versi");
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 500)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
