// Dry Fire Coach Worker: serves the app (public/) and relays small JSON messages between
// the phone and the projector page. One Durable Object per pairing code ("room").
// Only coordinates and drill state pass through; no images. Nothing is stored.

export class Room {
  constructor(state) { this.state = state; }

  async fetch(req) {
    const role = new URL(req.url).searchParams.get('role') === 'wall' ? 'wall' : 'phone';
    const sockets = this.state.getWebSockets();
    if (sockets.length >= 6) return new Response('Room full', { status: 429 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.state.acceptWebSocket(server, [role]);     // hibernation API: the object can sleep between messages
    this.peers();
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, msg) {
    if (typeof msg !== 'string' || msg.length > 8192) return;
    for (const s of this.state.getWebSockets()) if (s !== ws) { try { s.send(msg); } catch (e) {} }
  }

  webSocketClose(ws, code) { try { ws.close(code === 1005 ? 1000 : code, 'bye'); } catch (e) {} this.peers(ws); }
  webSocketError(ws) { this.peers(ws); }

  // Tells everyone in the room who is connected.
  peers(gone) {
    const all = this.state.getWebSockets().filter(s => s !== gone);
    const roles = all.map(s => this.state.getTags(s)[0]);
    const msg = JSON.stringify({ t: 'peers', wall: roles.filter(r => r === 'wall').length, phone: roles.filter(r => r === 'phone').length });
    for (const s of all) { try { s.send(msg); } catch (e) {} }
  }
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    // Short address that's easy to type with a TV remote: /w opens the wall page.
    if (url.pathname === '/w' || url.pathname === '/w/') return Response.redirect(`${url.origin}/wall.html${url.search}`, 302);
    const m = url.pathname.match(/^\/ws\/([A-Z0-9]{4,8})$/);
    if (m) {
      if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};
