// Uji v58: jaringan grup puncak sejajar, bagan piramida, jembatan keanggotaan, pindah/lepas/gabung grup.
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
  await new Promise(r => srv.listen(8794, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8794", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8794/index.html", {waitUntil:"load"});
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
  const gA = await A.evaluate(() => RB.grp.gid);
  /* C membuat grup puncak kedua dan memasukkan A */
  await C.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Rombongan Dua"; document.querySelector("[data-act=plansave]").click(); }); await sl(500);
  await join(C, A); await C.evaluate(() => { closeShow(); netStart(); }); await give(C, [A]); await sl(1500);
  const gC = await C.evaluate(() => RB.grp.gid);
  await A.evaluate(g => { closeShow(); activate(g); view = "group"; render(); }, gA); await sl(800);
  ok("0_A_kenalDuaGrupPuncak", await A.evaluate(g => !!grpOf(g) && RB.grp.name === "Rombongan Uji", gC));
  /* 24: jaringan */
  ok("1_bagianJaringan_diStruktur", await A.evaluate(() => !!document.querySelector('[data-act="nwnew"]') && !!document.querySelector('[data-act="pyopen"]')));
  await A.evaluate(() => { document.querySelector('[data-act="nwnew"]').click(); $("#nwn").value = "Biro Al-Hikmah"; document.querySelector('[data-act="nwmake"]').click(); }); await sl(300);
  ok("1_jaringanDibuat", await A.evaluate(() => RB.grp.nw && RB.grp.nw.n === "Biro Al-Hikmah"));
  await sl(2500);
  ok("1_anggotaIkutTahu", await B.evaluate(g => { const x = grpOf(g); return !!x && x.nw && x.nw.n === "Biro Al-Hikmah"; }, gA));
  await A.evaluate(() => { render(); document.querySelector('[data-act="nwinv"]').click(); }); await sl(200);
  ok("1_ajakGrupPuncakLain", await A.evaluate(g => !!document.querySelector(`[data-act="nwinvsend"][data-u="${g}"]`), gC));
  await A.evaluate(g => document.querySelector(`[data-act="nwinvsend"][data-u="${g}"]`).click(), gC); await sl(2500);
  ok("1_ketuaLainDapatAjakan", await C.evaluate(() => Object.keys(RB.nwInvIn || {}).length === 1 && !!document.querySelector('[data-act="nwok"]')));
  await C.evaluate(() => document.querySelector('[data-act="nwok"]').click()); await sl(3000);
  ok("1_grupKeduaMasukJaringan", await C.evaluate(() => RB.grp.nw && RB.grp.nw.n === "Biro Al-Hikmah"));
  ok("1_tersinkronKeA", await A.evaluate(g => (grpOf(g).nw || {}).n === "Biro Al-Hikmah", gC));
  /* kelompok di bawah: Bus 1 (Budi), Bus 2 (Budi & Citra) */
  for (const [n, ms] of [["Bus 1", [pb]], ["Bus 2", [pb, pc]]]){
    await A.evaluate((n, ms) => { hrNewForm(); $("#hrname").value = n; ms.forEach(p => { const c = document.querySelector(`[data-hrm="${p}"]`); if (c) c.checked = true; }); hrMake(); }, n, ms); await sl(1500);
  }
  ok("2_duaKelompokSejajar", await A.evaluate(g => kidsOf(g).map(x => x.name).sort().join() === "Bus 1,Bus 2", gA));
  await A.evaluate(() => { PMDNW = null; pmdOpen(); }); await sl(300);
  ok("2_bagan_empatKotak", await A.evaluate(() => document.querySelectorAll("#ov .pmdbox").length === 4));
  ok("2_bagan_duaPuncakSejajar", await A.evaluate(() => { const t = [...document.querySelectorAll("#ov .pmdbox")].filter(b => /Rombongan/.test(b.textContent)).map(b => parseFloat(b.style.top)); return t.length === 2 && t[0] === t[1]; }));
  ok("2_bagan_anakDiBawah", await A.evaluate(() => { const B = [...document.querySelectorAll("#ov .pmdbox")]; const top = n => parseFloat(B.find(b => b.textContent.includes(n)).style.top); return top("Bus 1") > top("Rombongan Uji") && top("Bus 1") === top("Bus 2"); }));
  ok("3_jembatan_garisPutus", await A.evaluate(() => document.querySelectorAll("#ov .pmdbr").length >= 2));
  ok("3_jembatan_daftarOrang", await A.evaluate(() => /Budi/.test($("#ov").textContent) && /di 3 grup|di 2 grup/.test($("#ov").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v58-piramida.png"});
  await A.evaluate(() => document.querySelector('[data-act="pyz"][data-v="1"]').click());
  ok("3_bisaDiperbesar", await A.evaluate(() => PMDZ > 0.35 && /scale/.test($("#pmdcan").style.transform)));
  await A.evaluate(() => [...document.querySelectorAll("#ov .pmdbox")].find(b => b.textContent.includes("Bus 1")).click()); await sl(500);
  ok("3_ketukKotak_bukaGrup", await A.evaluate(() => $("#ov").hidden && RB.grp && RB.grp.name === "Bus 1"));
  /* 26: gabung Bus 2 ke Bus 1 (sejajar) lalu lepas Bus 1 dari grup atas */
  const g2 = await A.evaluate(() => allGroups().find(x => x.name === "Bus 2").gid);
  await A.evaluate(g => { activate(g); view = "group"; render(); }, g2); await sl(500);
  await A.evaluate(() => { document.querySelector(".mvbox").open = true; document.querySelector('[data-act="mgpick"]').click(); }); await sl(200);
  ok("4_gabung_pilihSejajar", await A.evaluate(() => [...document.querySelectorAll('#ov [data-act="mgsend"]')].map(b => b.textContent).some(t => /Bus 1/.test(t)) && ![...document.querySelectorAll('#ov [data-act="mgsend"]')].some(b => /Rombongan/.test(b.textContent))));
  await A.evaluate(() => [...document.querySelectorAll('#ov [data-act="mgsend"]')].find(b => /Bus 1/.test(b.textContent)).click()); await sl(3000);
  ok("4_anggotaPindahMasuk", await A.evaluate(() => { const b1 = allGroups().find(x => x.name === "Bus 1"); return memsOf(b1).some(m => m.name === "Citra"); }));
  ok("4_citraKenalBus1", await C.evaluate(() => allGroups().some(x => x.name === "Bus 1")));
  ok("4_grupLamaJadiArsip", await A.evaluate(g => !!(grpOf(g).mg) && /digabung/.test(document.querySelector("#app").textContent + (CH.map(c => c.d).join(" "))), g2));
  const g1 = await A.evaluate(() => allGroups().find(x => x.name === "Bus 1").gid);
  await A.evaluate(g => { activate(g); view = "group"; render(); window.confirm = () => true; document.querySelector(".mvbox").open = true; document.querySelector('[data-act="mvdetach"]').click(); }, g1); await sl(500);
  ok("4_lepas_jadiPuncak", await A.evaluate(() => !RB.grp.par && lvOf(RB.grp) === 1));
  ok("5_supportTahu", await A.evaluate(() => supFind("bagan piramida jaringan")[0].id === "pyr" && supFind("gabung grup sejajar")[0].id === "mvgrp"));
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
