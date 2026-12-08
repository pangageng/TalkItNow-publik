// Uji v100: peta sekitar, kepadatan pengemudi, titik ramai, lanjut dari sini, titip keselamatan, penolong, peringatan penguntit.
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
    fs.writeFileSync("/tmp/_wk_t100.mjs", src); const W = W98 = await import("/tmp/_wk_t100.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8890, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8890", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8890/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516), B = await phone("B", -7.9340, 112.6520), C = await phone("C", -7.9345, 112.6525);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; RB.mesh = false; saveRB(); await dmKeys(); auxTick(); await ambilPos();
    window.__rn = []; MESH.notifyRide = (t, x) => window.__rn.push(x); rideChime = () => {}; window.__open = []; window.open = u => window.__open.push(u); NBSCAN = Date.now(); await cellSub(); }, n);
  const pull = P => P.evaluate(async () => { IBP.t = 0; IBP.busy = 0; await inboxPull("uji"); });
  /* 1. sinyal "saya di sini": dibulatkan ± 300 m, membawa peran & bahasa */
  await B.evaluate(() => { RB.drvOn = 1; RB.nbVis = "all"; saveRB(); }); await A.evaluate(() => { RB.nbVis = "all"; saveRB(); });
  await A.evaluate(async () => { await nbBeacon(); }); await B.evaluate(async () => { await nbBeacon(); }); await sl(800);
  const aid = await A.evaluate(() => RB.me.id), bid = await B.evaluate(() => RB.me.id), cid = await C.evaluate(() => RB.me.id);
  ok("1_dibulatkan300m_peran", await B.evaluate(aid => { const x = NB[aid]; return !!x && Math.abs(x.la / .003 - Math.round(x.la / .003)) < 1e-6 && x.acc >= 300 && x.r === "u" && !!x.lg; }, aid) && await A.evaluate(bid => (NB[bid] || {}).r === "d", bid));
  await A.evaluate(() => { RB.fav = [{c:"home", la:lastPos.latitude, lo:lastPos.longitude, n:"Rumah"}]; saveRB(); }); const t0 = await B.evaluate(aid => NB[aid].ts, aid);
  await A.evaluate(async () => { await new Promise(r => setTimeout(r, 20)); await nbBeacon(); }); await sl(600);
  ok("1_dekatRumahTidakDisiarkan", await B.evaluate((aid, t0) => NB[aid].ts === t0, aid, t0));
  await A.evaluate(() => { RB.fav = []; saveRB(); });
  /* 2. kepadatan: kehadiran pengemudi tanpa identitas */
  await B.evaluate(async () => { await dpBeat(); }); await sl(600);
  ok("2_kehadiranTanpaIdentitas", await C.evaluate(bid => { const L = Object.entries(DP); return L.length === 1 && /^d/.test(L[0][0]) && L[0][0] !== bid && !JSON.stringify(L).includes(bid); }, bid));
  ok("2_saranPetakSepi", await B.evaluate(() => { const me = cell5(lastPos.latitude, lastPos.longitude); for (let i = 0; i < 4; i++) DP["dx" + i + "abcdef"] = {c:me, ts:Date.now()};
    RIDES.r100g = {id:"r100g", k:"need", p:"P1", st:"open", fr:{la:lastPos.latitude + .009, lo:lastPos.longitude}, to:{t:"X"}, ts:Date.now()}; view = "ride"; render();
    const t = $(".dnstip"); return dens()[me].c === "r" && !!t && /lebih sepi/.test(t.textContent) && !!t.querySelector('[data-act="dngo"]'); }));
  await tap(B, '.dnstip [data-act="dngo"]');
  ok("2_arahkanPeta", await B.evaluate(() => /maps\/dir/.test(window.__open[0] || "")));
  ok("2_bisaTidakDihitung", await B.evaluate(async () => { RB.dpOff = 1; const n = Object.keys(DP).length; DPK = ""; await dpBeat(); const r = Object.keys(DP).length === n; RB.dpOff = 0; return r; }));
  /* 3. peta sekitar */
  await A.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); }); await sl(300);
  ok("3_pintuDiTabSekitar", await A.evaluate(() => !!document.querySelector('[data-act="nmopen"]') && !!document.querySelector('[data-act="ttopen"]') && !!$("#hlpon")));
  await tap(A, '[data-act="nmopen"]'); await sl(800);
  ok("3_petaTandaOrang", await A.evaluate(() => RP.which === "nbmap" && document.querySelectorAll("#rpmk .nmpin").length >= 1 && !!$("#nmcard") && !document.querySelector('#rdpick [data-act="rpok"]')));
  const mk = await A.evaluate(bid => { const k = (RP.mk || []).find(x => x.t === "p" && x.id === bid); const r = $("#rpmap").getBoundingClientRect(); return k ? {x:r.left + k.x, y:r.top + k.y} : null; }, bid);
  if (mk){ await A.mouse.click(mk.x, mk.y); await sl(200); }
  ok("3_ketukTandaKartu", !!mk && await A.evaluate(() => /Budi/.test($("#nmcard").textContent) && !!$('#nmcard [data-act="nbchat"]')));
  await A.evaluate(() => rpClose());
  /* 4. penolong & titip keselamatan */
  await C.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); }); await sl(200); await tap(C, "#hlpon"); await C.evaluate(() => { const e = $("#hlpon"); if (!e.checked){ e.checked = true; } e.dispatchEvent(new Event("change", {bubbles:true})); }); await sl(800);
  ok("4_penolongSiaga", await A.evaluate(cid => !!HLV[cid] && hlpNear().some(x => x.p === cid), cid) && await C.evaluate(() => RB.helper === 1 && rideBg()));
  await A.evaluate(() => ttpOpen()); await sl(200);
  ok("4_daftarPenolong", await A.evaluate(() => /Citra/.test(document.body.textContent)));
  await tap(A, '[data-act="ttgo"]'); await sl(1200); await pull(C); await sl(800);
  ok("4_penolongDiminta", await C.evaluate(aid => GRD[aid] && GRD[aid].st === "ask" && !!document.querySelector('#ttband [data-act="tgyes"]') && window.__rn.some(x => /meminta Anda menjaga/.test(x)), aid));
  await tap(C, '#ttband [data-act="tgyes"]'); await sl(1000); await pull(A); await sl(1200); await pull(C); await sl(800);
  ok("4_dijaga_lokasiTepat", await A.evaluate(cid => TTP && TTP.guards[cid] && TTP.guards[cid].ok === 1, cid) && await C.evaluate(aid => GRD[aid].st === "on" && Math.abs(GRD[aid].la - (-7.9336)) < .001, aid));
  await A.evaluate(() => { TTP.end = Date.now() - 1000; }); await sl(11000);
  ok("4_waktuHabisDitanya", await A.evaluate(() => TTP.st === "ask" && !!$("#ttask")));
  await A.evaluate(() => { TTP.askT = Date.now() - 6 * 60000; }); await sl(11000); await pull(C); await sl(800);
  ok("4_tidakDijawab_penjagaDiberiTahu", await A.evaluate(() => TTP.st === "alarm") && await C.evaluate(aid => GRD[aid].st === "alarm" && window.__rn.some(x => /tidak menjawab/.test(x)), aid));
  await tap(A, '#ttask [data-act="ttok"]'); await sl(800);
  ok("4_selesaiTerimaKasih", await A.evaluate(() => !TTP && !$("#ttask") && !!document.querySelector('[data-act="ttconf"]')));
  await tap(A, '[data-act="ttconf"]'); await sl(1000); await pull(C); await sl(1000);
  ok("4_lencanaPenolong", await C.evaluate(aid => RB.hlpN === 1 && GRD[aid].st === "done", aid));
  /* 5. turun di titik ramai & lanjut dari sini */
  const kk = await A.evaluate(bid => { const rid = "r100t"; RIDES[rid] = {id:rid, k:"need", p:RB.me.id, st:"done", sv:"orang", fr:{la:-7.93, lo:112.65, t:"A"}, to:{la:-7.9774, lo:112.637, t:"Stasiun"}, ts:Date.now()};
    const k = negKey(rid, bid); NEG[k] = {rid, other:bid, n:"Budi", ph:"jalan", st:"deal", log:[], hist:[{pr:"1"}]}; const c = cell5(-7.9774, 112.637); for (let i = 0; i < 4; i++) DP["dz" + i + "abcdef"] = {c, ts:Date.now()}; rdSave();
    document.body.insertAdjacentHTML("beforeend", `<div id="pp100">${phPanel(NEG[k])}</div>`); return k; }, bid);
  await B.evaluate(aid => { const rid = "r100t"; RIDES[rid] = {id:rid, k:"need", p:aid, st:"done", sv:"orang", fr:{la:-7.93, lo:112.65}, to:{t:"Stasiun"}, ts:Date.now()}; NEG[negKey(rid, aid)] = {rid, other:aid, n:"Andi", ph:"jalan", st:"deal", log:[], hist:[{pr:"1"}]}; KT.run = 1; }, aid);
  ok("5_titikRamaiTampil", await A.evaluate(() => !!document.querySelector('#pp100 [data-act="trask"]') && /4 pengemudi siaga/.test($("#pp100").textContent)));
  await tap(A, '#pp100 [data-act="trask"]'); await sl(1000); await pull(B); await sl(1000);
  ok("5_pengemudiTahuPermintaanTurun", await B.evaluate(aid => { const g = NEG[negKey("r100t", aid)]; return !!g.trq && /minta turun/.test(phPanel(g)) && window.__rn.some(x => /minta turun/.test(x)); }, aid));
  await A.evaluate(k => { NEG[k].ph = "selesai"; $("#pp100").innerHTML = phPanel(NEG[k]); }, kk);
  await tap(A, '#pp100 [data-act="lanjut"]'); await sl(300);
  ok("5_lanjutDariSini", await A.evaluate(() => !!document.querySelector("form[data-rdform]") && $("#rdfr").value === "Stasiun" && RDF.fr && Math.abs(RDF.fr.la + 7.9774) < 1e-6));
  await A.evaluate(() => closeShow());
  /* 6. pengaman penguntit */
  ok("6_peringatanPenguntit", await A.evaluate(() => { const pts = [[-7.9336, 112.6516], [-7.9436, 112.6516], [-7.9536, 112.6516]]; NB.x100 = {n:"Orang Asing", ts:Date.now()};
    for (const [la, lo] of pts){ lastPos = {latitude:la, longitude:lo, accuracy:10}; Object.assign(NB.x100, {la, lo, ts:Date.now()}); stkTick(); } return /terus berada di dekat Anda/.test(document.body.textContent) && !!document.querySelector('[data-act="skblock"]'); }));
  await tap(A, '[data-act="skblock"]');
  ok("6_blokir", await A.evaluate(() => RB.blockP.x100 === 1 && !NB.x100));
  ok("7_sosMenuju", await A.evaluate(() => /ot:Object\.keys\(RB\.sosAllow/.test(sosBeat.toString())));
  ok("9_riwayat", await A.evaluate(async () => { const j = await (await fetch("/riwayat.json")).json(); return j.r[0].v === +APP_VER; }));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
