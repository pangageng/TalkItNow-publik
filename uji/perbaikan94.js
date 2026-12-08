// Uji v94: pesan tumpangan untuk orang lain (Wali & Pemesan saja, tautan jemput/serah, kode serah, foto tersandi, syarat pengemudi).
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
    fs.writeFileSync("/tmp/_wk_t94.mjs", src); const W = await import("/tmp/_wk_t94.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8894, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8894", ["geolocation", "camera", "microphone"]);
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
      /* v97: sensor kantuk tiruan — dianggap sudah aktif agar alur lama tetap teruji */
      window.TINKantuk = {available:() => true, start:() => "ok", stop(){}, quiet(){}, running:() => true}; document.addEventListener("DOMContentLoaded", () => setTimeout(() => { try { KT.run = 1; KT.okTs = Date.now(); } catch(e){} }, 0));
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
    await p.goto(url || "http://localhost:8894/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const LA = -7.9336, LO = 112.6516;
  const A = await phone("A", LA, LO), C = await phone("C", LA - 0.002, LO);
  for (const [P, n] of [[A, "Ani"], [C, "Chiyo"]]) await P.evaluate(async n => { RB.me.name = n; RB.me.phone = n === "Ani" ? "081234567890" : "081298765432"; saveRB(); await dmKeys(); auxTick(); await ambilPos(); }, n);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  const aid = await pid(A), cid = await pid(C);
  for (const P of [A, C]) await P.evaluate(() => { window.__toasts = []; const o = toast; toast = function(s){ window.__toasts.push(String(s)); return o.apply(this, arguments); };
    phPick = async () => { const c = document.createElement("canvas"); c.width = 400; c.height = 300; const g = c.getContext("2d"); g.fillStyle = "#36c"; g.fillRect(0, 0, 400, 300); const b = await new Promise(r => c.toBlob(r, "image/jpeg", .8)); return new File([b], "a.jpg", {type:"image/jpeg"}); }; });
  await C.evaluate(() => { RB.me.veh = {t:"mobil", br:"Toyota", md:"Avanza", mk:"Toyota Avanza", cl:"Putih", pl:"N 1234 AB", cap:4}; RB.me.av = "x"; RB.me.ab = "Sopir Malang"; RB.nm = "chiyo"; RB.me.gd = "l"; RB.me.c0 = Date.now() - 60 * 86400000; RB.drvLocOk = 1; saveRB(); window.__tr = trustOf; trustOf = (pf, rt, d) => pf === undefined || (pf && pf.nm && pf.c0 === RB.me.c0) ? {s:85, miss:[]} : window.__tr(pf, rt, d); });
  const lastT = P => P.evaluate(() => window.__toasts.slice(-1)[0] || "");
  const fill = async (P, o) => P.evaluate(o => { const set = (id, v) => { const e = $(id); e.value = v; e.dispatchEvent(new Event("change", {bubbles:true})); };
    const c = $("#rdoth"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true}));
    set("#othn", o.n); set("#othu", o.u); set("#othhp", o.hp); set("#othc", o.c || ""); set("#othkh", o.kh || ""); set("#othsd", o.sd || "");
    const m = document.querySelector(`input[name="othm"][value="${o.m}"]`); m.checked = true; m.dispatchEvent(new Event("change", {bubbles:true}));
    set("#othsn", o.sn || ""); set("#othst", o.st || ""); set("#othrn", o.rn || ""); set("#othrt", o.rt || ""); }, o);
  const openForm = async (P, to) => { await P.evaluate(to => { view = "ride"; render(); ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Rumah"}; RDF.to = {la:-7.9340, lo:112.6520, t:to}; $("#rdto").value = to; rdRoute(); }, to); await sl(700); await P.evaluate(() => { $("#rdpr").value = "15000"; }); };
  const submit = P => P.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit());
  /* 1. formulir & syarat */
  await openForm(A, "SD Negeri 3");
  ok("1_bagianUntukOrangLain", await A.evaluate(() => !!$("#othbox") && $("#othf").hidden));
  await fill(A, {n:"Raka", u:"anak", hp:"none", c:"kaos merah", sd:"", m:"wali"}); await sl(100);
  ok("1_peringatanAnak", await A.evaluate(() => /penyerah & penerima wajib/.test($("#othwarn").textContent)));
  await submit(A); await sl(300);
  ok("1_sandiWajibTanpaHP", /kata sandi/.test(await lastT(A)) && await A.evaluate(() => !rdMine()));
  await fill(A, {n:"Raka", u:"anak", hp:"none", c:"kaos merah", sd:"Melati", m:"wali"}); await submit(A); await sl(300);
  ok("1_penyerahWajib", /penyerah/.test(await lastT(A)) && await A.evaluate(() => !rdMine()));
  await fill(A, {n:"Raka", u:"anak", hp:"none", c:"kaos merah", kh:"takut gelap", sd:"Melati", m:"wali", sn:"Bu Ani", st:"081234567890", rn:"Bu Guru Sari", rt:"081355500011"}); await submit(A); await sl(2500);
  ok("1_terpasang", await A.evaluate(() => { const m = rdMine(); return !!m && m.oth && m.oth.u === "anak" && RB.rdEx[m.id].oth.nm === "Raka"; }));
  /* 2. iklan umum tanpa data pribadi; pengemudi belum bersedia → terkunci */
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(800);
  ok("2_iklanTanpaNamaSandi", await C.evaluate(() => { const r = Object.values(RIDES).find(r => r.oth); const s = JSON.stringify(r || {}); return !!r && !/Raka|Melati|Guru|0813/.test(s) && r.oth.u === "anak"; }));
  ok("2_tandaDiKartu_terkunci", await C.evaluate(() => { const c = document.querySelector("#rdlist .rdcard") || {}; return /Untuk orang lain/.test(c.textContent || "") && !c.querySelector('[data-act="rdoffer"]') && /Khusus pengemudi yang bersedia/.test(c.textContent); }));
  await C.evaluate(() => { RB.me.drvKid = 1; saveRB(); view = "ride"; render(); }); await sl(300);
  ok("2_bersediaBisaMenawar", await C.evaluate(() => !!document.querySelector('#rdlist [data-act="rdoffer"]')));
  ok("2_syaratTampilDiProfil", await C.evaluate(() => /Akun berumur/.test(drvXHTML()) && /id="pfkid" checked/.test(drvXHTML())));
  /* 3. sepakat → data penumpang hanya ke pengemudi, tautan jemput/serah */
  await tap(C, '#rdlist [data-act="rdoffer"]'); await sl(300); await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300); await tap(A, '[data-act="rdacc"]'); await sl(4000);
  ok("3_pengemudiMenerimaData", await C.evaluate(() => { const g = Object.values(NEG)[0]; return g && g.oth && g.oth.nm === "Raka" && g.oth.sd === "Melati" && g.oth.rt === "081355500011" && /^[0-9a-f]{64}$/.test(g.ch2 || ""); }));
  await A.evaluate(() => othPublish()); await sl(800);
  const tok = await A.evaluate(() => { const g = Object.values(NEG)[0], x = exOth(g.rid); return {j:x.jt.t, s:x.ts2.t, code:g.code, code2:x.code2}; });
  const jget = async t => JSON.parse(await (await DIRO.fetch(new Request("https://dir/tp/jl/d", {method:"POST", body:JSON.stringify({t})}))).text());
  const pj = await jget(tok.j), ps = await jget(tok.s);
  ok("3_tautanJemputKodeJemput", pj.d && pj.d.k === "jemput" && pj.d.code === tok.code && pj.d.pn === "Raka" && pj.d.pl === "N 1234 AB");
  ok("3_tautanSerahKodeSerah", ps.d && ps.d.k === "serah" && ps.d.code === tok.code2 && tok.code2 !== tok.code);
  ok("3_tautanTanpaSandi", !JSON.stringify(pj).includes("Melati") && !JSON.stringify(ps).includes("Melati"));
  ok("3_tombolKirimTautan", await A.evaluate(() => !!document.querySelector('[data-act="othlk"]') && !!document.querySelector('[data-act="othlk2"]') && !!document.querySelector('[data-act="othcard"]')));
  const badW = await (await DIRO.fetch(new Request("https://dir/tp/jl/set", {method:"POST", body:JSON.stringify({t:tok.j, w:"x".repeat(22), d:{k:"jemput", code:"0000"}})}))).status;
  ok("3_tautanTidakBisaDiubahOrangLain", badW === 403);
  /* 4. jemput: penyerah menyerahkan, pengemudi menyebut sandi, kode jemput */
  await tap(A, '[data-act="tjgo"]'); await sl(1500); await tap(C, '[data-act="tjarr"]'); await sl(1500);
  await C.evaluate(() => { view = "ride"; render(); });
  ok("4_sandiDiLayarPengemudi", await C.evaluate(() => /Ucapkan kata sandi/.test(document.body.textContent) && /Melati/.test(($(".othsd") || {}).textContent || "")));
  await DIRO.fetch(new Request("https://dir/tp/jl/ok", {method:"POST", body:JSON.stringify({t:tok.j, f:"s"})}));
  await A.evaluate(() => othPublish()); await sl(500);
  ok("4_pemesanTahuSudahDiserahkan", await A.evaluate(() => { const g = Object.values(NEG)[0]; return !!exOth(g.rid).fs && g.log.some(x => x.e === "oth_s"); }));
  await C.evaluate(c => { $("#tjcode").value = c; }, tok.code); await tap(C, '[data-act="tjstart"]'); await sl(1800);
  ok("4_berangkat", await C.evaluate(() => Object.values(NEG)[0].ph === "jalan"));
  /* 5. tujuan: Selesai wajib kode serah dari penerima */
  await C.evaluate(() => { view = "ride"; render(); }); await sl(200);
  await tap(C, '[data-act="tjend"]'); await sl(500);
  ok("5_selesaiDitolakTanpaKodeSerah", await C.evaluate(() => Object.values(NEG)[0].ph === "jalan") && /Kode serah salah/.test(await lastT(C)));
  ok("5_panduanPenerimaTidakAda", await C.evaluate(() => /Penerima tidak ada di tujuan/.test(document.body.textContent)));
  await C.evaluate(c => { const i = $("#tjcode2"); i.value = c; i.dispatchEvent(new Event("input", {bubbles:true})); }, tok.code2); await sl(400);
  await tap(C, '[data-act="tjend"]'); await sl(1200);
  await C.evaluate(() => { const f = document.querySelector("form[data-tjend]"); if (f){ $("#tjfar").value = "macet"; f.requestSubmit(); } }); await sl(2000);
  ok("5_selesaiDenganKodeSerah", await C.evaluate(() => { const g = Object.values(NEG)[0]; return g.ph === "selesai" && g.log.some(x => x.e === "code2ok"); }));
  /* 6. kartu penumpang tanpa kode; jeda lokasi pengemudi */
  ok("6_kartuTanpaKode", await A.evaluate(t => { const g = Object.values(NEG)[0]; othCardOpen(exOth(g.rid), g); const s = $("#othcardp").textContent; closeShow(); return /Raka/.test(s) && /Bu Guru Sari/.test(s) && !s.includes(t.code) && !s.includes(t.code2) && !/Melati/.test(s); }, tok));
  ok("6_jedaLokasiDiperingatkan", await A.evaluate(() => { const g = Object.values(NEG)[0]; g.ph = "jalan"; g.dl = {la:1, lo:1, ts:Date.now() - 180000}; g.dlWarn = 0; othGapTick(); const r = g.log.some(x => x.e === "dlgap"); g.ph = "selesai"; return r; }));
  /* 7. Pemesan saja: foto tersandi → benarkan → berangkat; foto tiba → sudah sampai → selesai */
  await A.evaluate(() => { Object.keys(NEG).forEach(k => delete NEG[k]); Object.keys(RIDES).forEach(k => delete RIDES[k]); rdSave(); });
  await C.evaluate(() => { Object.keys(NEG).forEach(k => delete NEG[k]); Object.keys(RIDES).forEach(k => delete RIDES[k]); rdSave(); });
  await openForm(A, "Pasar Tumpang"); await fill(A, {n:"Mbah Sri", u:"lansia", hp:"hp", c:"kebaya hijau", sd:"Mawar", m:"pemesan"}); await submit(A); await sl(2500);
  await C.evaluate(() => { view = "ride"; RDTAB = "need"; render(); }); await sl(800);
  await tap(C, '#rdlist [data-act="rdoffer"]'); await sl(300); await C.evaluate(() => document.querySelector("form[data-rdoffer]").requestSubmit()); await sl(2500);
  await A.evaluate(() => { view = "ride"; render(); }); await sl(300); await tap(A, '[data-act="rdacc"]'); await sl(4000);
  await tap(A, '[data-act="tjgo"]'); await sl(1500); await tap(C, '[data-act="tjarr"]'); await sl(1500);
  await C.evaluate(() => { view = "ride"; render(); });
  await tap(C, '[data-act="tjstart"]'); await sl(500);
  ok("7_mulaiMenungguPemesan", await C.evaluate(() => Object.values(NEG)[0].ph === "tiba") && /Menunggu pemesan/.test(await lastT(C)));
  await tap(C, '[data-act="othph"]'); await sl(2500);
  ok("7_fotoTersandiDiServer", await A.evaluate(() => { const g = Object.values(NEG)[0]; return !!g.pcph && g.pcph.w === "pick"; }) && Object.keys(CLOUD).length > 0 && (() => { const b = Object.values(CLOUD).slice(-1)[0]; return !(b[0] === 0xFF && b[1] === 0xD8); })());
  await A.evaluate(() => { view = "ride"; render(); }); await sl(2000);
  ok("7_pemesanMelihatFoto", await A.evaluate(() => { const i = $("#othimg"); return !!i && /^blob:/.test(i.src); }));
  await tap(A, '[data-act="othpcok"]'); await sl(1500);
  await C.evaluate(() => { view = "ride"; render(); }); await tap(C, '[data-act="tjstart"]'); await sl(1800);
  ok("7_berangkatSetelahDibenarkan", await C.evaluate(() => Object.values(NEG)[0].ph === "jalan"));
  await C.evaluate(() => { view = "ride"; render(); }); await tap(C, '[data-act="tjend"]'); await sl(400);
  ok("7_selesaiMenungguPemesan", await C.evaluate(() => Object.values(NEG)[0].ph === "jalan") && /sudah sampai/.test(await lastT(C)));
  await tap(C, '[data-act="othph2"]'); await sl(2500); await A.evaluate(() => { view = "ride"; render(); }); await sl(1500);
  await tap(A, '[data-act="othdrok"]'); await sl(1500);
  await C.evaluate(() => { view = "ride"; render(); }); await tap(C, '[data-act="tjend"]'); await sl(1200);
  await C.evaluate(() => { const f = document.querySelector("form[data-tjend]"); if (f){ $("#tjfar").value = "macet"; f.requestSubmit(); } }); await sl(2000);
  ok("7_selesaiSetelahSampai", await C.evaluate(() => Object.values(NEG)[0].ph === "selesai"));
  /* 8. anak + pemesan saja wajib pengemudi kenalan; kenalan → dikirim langsung, tidak disiarkan */
  await A.evaluate(() => { Object.keys(NEG).forEach(k => delete NEG[k]); Object.keys(RIDES).forEach(k => delete RIDES[k]); rdSave(); });
  await A.evaluate((c, pk) => { RB.ct[c] = {n:"Chiyo", pk}; saveRB(); }, cid, await C.evaluate(() => RB.me.dk.pub));
  await openForm(A, "TK Melati"); await fill(A, {n:"Dek Ayu", u:"anak", hp:"app", sd:"Kenari", m:"pemesan"}); await submit(A); await sl(400);
  ok("8_anakPemesanWajibKenalan", /pengemudi kenalan/.test(await lastT(A)) && await A.evaluate(() => !rdMine()));
  await A.evaluate(c => { const k = $("#othkn"); k.checked = true; k.dispatchEvent(new Event("change", {bubbles:true})); const b = document.querySelector(`input[name="othkp"][value="${c}"]`); b.checked = true; }, cid);
  await A.evaluate(() => { window.__pub = 0; const o = cellPost; }).catch(() => {});
  await submit(A); await sl(3000);
  ok("8_kenalanMenerimaLangsung", await C.evaluate(() => Object.values(RIDES).some(r => r.oth && r.oth.kn === 1 && r.to && r.to.t === "TK Melati")));
  /* 9. halaman tautan dari server */
  { const W = await import("/tmp/_wk_t94.mjs"); const res = await W.default.fetch(new Request("https://x/j?t=" + tok.j), {}); const t = await res.text(); ok("9_halamanTautan", res.status === 200 && /Serah terima/.test(t) && /tp\/jl\//.test(t) && /112/.test(t)); }
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
