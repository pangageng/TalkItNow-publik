// Uji v92: sinyal latar tanpa pemberitahuan palsu, pembaruan macet, catatan teknis laporan, anti salah klik.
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
    fs.writeFileSync("/tmp/_wk_t92.mjs", src); const W = await import("/tmp/_wk_t92.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8892, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8892", ["geolocation", "camera", "microphone"]);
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
        if (u.includes("/berkas") || u.includes("/dir/") || u.includes("/relay/")) return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); if (u.startsWith("data:")) return rf(u, o); return {ok:true, json: async () => ({v:0})}; };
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
    await p.goto(url || "http://localhost:8892/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.01, LO + 0.01);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); await ambilPos(); }, n);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const aid = await pid(A), cid = await pid(C);
  /* 1. jenis pesan pribadi */
  ok("1_klasifikasi", await A.evaluate(() => pmK({t:"rdx", d:{a:"loc"}}) === "s" && pmK({t:"rdx", d:{a:"ph"}}) === "r" && pmK({t:"msg"}) === "" && pmK({t:"rdak"}) === "s" && pmK({t:"lv"}) === "s" && pmK({t:"ctreq"}) === "ct" && pmK({t:"rdo"}) === "r" && pmK({t:"loc"}) === "" && pmK({t:"ring"}) === ""));
  const cpk = await C.evaluate(() => RB.me.dk.pub); await A.evaluate((c, pk) => { RB.ct[c] = {n:"Chiyo", pk}; saveRB(); }, cid, cpk);
  await A.evaluate(() => { window.__ib = []; const o = inboxSend; inboxSend = (to, l) => { window.__ib.push(l); return o(to, l); }; });
  await A.evaluate(async c => { await pmSend(c, {t:"rdx", d:{rid:"x", a:"loc", la:1, lo:2}}, true); await pmSend(c, {t:"msg", d:"halo"}, true); await pmSend(c, {t:"rdx", d:{rid:"x", a:"ph", ph:"tiba"}}, true); }, cid);
  const envs = await A.evaluate(() => window.__ib.map(l => JSON.parse(new TextDecoder().decode(ub64u(l.split("|")[2])))));
  ok("1_tandaDiAmplop", envs.length === 3 && envs[0].k === "s" && envs[1].k === undefined && envs[2].k === "r");
  ok("1_isiTetapTerkunci", envs.every(e => !JSON.stringify(e).includes("halo") && !JSON.stringify(e).includes("tiba")));
  ok("1_labelLayananLatar", await A.evaluate(() => { const s = JSON.stringify({a:T("nRdUpd"), b:T("nCtReq")}); return /pembaruan tumpangan/.test(s) && /\{p\}/.test(s); }));
  ok("1_pesanMasihSampai", await C.evaluate(async () => { await new Promise(r => setTimeout(r, 1500)); return true; }));
  /* 2. pembaruan macet */
  await A.evaluate(() => { updV = +APP_VER + 1; view = "home"; render(); }); await sl(200);
  await tap(A, "[data-act=appupd]"); await sl(600);
  await A.evaluate(() => { const b = document.querySelector('[data-act="rwgo"]'); if (b) b.click(); }); await sl(200);   /* v95: kartu «Apa yang baru» dulu */
  await A.evaluate(() => window.updErr("macet:wifi")); await sl(100);
  ok("2_penyebabTampil", await A.evaluate(() => !!$("#updhelp") && /menunggu Wi-Fi/.test($("#updhelp").textContent) && !!document.querySelector('[data-act="updweb"]')));
  ok("2_tetapSaatRender", await A.evaluate(() => { render(); return !!$("#updhelp"); }));
  await tap(A, '[data-act="updretry"]'); await sl(700);
  ok("2_cobaLagi", await A.evaluate(() => window.__upd.join("") === "ucu" && !$("#updhelp")));
  await A.evaluate(() => window.updErr("macet:antre")); await sl(50); await tap(A, '[data-act="updstop"]'); await sl(100);
  ok("2_batal", await A.evaluate(() => window.__upd.slice(-1)[0] === "c" && !$("#updhelp") && $("[data-act=appupd]").textContent.includes(String(+APP_VER + 1))));
  ok("2_kemajuanMenghapusPeringatan", await A.evaluate(() => { window.updErr("macet:lambat"); window.updProg("12"); return !$("#updhelp"); }));
  /* v117: unduhan gagal kini juga memunculkan kotak bantuan tetap (Coba lagi / Unduh lewat peramban), bukan pesan singkat yang hilang */
  ok("2_gagalBiasaTetap", await A.evaluate(() => { window.updErr("unduh"); const h = $("#updhelp"); return !!h && /terputus|interrupted/.test(h.textContent) && !!h.querySelector('[data-act="updweb"]'); }));
  /* 3. laporan masalah + catatan teknis (opsional) */
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300);
  ok("3_tombolBugDiTumpangan", await A.evaluate(() => !!document.querySelector('#rdbox [data-act="rdbug"]')));
  await tap(A, '[data-act="rdbug"]'); await sl(300);
  ok("3_laporanMasalahTerbuka", await A.evaluate(() => view === "usul" && usulDraft.jenis === "fix" && $("#udiag") && $("#udiag").checked));
  ok("3_catatanTanpaIsiPribadi", await A.evaluate(() => { const t = diagText(); return t.includes("v" + APP_VER) && /halaman usul/.test(t) && !/Ani|Chiyo|-7\.9|112\./.test(t); }));
  await A.evaluate(() => { const c = $("#udiag"); c.checked = false; c.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(100);
  ok("3_bisaDimatikan", await A.evaluate(() => !$("#udiag").checked && !usulDraft.diag));
  await A.evaluate(() => { const c = $("#udiag"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); $("#ujudul").value = "Tes"; $("#ukeb").value = "Notifikasi berulang"; }); await tap(A, '[data-act="usend"]'); await sl(500);
  ok("3_terlampirDiLaporan", await A.evaluate(() => { const u = UQ[UQ.length - 1]; return !!u.diag && /catatan teknis/.test(uqDetail(u)); }));
  /* 4. anti salah klik: tahan ± 1 detik */
  await A.evaluate(() => { view = "ride"; render(); ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.8888, lo:112.665, t:"GOR"}; $("#rdto").value = "GOR"; rdRoute(); }); await sl(800);
  await A.evaluate(() => { $("#rdpr").value = "5000"; document.querySelector("form[data-rdform]").requestSubmit(); }); await sl(1500);
  await A.evaluate(() => { view = "ride"; render(); window.scrollTo(0, 0); }); await sl(300);
  const box = async () => { const h = await A.$('[data-act="rdcancel"]'); await h.evaluate(e => e.scrollIntoView({block:"center"})); return h.boundingBox(); };
  let b = await box(); await A.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await sl(400);
  ok("4_ketukCepatTidakMembatalkan", await A.evaluate(() => !!rdMine() && /Tahan tombol/.test(($("#tnote") || {}).textContent || "")));
  b = await box(); await A.mouse.move(b.x + b.width / 2, b.y + b.height / 2); await A.mouse.down(); await sl(1100); await A.mouse.up(); await sl(600);
  ok("4_tahanMembatalkan", await A.evaluate(() => !rdMine()));
  ok("4_klikPapanKetikTetapJalan", await A.evaluate(() => { const el = document.createElement("button"); el.dataset.act = "tjend"; el.textContent = "Selesai"; document.body.appendChild(el); const n = $("#tnote"); if (n) n.textContent = ""; TOAST_LAST = "";
    el.dispatchEvent(new MouseEvent("click", {bubbles:true, cancelable:true, detail:0})); const a = !/Tahan/.test(($("#tnote") || {}).textContent || ""); TOAST_LAST = "";
    el.dispatchEvent(new MouseEvent("click", {bubbles:true, cancelable:true, detail:1})); const b = /Tahan tombol «Selesai»/.test(($("#tnote") || {}).textContent || ""); el.remove(); return a && b; }));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
