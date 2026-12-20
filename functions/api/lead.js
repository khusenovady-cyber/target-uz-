// POST /api/lead — chek-list va ariza formalari: lidni Telegram botga yuboradi.
// Ma'lumotlar saytda SAQLANMAYDI.

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
  });
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === new URL(request.url).host;
  } catch {
    return false;
  }
}
function clean(s, max) {
  return String(s || "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, max);
}
function esc(s) {
  return s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
}

export async function onRequestPost({ request, env }) {
  if (!sameOrigin(request)) return json({ error: "forbidden" }, 403);

  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  // Honeypot: bot to'ldirsa, jimgina "ok" qaytaramiz
  if (b.website) return json({ ok: true });

  const name = clean(b.name, 80);
  const digits = clean(b.phone, 25).replace(/\D/g, "");
  if (name.length < 2 || digits.length < 9 || digits.length > 15) {
    return json({ error: "invalid" }, 400);
  }
  const phone = digits.length === 9 ? "998" + digits : digits;

  const isAriza = b.type === "ariza";
  const project = clean(b.project, 120);
  const budget = clean(b.budget, 80);
  if (isAriza && (project.length < 2 || !budget)) {
    return json({ error: "invalid" }, 400);
  }

  if (!env.TELEGRAM_BOT_TOKEN || !env.TELEGRAM_CHAT_ID) {
    return json({ error: "not_configured" }, 500);
  }

  const utm = clean(b.utm, 300);
  const text =
    `🆕 <b>Yangi lid: ${isAriza ? "ariza" : "chek-list"}</b>\n` +
    `👤 ${esc(name)}\n` +
    `📞 +${phone}` +
    (isAriza ? `\n📁 ${esc(project)}\n💰 ${esc(budget)}` : "") +
    (utm ? `\n🔗 ${esc(utm)}` : "");

  const tg = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ chat_id: env.TELEGRAM_CHAT_ID, text, parse_mode: "HTML" })
  });
  if (!tg.ok) return json({ error: "telegram_failed" }, 502);

  return json({ ok: true });
}
