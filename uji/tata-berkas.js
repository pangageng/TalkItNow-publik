// Uji v42 di Chrome sungguhan: tata letak ala WhatsApp (bilah atas, ⋮, Profil grup, sematan, cari pesan), ＋ khusus lampiran & status, kirim dokumen & video (awan dan langsung).
// Perantara internet ditiru per "ruang" lengkap dengan riwayat, seperti di Cloudflare.
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const FILES = {};
const srv = http.createServer((q, r) => { let u = decodeURIComponent(q.url.split("?")[0]);
  if (u === "/berkas" && q.method === "POST"){ const ch = []; q.on("data", c => ch.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); FILES[id] = Buffer.concat(ch); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
  if (u.startsWith("/berkas/")){ const b = FILES[u.slice(8)]; if (!b){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(b); return; } if (u === "/gabung") u = "/index.html"; let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html"; fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); }); });
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  await new Promise(r => srv.listen(8766, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox","--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--autoplay-policy=no-user-gesture-required"]});
  const pages = [], log = [], hist = {};
  async function phone(name, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8766", ["geolocation", "camera", "microphone"]);
    await p.setGeolocation({latitude:35.6812 + pages.length * 0.001, longitude:139.7671, accuracy:12});
    await p.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    p.on("pageerror", e => log.push(name + " ERROR: " + e.message));
    p.on("console", m => { if (m.type() === "error" && !/favicon|404/.test(m.text())) log.push(name + " console: " + m.text()); });
    p.on("dialog", d => d.accept());
    await p.exposeFunction("__relay", (room, m) => { if (m.length <= 12000){ (hist[room] = hist[room] || []).push(m); } pages.filter(x => x.p !== p).forEach(x => x.p.evaluate((r, mm) => window.__wsIn && window.__wsIn(r, mm), room, m).catch(() => {})); });
    await p.exposeFunction("__hist", room => (hist[room] || []).join("\n"));
    await p.evaluateOnNewDocument(() => {
      const rf = window.fetch.bind(window); window.fetch = async (u, o) => { u = String(u); if (u.includes("/berkas")){ if (window.__noCloud) throw new Error("mati"); return rf(u.replace(/^https:\/\/talkitnow\.pangageng\.workers\.dev/, ""), o); } return {json: async () => ({v:0})}; };
      class FakeWS { constructor(url){ this.room = new URL(url).searchParams.get("r"); this.readyState = 0; (window.__wss = window.__wss || []).push(this);
          setTimeout(async () => { if (this.readyState === 3) return; this.readyState = 1; this.onopen && this.onopen(); const h = await window.__hist(this.room); if (h && this.onmessage) this.onmessage({data:h}); }, 30); }
        send(m){ window.__relay(this.room, m); } close(){ this.readyState = 3; window.__wss = (window.__wss || []).filter(x => x !== this); } }
      window.__wsIn = (r, m) => (window.__wss || []).filter(w => w.room === r && w.readyState === 1).forEach(w => w.onmessage && w.onmessage({data:m}));
      window.WebSocket = FakeWS;
    });
    await p.goto(url || "http://localhost:8766/index.html", {waitUntil:"load"});
    await sl(500);
    pages.push({name, p}); return p;
  }
  const R = {}, ok = (k, v) => { R[k] = v; };
  const A = await phone("A"), B = await phone("B");
  await A.evaluate(() => { RB.me.name = "Ketua"; saveRB(); openPlan(); $("#gname").value = "Tur Tokyo"; document.querySelector("[data-act=plansave]").click(); });
  await B.evaluate(() => { RB.me.name = "Budi"; saveRB(); });
  for (const x of await B.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await A.evaluate(s => gotQR(s), x);
  for (const x of await A.evaluate(() => packQR(groupRec()))) await B.evaluate(s => gotQR(s), x);
  await sl(600);
  for (const p of [A, B]) await p.evaluate(() => { closeShow(); netStart(); auxTick(); view = "chat"; render(); });
  await sl(800);
  const gid = await A.evaluate(() => RB.grp.gid);
  const st = await A.evaluate(() => 1);
  /* 1. bilah atas & menu ⋮ */
  await A.evaluate(() => { view = "home"; render(); });
  ok("1_beranda_pengaturanJadiTitikTiga", await A.evaluate(() => $("#langBtn").hidden && !$("#moreBtn").hidden && $("#moreBtn").dataset.act === "appmenu"));
  await A.evaluate(() => $("#moreBtn").click()); await sl(150);
  ok("1_menuAplikasi", await A.evaluate(() => [...document.querySelectorAll("#dmenu .dmi")].map(b => b.dataset.act).join(",").includes("lang")));
  await A.screenshot({path:__dirname + "/hasil-v42-menu-depan.png"});
  await A.evaluate(() => document.body.click()); await A.evaluate(() => { view = "chat"; render(); }); await sl(200);
  ok("1_obrolan_judulGrupDiAtas", await A.evaluate(() => /Tur Tokyo/.test($("#hTitle").textContent) && !document.querySelector("#app .chathead")));
  ok("1_obrolan_teleponDiAtas", await A.evaluate(() => !$("#hCall").hidden && $("#hCall").dataset.act === "callbtn"));
  await A.evaluate(() => $("#moreBtn").click()); await sl(150);
  ok("1_menuObrolan", await A.evaluate(() => { const a = [...document.querySelectorAll("#dmenu .dmi")].map(b => b.dataset.act); return ["csearch", "radar", "gshare", "sosguide", "muteg", "monopen"].every(x => a.includes(x)); }));
  await A.screenshot({path:__dirname + "/hasil-v42-menu-obrolan.png"});
  await A.evaluate(() => document.body.click());
  /* 2. ＋ hanya lampiran & status */
  await A.evaluate(() => document.querySelector("[data-act=csheet]").click()); await sl(150);
  ok("2_plus_lampiranStatus", await A.evaluate(() => { const s = $("#csheet"); return !!s.querySelector("[data-act=vopen]") && !!s.querySelector("#chdoc") && !!s.querySelector("[data-act=mst]") && !s.querySelector("[data-act=callbtn],[data-act=radar],[data-act=bkopen],[data-act=setgo]"); }));
  await A.screenshot({path:__dirname + "/hasil-v42-plus.png"});
  await A.evaluate(() => { sheetOpen = false; render(); });
  /* 3. Profil grup rapi */
  await A.evaluate(() => document.querySelector("#hTitle .hchat").click()); await sl(150);
  ok("3_ketukJudul_keProfilGrup", await A.evaluate(() => view === "group" && !!document.querySelector(".gcard") && !document.querySelector("#app #mename")));
  await A.screenshot({path:__dirname + "/hasil-v42-profil-grup.png", fullPage:true});
  await A.evaluate(() => $("#backBtn").click()); ok("3_kembaliKeObrolan", await A.evaluate(() => view === "chat"));
  /* 4. sematan & cari */
  await A.evaluate(() => meshSend("msg", "Kumpul di lobi jam 08.00 besok")); await sl(500);
  const mid = await A.evaluate(() => CH.filter(c => c.me && c.t === "msg").pop().id);
  await A.evaluate(id => { msgMenu(id); document.querySelector("#ov [data-act=mmpin]").click(); }, mid); await sl(600);
  ok("4_sematan_diKetua", await A.evaluate(() => !!$("#pinbar") && /lobi/.test($("#pinbar").textContent)));
  ok("4_sematan_diAnggota", await B.evaluate(() => { view = "chat"; render(); return (RB.grp.pins || []).length === 1 && !!$("#pinbar"); }));
  await B.screenshot({path:__dirname + "/hasil-v42-sematan.png"});
  ok("4_anggotaTakBisaSemat", await B.evaluate(id => { msgMenu(id); const r = !document.querySelector("#ov [data-act=mmpin]"); closeShow(); return r; }, mid));
  await B.evaluate(() => { openSearch(); const q = $("#srq"); q.value = "lobi"; q.dispatchEvent(new Event("input", {bubbles:true})); });
  ok("4_cariPesan", await B.evaluate(() => document.querySelectorAll("#srres .srrow").length === 1));
  await B.evaluate(() => closeShow());
  /* 5. dokumen lewat awan */
  const pdf = "%PDF-1.4 agenda perjalanan uji " + "x".repeat(5000);
  await A.evaluate(t => fileSend(new Blob([t], {type:"application/pdf"}), "Agenda Tur.pdf", "doc"), pdf); await sl(1200);
  const fid = await B.evaluate(() => { const c = CH.filter(c => c.t === "file").pop(); return c && c.d.fid ? c.id : null; });
  ok("5_dokumen_sampai_lewatAwan", !!fid);
  ok("5_gelembungBerkas", await B.evaluate(() => { view = "chat"; render(); return /Agenda Tur\.pdf/.test($("#chatlist").textContent) && !!document.querySelector("#chatlist [data-act=fopen]"); }));
  ok("5_isiSama_setelahDibuka", await B.evaluate(async (id, t) => { const b = await fileGet(CH.find(c => c.id === id)); return b && (await b.text()) === t; }, fid, pdf));
  ok("5_riwayatTanpaIsiBerkas", await B.evaluate(() => !localStorage.getItem("bt_chat").includes("inl")));
  /* 6. dokumen langsung tanpa awan (perantara awan dimatikan) */
  await A.evaluate(() => { window.__noCloud = true; });
  await A.evaluate(() => fileSend(new Blob(["isi excel uji"], {type:"application/vnd.ms-excel"}), "Daftar.xls", "doc")); await sl(1200);
  const iid = await B.evaluate(() => { const c = CH.filter(c => c.t === "file").pop(); return c && !c.d.fid && !c.d.inl ? c.id : null; });
  ok("6_dokumen_langsung_sampai", !!iid);
  ok("6_isiTersimpanDiHP", await B.evaluate(async id => { const b = await fileGet(CH.find(c => c.id === id)); return b && (await b.text()) === "isi excel uji"; }, iid));
  await A.evaluate(() => { window.__noCloud = false; });
  /* 7. batas 16 MB */
  ok("7_batas16MB", await A.evaluate(async () => { const n = CH.length; await fileSend(new Blob([new Uint8Array(17 * 1024 * 1024)]), "besar.zip", "doc"); return CH.length === n; }));
  /* 8. rekam video di aplikasi */
  await A.evaluate(() => vrOpen()); await sl(1200);
  ok("8_kameraTampil", await A.evaluate(() => !!(VR && VR.stream)));
  await A.evaluate(() => vrGo()); await sl(2500); await A.evaluate(() => vrGo()); await sl(800);
  ok("8_rekamanJadi", await A.evaluate(() => !!(VR && VR.blob && VR.blob.size > 1000)));
  await A.screenshot({path:__dirname + "/hasil-v42-video.png"});
  await A.evaluate(() => document.querySelector("#ov [data-act=vrsend]").click()); await sl(1500);
  ok("8_videoSampai", await B.evaluate(() => CH.some(c => c.t === "file" && c.d.kind === "video")));
  ok("8_kameraDimatikanSetelahKirim", await A.evaluate(() => !VR));
  await B.screenshot({path:__dirname + "/hasil-v42-berkas.png"});
  /* 9. bisukan */
  await B.evaluate(() => { RB.muteG = false; document.body.insertAdjacentHTML("beforeend", '<button id="mt" data-act="muteg"></button>'); $("#mt").click(); });
  ok("9_bisukanGrup", await B.evaluate(() => RB.muteG === true));

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.entries(R).filter(([k, v]) => v !== true);
  console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LOLOS (" + Object.keys(R).length + ")");
  console.log(log.length ? log.join("\n") : "tanpa galat");
  await br.close(); srv.close();
})();
