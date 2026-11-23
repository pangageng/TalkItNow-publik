// Perantara internet untuk obrolan rombongan TalkItNow.
// Hanya meneruskan baris "id|gid|isi" yang sudah dikunci di ponsel; perantara tidak bisa membaca isinya.
// Satu "ruang" per rombongan (nama ruang = sidik kunci rombongan). Pesan pendek terakhir disimpan
// sebentar supaya anggota yang baru tersambung ikut menerima.
import { DurableObject } from "cloudflare:workers";

const MAX_LINE = 40000, HIST_N = 120, HIST_BYTES = 200000, HIST_LINE = 12000;

export class Room extends DurableObject {
  async fetch(req) {
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    const h = (await this.ctx.storage.get("h")) || [];
    if (h.length) server.send(h.join("\n"));
    return new Response(null, { status: 101, webSocket: client });
  }
  async webSocketMessage(ws, msg) {
    if (typeof msg !== "string" || msg.length > MAX_LINE || msg.split("|").length < 3) return;
    for (const o of this.ctx.getWebSockets()) if (o !== ws) { try { o.send(msg); } catch (e) {} }
    if (msg.length > HIST_LINE) return;
    let h = (await this.ctx.storage.get("h")) || [];
    h.push(msg);
    while (h.length > HIST_N || h.reduce((a, l) => a + l.length, 0) > HIST_BYTES) h.shift();
    await this.ctx.storage.put("h", h);
    await this.ctx.storage.setAlarm(Date.now() + 3 * 24 * 3600 * 1000);
  }
  async webSocketClose(ws, code) { try { ws.close(code, "selesai"); } catch (e) {} }
  async alarm() { await this.ctx.storage.deleteAll(); }
}

// Penyimpanan berkas sementara (video & dokumen obrolan). Isinya SUDAH TERKUNCI di HP pengirim (AES-GCM);
// kuncinya hanya ada di dalam pesan grup, jadi perantara tidak bisa membukanya. Dihapus otomatis setelah 14 hari.
const FILE_MAX = 17 * 1024 * 1024, CHUNK = 1900000;
export class Berkas extends DurableObject {
  async fetch(req) {
    const sql = this.ctx.storage.sql;
    sql.exec("CREATE TABLE IF NOT EXISTS c (i INTEGER PRIMARY KEY, b BLOB)");
    if (req.method === "POST") {
      const buf = new Uint8Array(await req.arrayBuffer());
      if (!buf.length || buf.length > FILE_MAX) return new Response("ukuran tidak sah", { status: 413 });
      sql.exec("DELETE FROM c");
      for (let i = 0, n = 0; i < buf.length; i += CHUNK, n++) sql.exec("INSERT INTO c (i, b) VALUES (?, ?)", n, buf.slice(i, i + CHUNK).buffer);
      await this.ctx.storage.setAlarm(Date.now() + 14 * 24 * 3600 * 1000);
      return new Response("ok");
    }
    const parts = [...sql.exec("SELECT b FROM c ORDER BY i")].map(r => new Uint8Array(r.b));
    if (!parts.length) return new Response("tidak ada", { status: 404 });
    return new Response(new Blob(parts), { headers: { "content-type": "application/octet-stream" } });
  }
  async alarm() { await this.ctx.storage.deleteAll(); }
}
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, POST, OPTIONS", "access-control-allow-headers": "content-type" };

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/relay") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Perlu WebSocket", { status: 426 });
      const r = u.searchParams.get("r") || "";
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(r)) return new Response("Ruang tidak sah", { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(r)).fetch(req);
    }
    if (u.pathname === "/berkas" || u.pathname.startsWith("/berkas/")) {
      if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
      let id = u.pathname.slice(8);
      if (req.method === "POST" && !id) id = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      else if (req.method !== "GET" || !/^[0-9a-f]{32}$/.test(id)) return new Response("tidak sah", { status: 400, headers: CORS });
      const r = await env.BERKAS.get(env.BERKAS.idFromName(id)).fetch(new Request("https://berkas/", { method: req.method, body: req.method === "POST" ? req.body : undefined }));
      const h = new Headers(r.headers); for (const k in CORS) h.set(k, CORS[k]);
      if (req.method === "POST") return new Response(JSON.stringify(r.ok ? { id } : { err: r.status }), { status: r.status, headers: { ...CORS, "content-type": "application/json" } });
      return new Response(r.body, { status: r.status, headers: h });
    }
    if (u.pathname === "/.well-known/assetlinks.json") {
      return Response.json([{ relation: ["delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "id.talkitnow.app",
        sha256_cert_fingerprints: ["92:78:FA:05:3B:0D:84:C3:4E:4A:70:4D:F2:BA:A7:95:A3:16:F6:87:8E:0A:15:99:92:10:35:6C:EE:C7:46:E6"] } }]);
    }
    // tautan undangan grup: …/gabung#g=… → halaman aplikasi yang sama
    if (["/gabung", "/gabung/", "/telpon", "/telpon/"].includes(u.pathname)) return env.ASSETS.fetch(new Request(new URL("/", u), req));
    return env.ASSETS.fetch(req);
  },
};
