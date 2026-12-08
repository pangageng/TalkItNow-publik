// Uji v43 di Chrome sungguhan: banyak grup + struktur 5 tingkat, kontak & pesan pribadi, status 24 jam,
// Sekitar & minta bantuan dalam radius (internet & estafet Bluetooth/Wi-Fi tiruan), papan pantau, tanda "bagian dari rombongan".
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
  await new Promise(r => srv.listen(8766, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8766", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8766/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);
  const A = await phone("A"), B = await phone("B", 35.682), C = await phone("C", 35.683), D = await phone("D", 35.684), E = await phone("E", 35.685);
  for (const [P, n] of [[A, "Andi Biro"], [B, "Budi Bus"], [C, "Citra Kel"], [D, "Dodi"], [E, "Eka"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); }, n);
  async function join(L, M){ for (const x of await M.evaluate(() => packQR({v:1, t:"p", p:meRec()}))) await L.evaluate(s => gotQR(s), x); }
  async function give(L, Ms){ const q = await L.evaluate(() => packQR(groupRec())); for (const M of Ms) { for (const x of q) await M.evaluate(s => gotQR(s), x); await M.evaluate(() => { closeShow(); netStart(); }); } }

  /* ========== 1. grup tingkat 1 "Biro" ========== */
  await A.evaluate(() => { newGroup(); document.querySelector('#ov .gkb[data-k="trip"]').click(); $("#gname").value = "Biro Wisata"; document.querySelector("[data-act=plansave]").click(); });
  for (const M of [B, C, D, E]) await join(A, M);
  await A.evaluate(() => { closeShow(); netStart(); });
  await give(A, [B, C, D, E]); await sl(1500);
  const biro = await A.evaluate(() => RB.grp.gid);
  ok("1_semuaMasukBiro", (await Promise.all([B, C, D, E].map(P => P.evaluate(g => !!RB.grp && RB.grp.gid === g, biro)))).every(Boolean));

  /* ========== 2. ketua membuat kelompok di bawah (tingkat 2): "Bus 1" ketua Budi, anggota Citra & Dodi ========== */
  const [pa, pb, pc, pd, pe] = await Promise.all([A, B, C, D, E].map(pid));
  await A.evaluate(() => { view = "group"; render(); });
  ok("2_tombolBuatKelompok", await A.evaluate(() => !!document.querySelector("[data-act=hrnew]")));
  ok("2_anggotaTidakBisaBuat", await D.evaluate(() => { view = "group"; render(); return !document.querySelector("[data-act=hrnew]"); }));
  await A.evaluate((b, c, d) => { document.querySelector("[data-act=hrnew]").click(); $("#hrname").value = "Bus 1"; $("#hrlead").value = b; document.querySelector(`[data-hrm="${c}"]`).checked = true; document.querySelector(`[data-hrm="${d}"]`).checked = true; document.querySelector("[data-act=hrmake]").click(); }, pb, pc, pd);
  await sl(2500);
  const bus = await A.evaluate(() => Object.keys(RB.gs).find(g => RB.gs[g].grp.name === "Bus 1"));
  ok("2_ketuaAtas_pegangKunciBus", !!bus && await A.evaluate(g => !!RB.gs[g].up && !!RB.gs[g].grp.k, bus));
  ok("2_BudiKetuaBus", await B.evaluate(g => !!RB.gs[g] && RB.gs[g].grp.lid === RB.me.id && RB.gs[g].grp.par !== "", bus));
  ok("2_CitraDodiAnggota", await C.evaluate(g => !!RB.gs[g], bus) && await D.evaluate(g => !!RB.gs[g], bus));
  ok("2_EkaTidakMelihatBus", await E.evaluate(g => !RB.gs[g], bus));
  ok("2_tingkat2", await B.evaluate(g => lvOf(RB.gs[g].grp) === 2, bus));
  ok("2_daftarObrolan_bertingkat", await B.evaluate(() => { view = "hub"; HUBTAB = "chats"; render(); return /↳ Bus 1/.test($("#hubbody").textContent); }));
  await B.screenshot({path:__dirname + "/hasil-v43-obrolan.png"});

  /* ========== 3. pesan di grup bawah sampai ke tingkat atas (latar) ========== */
  await D.evaluate(g => grpSend(g, "msg", "Halo dari bus"), bus); await sl(1500);
  ok("3_ketuaBus_terima", await B.evaluate(g => (RB.gs[g] || {}).unread >= 1 || chLoad(g).length >= 0 && pendGet(g).length > 0, bus));
  ok("3_ketuaAtas_terima", await A.evaluate(g => (RB.gs[g] || {}).unread >= 1, bus));
  ok("3_EkaTidak", await E.evaluate(g => !RB.gs[g] && !pendGet(g).length, bus));
  await B.evaluate(g => { document.querySelector(`[data-act=hubg][data-g="${g}"]`).click(); }, bus); await sl(1200);
  ok("3_bukaGrupBus_pesanTampil", await B.evaluate(g => RB.grp.gid === g && view === "chat" && /Halo dari bus/.test($("#chatlist").textContent), bus));
  ok("3_grupLamaTetapAda", await B.evaluate(g => !!RB.gs[g], biro));
  await B.screenshot({path:__dirname + "/hasil-v43-grupbus.png"});

  /* ========== 4. tingkat 3-5 dan batas 5 ========== */
  await B.evaluate(c => { view = "group"; render(); document.querySelector("[data-act=hrnew]").click(); $("#hrname").value = "Keluarga Citra"; $("#hrlead").value = c; document.querySelector(`[data-hrm="${c}"]`).checked = true; document.querySelector("[data-act=hrmake]").click(); }, pc);
  await sl(2500);
  const kel = await C.evaluate(() => Object.keys(RB.gs).find(g => RB.gs[g].grp.name === "Keluarga Citra"));
  ok("4_kelompokTingkat3", !!kel && await C.evaluate(g => lvOf(RB.gs[g].grp) === 3, kel));
  ok("4_tingkatAtasOtomatis_A", await A.evaluate(g => !!RB.gs[g] && RB.gs[g].up, kel));
  ok("4_tingkatAtasOtomatis_B", await B.evaluate(g => !!RB.gs[g] && RB.gs[g].up, kel));
  ok("4_DodiTidak", await D.evaluate(g => !RB.gs[g], kel));
  await C.evaluate(g => { activate(g); view = "group"; render(); document.querySelector("[data-act=hrnew]").click(); $("#hrname").value = "Anak-anak"; document.querySelector("[data-act=hrmake]").click(); }, kel); await sl(1500);
  const anak = await C.evaluate(() => Object.keys(RB.gs).concat(RB.grp ? [RB.grp.gid] : []).find(g => (grpOf(g) || {}).name === "Anak-anak"));
  await C.evaluate(g => { activate(g); view = "group"; render(); document.querySelector("[data-act=hrnew]").click(); $("#hrname").value = "Main bola"; document.querySelector("[data-act=hrmake]").click(); }, anak); await sl(1500);
  const main = await C.evaluate(() => allGroups().find(g => g.name === "Main bola").gid);
  ok("4_tingkat5", await C.evaluate(g => lvOf(grpOf(g)) === 5, main));
  await C.evaluate(g => { activate(g); view = "group"; render(); }, main);
  ok("4_tingkat5_tidakAdaTombolBuat", await C.evaluate(() => !document.querySelector("[data-act=hrnew]")));
  ok("4_A_melihatSampaiTingkat5", await A.evaluate(g => !!RB.gs[g] && RB.gs[g].up, main));

  /* ========== 5. admin mengajukan, ketua menyetujui ========== */
  await A.evaluate((e) => { activate(RB.grp && RB.grp.gid); RB.grp.adm = [e]; bumpG(); saveRB(); }, pe); await sl(5000);
  ok("5_EkaAdmin", await E.evaluate(() => isAdm()));
  await E.evaluate(() => { view = "group"; render(); document.querySelector("[data-act=hrreq]").click(); $("#hrqn").value = "Bus 2"; $("#hrqt").value = "Untuk rombongan sore"; document.querySelector("[data-act=hrreqsend]").click(); });
  await sl(1500);
  ok("5_ketuaTerimaPengajuan", await A.evaluate(() => /Bus 2/.test(($("#monfloat") || {}).textContent || "")));
  await A.screenshot({path:__dirname + "/hasil-v43-pengajuan.png"});
  await A.evaluate(() => document.querySelector("#monfloat [data-act=hrreqok]").click()); await sl(500);
  ok("5_formTerisi", await A.evaluate(() => $("#hrname").value === "Bus 2"));
  await A.evaluate(() => document.querySelector("[data-act=hrmake]").click()); await sl(2000);
  ok("5_EkaPegangBus2", await E.evaluate(() => allGroups().some(g => g.name === "Bus 2")));

  /* ========== 6. bagan atas ke bawah (bawaan mati) ========== */
  ok("6_baganBawaanMati", await B.evaluate(g => !(grpOf(g).chart), bus));
  await A.evaluate(g => { activate(g); view = "group"; render(); const c = $("#hrcvt"); c.checked = true; c.dispatchEvent(new Event("change", {bubbles:true})); }, biro); await sl(2000);
  ok("6_baganSampaiBus", await B.evaluate(g => !!(grpOf(g).chart && grpOf(g).chart.tree.length), bus));
  ok("6_baganSampaiTingkat5", await C.evaluate(g => !!(grpOf(g).chart), main));
  await B.evaluate(g => { activate(g); view = "group"; render(); }, bus);
  ok("6_baganTampil", await B.evaluate(() => /Bagan rombongan/.test($("#app").textContent)));
  await B.screenshot({path:__dirname + "/hasil-v43-bagan.png", fullPage:true});

  /* ========== 7. terpisah: pantauan ketua atas, papan pantau, arah ========== */
  await D.evaluate(g => activate(g), bus); await sl(1000);
  await D.evaluate(g => { view = "chat"; render(); document.querySelector("[data-act=csheet]").click(); document.querySelector('#csheet [data-act=mst][data-v="lost"]').click(); }, bus);
  await sl(1500);
  ok("7_tawaranRadius", await D.evaluate(() => !!document.querySelector("#ov [data-act=sosgo]")));
  await D.screenshot({path:__dirname + "/hasil-v43-sos.png"});
  await D.evaluate(() => { document.querySelector('#ov [data-act=sosr][data-v="2000"]').click(); document.querySelector("#ov [data-act=sosgo]").click(); });
  await sl(3000);
  ok("7_A_tahuTerpisah", await A.evaluate(g => (grpOf(g) && memsOf(grpOf(g)).some(m => m.st === "lost")), bus));
  await A.evaluate(g => { activate(g); view = "group"; render(); document.querySelector("[data-act=dbopen]").click(); }, biro); await sl(500);
  ok("7_papanPantau_hitungTerpisah", await A.evaluate(() => /1 terpisah/.test($("#dbbody").textContent) && /Dodi/.test($("#dbbody").textContent)));
  await A.screenshot({path:__dirname + "/hasil-v43-papan.png"});
  await A.evaluate(() => closeShow());

  /* ========== 8. Sekitar & minta bantuan: orang tak dikenal di dekatnya (internet) ========== */
  const G = await phone("G", 35.6845, 139.7671), H = await phone("H", 35.75, 139.9);
  for (const [P, n] of [[G, "Gita Penolong"], [H, "Hadi Jauh"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); auxTick(); await ambilPos(); }, n);
  ok("8_bawaanTidakTampil", await G.evaluate(() => (RB.nbVis || "no") === "no"));
  await G.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); nbScan(true); }); await H.evaluate(() => { nbScan(true); });
  await sl(1500);
  await D.evaluate(() => sosBeat()); await sl(2500);
  ok("8_penolongDekat_dapatSOS", await G.evaluate(p => !!NBSOS[p], pd));
  ok("8_orangJauh_tidak", await H.evaluate(p => !NBSOS[p], pd));
  ok("8_lokasiTidakTepat", await G.evaluate(p => { const x = NBSOS[p]; return x.acc >= 300; }, pd));
  await G.evaluate(() => { view = "hub"; HUBTAB = "nb"; render(); });
  await G.screenshot({path:__dirname + "/hasil-v43-sekitar.png"});
  await G.evaluate(p => { document.querySelector(`[data-act=sosopen2][data-p="${p}"]`).click(); }, pd); await sl(300);
  await G.evaluate(p => document.querySelector(`#ov [data-act=soshelp][data-p="${p}"]`).click(), pd); await sl(2500);
  ok("8_korban_lihatPenolong", await D.evaluate(p => !!HELPERS[p], await pid(G)));
  await D.screenshot({path:__dirname + "/hasil-v43-penolong.png"});
  await D.evaluate(p => document.querySelector(`#monfloat [data-act=sosallow][data-p="${p}"]`).click(), await pid(G)); await sl(2500);
  ok("8_penolong_dapatLokasiTepat", await G.evaluate(p => !!HELPT[p] && HELPT[p].acc < 300, pd));
  await G.evaluate(p => document.querySelector(`#monfloat [data-act=sosarrow][data-p="${p}"]`).click(), pd); await sl(500);
  ok("8_arahKompas", await G.evaluate(p => !!RB.pt && RB.pt.pid === p, pd));

  /* ========== 9. tanpa internet: estafet Bluetooth/Wi-Fi tiruan (D → I → J) ========== */
  const I = await phone("I", 35.6842, 139.7672), J = await phone("J", 35.6838, 139.7669);
  for (const [P, n] of [[I, "Ivan"], [J, "Joko"]]) await P.evaluate(async n => { RB.me.name = n; saveRB(); await dmKeys(); await ambilPos(); }, n);
  pages.find(x => x.name === "D").near = ["I"]; pages.find(x => x.name === "I").near = ["D", "J"]; pages.find(x => x.name === "J").near = ["I"];
  for (const P of [D, I, J]) await P.evaluate(() => { RB.mesh = true; saveRB(); });
  await D.evaluate(() => { HELPERS = {}; sosBeat(); });
  await sl(2000);
  ok("9_estafet_I_dapat", await I.evaluate(p => !!NBSOS[p], pd));
  ok("9_estafet_J_dapat_lewatI", await J.evaluate(p => !!NBSOS[p], pd));

  /* ========== 10. kontak & pesan pribadi tanpa grup bersama ========== */
  const link = await A.evaluate(() => profLink());
  ok("10_tautanProfil", /\/profil#p=/.test(link));
  const F = await phone("F", 35.69, 139.77, link.replace("https://talkitnow.pangageng.workers.dev", "http://localhost:8766"));
  await F.evaluate(async () => { RB.me.name = "Fani"; saveRB(); await dmKeys(); auxTick(); }); await sl(1500);
  ok("10_halamanProfil", await F.evaluate(() => !!document.querySelector("#ov [data-act=phadd]")));
  await F.evaluate(() => document.querySelector("#ov [data-act=phadd]").click()); await sl(1500);
  ok("10_tersimpanKontak", await F.evaluate(p => !!RB.ct[p] && !!RB.ct[p].pk, pa));
  await F.evaluate(p => { openDM(p); }, pa); await sl(400);
  ok("10_obrolanPribadiTanpaGrup", await F.evaluate(() => view === "chat" && !!DMTO && !!$("#chin")));
  await F.evaluate(p => dmSend(p, "msg", "Halo Pak Andi, saya Fani"), pa); await sl(2000);
  ok("10_A_permintaanPesan", await A.evaluate(p => !!RB.req[p] && DMS.some(c => c.dm === p && /Fani/.test(c.d)), await pid(F)));
  await A.evaluate(() => { view = "hub"; HUBTAB = "chats"; render(); });
  ok("10_barisPermintaan", await A.evaluate(() => !!document.querySelector("#hubbody [data-act=reqopen]")));
  await A.screenshot({path:__dirname + "/hasil-v43-permintaan.png"});
  await A.evaluate(() => document.querySelector("#hubbody [data-act=reqopen]").click()); await sl(300);
  await A.evaluate(() => document.querySelector("#ov [data-act=reqok]").click()); await sl(800);
  ok("10_diterima_jadiKontak", await A.evaluate(p => !!RB.ct[p] && !RB.req[p], await pid(F)));
  await A.evaluate(p => { openDM(p); }, await pid(F)); await A.evaluate(p => dmSend(p, "msg", "Halo Fani"), await pid(F)); await sl(2000);
  ok("10_F_terimaBalasan", await F.evaluate(p => DMS.some(c => c.dm === p && c.d === "Halo Fani"), pa));
  await F.screenshot({path:__dirname + "/hasil-v43-pribadi.png"});

  /* ========== 11. status 24 jam ========== */
  await A.evaluate(() => { view = "hub"; HUBTAB = "st"; render(); document.querySelector("[data-act=sttxt]").click(); $("#sttin").value = "Kumpul di lobi jam 7"; document.querySelector("[data-act=stposttxt]").click(); });
  await sl(2500);
  ok("11_kontak_lihatStatus", await F.evaluate(p => !!STS[p] && STS[p].it.some(x => x.d === "Kumpul di lobi jam 7"), pa));
  ok("11_bawaanHanyaKontak_bukanAnggotaGrup", await E.evaluate(p => !STS[p], pa));
  await F.evaluate(() => { view = "hub"; HUBTAB = "st"; render(); });
  await F.screenshot({path:__dirname + "/hasil-v43-status.png"});
  await F.evaluate(p => document.querySelector(`[data-act=stview][data-p="${p}"]`).click(), pa); await sl(600);
  ok("11_penampilStatus", await F.evaluate(() => !!$("#stov")));
  await sl(1500);
  ok("11_pembuatTahuDilihat", await A.evaluate(p => (RB.myst || []).some(x => x.v && x.v[p]), await pid(F)));
  await F.evaluate(() => { const b = document.querySelector("[data-act=stclose]"); b && b.click(); });

  /* ========== 12. tanda "bagian dari rombongan Anda" & keluar grup ========== */
  ok("12_tanda_rombongan", await A.evaluate(p => /rombongan|Bus 1|Biro/.test(netBadge(p)), pd));
  ok("12_tanda_orangLuar_kosong", await A.evaluate(p => netBadge(p) === "", await pid(G)));
  await E.evaluate(g => { activate(g); }, biro);
  const nE = await E.evaluate(() => allGroups().length);
  await E.evaluate(() => leaveGroup()); await sl(800);
  ok("12_keluar_pindahGrupLain", await E.evaluate((g, n) => allGroups().length === n - 1 && !grpOf(g) && (!!RB.grp || n === 1), biro, nE));

  /* ========== 13. pengaturan: profil (foto & info), privasi ========== */
  await A.evaluate(() => { view = "lang"; setPg = "prof"; render(); });
  ok("13_profil_fotoInfo", await A.evaluate(() => !!$("#avin") && !!$("#meab")));
  await A.evaluate(() => { setPg = "priv"; render(); });
  ok("13_privasi_sekitar_nomorHP", await A.evaluate(() => !!document.querySelector("[data-act=nbvis]") && !!$("#dirOn")));
  ok("13_versi43", await A.evaluate(() => +APP_VER >= 43));

  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
