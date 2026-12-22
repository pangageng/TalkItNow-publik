// Uji v114: server penerus hemat tulisan penyimpanan (batas harian layanan gratis) & kotak masuk lama tetap terbaca;
// kirim ulang 36 jam & tanda pesan tertunda. Kode server asli (src/worker.js) dengan penyimpanan tiruan yang MENGHITUNG baris tertulis.
const fs = require("fs"), path = require("path");
(async () => {
  const R = {}, ok = (k, v) => { R[k] = v; };
  const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/import AWAL from [^;]+;/, "const AWAL = {};");
  fs.writeFileSync("/tmp/_wk_t114.mjs", src); const W = await import("/tmp/_wk_t114.mjs");
  function room(){ const st = new Map(); let alarm = null; const c = {w:0};
    const ctx = {storage:{get:async k => st.get(k), put:async (k, v) => { c.w++; st.set(k, JSON.parse(JSON.stringify(v))); }, delete:async k => { c.w++; st.delete(k); }, setAlarm:async t => { c.w++; alarm = t; }, getAlarm:async () => alarm, deleteAll:async () => st.clear()},
      getWebSockets:() => [], acceptWebSocket(){}, waitUntil(){} };
    const r = new W.Room(ctx, {}); r.__st = st; r.__c = c; return r; }
  const kirim = (r, m) => r.fetch(new Request("https://room/kirim", {method:"POST", body:m}));
  const ambil = async (r, s) => (await r.fetch(new Request("https://room/ambil?s=" + s))).json();
  /* 1. pesan pribadi: 2 baris per pesan (setelah pesan pertama yang memasang alarm) */
  const A = room(); await kirim(A, "pm|a1|isi1"); const w1 = A.__c.w; for (let i = 2; i <= 101; i++) await kirim(A, "pm|a" + i + "|isi" + i);
  const per = (A.__c.w - w1) / 100; ok("1_pesanPribadi_2baris", per <= 2 ? "✅ " + per + " baris/pesan (dulu 5)" : "⛔ " + per + " baris/pesan");
  const j = await ambil(A, 0); ok("2_kotakMasukUtuh", j.s === 101 && j.L.length === 101 && j.L[0] === "pm|a1|isi1" ? "✅ 101 pesan, urut" : "⛔ " + JSON.stringify(j).slice(0, 120));
  const j2 = await ambil(A, 99); ok("3_ambilSejak", j2.L.length === 2 && j2.L[1] === "pm|a101|isi101" ? "✅" : "⛔ " + JSON.stringify(j2).slice(0, 120));
  /* 4. sinyal rutin: 1 baris */
  const B = room(); await B.simpan("E_x|g|pos1", null); const w2 = B.__c.w; for (let i = 0; i < 50; i++) await B.simpan("E_x" + i + "|g|pos", null);
  const pe = (B.__c.w - w2) / 50; ok("4_sinyalRutin_1baris", pe <= 1 ? "✅ " + pe + " baris/sinyal (dulu 2)" : "⛔ " + pe);
  /* 5. kotak masuk bentuk lama (q + qs) tetap terbaca & diteruskan nomornya */
  const C = room(); C.__st.set("qs", 7); C.__st.set("q", [[6, "pm|o6|lama"], [7, "pm|o7|lama"]]);
  const j3 = await ambil(C, 5); ok("5_bentukLamaTerbaca", j3.s === 7 && j3.L.length === 2 ? "✅" : "⛔ " + JSON.stringify(j3));
  const k = await (await kirim(C, "pm|n8|baru")).json(); const j4 = await ambil(C, 0);
  ok("6_lanjutNomorLama", k.s === 8 && j4.L.length === 3 && !C.__st.has("qs") && !C.__st.has("q") ? "✅ nomor 8, bentuk lama dibuang" : "⛔ " + JSON.stringify([k, j4, [...C.__st.keys()]]));
  /* 7. batas kotak masuk tetap 150 */
  const D = room(); for (let i = 1; i <= 170; i++) await kirim(D, "pm|d" + i + "|x"); const j5 = await ambil(D, 0);
  ok("7_batas150", j5.L.length === 150 && j5.s === 170 && j5.L[0] === "pm|d21|x" ? "✅" : "⛔ " + j5.L.length);
  /* 8. riwayat sambungan (h) tetap memuat pesan pribadi untuk versi lama */
  ok("8_riwayatUntukVersiLama", (D.__st.get("h") || []).some(l => l === "pm|d170|x") ? "✅" : "⛔");
  /* 9. aplikasi: kirim ulang 36 jam & tanda tertunda */
  const html = fs.readFileSync(path.join(__dirname, "..", "app/src/main/assets/www/index.html"), "utf8");
  ok("9_kirimUlang36jam", /now - x\.ts > 36 \* 3600e3/.test(html) && /function obxTipHTML/.test(html) && /rlyBad:"/.test(html) ? "✅" : "⛔");
  let bad = 0; for (const [k2, v] of Object.entries(R)){ console.log(k2.padEnd(26), v); if (/⛔/.test(v)) bad++; }
  console.log(bad ? "GAGAL " + bad : "SEMUA LULUS"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("GALAT", e); process.exit(2); });
