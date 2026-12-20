// Worker kirish nuqtasi: API va admin yo'llari, qolgani statik sayt (public/)

import { handleLead } from "./lead.js";
import { handleTelegram, setupTelegram, ensureWebhook, statusTelegram } from "./telegram.js";
import { handleAdmin } from "./admin.js";

const DEFAULT_HOST = "target-uz.khusenovady.workers.dev";

// Yetishmagan sozlamalar uchun xavfsiz standart qiymatlar:
// - PUBLIC_HOST: saytning asosiy manzili
// - TELEGRAM_WEBHOOK_SECRET: kiritilmagan bo'lsa bot tokenidan hosil qilinadi
// - TELEGRAM_CHAT_ID: kiritilmagan bo'lsa lidlar egasining shaxsiy chatiga boradi
async function withDefaults(env) {
  const e = Object.create(env);
  e.PUBLIC_HOST = env.PUBLIC_HOST || DEFAULT_HOST;
  e.TELEGRAM_CHAT_ID = env.TELEGRAM_CHAT_ID || env.TELEGRAM_OWNER_ID;
  if (!env.TELEGRAM_WEBHOOK_SECRET && env.TELEGRAM_BOT_TOKEN) {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("tg-webhook:" + env.TELEGRAM_BOT_TOKEN));
    e.TELEGRAM_WEBHOOK_SECRET = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48);
  } else {
    e.TELEGRAM_WEBHOOK_SECRET = env.TELEGRAM_WEBHOOK_SECRET;
  }
  return e;
}

function methodNotAllowed(allow) {
  return new Response("Method Not Allowed", { status: 405, headers: { Allow: allow } });
}

export default {
  async fetch(request, rawEnv, ctx) {
    const env = await withDefaults(rawEnv);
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

  async scheduled(event, rawEnv, ctx) {
    ctx.waitUntil(withDefaults(rawEnv).then(ensureWebhook));
  }
};
