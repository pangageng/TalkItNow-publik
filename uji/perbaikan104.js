// Uji v104: perjalanan berakhir tidak menumpuk — status jelas, Riwayat, kedaluwarsa otomatis, hapus.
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
    fs.writeFileSync("/tmp/_wk_t104.mjs", src); const W = await import("/tmp/_wk_t104.mjs"), { DatabaseSync } = require("node:sqlite"); DB = new DatabaseSync(":memory:");
    DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = DB.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8804, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8804", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8804/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const A = await phone("A", -7.9336, 112.6516);
  const tap = (P, sel) => P.evaluate(s => { const e = document.querySelector(s); if (!e) throw new Error("tak ada " + s); e.click(); }, sel);
  await A.evaluate(() => {
    const me = RB.me.id, H = 3600e3, now = Date.now();
    const mk = (id, k, p, to) => { RIDES[id] = {id, k, p, n:"Pengguna " + id, fr:{t:"Rumah", la:-7.93, lo:112.65}, to:{t:to, la:-7.97, lo:112.63}, ppl:1, pr:"500", ts:now - 3 * H, seen:now, st:"done"}; };
    mk("r1", "need", me, "Stasiun Kota Baru"); mk("r2", "need", me, "Alun-alun"); mk("r3", "give", "pB", "Pasar Besar"); mk("r4", "need", "pC", "Kampus"); mk("r5", "need", me, "Terminal Arjosari"); mk("r6", "need", me, "Bandara");
    const g = (rid, other, n, o) => { NEG[negKey(rid, other)] = Object.assign({rid, other, n, hist:[{by:"them", pr:"500", note:"", ts:o.ts}], pr:"500"}, o); };
    g("r1", "pM", "Marifah Nurjannah", {st:"deal", ph:"batal", phTs:now - 2 * H, ts:now - 2 * H, rated:5, log:[{e:"ph_tinjau", ts:now - 3 * H}, {e:"ph_batal", ts:now - 2 * H}]});
    g("r2", "pD", "Dodi", {st:"deal", ph:"selesai", phTs:now - 2 * 60000, ts:now - 2 * 60000});
    g("r3", "pB", "Budi", {st:"open", ts:now - 25 * H});
    g("r4", "pC", "Citra", {st:"deal", ph:"tinjau", phTs:now - 13 * H, ts:now - 13 * H});
    g("r5", "pE", "Eko", {st:"deal", ph:"jalan", phTs:now - 13 * H, ts:now - 13 * H});
    g("r6", "pF", "Fajar", {st:"deal", ph:"batal", phTs:now - 31 * 24 * H, ts:now - 31 * 24 * H, endT:now - 31 * 24 * H});
    rdSave(); view = "ride"; render(); });
  await sl(400);
  const S = () => A.evaluate(() => { const box = $("#rdbox"), hist = box.querySelector(".rdhist"), top = box.cloneNode(true); top.querySelectorAll(".rdhist").forEach(x => x.remove());
    const card = n => [...box.querySelectorAll(".rdneg")].find(c => c.querySelector(".rdhd b").textContent === n);
    return {top:top.textContent, hist:hist ? hist.textContent : "", histN:hist ? hist.querySelectorAll(".rdneg").length : 0, html:(n) => 0,
      m:(c => c ? {inHist:!!c.closest(".rdhist"), txt:c.textContent, ring:!!c.querySelector('[data-act="rdring"],[data-act="rdcall"],[data-act="locopen"]'), del:!!c.querySelector('[data-act="negdel"]'), step:!!c.querySelector(".tjstep")} : null)(card("Marifah Nurjannah")),
      d:(c => c ? {inHist:!!c.closest(".rdhist"), rate2:!!c.querySelector('[data-act="rtopen"],[data-act="rdratego"]'), ring:!!c.querySelector('[data-act="rdring"]'), txt:c.textContent} : null)(card("Dodi")),
      b:(c => c ? {inHist:!!c.closest(".rdhist"), txt:c.textContent} : null)(card("Budi")),
      c:(c => c ? {inHist:!!c.closest(".rdhist"), txt:c.textContent, act:!!c.querySelector('[data-act="tjgo"]')} : null)(card("Citra")),
      e:(c => c ? {inHist:!!c.closest(".rdhist"), inNow:!!c.closest(".rdnow")} : null)(card("Eko")),
      f:!!card("Fajar"), fNeg:Object.values(NEG).some(x => x.n === "Fajar") }; });
  let s = await S();
  ok("1_batalLama_diRiwayat", !!s.m && s.m.inHist && /Dibatalkan oleh Anda — tidak berlaku lagi/.test(s.m.txt) && /Tidak ada yang perlu dilakukan/.test(s.m.txt));
  ok("1_batalLama_tanpaTombolAktif", !!s.m && !s.m.ring && !s.m.step && s.m.del);
  ok("1_batalLama_tidakDiAtas", !/Marifah/.test(s.top));
  ok("2_baruSelesai_diAtas_bisaDinilai", !!s.d && !s.d.inHist && s.d.rate2 && !s.d.ring && /Selesai — perjalanan sudah berakhir/.test(s.d.txt));
  ok("3_tawaranBasi24j_kedaluwarsa", !!s.b && s.b.inHist && /Kedaluwarsa/.test(s.b.txt));
  ok("4_sepakatTakDimulai13j_kedaluwarsa", !!s.c && s.c.inHist && /Kedaluwarsa/.test(s.c.txt) && !s.c.act);
  ok("5_perjalananJalan_tetapAktif", !!s.e && s.e.inNow && !s.e.inHist);
  ok("6_lebih30hari_terhapus", !s.f && !s.fNeg);
  ok("7_judulRiwayat", /Riwayat \(3\)/.test(s.hist) && s.histN === 3);
  await A.screenshot({path:"/tmp/v104_ride.png", fullPage:true}); await A.evaluate(() => { $(".rdhist").open = true; $(".rdhist").scrollIntoView(); }); await sl(200); const hb = await A.$(".rdhist"); await hb.screenshot({path:"/tmp/v104_hist.png"}); await A.evaluate(() => { $(".rdhist").open = false; });
  /* nilai Dodi → pindah ke riwayat */
  await A.evaluate(() => { const g = Object.values(NEG).find(x => x.n === "Dodi"); g.rated = 5; rdSave(); rdRefresh(); }); await sl(100);
  s = await S(); ok("8_setelahDinilai_keRiwayat", !!s.d && s.d.inHist && /Riwayat \(4\)/.test(s.hist));
  /* hapus Marifah */
  await A.evaluate(() => { $(".rdhist").open = true; }); await tap(A, '.rdneg.he-batal [data-act="negdel"]'); await sl(200);
  s = await S(); ok("9_hapus", !s.m && !Object.values(await A.evaluate(() => Object.values(NEG).map(x => x.n))).includes("Marifah Nurjannah"));
  ok("10_latarTidakTerusAktifKarenaBasi", await A.evaluate(() => { const L = Object.values(NEG).filter(x => x.n !== "Eko"); return L.every(x => negEnd(x)); }));
  ok("11_bertahanSetelahMuatUlang", await A.evaluate(() => { const o = JSON.parse(localStorage.getItem("bt_neg") || "{}"); return Object.values(o).filter(x => x.exp).length === 2; }));
  /* lokasi: penumpang memasang order, calon pengemudi yang baru membuka papan langsung melihatnya */
  const B = await phone("B", -7.9340, 112.6520), C = await phone("C", -7.9345, 112.6525);
  await B.evaluate(() => { view = "ride"; render(); }); await sl(800);
  await tap(B, '[data-act="rdform"][data-k="need"]'); await sl(400);
  ok("20_jumlahOrangTidakDobel", await B.evaluate(() => !!$("#rdga") && getComputedStyle($("#rdppl")).display === "none"));
  await B.evaluate(() => { $("#rdga").value = "3"; $("#rdga").dispatchEvent(new Event("change", {bubbles:true})); $("#rdgc").value = "1"; $("#rdgc").dispatchEvent(new Event("change", {bubbles:true})); $("#rdto").value = "Stasiun Kota Baru"; });
  await B.evaluate(() => { const f = document.querySelector('form[data-rdform="need"]'); f.requestSubmit ? f.requestSubmit() : f.dispatchEvent(new Event("submit", {cancelable:true, bubbles:true})); }); await sl(1500);
  ok("21_rombongan4orang", await B.evaluate(() => { const m = rdMine(); return !!m && m.ppl === 4; }));
  await C.evaluate(() => { view = "ride"; render(); }); let seenC = false; for (let i = 0; i < 20 && !seenC; i++){ await sl(300); seenC = await C.evaluate(() => /Stasiun Kota Baru/.test(($("#rdbox") || {}).textContent || "")); }
  ok("22_papanBaruDibuka_langsungMelihatOrder", seenC && await C.evaluate(() => nbCells.length > 0 && !!lastPos && !$(".rdloc")));
  const D = await phone("D", -7.9341, 112.6521);
  await D.evaluate(() => { navigator.geolocation.getCurrentPosition = (s, f) => setTimeout(() => f({code:1, message:"ditolak"}), 50); navigator.geolocation.watchPosition = (s, f) => { setTimeout(() => f({code:1}), 50); return 1; }; }); await sl(3000);
  await D.evaluate(() => { lastPos = null; lastPosT = 0; nbCells = []; RDLOC = 0; navigator.geolocation.getCurrentPosition = (s, f) => setTimeout(() => f({code:1, message:"ditolak"}), 50); navigator.geolocation.watchPosition = (s, f) => { setTimeout(() => f({code:1}), 50); return 1; }; view = "ride"; render(); });
  let tipD = false; for (let i = 0; i < 110 && !tipD; i++){ await sl(300); tipD = await D.evaluate(() => !!$(".rdloc [data-act=rdlocon]") && /Lokasi tidak didapat/.test($(".rdloc").textContent)); }
  console.log("D", await D.evaluate(() => JSON.stringify({RDLOC, lp:!!lastPos, c:nbCells.length, loc:($(".rdloc")||{}).textContent, net:($("#rdnet")||{}).textContent})));
  ok("23_tanpaLokasi_diberiTahuJujur", tipD && await D.evaluate(() => !/Tersambung/.test($("#rdnet").textContent) || !!$(".rdloc")));
  /* aksi tombol yang dulu bertabrakan */
  ok("30_hapusStatus_tidakDitelanSinggahan", await A.evaluate(() => { view = "home"; render(); RB.myst = [{id:"s1", t:"uji", ts:Date.now()}]; STV = {list:RB.myst, i:0, t:0}; RDF.sg = [{t:"x"}];
    const b = document.createElement("button"); b.dataset.act = "stdel"; document.body.appendChild(b); b.click(); b.remove(); return (RB.myst || []).length === 0 && RDF.sg.length === 1; }));
  ok("31_berhentiMendengar_tidakMematikanBagiLokasi", await A.evaluate(() => { RB.locOK = "all"; const b = document.createElement("button"); b.dataset.act = "lnstop"; document.body.appendChild(b); b.click(); b.remove(); return RB.locOK === "all"; }));
  const mic = await A.evaluate(() => { view = "home"; render(); window.__ov = 0; window.__cv = 0; const o1 = openVoice, o2 = cvOpen; openVoice = function(){ window.__ov++; }; cvOpen = function(){ window.__cv++; };
    const b = document.querySelector('[data-act="cblisten"]'); if (b) b.click(); const r = [window.__ov, window.__cv]; openVoice = o1; cvOpen = o2; return r; });
  console.log("MIC", mic); ok("32_mic_satuJalan", mic[0] + mic[1] === 1);
  /* telepon pribadi: penerima melihat nama penelepon, bukan "Telepon grup dari .." */
  const ring = await C.evaluate(() => { gcIn({f:"pAni1234", n:"", ts:Date.now(), d:{cid:"c" + Date.now(), ck:"k", t:"Ani", one:1, to:[RB.me.id]}}); const t = document.body.innerText; try { gcDecline(); } catch(e){} return t; });
  ok("33_teleponPribadi_namaPenelepon", /Telepon dari Ani/.test(ring) && !/Telepon grup dari/.test(ring));
  ok("99_tanpaGalat", log.filter(l => /ERROR/.test(l)).length === 0);
  console.log(JSON.stringify(R, null, 1)); console.log(log.slice(0, 10).join("\n"));
  const bad2 = Object.entries(R).filter(([k, v]) => v !== true); console.log(bad2.length ? "GAGAL: " + bad2.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  await br.close(); srv.close(); process.exit(bad2.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
