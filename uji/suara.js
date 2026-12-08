// Uji v51: suara otomatis percakapan bisa dimatikan, 🔊 di jawaban lawan bicara, huruf latin untuk kalimat ketikan/dengaran (modul cara baca kanji).
const puppeteer = require("puppeteer-core");
const http = require("http"), fs = require("fs"), path = require("path");
const ROOT = process.argv[2] || path.join(__dirname, "..", "app/src/main/assets/www");
const CLOUD = {}, DIR = {}, NAMA = {}, BK = {};
const srv = http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split("?")[0]);
  if (u.startsWith("/berkas")){ if (q.method === "POST"){ const b = []; q.on("data", c => b.push(c)); q.on("end", () => { const id = Math.random().toString(16).slice(2).padEnd(32, "0").slice(0, 32); CLOUD[id] = Buffer.concat(b); r.writeHead(200, {"content-type":"application/json"}); r.end(JSON.stringify({id})); }); return; }
    const d = CLOUD[u.slice(8)]; if (!d){ r.writeHead(404); r.end(); return; } r.writeHead(200); r.end(d); return; }
  if (u.startsWith("/dir/")){ const b = []; q.on("data", c => b.push(c)); q.on("end", async () => { const res = await DIRO.fetch(new Request("https://dir/" + u.slice(5), {method:"POST", body:Buffer.concat(b).toString() || "{}"})); r.writeHead(res.status, {"content-type":"application/json"}); r.end(await res.text()); }); return; }
  if (["/gabung", "/telpon", "/profil"].includes(u)) u = "/index.html";
  let f = path.join(ROOT, u); if (f.endsWith("/")) f += "index.html";
  fs.readFile(f, (e, d) => { if (e){ r.writeHead(404); r.end(); return; } r.writeHead(200, {"content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".js") ? "text/javascript" : "application/octet-stream"}); r.end(d); });
});
let DIRO = null;
const sl = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  { const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = " + fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/layanan-awal.json"), "utf8") + ";");
    fs.writeFileSync("/tmp/_wk_uji.mjs", src); const W = await import("/tmp/_wk_uji.mjs"), { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(":memory:");
    global.__db = db; DIRO = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = db.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {}); }
  await new Promise(r => srv.listen(8781, r));
  const br = await puppeteer.launch({executablePath:"/usr/bin/google-chrome", headless:"new", args:["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"]});
  const pages = [], log = [], hist = {};
  async function phone(name, lat, lon, url){
    const ctx = await br.createBrowserContext(), p = await ctx.newPage();
    await ctx.overridePermissions("http://localhost:8781", ["geolocation", "camera", "microphone"]);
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
    await p.goto(url || "http://localhost:8781/index.html", {waitUntil:"load"});
    await sl(400);
    pages.push({name, p}); return p;
  }
  const R = global.__R = {}, ok = (k, v) => { R[k] = v; }; global.__log = log;
  const pid = P => P.evaluate(() => RB.me.id);



  const A = await phone("A");
  await A.evaluate(() => { setSp("JP", "ja"); window.__said = []; say = (t, b, l) => { window.__said.push([t, l]); }; window.__toasts = []; const ot = toast; toast = m => { window.__toasts.push(m); return ot(m); };
    const rf = window.fetch; window.fetch = (u, o) => String(u).includes("/kamus/") ? fetch.__real(location.origin + "/kamus/" + String(u).split("/kamus/")[1], o) : rf(u, o); });
  await A.evaluate(() => { window.fetch.__real = null; });
  await A.evaluate(() => { window.fetch.__real = u => new Promise((ok, no) => { const x = new XMLHttpRequest(); x.open("GET", u); x.responseType = "blob"; x.onload = () => ok(new Response(x.response, {status:x.status})); x.onerror = no; x.send(); }); });
  /* 1. tombol suara otomatis */
  await A.evaluate(() => { cvClose(); cvOpen("toilet"); }); await sl(300);
  ok("1_tombolSuara_ada", await A.evaluate(() => !!document.querySelector("#cv .cvhead .cvsnd")));
  ok("1_awalBersuara", await A.evaluate(() => !RB.cvMute && __said.length > 0));
  await A.evaluate(() => { __said.length = 0; document.querySelector(".cvsnd").click(); }); await sl(200);
  ok("1_dimatikan", await A.evaluate(() => RB.cvMute === true && document.querySelector(".cvsnd").textContent.includes("🔇") && document.querySelector(".cvsnd").getAttribute("aria-pressed") === "false"));
  await A.evaluate(() => { document.querySelector('.cva[data-act="cvans"]').click(); const n = document.querySelector('.cvn[data-act="cvmine"]'); if (n) n.click(); }); await sl(300);
  ok("1_bisuSaatMemilih", await A.evaluate(() => __said.length === 0));
  await A.evaluate(() => { const b = document.querySelectorAll("#cvlog .cvb.me .cvs"); b[b.length - 1].click(); }); await sl(100);
  ok("1_tombolGelembung_tetapBersuara", await A.evaluate(() => __said.length === 1));
  /* 2. jawaban lawan bicara punya 🔊 */
  ok("2_jawabanDia_ada🔊", await A.evaluate(() => Array.from(document.querySelectorAll("#cvlog .cvb.they")).every(b => b.querySelector(".cvs"))));
  await A.evaluate(() => { __said.length = 0; const b = document.querySelectorAll("#cvlog .cvb.they .cvs"); b[b.length - 1].click(); }); await sl(100);
  ok("2_jawabanDia_diputar", await A.evaluate(() => __said.length === 1 && !!__said[0][0]));
  /* 3. jawaban yang didengar: cara baca + 🔊 */
  await A.evaluate(() => { cvTheir(CA[Object.keys(CA).find(k => !CA[k].num)], {heard:"こちらです", gist:"di sini", tr:"di sini"}); }); await sl(400);
  ok("3_didengar_caraBaca", await A.evaluate(() => { const b = document.querySelector("#cvlog .cvb.heard:last-of-type") || [...document.querySelectorAll("#cvlog .cvb.heard")].pop(); return b && b.querySelector(".cvr") && b.querySelector(".cvr").textContent; }) === "Kochiradesu");
  await A.evaluate(() => { __said.length = 0; [...document.querySelectorAll("#cvlog .cvb.heard .cvs")].pop().click(); }); await sl(100);
  ok("3_didengar_diputar", await A.evaluate(() => __said.length === 1 && __said[0][0] === "こちらです"));
  /* 4. ketikan: kana langsung, kanji tanpa modul → petunjuk */
  await A.evaluate(() => { trP = async () => "トイレはどこですか"; $("#cvtx").value = "toilet di mana"; document.querySelector("form[data-cvform]").requestSubmit(); }); await sl(500);
  ok("4_ketikanKana_caraBaca", await A.evaluate(() => { const b = [...document.querySelectorAll("#cvlog .cvb.me")].pop(); return b.querySelector(".cvr") && b.querySelector(".cvr").textContent; }) === "Toirehadokodesuka");
  await A.evaluate(() => { trP = async () => "駅はどこですか"; $("#cvtx").value = "stasiun di mana"; document.querySelector("form[data-cvform]").requestSubmit(); }); await sl(500);
  ok("4_kanjiTanpaModul_petunjuk", await A.evaluate(() => __toasts.some(t => /Cara baca kanji/.test(t))));
  /* 5. unduh modul cara baca kanji */
  await A.evaluate(() => { cvClose(); openView && 0; }); 
  ok("5_baris_diModul", await A.evaluate(() => mbCard("ja", true).includes('data-act="jakdl"') && !mbCard("ko", true).includes("jakdl")));
  console.log("fx:", await A.evaluate(() => String(window.fetch).slice(0, 120) + " | " + typeof fetch.__real));
  console.log("dl:", await A.evaluate(async () => { try { const r = await fetch(SITE + "/kamus/ja/cc.dat.gz"); return SITE + " " + r.status + " " + (await r.blob()).size; } catch(e){ return "err " + e; } }));
  await A.evaluate(() => jaKanjiDl()); for (let i = 0; i < 60 && !(await A.evaluate(() => RB.kamusJa === 1 && JADL === null)); i++) await sl(500);
  ok("5_terunduh", await A.evaluate(() => RB.kamusJa === 1 && mbCard("ja", true).includes('data-act="jakdel"')));
  console.log("st:", await A.evaluate(() => JSON.stringify([RB.kamusJa, JADL, __toasts.slice(-3)])));
  const t0 = Date.now();
  const r5 = await A.evaluate(() => latinOf("駅はどこですか？", "ja"));
  ok("5_kanji_romaji", r5 === "Eki wa doko desu ka?"); console.log("romaji:", r5, (Date.now() - t0) + " ms");
  const r6 = await A.evaluate(() => latinOf("トイレを使ってもいいですか。", "ja")); console.log("romaji2:", r6);
  ok("5_kanji_romaji2", /^Toire o tsukatte mo ii desu ka\.$/.test(r6));
  console.log("contoh:", JSON.stringify(await A.evaluate(async () => { const o = []; for (const x of ["すみません、これをください。", "病院に行きたいです。", "日本語が分かりません。", "このバスは東京駅に行きますか？", "財布をなくしました。", "ちょっと待ってください。", "いくらですか", "ありがとうございました"]) o.push(x + " → " + await latinOf(x, "ja")); return o; }), null, 1));
  ok("5_kana_jugaDipisah", await A.evaluate(() => latinOf("こちらです", "ja")) === "Kochira desu");
  ok("5_bersihkanBerkas_kamusTetap", await A.evaluate(async () => { const ks = await IDB.keys(); return ks.filter(k => String(k).startsWith("kamus:")).length === 13; }));
  /* 6. huruf lain */
  ok("6_korea", await A.evaluate(() => latinOf("안녕하세요", "ko")) === "Annyeonghaseyo");
  ok("6_kiril", await A.evaluate(() => latinOf("Где туалет?", "ru")) === "Gde tualet?");
  /* 7. terjemahan bebas: cara baca muncul */
  await A.evaluate(() => { trP = async () => "駅はどこですか"; sayFree("stasiun di mana"); }); await sl(1500);
  ok("7_terjemahBebas_caraBaca", await A.evaluate(() => ($("#trro") || {}).textContent) === "Eki wa doko desu ka");
  await A.screenshot({path:__dirname + "/hasil-v51-terjemah.png"});
  /* 8. hapus modul */
  await A.evaluate(() => jaKanjiDel()); await sl(300);
  ok("8_dihapus", await A.evaluate(async () => RB.kamusJa === 0 && !(await IDB.keys()).some(k => String(k).startsWith("kamus:"))));
  await A.evaluate(() => { [...document.querySelectorAll("button")].filter(b => /Tutup/.test(b.textContent) && b.offsetParent).forEach(b => b.click()); RB.cvMute = true; cvClose(); cvOpen("toilet"); document.querySelector('.cva[data-act="cvans"]').click(); cvTheir(CA.yes || CA[Object.keys(CA)[0]], {heard:"駅はあちらです", gist:"di sana", tr:"Stasiun ada di sana"}); }); await sl(1500);
  await A.screenshot({path:__dirname + "/hasil-v51-percakapan.png"});
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  console.log(log.length ? "galat:\n" + [...new Set(log)].slice(0, 30).join("\n") : "tanpa galat");
  await br.close(); srv.close(); process.exit(0);
})().catch(e => { console.error(String(e).slice(0, 300)); console.log(JSON.stringify(global.__R, null, 1)); console.log((global.__log || []).slice(0, 30).join("\n")); process.exit(1); });
