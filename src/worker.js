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

export default {
  async fetch(req, env) {
    const u = new URL(req.url);
    if (u.pathname === "/relay") {
      if (req.headers.get("Upgrade") !== "websocket") return new Response("Perlu WebSocket", { status: 426 });
      const r = u.searchParams.get("r") || "";
      if (!/^[A-Za-z0-9_-]{16,64}$/.test(r)) return new Response("Ruang tidak sah", { status: 400 });
      return env.ROOM.get(env.ROOM.idFromName(r)).fetch(req);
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
