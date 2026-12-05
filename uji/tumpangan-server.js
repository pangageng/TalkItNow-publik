// Uji v76 (server asli src/worker.js): data ongkos dari pengguna, penilaian, proxy peta (cari tempat, nama titik, jarak rute).
const fs = require("fs"), path = require("path");
(async () => {
  const R = {}, ok = (k, v) => { R[k] = v; };
  const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {v:0, r:[]};");
  fs.writeFileSync("/tmp/_wk_tp.mjs", src);
  const store = new Map();
  global.caches = {default:{match:async k => store.has(k.url) ? new Response(store.get(k.url)) : undefined, put:async (k, r) => { store.set(k.url, await r.text()); }}};
  const calls = [];
  global.fetch = async (u, o) => { u = String(u); calls.push({u, ua:((o || {}).headers || {})["User-Agent"] || ""});
    if (u.includes("nominatim.openstreetmap.org/search")) return new Response(JSON.stringify([{display_name:"Stasiun Malang Kota Baru, Klojen, Malang", lat:"-7.9774", lon:"112.6370"}]));
    if (u.includes("nominatim.openstreetmap.org/reverse")) return new Response(JSON.stringify({display_name:"Jalan Lingkar Blimbing Indah 47, Blimbing, Malang", address:{road:"Jalan Lingkar Blimbing Indah"}}));
    if (u.includes("router.project-osrm.org")) return new Response(JSON.stringify({routes:[{distance:4823, duration:780, geometry:{coordinates:[[112.65, -7.93], [112.64, -7.95], [112.637, -7.977]]}}]}));
    return new Response("{}", {status:404}); };
  const W = await import("/tmp/_wk_tp.mjs"), { DatabaseSync } = require("node:sqlite"), db = new DatabaseSync(":memory:");
  const D = new W.Direktori({storage:{sql:{exec(qq, ...a){ const st = db.prepare(qq); if (/^\s*SELECT/i.test(qq)) return st.all(...a); st.run(...a); return []; }}}}, {});
  const post = async (p, b) => { const r = await D.fetch(new Request("https://dir/" + p, {method:"POST", body:JSON.stringify(b)})); return {st:r.status, j:await r.json().catch(() => ({}))}; };
  const A = {pid:"andi000001", s:"rahasia-andi-1234567890"}, B = {pid:"budi000002", s:"rahasia-budi-1234567890"}, C = {pid:"citra00003", s:"rahasia-citra-123456789"};
  const pa = {la:-7.9336, lo:112.6516}, pb = {la2:-7.9774, lo2:112.6370};
  /* per km: tiga orang menyumbang tarif motor */
  for (const [u, pr] of [[A, 2200], [B, 2500], [C, 9000]]) await post("tp/ongkos/tambah", Object.assign({k:"km", vt:"motor", cc:"ID", cur:"Rp", pr}, pa, u));
  let q = await post("tp/ongkos", Object.assign({vt:"motor"}, pa, pb));
  ok("1_akunBaruDitahan24Jam", q.j.km.length === 0);
  db.prepare("UPDATE au SET ts = ?").run(Date.now() - 2 * 86400000);
  q = await post("tp/ongkos", Object.assign({}, pa, pb));
  const m = q.j.km.find(x => x.vt === "motor");
  ok("1_medianPerKm_tahanAngkaAneh", !!m && m.n === 3 && m.med === 2500 && m.p25 < m.med && m.p75 > m.med);
  /* data diganti, bukan ditambah */
  await post("tp/ongkos/tambah", Object.assign({k:"km", vt:"motor", cc:"ID", cur:"Rp", pr:2400}, pa, C));
  q = await post("tp/ongkos", Object.assign({}, pa, pb));
  ok("2_satuDataPerOrang", q.j.km.find(x => x.vt === "motor").n === 3 && q.j.km.find(x => x.vt === "motor").med === 2400);
  /* ongkos per rute (termasuk angkutan umum) */
  await post("tp/ongkos/tambah", Object.assign({k:"rt", vt:"angkot", cc:"ID", cur:"Rp", pr:5000, km:4.8, note:"angkot AL"}, pa, pb, A));
  await post("tp/ongkos/tambah", Object.assign({k:"rt", vt:"motor", cc:"ID", cur:"Rp", pr:15000, km:4.8}, pa, pb, B));
  q = await post("tp/ongkos", Object.assign({}, pa, pb));
  ok("3_ongkosRute_dikelompokkanPerKendaraan", q.j.rt.some(g => g.vt === "angkot" && g.med === 5000 && g.list[0].note === "angkot AL") && q.j.rt.some(g => g.vt === "motor" && g.med === 15000));
  const far = await post("tp/ongkos", {la:-7.9336, lo:112.6516, la2:-7.80, lo2:112.50});
  ok("3_ruteLainTidakTercampur", far.j.rt.length === 0 && far.j.km.length >= 1);
  /* v78: sumber harga — orang yang sama boleh mencatat harga aplikasi berbeda untuk rute sama */
  await post("tp/ongkos/tambah", Object.assign({k:"rt", vt:"motor", cc:"ID", cur:"Rp", pr:13000, km:7.5, src:"app:maxim", note:"Maxim"}, pa, pb, A));
  await post("tp/ongkos/tambah", Object.assign({k:"rt", vt:"motor", cc:"ID", cur:"Rp", pr:16000, km:7.5, src:"app:gojek", ph:"0123456789abcdef0123456789abcdef"}, pa, pb, A));
  await post("tp/ongkos/tambah", Object.assign({k:"rt", vt:"motor", cc:"ID", cur:"Rp", pr:999, src:"palsu"}, pa, pb, C));
  q = await post("tp/ongkos", Object.assign({}, pa, pb));
  const mo = q.j.rt.find(g => g.vt === "motor");
  ok("3b_sumberHarga_tersimpan", mo.list.some(x => x.src === "app:maxim" && x.pr === 13000) && mo.list.some(x => x.src === "app:gojek" && x.pr === 16000));
  ok("3c_fotoBukti_tersimpan", mo.list.some(x => x.src === "app:gojek" && x.ph === "0123456789abcdef0123456789abcdef") && mo.list.find(x => x.src === "app:maxim").ph === "");
  ok("3b_sumberTidakDikenal_jadiSendiri", mo.list.some(x => x.pr === 999 && x.src === "self"));
  /* bantahan */
  const angId = q.j.rt.find(g => g.vt === "angkot").list[0].id;
  for (const u of [B, C]) await post("tp/ongkos/nilai", Object.assign({id:angId, v:-1}, u));
  const D3 = {pid:"dodi000004", s:"rahasia-dodi-1234567890"}; await post("tp/ongkos/nilai", Object.assign({id:angId, v:-1}, D3));
  q = await post("tp/ongkos", Object.assign({}, pa, pb));
  ok("4_dibantah3_disembunyikan", !q.j.rt.some(g => g.vt === "angkot"));
  /* keamanan */
  ok("5_bukanPemilik_ditolak", (await post("tp/ongkos/tambah", Object.assign({k:"km", vt:"motor", pr:1000}, pa, {pid:A.pid, s:"salah-salah-salah-salah"}))).st === 403);
  ok("5_dataTidakSah_ditolak", (await post("tp/ongkos/tambah", Object.assign({k:"km", vt:"roket", pr:1000}, pa, A))).st === 400);
  /* penilaian */
  await post("tp/nilai/tambah", Object.assign({to:B.pid, rid:"rid1", st:5, tx:"ramah"}, A));
  await post("tp/nilai/tambah", Object.assign({to:B.pid, rid:"rid2", st:4}, C));
  ok("6_nilaiSehariSekali", (await post("tp/nilai/tambah", Object.assign({to:B.pid, rid:"rid3", st:1}, A))).st === 429);
  ok("6_tidakBisaMenilaiDiriSendiri", (await post("tp/nilai/tambah", Object.assign({to:A.pid, rid:"x", st:5}, A))).st === 400);
  const nl = await post("tp/nilai/lihat", {p:[B.pid, A.pid]});
  ok("6_rataRata", nl.j.r[B.pid] && nl.j.r[B.pid].n === 2 && nl.j.r[B.pid].av === 4.5 && !nl.j.r[A.pid]);
  /* proxy peta */
  const H = async p => (await W.default.fetch(new Request("https://x" + p), {})).json();
  const c1 = await H("/geo/cari?q=stasiun%20malang&la=-7.93&lo=112.65"), c2 = await H("/geo/cari?q=stasiun%20malang&la=-7.93&lo=112.65");
  ok("7_cariTempat", c1.length === 1 && Math.abs(c1[0].la + 7.9774) < 1e-6 && /Stasiun Malang/.test(c1[0].n));
  ok("7_tersimpanSementara_tidakMembebaniNominatim", JSON.stringify(c1) === JSON.stringify(c2) && calls.filter(c => c.u.includes("/search")).length === 1);
  ok("7_identitasJelas", calls.every(c => /TalkItNow/.test(c.ua)));
  const bk = await H("/geo/balik?la=-7.9336&lo=112.6516");
  ok("8_namaTitik", bk.s === "Jalan Lingkar Blimbing Indah");
  const rt = await H("/rute?a=-7.9336,112.6516&b=-7.9774,112.6370");
  ok("9_jarakRute", rt.km === 4.8 && rt.mn === 13 && rt.g.length >= 2);
  ok("9_masukanSalah_aman", Object.keys(await H("/rute?a=x&b=1,2")).length === 0);
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
  process.exit(bad.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
