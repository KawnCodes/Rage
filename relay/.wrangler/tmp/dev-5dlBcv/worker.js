var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// worker.js
import { DurableObject } from "cloudflare:workers";
var LETTERS = "BCDFGHJKLMNPQRSTVWXZ";
var MAX_SOCKETS = 60;
var MAX_PEOPLE = 200;
var MAX_FROM_PHONE = 48 * 1024;
var MAX_FROM_HOST = 512 * 1024;
var IDLE_MS = 15 * 60 * 1e3;
var MAX_AGE_MS = 8 * 60 * 60 * 1e3;
var originOk = /* @__PURE__ */ __name((o) => o === "https://kawncodes.github.io" || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(o || ""), "originOk");
var rand = /* @__PURE__ */ __name((n) => crypto.getRandomValues(new Uint32Array(1))[0] % n, "rand");
var say = /* @__PURE__ */ __name((ws, o) => {
  try {
    ws.send(JSON.stringify(o));
  } catch {
  }
}, "say");
var worker_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    const origin = req.headers.get("Origin");
    if (url.pathname === "/") return new Response("Settee Yetis relay");
    if (!originOk(origin)) return new Response("Forbidden", { status: 403 });
    const cors = { "Access-Control-Allow-Origin": origin, "Cache-Control": "no-store", Vary: "Origin" };
    const ip = req.headers.get("CF-Connecting-IP") || "local";
    const allowed = /* @__PURE__ */ __name(async (b, k) => !b || (await b.limit({ key: k })).success, "allowed");
    if (url.pathname === "/rooms" && req.method === "POST") {
      if (!await allowed(env.CREATE_LIMIT, ip)) return Response.json({ error: "slow down" }, { status: 429, headers: cors });
      for (let i = 0; i < 12; i++) {
        let code = "";
        while (code.length < 4) code += LETTERS[rand(LETTERS.length)];
        const key = await env.ROOMS.get(env.ROOMS.idFromName(code)).claim();
        if (key) return Response.json({ code, key }, { headers: cors });
      }
      return Response.json({ error: "full" }, { status: 503, headers: cors });
    }
    const m = /^\/ws\/([A-Z]{4})$/.exec(url.pathname);
    if (m && req.headers.get("Upgrade") === "websocket") {
      if (!await allowed(env.JOIN_LIMIT, ip)) return new Response("Slow down", { status: 429 });
      return env.ROOMS.get(env.ROOMS.idFromName(m[1])).fetch(req);
    }
    return new Response("Not found", { status: 404, headers: cors });
  }
};
var Room = class extends DurableObject {
  static {
    __name(this, "Room");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.rate = /* @__PURE__ */ new Map();
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }
  async claim() {
    if (await this.ctx.storage.get("key")) return null;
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
    const key = await this.ctx.storage.get("key");
    if (!key) return this.refuse(4004, "no room");
    const isHost = q.get("role") === "host";
    let pid = null;
    if (isHost) {
      if (q.get("key") !== key) return this.refuse(4003, "bad key");
      for (const w of this.sockets("host")) w.close(4001, "replaced");
    } else {
      const secret = q.get("id") || "";
      if (!/^[a-z0-9]{20,40}$/.test(secret)) return this.refuse(4003, "bad id");
      if (this.sockets("phone").length >= MAX_SOCKETS) return this.refuse(4005, "full");
      pid = await this.ctx.storage.get(`p:${secret}`);
      if (!pid) {
        const n = await this.ctx.storage.get("people") + 1;
        if (n > MAX_PEOPLE) return this.refuse(4005, "full");
        pid = `p${n}`;
        await this.ctx.storage.put({ people: n, [`p:${secret}`]: pid });
      }
      for (const w of this.sockets(pid)) w.close(4001, "replaced");
    }
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, isHost ? ["host"] : ["phone", pid]);
    server.serializeAttachment({ pid });
    if (isHost) {
      const on = this.sockets("phone").map((w) => w.deserializeAttachment().pid);
      say(server, { t: "ready", on });
      for (const w of this.sockets("phone")) say(w, { t: "tv", on: true });
    } else {
      const hosts = this.sockets("host");
      say(server, { t: "tv", on: hosts.length > 0 });
      for (const w of hosts) say(w, { t: "join", p: pid });
    }
    return new Response(null, { status: 101, webSocket: client });
  }
  webSocketMessage(ws, raw) {
    if (typeof raw !== "string") return ws.close(1003, "text only");
    const { pid } = ws.deserializeAttachment();
    if (raw.length > (pid ? MAX_FROM_PHONE : MAX_FROM_HOST)) return ws.close(1009, "too big");
    let m;
    try {
      m = JSON.parse(raw);
    } catch {
      return void 0;
    }
    if (!m || typeof m !== "object") return void 0;
    if (pid) {
      const now = Date.now();
      const b = this.rate.get(pid) || { t: 25, at: now };
      b.t = Math.min(25, b.t + (now - b.at) / 1e3 * 5);
      b.at = now;
      this.rate.set(pid, b);
      if (b.t < 1) return void 0;
      b.t -= 1;
      for (const w of this.sockets("host")) say(w, { t: "in", p: pid, d: m });
      return void 0;
    }
    if (m.t === "close") return this.end("closed");
    if (Array.isArray(m.out)) {
      for (const [to, d] of m.out) for (const w of this.sockets(String(to))) say(w, { t: "view", d });
    }
    return void 0;
  }
  webSocketClose(ws) {
    this.gone(ws);
  }
  webSocketError(ws) {
    this.gone(ws);
  }
  gone(ws) {
    const { pid } = ws.deserializeAttachment() || {};
    if (pid) {
      if (this.sockets(pid, ws).length) return;
      for (const w of this.sockets("host")) say(w, { t: "leave", p: pid });
    } else if (!this.sockets("host", ws).length) {
      for (const w of this.sockets("phone")) say(w, { t: "tv", on: false });
    }
  }
  async end(why) {
    for (const w of this.ctx.getWebSockets()) {
      try {
        w.close(4e3, why);
      } catch {
      }
    }
    await this.ctx.storage.deleteAlarm();
    await this.ctx.storage.deleteAll();
  }
  async alarm() {
    const born = await this.ctx.storage.get("born") || 0;
    if (!this.sockets("host").length || Date.now() - born > MAX_AGE_MS) return this.end("expired");
    return this.ctx.storage.setAlarm(Date.now() + IDLE_MS);
  }
};

// ../../../../tmp/w/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../../tmp/w/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-iuCq4f/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = worker_default;

// ../../../../tmp/w/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-iuCq4f/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Room,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=worker.js.map
