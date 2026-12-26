// Uji v117 (node saja, server sungguhan): APK pembaruan mendukung unduhan bersambung (Range → 206) agar
// Pengelola Unduhan Android tidak gagal saat sinyal putus di tengah unduhan; plus aturan run_worker_first di wrangler.jsonc.
const fs = require("fs"), path = require("path");
(async () => {
  const src = fs.readFileSync(path.join(__dirname, "..", "src/worker.js"), "utf8").replace('import { DurableObject } from "cloudflare:workers";', "class DurableObject { constructor(ctx, env){ this.ctx = ctx; this.env = env; } }").replace(/import AWAL from [^;]+;/, "const AWAL = {};");
  fs.writeFileSync("/tmp/_wk_t117.mjs", src); const W = (await import("/tmp/_wk_t117.mjs")).default;
  const data = new Uint8Array(1000); for (let i = 0; i < 1000; i++) data[i] = i % 251;
  const env = { ASSETS: { fetch: async () => new Response(data, { headers: { etag: '"abc"', "content-length": "1000" } }) } };
  const go = (h, m = "GET", p = "/unduh/TalkItNow.apk") => W.fetch(new Request("https://x" + p, { method: m, headers: h }), env, {});
  const e = [];
  let r = await go({}); if (r.status !== 200 || r.headers.get("accept-ranges") !== "bytes" || (await r.arrayBuffer()).byteLength !== 1000) e.push("unduhan penuh");
  r = await go({ range: "bytes=100-199" }); let b = new Uint8Array(await r.arrayBuffer()); if (r.status !== 206 || b.length !== 100 || b[0] !== 100 % 251 || r.headers.get("content-range") !== "bytes 100-199/1000") e.push("potongan " + r.status + " " + b.length);
  r = await go({ range: "bytes=900-" }); b = new Uint8Array(await r.arrayBuffer()); if (r.status !== 206 || b.length !== 100 || b[0] !== 900 % 251) e.push("lanjut sampai akhir");
  r = await go({ range: "bytes=-50" }); b = new Uint8Array(await r.arrayBuffer()); if (r.status !== 206 || b.length !== 50 || b[0] !== 950 % 251) e.push("potongan akhir");
  r = await go({ range: "bytes=2000-" }); if (r.status !== 416) e.push("di luar ukuran " + r.status);
  r = await go({ range: "bytes=100-", "if-range": '"lama"' }); if (r.status !== 200) e.push("berkas berganti (if-range) harus dikirim penuh");
  r = await go({ range: "bytes=100-", "if-match": '"lama"' }); if (r.status !== 412) e.push("berkas berganti (if-match) harus 412");
  r = await go({ range: "bytes=100-", "if-match": '"abc"' }); if (r.status !== 206) e.push("if-match sama harus 206");
  r = await go({}, "HEAD"); if (r.status !== 200 || r.headers.get("content-length") !== "1000") e.push("HEAD");
  r = await go({ range: "bytes=0-9" }, "GET", "/unduh/TalkItNow-32bit.apk"); if (r.status !== 206) e.push("APK 32-bit");
  const wr = fs.readFileSync(path.join(__dirname, "..", "wrangler.jsonc"), "utf8"); if (!/"run_worker_first":\s*\[\s*"\/unduh\/\*"\s*\]/.test(wr)) e.push("wrangler.jsonc belum mengarahkan /unduh/* ke server");
  console.log(e.length ? "⛔ " + e.join(" | ") : "✅ unduhan bersambung APK (206, 416, if-range, if-match, HEAD)");
  console.log(e.length ? "GAGAL" : "SEMUA LULUS"); process.exit(e.length ? 1 : 0);
})().catch(x => { console.log("GALAT", x); process.exit(2); });
