// Audit UI/UX v54: ekosistem matang (120 pesan grup, 40 pesan pribadi, 25 panggilan) — ukuran sentuh, nama aksesibel, huruf kecil, kendali dobel, kontras, lebar layar; simulasi tugas pengguna (jumlah ketukan).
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
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8785, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8785", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8785/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);

  const A = await phone("A"), B = await phone("B", 35.682), C = await phone("C", 35.683);
  for (const [P, n] of [[A, "Andi"], [B, "Budi"], [C, "Citra"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  async function give(L, Ms){ const q = await L.evaluate(() => packQR(groupRec())); for (const M of Ms) { for (const x of q) await M.evaluate(s => gotQR(s), x); await M.evaluate(() => { closeShow(); netStart(); }); } }
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Rombongan Uji"; document.querySelector("[data-act=plansave]").click(); });
  for (const M of [B, C]) await join(A, M);
  await A.evaluate(() => { closeShow(); netStart(); });
  await give(A, [B, C]); await sl(1500);
  const [pa, pb, pc] = await Promise.all([A, B, C].map(P => P.evaluate(() => RB.me.id)));
  /* audit kontras teks (ISO 9241-125 / WCAG 2.x: 4,5:1 teks biasa, 3:1 teks besar) */
  const audit = P => P.evaluate(() => {
    const rgb = s => { const m = String(s).match(/[\d.]+/g); return m ? m.map(Number) : [0, 0, 0, 0]; };
    const L = c => { const f = v => { v /= 255; return v <= .03928 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }; return .2126 * f(c[0]) + .7152 * f(c[1]) + .0722 * f(c[2]); };
    const bgOf = el => { let cur = el; while (cur && cur.nodeType === 1){ const cs = getComputedStyle(cur); if (cs.backgroundImage && cs.backgroundImage !== "none") return null; const c = rgb(cs.backgroundColor); if (c.length < 4 || c[3] > .85) return c; cur = cur.parentElement; } return rgb(getComputedStyle(document.documentElement).backgroundColor); };
    const bad = [];
    document.querySelectorAll("body *").forEach(el => {
      if (!Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim().replace(/[\u{1F000}-\u{1FFFF}☀-➿️]/gu, "").trim())) return;
      const r = el.getBoundingClientRect(); if (r.width < 1 || r.height < 1) return;
      const cs = getComputedStyle(el); if (cs.visibility === "hidden" || +cs.opacity < .5) return;
      if (el.closest("[hidden]") || el.closest("svg") || el.closest("option") || el.closest("select")) return;
      const fg = rgb(cs.color), bg = bgOf(el); if (!bg) return;
      const a = L(fg), b = L(bg), cr = (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
      const fs = parseFloat(cs.fontSize), big = fs >= 24 || (fs >= 18.66 && +cs.fontWeight >= 700);
      if (cr < (big ? 3 : 4.5)) bad.push((el.className || el.tagName) + " «" + el.textContent.trim().slice(0, 24) + "» " + cr.toFixed(2));
    });
    return bad;
  });

  /* ---------- ekosistem matang: banyak pesan, pribadi, riwayat panggilan, kontak ---------- */
  await A.evaluate(async (pb, pc) => {
    const now = Date.now(), W = ["Kumpul di lobi jam 7", "Bus nomor 3 ya", "Jangan lupa paspor", "Sudah sampai hotel?", "Foto bersama di gerbang", "Makan siang di restoran halal"];
    for (let i = 0; i < 120; i++) CH.push({id:"s" + i, f:i % 3 ? pb : pc, n:i % 3 ? "Budi" : "Citra", ts:now - (120 - i) * 600000, t:"msg", d:W[i % W.length] + " (" + i + ")", lg:"id"});
    saveCH();
    for (let i = 0; i < 40; i++) DMS.push({id:"d" + i, f:i % 2 ? pb : RB.me.id, me:i % 2 ? 0 : 1, n:"Budi", ts:now - (40 - i) * 900000, dm:pb, t:"msg", d:"Pesan pribadi " + i, lg:"id"});
    saveDMS();
    RB.clog = []; for (let i = 0; i < 25; i++) RB.clog.push({k:"p", pid:i % 2 ? pb : pc, n:i % 2 ? "Budi" : "Citra", dir:i % 3 ? "out" : "in", ok:i % 4 ? 1 : 0, dur:i * 37, ts:now - i * 3600000});
    saveRB();
  }, pb, pc);
  await A.evaluate(() => { AWALD = {r:[{id:"a-x", cc:locC, cat:"klinik", n:"Klinik Uji", d:"", la:null, lo:null, pt:[{tx:"Bahasa Inggris", tg:"en"}]}]}; });
  /* ---------- A. audit tiap halaman ---------- */
  const heur = P => P.evaluate(() => {
    const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== "hidden" && cs.display !== "none" && !el.closest("[hidden]"); };
    const I = [...document.querySelectorAll("button, a[href], input:not([type=hidden]), select, textarea, [role=button], summary")].filter(vis);
    const small = I.filter(el => { const r = el.getBoundingClientRect(); return (r.width < 44 || r.height < 44) && !el.closest(".cm .ct") && !(el.tagName === "A" && el.closest("p, .small, small")); })
      .map(el => (el.dataset.act || el.className || el.tagName) + " " + Math.round(el.getBoundingClientRect().width) + "×" + Math.round(el.getBoundingClientRect().height));
    const noName = I.filter(el => !(el.textContent.trim() || el.getAttribute("aria-label") || el.getAttribute("title") || el.getAttribute("placeholder") || (el.labels && el.labels.length) || el.querySelector("img[alt]:not([alt=''])"))).map(el => el.dataset.act || el.className || el.tagName);
    const tiny = [...document.querySelectorAll("body *")].filter(el => vis(el) && [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim().length > 1) && parseFloat(getComputedStyle(el).fontSize) < 12).map(el => (el.className || el.tagName) + " «" + el.textContent.trim().slice(0, 20) + "»");
    const key = el => (el.dataset.act || "") + ":" + (el.dataset.k || el.dataset.id || el.dataset.p || el.getAttribute("href") || "");
    const cnt = {}; I.filter(el => el.dataset.act && !["close", "svopen", "mprof", "cmx", "svpv", "svhelp", "hubtab", "svcat", "svkq", "lookset", "chip"].includes(el.dataset.act)).forEach(el => { const k = key(el); cnt[k] = (cnt[k] || 0) + 1; });
    const dup = Object.keys(cnt).filter(k => cnt[k] > 1 && !k.endsWith(":")).map(k => k + " ×" + cnt[k]);
    const over = document.documentElement.scrollWidth > innerWidth + 2;
    const h = Math.round(document.documentElement.scrollHeight / innerHeight * 10) / 10;
    return {kendali:I.length, kecil:small, tanpaNama:noName, hurufKecil:tiny.slice(0, 6), dobel:dup, melebar:over, layar:h};
  });
  const HAL = await A.evaluate(() => CATS.filter(catVisible).map(c => c.k));
  const REP = {};
  for (const k of ["home"].concat(HAL)){
    await A.evaluate(k => { closeShow && !$("#ov").hidden && closeShow(); DMTO = null; if (k === "home"){ view = "home"; } else { view = k; } HUBTAB = "chats"; render(); window.scrollTo(0, 0); }, k); await sl(500);
    REP[k] = Object.assign(await heur(A), {kontras:await audit(A)});
  }
  for (const t of ["st", "cl", "ct", "nb"]){ await A.evaluate(t => { view = "hub"; HUBTAB = t; render(); }, t); await sl(400); REP["hub:" + t] = Object.assign(await heur(A), {kontras:await audit(A)}); }
  await A.evaluate(p => { DMTO = p; view = "chat"; render(); }, pb); await sl(400); REP["pribadi"] = Object.assign(await heur(A), {kontras:await audit(A)});
  await A.evaluate(() => { DMTO = null; view = "chat"; render(); }); await sl(400); REP["obrolanGrup"] = Object.assign(await heur(A), {kontras:await audit(A)});
  /* ---------- B. simulasi tugas pengguna: jumlah ketukan sampai tujuan ---------- */
  const tap = async (P, sel) => { const ok2 = await P.evaluate(s => { const e = [...document.querySelectorAll(s)].find(x => x.getBoundingClientRect().height > 0); if (!e) return false; e.scrollIntoView({block:"center"}); e.click(); return true; }, sel); await sl(450); return ok2; };
  const home = () => A.evaluate(() => { closeShow && !$("#ov").hidden && closeShow(); DMTO = null; { const p = $("#panic"); if (p) p.hidden = true; document.body.classList.remove("panicon"); } view = "home"; render(); window.scrollTo(0, 0); });
  const TUGAS = [
    ["Balas pesan di grup rombongan", ['#dock .dk[data-k="hub"]', '.hrow[data-act="hubg"]', "#chin"], () => A.evaluate(() => view === "chat" && !DMTO && !!$("#chin"))],
    ["Telepon balik panggilan tak terjawab", ['#dock .dk[data-k="hub"]', '.htab[data-k="cl"]', '[data-act="clcall"]'], () => A.evaluate(() => !!CALL || /Panggil|Memanggil|call/i.test(document.body.textContent))],
    ["Buka pesan pribadi dari Budi", ['#dock .dk[data-k="hub"]', '.hrow[data-act="mdm"]'], () => A.evaluate(() => !!DMTO)],
    ["Cari klinik berbahasa Inggris", ['#moreBtn', '[data-act="tlopen"]', '#tlsh [data-k="svc"]', '#svcats [data-k="klinik"]', '[data-act="svkq"][data-t="en"]', '#svlist .svrow'], () => A.evaluate(() => !$("#ov").hidden && /Klinik|Clinic|Hospital|Himawari|AMDA/.test($("#ov").textContent))],
    ["Minta tolong darurat (tombol panik)", ['.pnhome'], () => A.evaluate(() => !!document.querySelector("#panic"))],
    ["Tunjukkan kalimat 'toilet di mana?'", ['.need[data-k="toilet"]'], () => A.evaluate(() => { const c = document.querySelector("#cv"); return view === "toilet" || !$("#ov").hidden || !!(c && !c.hidden && c.getBoundingClientRect().height > 0); })],
    ["Lihat riwayat panggilan", ['#dock .dk[data-k="hub"]', '.htab[data-k="cl"]'], () => A.evaluate(() => !!document.querySelector(".clrow"))],
    ["Atur bacakan pesan", ['[data-act="appmenu"]', '[data-act="lang"]:not(.lang)', '[data-act="setpg"][data-k="chat"]'], () => A.evaluate(() => !!$("#rdmode"))]
  ];
  const SIM = [];
  for (const [nama, langkah, cek] of TUGAS){
    await home(); await sl(300); let n = 0, macet = "";
    for (const s of langkah){ if (await tap(A, s)) n++; else { macet = s; break; } }
    SIM.push({tugas:nama, ketukan:n, berhasil:!macet && await cek(), macetDi:macet, akhir:await A.evaluate(() => view + (!$("#ov").hidden ? "+ov" : ""))});
    try { await A.evaluate(() => { if (typeof callStop === "function" && CALL) callStop(false); }); } catch(e){}
  }
  fs.writeFileSync(path.join(__dirname, "hasil-v54-audit.json"), JSON.stringify({halaman:REP, simulasi:SIM}, null, 1));
  ok("audit_selesai", Object.keys(REP).length > 10);
  ok("tanpaMelebar", Object.values(REP).every(r => !r.melebar));
  ok("kontras_semuaHalaman", Object.values(REP).every(r => !r.kontras.length));
  ok("hurufMin12", Object.values(REP).every(r => !r.hurufKecil.length));
  ok("semuaTugasBerhasil", SIM.every(x => x.berhasil));
  ok("tugasMaks4Ketukan", SIM.every(x => x.ketukan <= 4));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
