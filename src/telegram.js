// Telegram kanali: POST /api/telegram (webhook) va GET /api/setup

import { answer } from "./agent.js";
import { createLoginLink } from "./admin.js";

// Telegram Bot API. Tarmoq xatosi ham { ok: false } qaytaradi, throw qilmaydi.
export async function tg(env, method, body) {
  try {
    const res = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const text = await res.text();
    if (!res.ok) console.error(`Telegram ${method}: ${res.status} ${text}`);
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    console.error(`Telegram ${method}:`, err);
    return { ok: false, status: 0, text: String(err?.message || err) };
  }
}

export function notifyOwner(env, text) {
  return tg(env, "sendMessage", { chat_id: env.TELEGRAM_CHAT_ID, text });
}

// Vaqtga chidamli taqqoslash (secret'lar uchun)
function safeEqual(a, b) {
  a = String(a || "");
  b = String(b || "");
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function who(from) {
  const name = [from?.first_name, from?.last_name].filter(Boolean).join(" ") || "Noma'lum";
  const user = from?.username ? "@" + from.username : "username yo'q";
  return { name, user };
}

export async function handleTelegram(request, env, ctx) {
  const secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token");
  if (!safeEqual(secret, env.TELEGRAM_WEBHOOK_SECRET)) return new Response("unauthorized", { status: 401 });

  let update;
  try {
    update = await request.json();
  } catch {
    return new Response("ok");
  }
  const host = new URL(request.url).host;
  ctx.waitUntil(processUpdate(update, env, host));
  return new Response("ok");
}

const ALLOWED_UPDATES = ["message", "business_connection", "business_message"];
const OWNER_PAUSE = 3600; // egasi o'zi yozsa, bot shu chatda 1 soat jim turadi

async function processUpdate(update, env, host) {
  // Telegram Business: egasi botni o'z akkauntiga ulaganda yoki uzganda
  if (update.business_connection) {
    const bc = update.business_connection;
    await env.CHATS.put("biz:" + bc.id, JSON.stringify({ uid: String(bc.user?.id), enabled: !!bc.is_enabled }));
    await notifyOwner(env, bc.is_enabled ? "🤝 Bot Telegram Business'ga ulandi" : "🔌 Bot Telegram Business'dan uzildi");
    return;
  }

  const biz = update.business_message || null;
  const msg = update.message || biz;
  if (!msg || !msg.chat) return;

  // Bir xil update ikki marta kelsa, o'tkazib yuboramiz
  const updKey = "upd:" + update.update_id;
  if (await env.CHATS.get(updKey)) return;
  await env.CHATS.put(updKey, "1", { expirationTtl: 3600 });

  const chatId = msg.chat.id;
  const bcid = biz ? msg.business_connection_id : undefined;
  // Javoblar: Business rejimida egasining nomidan, aks holda bot nomidan
  const send = (method, body) => tg(env, method, bcid ? { ...body, business_connection_id: bcid } : body);

  if (biz) {
    // Egasining o'zi yozgan xabari: botga emas, mijozga. Bot shu chatda jim turadi.
    const conn = await env.CHATS.get("biz:" + bcid, { type: "json" });
    const ownerId = String(conn?.uid || env.TELEGRAM_OWNER_ID || "");
    if (String(msg.from?.id) === ownerId) {
      await env.CHATS.put("pause:" + chatId, "1", { expirationTtl: OWNER_PAUSE });
      return;
    }
    if (await env.CHATS.get("pause:" + chatId)) return;
  }

  if (typeof msg.text !== "string" || !msg.text.trim()) {
    if (!biz) await send("sendMessage", { chat_id: chatId, text: "Hozircha faqat matnli xabarlarni tushunaman" });
    return;
  }

  const text = msg.text.trim();

  // Egasining /admin buyrug'i: faqat botning o'zi bilan shaxsiy chatda va faqat egasining id'si bilan
  const isOwner =
    !biz &&
    msg.chat.type === "private" &&
    env.TELEGRAM_OWNER_ID &&
    String(msg.from?.id) === String(env.TELEGRAM_OWNER_ID);
  if (isOwner && (text === "/admin" || text.startsWith("/admin@"))) {
    const link = await createLoginLink(env, host, msg.from.id);
    await tg(env, "sendMessage", {
      chat_id: chatId,
      text: `🔐 Admin panelga kirish (5 daqiqa, bir martalik): ${link}`,
      link_preview_options: { is_disabled: true }
    });
    return;
  }

  const input = text === "/start" || text.startsWith("/start ") ? "Salom" : text;
  const { name, user } = who(msg.from);

  try {
    await send("sendChatAction", { chat_id: chatId, action: "typing" });
    const res = await answer(env, "tg:" + chatId, input);
    await send("sendMessage", { chat_id: chatId, text: res.reply });

    if (res.handoff) {
      await notifyOwner(env, `❓ Agent javob bera olmadi\n👤 ${name}\n${user}\n💬 ${text}`);
    }
    if (res.lead) {
      await notifyOwner(
        env,
        `🔥 Yangi lid\n👤 ${res.lead.name}\n📞 ${res.lead.phone}\n📁 ${res.lead.need}\n${user}`
      );
    }
  } catch (err) {
    console.error("Agent xatosi:", err);
    await send("sendMessage", { chat_id: chatId, text: "Hozir javob bera olmayapman, egamizga uzatdim." });
    await notifyOwner(env, `⚠️ Agent xato berdi (${name}, ${user}): ${String(err?.message || err).slice(0, 200)}`);
  }
}

// GET /api/setup?key=... -> webhook'ni shu host'ga o'rnatadi
export async function setupTelegram(request, env) {
  const url = new URL(request.url);
  if (!safeEqual(url.searchParams.get("key"), env.TELEGRAM_WEBHOOK_SECRET)) {
    return new Response("forbidden", { status: 403 });
  }
  const res = await tg(env, "setWebhook", {
    url: `https://${url.host}/api/telegram`,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ALLOWED_UPDATES,
    drop_pending_updates: true
  });
  return new Response(`setWebhook: ${res.status}\n${res.text}\n`, {
    status: res.ok ? 200 : 502,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
  });
}

// Cron (har 5 daqiqada): webhook production manzilga ulanganini tekshiradi,
// ulanmagan bo'lsa o'zi o'rnatadi. Setup havolasini qo'lda ochish shart emas.
export async function ensureWebhook(env) {
  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_WEBHOOK_SECRET || !env.PUBLIC_HOST) return null;
  const want = `https://${env.PUBLIC_HOST}/api/telegram`;
  const info = await tg(env, "getWebhookInfo", {});
  let current = null;
  let updatesOk = false;
  try {
    const r = JSON.parse(info.text).result || {};
    current = r.url;
    updatesOk = ALLOWED_UPDATES.every((u) => (r.allowed_updates || ["message"]).includes(u));
    if (r.last_error_message) console.log(`Webhook oxirgi xatosi: ${r.last_error_message}`);
  } catch {}
  if (current === want && updatesOk) return null;
  const res = await tg(env, "setWebhook", {
    url: want,
    secret_token: env.TELEGRAM_WEBHOOK_SECRET,
    allowed_updates: ALLOWED_UPDATES
  });
  console.log(`setWebhook ${want}: ${res.ok ? "ok" : "xato"} ${res.status} ${res.text}`);
  return res;
}

// GET /api/status: kalitlarni ko'rsatmasdan holatni beradi va webhook'ni ulab qo'yadi
export async function statusTelegram(env) {
  // Dashboard'da haqiqatan kiritilgan kalitlar (standart qiymatlarsiz)
  const raw = Object.getPrototypeOf(env) || env;
  const has = (k) => !!raw[k];
  const out = {
    host: env.PUBLIC_HOST || null,
    secrets: Object.fromEntries(
      ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID", "TELEGRAM_OWNER_ID", "TELEGRAM_WEBHOOK_SECRET", "ANTHROPIC_API_KEY", "GEMINI_API_KEY"].map((k) => [k, has(k)])
    ),
    secretFormatOk: /^[A-Za-z0-9_-]{1,256}$/.test(env.TELEGRAM_WEBHOOK_SECRET || ""),
    leadsGoTo: raw.TELEGRAM_CHAT_ID ? "TELEGRAM_CHAT_ID" : "TELEGRAM_OWNER_ID (shaxsiy chat)",
    webhookSecret: raw.TELEGRAM_WEBHOOK_SECRET ? "kiritilgan" : "bot tokenidan avtomatik"
  };
  if (env.TELEGRAM_BOT_TOKEN) {
    const set = await ensureWebhook(env);
    if (set) out.setWebhook = { ok: set.ok, status: set.status, body: set.text.slice(0, 300) };
    const info = await tg(env, "getWebhookInfo", {});
    try {
      const r = JSON.parse(info.text).result || {};
      out.webhook = {
        url: r.url || "",
        pending: r.pending_update_count,
        allowedUpdates: r.allowed_updates || ["message"],
        lastError: r.last_error_message || null,
        lastErrorDate: r.last_error_date ? new Date(r.last_error_date * 1000).toISOString() : null
      };
    } catch {
      out.webhook = { error: info.status + " " + info.text.slice(0, 200) };
    }
  }
  return new Response(JSON.stringify(out, null, 2), {
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex" }
  });
}
