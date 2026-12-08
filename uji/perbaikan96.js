// Uji v96: cap arah otomatis di foto jalan, arah di peta, foto jemput/tujuan 4 pilihan.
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
    fs.writeFileSync("/tmp/_wk_t96.mjs", src); const W = await import("/tmp/_wk_t96.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8896, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8896", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8896/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  await A.evaluate(async () => { RB.me.name = "Ani"; saveRB(); window.__open = []; window.open = u => { window.__open.push(u); }; });
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  /* HP tiruan: kamera/galeri mengembalikan gambar buatan */
  await A.evaluate(() => { window.__mkFile = async () => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const x = c.getContext("2d"); x.fillStyle = "#6a8"; x.fillRect(0, 0, 800, 600); x.fillStyle = "#357"; x.fillRect(0, 400, 800, 200);
      const b = await new Promise(r => c.toBlob(r, "image/jpeg", .9)); return new File([b], "a.jpg", {type:"image/jpeg", lastModified:Date.now() - 86400000}); };
    window.__pk = []; phPick = async cam => { window.__pk.push(cam ? "cam" : "gal"); return window.__mkFile(); }; });
  /* 1. cap arah */
  ok("1_teksArah", await A.evaluate(() => /Menghadap Timur Laut \(45°\) · NE/.test(wmHdTxt(45)) && wmHdTxt(null) === "Arah tidak diketahui" && wmHdTxt(-1) === "Arah tidak diketahui"));
  ok("1_capSalinanBukanAsli", await A.evaluate(() => { const c = document.createElement("canvas"); c.width = 800; c.height = 600; const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, 800, 600);
    const s = wmStamp(c, {hd:90, t:"Jl. Mawar", ts:Date.now()}); const px = (cv, X, Y) => cv.getContext("2d").getImageData(X, Y, 1, 1).data[0];
    return s !== c && s.width === 800 && s.height === 600 && px(c, 700, 590) === 255 && px(s, 700, 590) < 200 && px(s, 400, 100) === 255; }));
  /* 2. foto jalan: kamera → arah otomatis, tanpa pilihan arah mata angin */
  await A.evaluate(() => { jfSet().lis = "ccbysa"; saveRB(); view = "jalan"; render(); heading = 92; compassStart = () => {}; compassStop = () => {}; }); await sl(300);
  await tap(A, '[data-act="jfcam"]'); await sl(100); await tap(A, '[data-act="jfsrc"][data-v="1"]'); await sl(2500);
  ok("2_arahOtomatis", await A.evaluate(() => JF.cap && JF.cap.hd === 92 && /Menghadap Timur \(92°\)/.test($("#jfbox").textContent)));
  ok("2_tanpaDialArah", await A.evaluate(() => !document.querySelector(".jfdir") && !document.querySelector('[data-act="jfhd"]')));
  ok("2_pratinjauBercap", await A.evaluate(() => /^data:image\/jpeg/.test($("#jfbox .jfprev").src) && !!JF.cap.cv && JF.cap.img !== JF.cap.cv.toDataURL("image/jpeg", .6)));
  ok("2_tempatDariAlamat", await A.evaluate(() => JF.cap.pt && JF.cap.pt.t === "Jalan Lingkar Blimbing Indah"));
  ok("2_tipsAngka8_tombolArahSalah", await A.evaluate(() => /angka 8/.test($("#jfbox").textContent) && /Arah salah\?/.test($('[data-act="jfhdfix"]').textContent)));
  /* 3. arah salah → peta: ketuk ke arah yang difoto / putar */
  const img0 = await A.evaluate(() => JF.cap.img);
  await tap(A, '[data-act="jfhdfix"]'); await sl(500);
  ok("3_petaArah", await A.evaluate(() => RP.which === "jfh" && !!$("#jfharr") && $(".rppin").hidden && /Pakai arah ini/.test($('#rdpick [data-act="rpok"]').textContent) && /Menghadap Timur/.test($("#jfhdval").textContent)));
  await tap(A, '[data-act="jfhrot"][data-v="-15"]'); await sl(100);
  ok("3_putar", await A.evaluate(() => JF.hdTmp === 77 && /77/.test($("#jfharr").style.transform)));
  const pt = await A.evaluate(() => { const m = $("#rpmap").getBoundingClientRect(), a = jfHdAnchor(); return {x:m.left + a.x, y:m.top + a.y}; });
  await A.mouse.click(pt.x, pt.y - 90); await sl(200);
  ok("3_ketukUtara", await A.evaluate(() => JF.hdTmp === 0 || JF.hdTmp === 360));
  await A.mouse.click(pt.x - 90, pt.y); await sl(200);
  ok("3_ketukBarat", await A.evaluate(() => JF.hdTmp === 270));
  await tap(A, '#rdpick [data-act="rpok"]'); await sl(300);
  ok("3_dipakaiDanDicapUlang", await A.evaluate(i0 => !$("#rdpick") && JF.cap.hd === 270 && JF.cap.hdMan === 1 && JF.cap.img !== i0 && /Menghadap Barat \(270°\)/.test($("#jfbox").textContent) && /Diatur di peta/.test($("#jfbox").textContent), img0));
  /* 4. kirim: masuk antrean dengan arah */
  const q0 = await A.evaluate(() => jfQ().length);
  await A.evaluate(() => { JF.cap.manOk = 1; jfUpTick = async () => {}; jfRefresh(); }); await tap(A, '[data-act="jfsend"]'); await sl(800);
  ok("4_antrean", await A.evaluate(async q0 => { const q = jfQ(); const m = q[q.length - 1]; const v = m && await IDB.get("jfq:" + m.id); return q.length === q0 + 1 && m.hd === 270 && m.m === "m" && !!(v && v.b) && JF.step === "menu"; }, q0));
  /* 5. galeri: arah tidak diketahui, boleh dilewati */
  await tap(A, '[data-act="jfcam"]'); await sl(100); await tap(A, '[data-act="jfsrc"][data-v="0"]'); await sl(1500);
  ok("5_galeriTanpaArah", await A.evaluate(() => JF.cap.hd == null && /arah belum diketahui/.test($("#jfbox").textContent) && !/angka 8/.test($("#jfbox").textContent) && /Tunjukkan arah di peta/.test($('[data-act="jfhdfix"]').textContent)));
  await tap(A, '[data-act="jfcancel"]'); await sl(200);
  ok("5_dasborDicap", await A.evaluate(() => /wmStamp\(cv, \{hd/.test(jfDashFix.toString())));
  /* 6. foto jemput/tujuan: 4 pilihan */
  await A.evaluate(() => { view = "home"; render(); ovPlain(rdFormHTML("need")); RDF.fr = {la:-7.9336, lo:112.6516, t:"Jl. Mawar 3"}; RDF.to = null; }); await sl(500);
  await tap(A, '[data-act="rdph"][data-k="f"]'); await sl(200);
  ok("6_empatPilihan", await A.evaluate(() => { const L = [...document.querySelectorAll('#rdphsh [data-act="rdphgo"]')].map(b => b.dataset.v); return L.join() === "cam,gal,jf,sv" && !document.querySelector('#rdphsh [data-v="sv"]').disabled; }));
  await tap(A, '#rdphsh [data-act="rdphx"]'); await tap(A, '[data-act="rdph"][data-k="t"]'); await sl(200);
  ok("6_tanpaTitikTerkunci", await A.evaluate(() => document.querySelector('#rdphsh [data-v="jf"]').disabled && document.querySelector('#rdphsh [data-v="sv"]').disabled && /Tentukan titiknya/.test($("#rdphsh").textContent)));
  await tap(A, '#rdphsh [data-act="rdphx"]');
  ok("6_kembaliMenutup", await A.evaluate(() => { rdphSheet("f"); const r = tinBack(); return r === 1 && !$("#rdphsh") && !!document.querySelector("form[data-rdform]"); }));
  /* kamera: dicap & diunggah */
  await A.evaluate(() => { heading = 45; });
  await tap(A, '[data-act="rdph"][data-k="f"]'); await sl(100); await tap(A, '#rdphsh [data-act="rdphgo"][data-v="cam"]'); await sl(1500);
  ok("6_kameraDiunggah", await A.evaluate(() => /^[0-9a-f]{32}$/.test(RDPH.f) && !!$("#rdphf .phthumb") && !$("#rdphsh") && window.__pk[window.__pk.length - 1] === "cam"));
  /* Street View */
  await tap(A, '#rdphf [data-act="rdphdel"]'); await sl(100);
  ok("6_hapusBersih", await A.evaluate(() => RDPH.f === "" && RDSVA.f === 0 && RDPHC.f === ""));
  await tap(A, '[data-act="rdph"][data-k="f"]'); await sl(100); await tap(A, '#rdphsh [data-act="rdphgo"][data-v="sv"]'); await sl(200);
  ok("6_streetView", await A.evaluate(() => RDSVA.f === 1 && RDPH.f === "" && /Street View terlampir/.test($("#rdphf").textContent)));
  /* foto jalan terdekat (≤150 m) dengan kredit */
  await A.evaluate(() => { const k = (-7.934).toFixed(2) + ":" + (112.652).toFixed(2) + ":" + .004; JF.near[k] = {t:Date.now(), L:[
    {id:"x1", ph:"a".repeat(32), la:-7.9337, lo:112.6517, hd:90, nm:"Budi", ts:Date.now(), up:2, dn:0},
    {id:"x2", ph:"b".repeat(32), la:-7.9400, lo:112.6600, hd:0, nm:"Jauh", ts:Date.now()},
    {id:"x3", ph:"c".repeat(32), la:-7.9336, lo:112.6516, hd:0, nm:"Buruk", ts:Date.now(), dn:5}]}; });
  await tap(A, '[data-act="rdph"][data-k="f"]'); await sl(100); await tap(A, '#rdphsh [data-act="rdphgo"][data-v="jf"]'); await sl(400);
  ok("7_hanyaDekatLayak", await A.evaluate(() => document.querySelectorAll("#rdphjf .rdjfit").length === 1 && /Budi/.test($("#rdphjf").textContent)));
  await tap(A, '#rdphjf [data-act="rdphjf"]'); await sl(200);
  ok("7_dipakaiDenganKredit", await A.evaluate(() => RDPH.f === "a".repeat(32) && RDSVA.f === 0 && /© Budi · CC BY-SA 4.0/.test(RDPHC.f) && /© Budi/.test($("#rdphf").textContent)));
  /* 8. kartu tumpangan: kredit & tombol Street View; data masuk dibersihkan */
  ok("8_kirimMembawaData", await A.evaluate(() => /fphc:\(window\.RDPHC/.test(document.documentElement.innerHTML) && /fsv:\(window\.RDSVA/.test(document.documentElement.innerHTML)));
  ok("8_tombolKartu", await A.evaluate(() => { const h = phBtns({fph:"a".repeat(32), fphc:"© Budi · CC BY-SA 4.0", fr:{la:-7.93, lo:112.65, t:"Jl. A"}, to:{la:-7.97, lo:112.63, t:"Stasiun"}, tsv:1});
    return /© Budi/.test(h) && /data-act="rdsvo"/.test(h) && /Street View tujuan/.test(h) && !/Street View jemput/.test(h); }));
  await A.evaluate(() => { document.body.insertAdjacentHTML("beforeend", phBtns({to:{la:-7.97, lo:112.63, t:"S"}, fr:{la:1, lo:2}, tsv:1}).replace("<button", '<button id="svt"')); }); await tap(A, "#svt"); await sl(100);
  ok("8_bukaStreetView", await A.evaluate(() => window.__open.length === 1 && /map_action=pano/.test(window.__open[0]) && /-7\.970000,112\.630000/.test(window.__open[0])));
  ok("8_kreditDisaring", await A.evaluate(() => phCred('<img src=x onerror=1>"x"') === "img src=x onerror=1x"));
  ok("9_riwayat", await A.evaluate(async () => { const j = await (await fetch("/riwayat.json")).json(); return j.r[0].v === +APP_VER; }));
  ok("9_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 15).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
