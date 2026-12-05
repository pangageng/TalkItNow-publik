// Uji v71: layanan dorong (FCM) di perantara — kode server asli (src/worker.js) dengan Google tiruan.
const fs = require("fs"), path = require("path"), crypto = require("crypto");
(async () => {
  const R = {}, ok = (k, v) => { R[k] = v; };
  const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/^import AWAL from .*$/m, "const AWAL = {};");
  fs.writeFileSync("/tmp/_wk_dorong.mjs", src); const W = await import("/tmp/_wk_dorong.mjs");
  const { privateKey, publicKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
  const SA = { project_id: "talkitnow-uji", client_email: "x@talkitnow-uji.iam.gserviceaccount.com", private_key: privateKey.export({ type: "pkcs8", format: "pem" }) };
  const env = { FCM_SA: JSON.stringify(SA), FCM_CFG: JSON.stringify({ apiKey: "AIzaUji", appId: "1:2:android:3", projectId: "talkitnow-uji", senderId: "2" }) };
  /* Google tiruan */
  const sent = []; let tokCalls = 0, jwtOK = false;
  global.fetch = async (u, o) => {
    if (u === "https://oauth2.googleapis.com/token") { tokCalls++; const jwt = decodeURIComponent(o.body.split("assertion=")[1]); const [h, c, s] = jwt.split(".");
      jwtOK = crypto.verify("RSA-SHA256", Buffer.from(h + "." + c), publicKey, Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64")) && JSON.parse(Buffer.from(c, "base64url")).scope.includes("firebase.messaging");
      return new Response(JSON.stringify({ access_token: "AT", expires_in: 3600 })); }
    if (u.startsWith("https://fcm.googleapis.com/v1/projects/talkitnow-uji/messages:send")) { const m = JSON.parse(o.body).message; sent.push(m); return new Response("{}", { status: m.token === "tok-mati-xxxxxxxxxxxxxxxxxxxx" ? 404 : 200 }); }
    throw new Error("fetch tak terduga " + u);
  };
  /* Durable Object tiruan */
  function room() { const st = new Map(), waits = []; let alarm = null;
    const ctx = { storage: { get: async k => st.get(k), put: async (k, v) => { st.set(k, JSON.parse(JSON.stringify(v))); }, setAlarm: async t => { alarm = t; }, getAlarm: async () => alarm, deleteAll: async () => st.clear() },
      getWebSockets: () => [], acceptWebSocket() {}, waitUntil: p => waits.push(p) };
    const r = new W.Room(ctx, env); r.__st = st; r.__w = () => Promise.all(waits.splice(0)); return r; }
  const rooms = {}; const ROOM = { idFromName: n => n, get: n => (rooms[n] = rooms[n] || room()) };
  const E = Object.assign({ ROOM }, env);
  const post = (p, b) => W.default.fetch(new Request("https://x" + p, { method: "POST", body: JSON.stringify(b) }), E);
  /* 1. pengaturan publik */
  const cfg = await (await W.default.fetch(new Request("https://x/fcm/cfg"), E)).json();
  ok("1_cfgPublik_tanpaRahasia", cfg.projectId === "talkitnow-uji" && !JSON.stringify(cfg).includes("PRIVATE"));
  const cfg0 = await (await W.default.fetch(new Request("https://x/fcm/cfg"), { ROOM })).json();
  ok("1_belumDipasang_kosong", Object.keys(cfg0).length === 0);
  /* 2. daftar token ke ruang */
  const RA = "ruangGrupAAAAAAAAAAAA", RI = "kotakMasukBBBBBBBBBBBB";
  await post("/fcm/daftar", { t: "tok-hp-budi-xxxxxxxxxxxxxxxx", rooms: [RA, RI, "salah!"] });
  await post("/fcm/daftar", { t: "tok-mati-xxxxxxxxxxxxxxxxxxxx", rooms: [RA] });
  ok("2_tokenTersimpanPerRuang", Object.keys(rooms[RA].__st.get("tk")).length === 2 && Object.keys(rooms[RI].__st.get("tk")).length === 1 && !rooms["salah!"]);
  ok("2_tokenTidakSah_ditolak", (await post("/fcm/daftar", { t: "pendek", rooms: [RA] })).status === 400);
  /* 3. pesan baru → HP dibangunkan tanpa isi */
  const ws = {}; await rooms[RA].webSocketMessage(ws, "abc123|gid|ISITERKUNCIRAHASIA"); await rooms[RA].__w();
  ok("3_dibangunkan", sent.length === 2 && sent.every(m => m.data.w === "1" && m.android.priority === "HIGH"));
  ok("3_tanpaIsiPesan", !JSON.stringify(sent).includes("ISITERKUNCI") && !JSON.stringify(sent).includes("gid"));
  ok("3_kunciGoogleSah", jwtOK && tokCalls === 1);
  ok("3_tokenMati_dihapus", !Object.keys(rooms[RA].__st.get("tk")).includes("tok-mati-xxxxxxxxxxxxxxxxxxxx"));
  /* 4. sinyal rutin tidak membangunkan; jeda 10 detik */
  sent.length = 0; rooms[RA].lastWake = 0;
  await rooms[RA].webSocketMessage(ws, "E_pos1|gid|POS"); await rooms[RA].__w();
  ok("4_sinyalRutin_tidakMembangunkan", sent.length === 0);
  await rooms[RA].webSocketMessage(ws, "m1|gid|A"); await rooms[RA].webSocketMessage(ws, "m2|gid|B"); await rooms[RA].__w();
  ok("4_jeda_tidakBeruntun", sent.length === 1);
  /* 5. kotak masuk pribadi juga membangunkan */
  sent.length = 0; await rooms[RI].webSocketMessage(ws, "pm|x1|ISI"); await rooms[RI].__w();
  ok("5_pesanPribadi_membangunkan", sent.length === 1 && sent[0].token === "tok-hp-budi-xxxxxxxxxxxxxxxx" && tokCalls === 1);
  /* 6. tanpa pengaturan pemilik: tidak ada panggilan ke Google */
  sent.length = 0; const r0 = new W.Room({ storage: rooms[RA].ctx.storage, getWebSockets: () => [], waitUntil: () => {} }, {}); await r0.wake();
  ok("6_belumDipasang_diam", sent.length === 0);
  /* 7. v72: uji layanan dorong dari Pengaturan — hanya status, tanpa rahasia */
  sent.length = 0; const u1 = await (await post("/fcm/uji", { t: "tok-hp-andi-xxxxxxxxxxxxxxxx" })).json();
  ok("7_uji_terkirimKeHPSendiri", u1.ok === 1 && u1.code === 200 && sent.length === 1 && sent[0].token === "tok-hp-andi-xxxxxxxxxxxxxxxx" && sent[0].data.u === "1");
  ok("7_uji_tanpaRahasiaDiJawaban", !/PRIVATE|access|Bearer/i.test(JSON.stringify(u1)));
  const u2 = await (await post("/fcm/uji", { t: "tok-mati-xxxxxxxxxxxxxxxxxxxx" })).json();
  ok("7_uji_tokenMati_kode404", u2.ok === 0 && u2.code === 404);
  const u3 = await (await W.default.fetch(new Request("https://x/fcm/uji", { method: "POST", body: JSON.stringify({ t: "tok-hp-andi-xxxxxxxxxxxxxxxx" }) }), { ROOM })).json();
  ok("7_uji_belumDipasang", u3.ok === 0 && u3.step === "cfg");
  ok("7_uji_tokenPendek", (await (await post("/fcm/uji", { t: "x" })).json()).step === "token");
  console.log(JSON.stringify(R, null, 1));
  const bad = Object.keys(R).filter(k => R[k] !== true);
  console.log(bad.length ? "GAGAL: " + bad.join(", ") : "LULUS semua " + Object.keys(R).length);
})().catch(e => { console.error(e); process.exit(1); });
