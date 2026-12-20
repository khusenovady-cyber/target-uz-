// Worker kirish nuqtasi: API va admin yo'llari, qolgani statik sayt (public/)

import { handleLead } from "./lead.js";
import { handleTelegram, setupTelegram, ensureWebhook, statusTelegram } from "./telegram.js";
import { handleAdmin } from "./admin.js";

function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: allow } });
}

export default {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    const m = request.method;

    if (pathname === "/api/lead") return m === "POST" ? handleLead(request, env) : methodNotAllowed("POST");
    if (pathname === "/api/telegram") return m === "POST" ? handleTelegram(request, env, ctx) : methodNotAllowed("POST");
    if (pathname === "/api/setup") return m === "GET" ? setupTelegram(request, env) : methodNotAllowed("GET");
    if (pathname === "/api/status") return m === "GET" ? statusTelegram(env) : methodNotAllowed("GET");
    if (pathname.startsWith("/api/")) return new Response("Not Found", { status: 404 });
    if (pathname === "/admin" || pathname.startsWith("/admin/")) return handleAdmin(request, env, ctx);

    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(ensureWebhook(env));
  }
};
