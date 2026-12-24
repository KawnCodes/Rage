// Settee Yetis relay: passes messages between one TV (the host) and its phones.
// It knows nothing about the games. One Durable Object per room code, using
// WebSocket hibernation so an idle room costs nothing.
import { DurableObject } from 'cloudflare:workers';

const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ'; // no vowels, so codes never spell a word
const MAX_SOCKETS = 60;
const MAX_PEOPLE = 200;
const MAX_FROM_PHONE = 48 * 1024;
const MAX_FROM_HOST = 512 * 1024;
const IDLE_MS = 15 * 60 * 1000;
const MAX_AGE_MS = 8 * 60 * 60 * 1000;

const originOk = (o) => o === 'https://kawncodes.github.io' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || '');
const rand = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
const say = (ws, o) => { try { ws.send(JSON.stringify(o)); } catch { /* closing */ } };

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin');
    if (url.pathname === '/') return new Response('Settee Yetis relay');
    if (!originOk(origin)) return new Response('Forbidden', { status: 403 });
    const cors = { 'Access-Control-Allow-Origin': origin, 'Cache-Control': 'no-store', Vary: 'Origin' };
    const ip = req.headers.get('CF-Connecting-IP') || 'local';
    const allowed = async (b, k) => !b || (await b.limit({ key: k })).success;

    if (url.pathname === '/rooms' && req.method === 'POST') {
      if (!(await allowed(env.CREATE_LIMIT, ip))) return Response.json({ error: 'slow down' }, { status: 429, headers: cors });
      for (let i = 0; i < 12; i++) {
        let code = '';
        while (code.length < 4) code += LETTERS[rand(LETTERS.length)];
        const key = await env.ROOMS.get(env.ROOMS.idFromName(code)).claim();
        if (key) return Response.json({ code, key }, { headers: cors });
      }
      return Response.json({ error: 'full' }, { status: 503, headers: cors });
    }

    const m = /^\/ws\/([A-Z]{4})$/.exec(url.pathname);
    if (m && req.headers.get('Upgrade') === 'websocket') {
      if (!(await allowed(env.JOIN_LIMIT, ip))) return new Response('Slow down', { status: 429 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    return new Response('Not found', { status: 404, headers: cors });
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async claim() {
    if (await this.ctx.storage.get('key')) return null;
    const key = crypto.randomUUID() + crypto.randomUUID();
    await this.ctx.storage.put({ key, born: Date.now(), people: 0 });
    await this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
    return key;
  }

  sockets(role, except) {
    return this.ctx.getWebSockets(role).filter((w) => w !== except && w.readyState === 1);
  }

  refuse(code, why) {
    const [client, server] = Object.values(new WebSocketPair());
    server.accept();
    server.close(code, why);
    return new Response(null, { status: 101, webSocket: client });
  }

  async fetch(req) {
    const q = new URL(req.url).searchParams;
    const key = await this.ctx.storage.get('key');
    if (!key) return this.refuse(4004, 'no room');
    const isHost = q.get('role') === 'host';
    let pid = null;
    if (isHost) {
      if (q.get('key') !== key) return this.refuse(4003, 'bad key');
      for (const w of this.sockets('host')) w.close(4001, 'replaced');
    } else {
      const secret = q.get('id') || '';
      if (!/^[a-z0-9]{20,40}$/.test(secret)) return this.refuse(4003, 'bad id');
      if (this.sockets('phone').length >= MAX_SOCKETS) return this.refuse(4005, 'full');
      pid = await this.ctx.storage.get(`p:${secret}`);
      if (!pid) {
        const n = (await this.ctx.storage.get('people')) + 1;
        if (n > MAX_PEOPLE) return this.refuse(4005, 'full');
        pid = `p${n}`;
        await this.ctx.storage.put({ people: n, [`p:${secret}`]: pid });
      }
      for (const w of this.sockets(pid)) w.close(4001, 'replaced');
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, isHost ? ['host'] : ['phone', pid]);
    server.serializeAttachment({ pid });
    if (isHost) {
      const on = this.sockets('phone').map((w) => w.deserializeAttachment().pid);
      say(server, { t: 'ready', on });
      for (const w of this.sockets('phone')) say(w, { t: 'tv', on: true });
    } else {
      const hosts = this.sockets('host');
      say(server, { t: 'tv', on: hosts.length > 0 });
      for (const w of hosts) say(w, { t: 'join', p: pid });
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  webSocketMessage(ws, raw) {
    if (typeof raw !== 'string') return ws.close(1003, 'text only');
    const { pid } = ws.deserializeAttachment();
    if (raw.length > (pid ? MAX_FROM_PHONE : MAX_FROM_HOST)) return ws.close(1009, 'too big');
    let m;
    try { m = JSON.parse(raw); } catch { return undefined; }
    if (!m || typeof m !== 'object') return undefined;
    if (pid) {
      // 5 messages a second with room for bursts; anything past that is dropped.
      const now = Date.now();
      const b = this.rate.get(pid) || { t: 25, at: now };
      b.t = Math.min(25, b.t + ((now - b.at) / 1000) * 5);
      b.at = now;
      this.rate.set(pid, b);
      if (b.t < 1) return undefined;
      b.t -= 1;
      for (const w of this.sockets('host')) say(w, { t: 'in', p: pid, d: m });
      return undefined;
    }
    if (m.t === 'close') return this.end('closed');
    if (Array.isArray(m.out)) {
      for (const [to, d] of m.out) for (const w of this.sockets(String(to))) say(w, { t: 'view', d });
    }
    return undefined;
  }

  webSocketClose(ws) { this.gone(ws); }
  webSocketError(ws) { this.gone(ws); }

  gone(ws) {
    const { pid } = ws.deserializeAttachment() || {};
    if (pid) {
      if (this.sockets(pid, ws).length) return;
      for (const w of this.sockets('host')) say(w, { t: 'leave', p: pid });
    } else if (!this.sockets('host', ws).length) {
      for (const w of this.sockets('phone')) say(w, { t: 'tv', on: false });
    }
  }

  async end(why) {
    for (const w of this.ctx.getWebSockets()) { try { w.close(4000, why); } catch { /* already closed */ } }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }

  async alarm() {
    const born = (await this.ctx.storage.get('born')) || 0;
    if (!this.sockets('host').length || Date.now() - born > MAX_AGE_MS) return this.end('expired');
    return this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }
}
