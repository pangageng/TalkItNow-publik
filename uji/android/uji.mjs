// Uji di HP Android (emulator) + HP kedua (Chrome) lewat server TalkItNow sungguhan.
// Lokasi uji di tengah Samudra Atlantik supaya tidak terlihat pengguna sungguhan.
import WebSocket from "ws";
import puppeteer from "puppeteer-core";
import { execSync } from "node:child_process";
import fs from "node:fs";

const LA = -40.1234, LO = -25.4567, SITE = "https://talkitnow.pangageng.workers.dev";
const R = {}, LOG = [], sl = ms => new Promise(r => setTimeout(r, ms));
const ok = (k, v, info) => { R[k] = !!v; console.log((v ? "✅ " : "❌ ") + k + (info ? "  — " + String(info).slice(0, 300) : "")); };
const adb = c => { try { return execSync("adb " + c, {encoding:"utf8", stdio:["ignore", "pipe", "pipe"]}); } catch(e){ return String(e.stdout || "") + String(e.stderr || ""); } };
let shot = 0; const snap = name => { try { const b = execSync("adb exec-out screencap -p", {maxBuffer:50e6}); fs.writeFileSync(`hasil/${String(++shot).padStart(2, "0")}-${name}.png`, b); } catch(e){} };

/* ---------- sambungan CDP ke WebView aplikasi ---------- */
async function cdp(){
  let t = null; for (let i = 0; i < 20 && !t; i++){ try { const L = await (await fetch("http://localhost:9222/json/list")).json(); t = L.find(x => x.type === "page" && /index|talkitnow|appassets|localhost|file/.test(x.url)) || L.find(x => x.type === "page"); } catch(e){} if (!t) await sl(1500); }
  if (!t) throw new Error("WebView tidak bisa disambung");
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise((r, j) => { ws.on("open", r); ws.on("error", j); });
  let id = 0; const pend = new Map();
  ws.on("message", m => { const j = JSON.parse(m); if (j.id && pend.has(j.id)){ pend.get(j.id)(j); pend.delete(j.id); return; }
    if (j.method === "Runtime.exceptionThrown") LOG.push("ERROR " + JSON.stringify(j.params.exceptionDetails).slice(0, 600));
    if (j.method === "Runtime.consoleAPICalled" && j.params.type === "error") LOG.push("console " + JSON.stringify(j.params.args.map(a => a.value || a.description)).slice(0, 300)); });
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({id:i, method, params})); });
  await send("Runtime.enable");
  const ev = async (body, arg) => { const r = await send("Runtime.evaluate", {expression:`(async (A) => { ${body} })(${JSON.stringify(arg === undefined ? null : arg)})`, awaitPromise:true, returnByValue:true});
    if (r.result && r.result.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 400)); return r.result && r.result.result ? r.result.result.value : undefined; };
  return {ev, url:t.url};
}
const wait = async (f, ms, step = 1000) => { const t0 = Date.now(); while (Date.now() - t0 < ms){ try { if (await f()) return true; } catch(e){} await sl(step); } return false; };
const notifs = () => adb("shell dumpsys notification --noredact");
const chanInfo = name => { const d = notifs(); const m = d.match(new RegExp("NotificationChannel\\{mId='" + name + "'[^}]*\\}")); return m ? m[0] : ""; };
const countNotif = re => (notifs().match(re) || []).length;

(async () => {
  let A; try { A = await cdp(); ok("0_tersambungKeWebView", true, A.url); } catch(e){ ok("0_tersambungKeWebView", false, e.message); fs.writeFileSync("hasil/hasil.json", JSON.stringify(R, null, 1)); process.exit(1); }
  let ready = await wait(() => A.ev(`return typeof APP_VER !== "undefined";`), 45000, 1500);
  if (!ready){ await A.ev(`location.reload(); return 1;`).catch(() => {}); await sl(3000); ready = await wait(() => A.ev(`return typeof APP_VER !== "undefined";`), 45000, 1500); }
  ok("0_halamanSiap", ready, LOG.slice(0, 3).join(" || "));
  if (!ready){ snap("tidak-siap"); fs.writeFileSync("hasil/hasil.json", JSON.stringify(R, null, 1)); fs.writeFileSync("hasil/log.txt", LOG.join("\n")); process.exit(1); }
  snap("buka");
  /* 1. dasar: versi, jembatan Android */
  const base = await A.ev(`return {v:APP_VER, b:["TINTools", "TINMesh", "TINKantuk", "TINLens", "TINApp", "TINCompass"].filter(k => !!window[k]), online:navigator.onLine};`);
  ok("1_aplikasiTerbuka", base && base.v, JSON.stringify(base));
  ok("1_jembatanAndroidLengkap", base && base.b.length >= 4, base && base.b.join(","));
  ok("1_kameraDepanAda", await A.ev(`try { return TINKantuk.available(); } catch(e){ return false; }`));
  await A.ev(`RB.me.name = "Uji Android"; RB.mesh = false; RB.nbVis = "no"; saveRB(); await dmKeys(); auxTick(); try { closeShow(); } catch(e){} return 1;`);
  const pos = await wait(() => A.ev(`await ambilPos(); return !!lastPos && Math.abs(lastPos.latitude - (${LA})) < .01;`), 30000, 3000);
  ok("1_lokasiGPS", pos, await A.ev(`return lastPos ? lastPos.latitude + "," + lastPos.longitude : "kosong";`));

  /* 2. pemberitahuan tumpangan bersuara */
  await A.ev(`notifyMsg(T("rdT"), "Uji bunyi tumpangan"); return 1;`); await sl(1500);
  const ch = chanInfo("tumpangan");
  ok("2_saluranTumpangan", /mImportance=4/.test(ch) && /mSound=content/.test(ch), ch.slice(0, 300));
  ok("2_pemberitahuanMuncul", /Uji bunyi tumpangan/.test(notifs()));

  /* 3. layanan latar menyala untuk pengemudi tanpa kontak/grup */
  /* pengemudi seperti di lapangan: punya kendaraan di profil, TIDAK menyalakan pilihan kabar/menerima order apa pun */
  await A.ev(`delete RB.rdAlert; RB.drvOn = 0; RB.me.veh = {t:"mobil", mk:"Uji", cl:"Putih", pl:"UJI 1", cap:4}; saveRB(); standbyLast = ""; await standbyCfg(); siagaOn = false; return 1;`);
  const svc = await wait(() => /Siaga/.test(adb("shell dumpsys activity services id.talkitnow.app")), 20000, 2000);
  ok("3_layananLatarBerjalan", svc);

  /* 4. HP kedua (Chrome) memasang order barang; HP Android (pengemudi) diberi tahu & mengambil */
  let br, B;
  try {
    br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream"]});
    const ctx = await br.createBrowserContext(); B = await ctx.newPage();
    await ctx.overridePermissions(SITE, ["geolocation", "notifications"]); await B.setGeolocation({latitude:LA + .002, longitude:LO + .002, accuracy:10});
    await B.emulate({viewport:{width:412, height:860, deviceScaleFactor:2, isMobile:true, hasTouch:true}, userAgent:"Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36"});
    B.on("pageerror", e => LOG.push("PEER ERROR " + e.message));
    await B.goto(SITE + "/", {waitUntil:"load", timeout:60000}); await sl(4000);
    ok("4_hpKeduaTerbuka", await B.evaluate(() => typeof APP_VER !== "undefined" && APP_VER));
    await B.evaluate(async () => { RB.me.name = "Uji Peer"; RB.mesh = false; RB.nbVis = "no"; saveRB(); await dmKeys(); auxTick(); await ambilPos(); NBSCAN = Date.now(); await cellSub(); view = "ride"; render(); });
    /* HP Android: cukup buka papan Tumpangan seperti pengguna (tanpa memanggil lokasi/sel secara manual) */
    await A.ev(`lastPos = null; lastPosT = 0; for (const k of Object.keys(AUX)) if (k.startsWith("cell:")) auxClose(k); nbCells = []; view = "ride"; render(); return 1;`);
    ok("4_papanLangsungPakaiLokasi", await wait(() => A.ev(`return !!lastPos && nbCells.length > 0;`), 40000, 1000), await A.ev(`return JSON.stringify({lp:!!lastPos, c:nbCells.length, loc:typeof RDLOC === "undefined" ? "?" : RDLOC});`)); await sl(3000);
    const n0 = countNotif(/Uji tujuan otomatis/g);
    const tPost = Date.now();
    await B.evaluate(() => { ovPlain(rdFormHTML("need")); }); await sl(500);
    await B.evaluate(() => { const r = document.querySelector('input[name="rdsv"][value="barang"]'); if (r){ r.click(); r.dispatchEvent(new Event("change", {bubbles:true})); } }); await sl(400);
    await B.type("#rdto", "Uji tujuan otomatis"); await B.type("#rdpr", "10000"); await B.evaluate(() => { const i = document.querySelector("#rdit"); if (i) i.value = "Paket uji otomatis"; });
    await B.evaluate(() => document.querySelector("form[data-rdform]").requestSubmit()); await sl(1500);
    ok("4_orderTerpasang", await B.evaluate(() => !!rdMine()), await B.evaluate(() => (document.querySelector("#tnote") || {}).textContent || ""));
    const myId = await B.evaluate(() => (rdMine() || {}).id || "");
    const seen = await wait(() => A.ev(`const r = RIDES[A]; return !!r && r.st === "open";`, myId), 60000, 2000);
    ok("4_orderSampaiKeHPAndroid", seen, ((Date.now() - tPost) / 1000).toFixed(0) + " detik");
    const nf = await wait(() => countNotif(/Uji tujuan otomatis/g) > n0, 20000, 2000);
    ok("4_pengemudiDiberiTahuBerbunyi", nf);
    snap("order-masuk");
    /* ambil */
    await A.ev(`render(); return 1;`); await sl(800);
    const tk = await A.ev(`const r = RIDES[A]; if (!r) return "tak ada order"; const b = document.querySelector('[data-act="rdtake"][data-id="' + r.id + '"]'); if (!b) return "tak ada tombol Ambil"; b.click(); return "ok";`, myId);
    ok("4_tombolAmbilDitekan", tk === "ok", tk); await sl(3000); snap("ambil");
    const tAcc = Date.now();
    const deal = await wait(() => B.evaluate(() => Object.values(NEG).some(g => g.st === "deal")), 90000, 2000);
    ok("4_pemesanLangsungSepakat", deal, ((Date.now() - tAcc) / 1000).toFixed(0) + " detik");
    if (!deal){ LOG.push("DIAG A " + await A.ev(`return JSON.stringify({neg:Object.values(NEG).map(g => [g.n, g.st, g.take]), obx:OBX.length, ov:!!$("#ktov"), sv:(Object.values(RIDES).find(r => r.n === "Uji Peer") || {}).sv});`));
      LOG.push("DIAG B " + await B.evaluate(() => JSON.stringify({neg:Object.values(NEG).map(g => [g.n, g.st]), ibs:RB.ibS, ibp:IBP, mine:!!rdMine()}))); }
    const dealA = await wait(() => A.ev(`return Object.values(NEG).some(g => g.n === "Uji Peer" && g.st === "deal");`), 90000, 2000);
    ok("4_pengemudiTahuOrderDiterima", dealA, ((Date.now() - tAcc) / 1000).toFixed(0) + " detik");
    snap("sepakat");
    /* 4b. perjalanan penuh: tinjau → jemput → tiba → kode → jalan → selesai, dua HP lewat server */
    const kB = await B.evaluate(() => { const g = Object.values(NEG).find(g => g.st === "deal"); return g ? negKey(g.rid, g.other) : ""; });
    const kA = await A.ev(`const g = Object.values(NEG).find(g => g.n === "Uji Peer" && g.st === "deal"); return g ? negKey(g.rid, g.other) : "";`);
    const phA = () => A.ev(`return (NEG[A] || {}).ph || "";`, kA), phB = () => B.evaluate(k => (NEG[k] || {}).ph || "", kB);
    const clickA = act => A.ev(`try { closeShow(); } catch(e){} view = "ride"; render(); const b = document.querySelector('[data-act="' + A[0] + '"][data-k="' + A[1] + '"]'); if (!b) return "tak ada " + A[0]; b.click(); return "ok";`, [act, kA]);
    const clickB = act => B.evaluate(([act, k]) => { view = "ride"; render(); const b = document.querySelector(`[data-act="${act}"][data-k="${k}"]`); if (!b) return "tak ada " + act; b.click(); return "ok"; }, [act, kB]);
    ok("4b_tahapSepakat", await wait(async () => ["tinjau", "jemput"].includes(await phA()) && ["tinjau", "jemput"].includes(await phB()), 30000), (await phA()) + "/" + (await phB()));
    /* v105: penumpang yang sudah "Langsung sepakat" tidak perlu menyetujui lagi (HP kedua versi lama: tekan Datang jemput) */
    const autoGo = await wait(async () => (await phB()) === "jemput" && (await phA()) === "jemput", 40000); ok("4b_langsungJemputTanpaMenunggu", autoGo, (await phA()) + "/" + (await phB())); LOG.push("langsung jemput otomatis: " + autoGo); if (!autoGo) await clickB("tjgo");
    ok("4b_pengemudiTahuJemput", await wait(async () => (await phA()) === "jemput", 60000), await phA()); await A.ev(`try { closeShow(); } catch(e){} view = "ride"; render(); return 1;`); await sl(800); snap("tahap-" + await phA());
    ok("4b_navigasiJemputTampil", await A.ev(`view = "ride"; render(); const b = document.querySelector('.rdnow [data-act="tjnav"]'), n = document.querySelector(".rdnow .nvbox"); return !!b && !!n && /Titik jemput/.test(n.textContent) && /Uji tujuan otomatis/.test(n.textContent);`)); snap("navigasi-jemput");
    ok("4b_pengemudiTiba", (await clickA("tjarr")) === "ok");
    ok("4b_penumpangTahuTiba", await wait(async () => (await phB()) === "tiba", 60000), await phB()); await A.ev(`try { closeShow(); } catch(e){} view = "ride"; render(); return 1;`); await sl(800); snap("tahap-" + await phA());
    const code = await B.evaluate(k => (NEG[k] || {}).code || "", kB);
    await wait(() => A.ev(`return !!(NEG[A] || {}).ch;`, kA), 30000);
    await A.ev(`view = "ride"; render(); await new Promise(r => setTimeout(r, 300)); const c = document.querySelector("#tjcode"); if (c){ c.value = A; c.dispatchEvent(new Event("input", {bubbles:true})); } return 1;`, code);
    const st = await A.ev(`const b = document.querySelector('[data-act="tjstart"][data-k="' + A + '"]'); if (!b) return "tak ada tombol"; b.click(); return "ok";`, kA);
    ok("4b_kodeJemputMulai", await wait(async () => (await phA()) === "jalan", 20000), st + " · " + await phA() + " · " + (await A.ev(`return $("#ktov") ? "dialog sensor" : "";`)));
    ok("4b_penumpangTahuJalan", await wait(async () => (await phB()) === "jalan", 60000), await phB());
    snap("jalan");
    await A.ev(`view = "ride"; render(); const b = document.querySelector('[data-act="tjend"][data-k="' + A + '"]'); if (b){ b.dataset.sure = "1"; b.click(); } await new Promise(r => setTimeout(r, 1500)); const f = document.querySelector("form[data-tjend]"); if (f) f.requestSubmit(); return 1;`, kA);
    ok("4b_selesai", await wait(async () => (await phA()) === "selesai", 20000), await phA());
    ok("4b_penumpangTahuSelesai", await wait(async () => (await phB()) === "selesai", 60000), await phB());
    ok("4c_kartuSelesaiJelasTanpaTombolAktif", await A.ev(`view = "ride"; render(); const c = [...document.querySelectorAll(".rdneg")].find(x => /Uji Peer/.test(x.textContent)); return !!c && c.classList.contains("ended") && !c.querySelector('[data-act="rdring"]') && /Selesai/.test(c.textContent);`)); snap("selesai-kartu");
    snap("selesai");
    /* 5. aplikasi di latar: kabar tetap masuk sebagai pemberitahuan */
    adb("shell input keyevent KEYCODE_HOME"); await sl(4000);
    const n1 = countNotif(/Uji Peer|TalkItNow · /g);
    await B.evaluate(async () => { const g = Object.values(NEG).find(g => g.st === "deal"); await negSend(g.other, "rdx", {rid:g.rid, a:"ph", ph:"tinjau"}); });
    const bg = await wait(() => countNotif(/Uji Peer|TalkItNow · /g) > n1, 60000, 3000);
    ok("5_kabarMasukSaatAplikasiDitutup", bg); snap("latar");
    adb("shell input keyevent KEYCODE_WAKEUP"); adb("shell am start -W -n id.talkitnow.app/.MainActivity"); await sl(4000);
    ok("5_aplikasiKembaliDepan", /id\.talkitnow\.app/.test(adb("shell dumpsys activity activities").split("\n").filter(l => /mResumedActivity|topResumedActivity/.test(l)).join(" ")));
    /* bersihkan order uji */
    await B.evaluate(() => { const m = rdMine(); if (m){ m.st = "x"; rdPost(m); rdSave(); } }).catch(() => {});
  } catch(e){ ok("4_skenarioDuaHP", false, e.message); }
  adb("shell input keyevent KEYCODE_WAKEUP"); adb("shell am start -W -n id.talkitnow.app/.MainActivity"); await sl(3000);
  /* 6. sensor kantuk: layanan kamera depan berjalan tanpa crash (emulator tidak punya wajah → hasil "gagal" juga berarti sensor menilai) */
  const kt = await A.ev(`window.__kt = []; const o = window.kantukIn; window.kantukIn = s => { window.__kt.push(JSON.parse(s).st); return o(s); }; KT.lanjut = 0; return TINKantuk.start(ktCfg("cek", 0));`);
  ok("6_sensorKantukMulai", kt === "ok", kt);
  const ktRes = await wait(() => A.ev(`return window.__kt.some(s => /cek_ok|cek_gagal/.test(s));`), 40000, 2000);
  ok("6_sensorKantukMenilai", ktRes, await A.ev(`return window.__kt.join(",");`)); snap("kantuk");
  ok("6_sensorKantukKabarLangsung", await A.ev(`return window.__kt.filter(s => s === "lv").length >= 5;`), await A.ev(`return window.__kt.filter(s => s === "lv").length + " kabar";`));
  await A.ev(`TINKantuk.stop(); return 1;`); await sl(2000);
  /* 6c. penilai wajah dengan foto wajah sungguhan (dikirim pemilik): mata terbuka, terpejam, kamera belakang tanpa wajah */
  const img = f => "data:image/jpeg;base64," + fs.readFileSync(new URL("./wajah/" + f, import.meta.url)).toString("base64");
  const BUKA = img("buka.jpg"), PEJAM = img("pejam.jpg"), RUANG = img("ruang.jpg");
  const ujiSeq = async (seq, until, ms = 30000) => { await A.ev(`window.__kt = []; window.__ki = []; const o = window.__ktIn || window.kantukIn; window.__ktIn = o; window.kantukIn = s => { const x = JSON.parse(s); window.__kt.push(x.st); if (x.st === "ujiImg" || x.st === "ujiErr") window.__ki.push(x); return o(s); }; return 1;`);
    const r = await A.ev(`return TINKantuk.uji(JSON.stringify({seq:A}));`, seq); if (r !== "ok") return {r};
    await wait(() => A.ev(`return window.__kt.includes("ujiDone") || window.__kt.includes("ujiErr");`), ms, 500); await sl(1500);
    return {kt:await A.ev(`return window.__kt.filter(s => s !== "lv").join(",");`), ki:await A.ev(`return JSON.stringify(window.__ki);`)}; };
  await A.ev(`TINKantuk.start(ktCfg("cek", 1)); return 1;`); await sl(2500);
  const u1 = await ujiSeq([{img:BUKA, ms:11000}]);
  ok("6c_fotoMataTerbuka_terbaca", /"n":1/.test(u1.ki || "") && JSON.parse(u1.ki || "[{}]")[0].le > 0.5, u1.ki);
  ok("6c_cekLolosDenganWajahAsli", /cek_ok/.test(u1.kt || ""), u1.kt);
  const u2 = await ujiSeq([{img:PEJAM, ms:2600}]);
  ok("6c_fotoMataTerpejam_terbaca", /"n":1/.test(u2.ki || "") && Math.max(JSON.parse(u2.ki || "[{}]")[0].le, JSON.parse(u2.ki || "[{}]")[0].re) < 0.4, u2.ki);
  ok("6c_alarmBangunBerbunyi", /l3/.test(u2.kt || ""), u2.kt);
  const u3 = await ujiSeq([{img:BUKA, ms:1600}]);
  ok("6c_bukaMata_alarmBerhenti", /ok3/.test(u3.kt || "") || /ok3/.test(await A.ev(`return (window.__kt || []).join(",");`)), u3.kt);
  const u4 = await ujiSeq([{img:RUANG, ms:600}]);
  ok("6c_kameraBelakang_tanpaWajah", /"n":0/.test(u4.ki || ""), u4.ki);
  await A.ev(`TINKantuk.stop(); return 1;`); await sl(2000);
  await A.ev(`TINKantuk.start(ktCfg("cek", 0)); return 1;`); await sl(2500);
  const u5 = await ujiSeq([{img:PEJAM, ms:11000}]);
  ok("6c_cekMataTerpejam_ditolak", /cek_gagal/.test(u5.kt || ""), u5.kt);
  await A.ev(`TINKantuk.stop(); return 1;`); await sl(2000);
  ok("6_sensorKantukBerhenti", !/Kantuk/.test(adb("shell dumpsys activity services id.talkitnow.app").split("ServiceRecord").filter(x => /Kantuk/.test(x) && /isForeground=true/.test(x)).join("")));
  /* 7. halaman utama dibuka satu per satu: tanpa galat */
  for (const v of ["home", "ride", "kantuk", "jalan", "hub"]){ await A.ev(`try { closeShow(); } catch(e){} view = ${JSON.stringify(v)}; render(); window.scrollTo(0, 0); return 1;`, null).catch(e => LOG.push("ERROR render " + v + " " + e.message)); await sl(1500); snap("hal-" + v); }
  await A.ev(`view = "home"; RB.drvOn = 0; saveRB(); render(); return 1;`);
  ok("9_tanpaGalatJS", !LOG.some(l => /^ERROR|PEER ERROR/.test(l)), LOG.filter(l => /ERROR/.test(l)).slice(0, 5).join(" || "));
  fs.writeFileSync("hasil/hasil.json", JSON.stringify(R, null, 1)); fs.writeFileSync("hasil/log.txt", LOG.join("\n"));
  if (br) await br.close();
  const bad = Object.entries(R).filter(([k, v]) => !v); console.log(bad.length ? "GAGAL: " + bad.map(x => x[0]).join(", ") : "SEMUA LULUS (" + Object.keys(R).length + ")");
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); fs.writeFileSync("hasil/hasil.json", JSON.stringify(R, null, 1)); process.exit(2); });
