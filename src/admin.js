// Admin panel: kirish (Telegram /admin havolasi), sessiya, API va sahifa

import ADMIN_HTML from "./admin.html";
import { FILES, getKb, getAi } from "./agent.js";
import { notifyOwner } from "./telegram.js";

const LOGIN_TTL = 300; // 5 daqiqa
const SESSION_TTL = 43200; // 12 soat
const MAX_BYTES = 100 * 1024;
const NAMES = { agent: "AGENT.md", bilim: "BILIM.md" };

// ---------- yordamchilar ----------

function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;
const size = (s) => new TextEncoder().encode(s).length;
const kb = (n) => (n / 1024).toFixed(1);

function securityHeaders(nonce) {
  const csp = nonce
    ? `default-src 'self'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'`
    : "default-src 'self'; frame-ancestors 'none'";
  return {
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
    "Content-Security-Policy": csp,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff"
  };
}

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...securityHeaders(), "Content-Type": "application/json; charset=utf-8" }
  });
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
}

// Kichik xizmat sahifalari (kirish, "botga yozing", "havola eskirgan")
function page(title, body, status = 200, extraHeaders = {}) {
  const nonce = randomToken();
  const html = `<!DOCTYPE html>
<html lang="uz"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${esc(title)}</title>
<style nonce="${nonce}">
body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f2f2f7;font:16px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#1c1c1e}
.card{background:#fff;border-radius:16px;padding:28px;max-width:360px;width:calc(100% - 48px);text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.06)}
h1{font-size:20px;margin:0 0 8px}p{margin:0 0 20px;color:#6b6b70}
button{width:100%;border:0;border-radius:12px;padding:14px;font:inherit;font-weight:600;background:#007aff;color:#fff;cursor:pointer}
</style></head><body><div class="card">${body}</div></body></html>`;
  return new Response(html, {
    status,
    headers: { ...securityHeaders(nonce), "Content-Type": "text/html; charset=utf-8", ...extraHeaders }
  });
}

const askBot = (status = 200) =>
  page("Admin", `<h1>Admin panel</h1><p>Kirish uchun botga /admin deb yozing.</p>`, status);

function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !!origin && origin === new URL(request.url).origin;
}

// Formalar uchun yumshoqroq tekshiruv: Telegram ichki brauzeri Origin'ni
// yubormasligi yoki "null" yuborishi mumkin. Boshqa sayt Origin'i bo'lsa rad etiladi.
function notCrossSite(request) {
  const origin = request.headers.get("Origin");
  if (!origin || origin === "null") return request.headers.get("Sec-Fetch-Site") !== "cross-site";
  return origin === new URL(request.url).origin;
}

function getCookie(request, name) {
  const raw = request.headers.get("Cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

async function getSession(request, env) {
  const token = getCookie(request, "adm");
  if (!token || !TOKEN_RE.test(token)) return null;
  const sess = await env.CHATS.get("sess:" + (await sha256(token)), { type: "json" });
  return sess ? { token, ...sess } : null;
}

// ---------- Telegram'dan chaqiriladi ----------

export async function createLoginLink(env, host, uid) {
  const token = randomToken();
  await env.CHATS.put("login:" + (await sha256(token)), JSON.stringify({ uid: String(uid), created: Date.now() }), {
    expirationTtl: LOGIN_TTL
  });
  return `https://${host}/admin/login?t=${token}`;
}

// ---------- marshrutlar ----------

export async function handleAdmin(request, env) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/admin";
  const m = request.method;

  if (path === "/admin/login" && m === "GET") return loginPage(url);
  if (path === "/admin/login" && m === "POST") return login(request, env);

  // O'zgartiruvchi so'rovlarda Origin tekshiruvi (CSRF)
  const isLogout = path === "/admin/logout" && m === "POST";
  if (m !== "GET" && m !== "HEAD" && !(isLogout ? notCrossSite(request) : sameOrigin(request))) {
    return json({ error: "forbidden" }, 403);
  }

  const session = await getSession(request, env);

  if (path === "/admin" && m === "GET") {
    if (!session) {
      if (getCookie(request, "adm")) {
        return page("Sessiya tugagan", `<h1>Sessiya tugagan</h1><p>Botga qaytadan /admin yozing.</p>`, 200, {
          "Set-Cookie": "adm=; HttpOnly; Secure; SameSite=Strict; Path=/admin; Max-Age=0"
        });
      }
      return askBot();
    }
    const nonce = randomToken();
    return new Response(ADMIN_HTML.replaceAll("{{NONCE}}", nonce), {
      headers: { ...securityHeaders(nonce), "Content-Type": "text/html; charset=utf-8" }
    });
  }

  if (path === "/admin/logout" && m === "POST") {
    if (session) await env.CHATS.delete("sess:" + (await sha256(session.token)));
    return new Response(null, {
      status: 303,
      headers: {
        ...securityHeaders(),
        Location: "/admin",
        "Set-Cookie": "adm=; HttpOnly; Secure; SameSite=Strict; Path=/admin; Max-Age=0"
      }
    });
  }

  if (path.startsWith("/admin/api/")) {
    if (!session) return json({ error: "unauthorized" }, 401);
    if (path === "/admin/api/kb" && m === "GET") return getState(env);
    if (path === "/admin/api/kb" && m === "PUT") return saveKb(request, env);
    if (path === "/admin/api/kb/reset" && m === "POST") return resetKb(request, env, false);
    if (path === "/admin/api/kb/undo" && m === "POST") return resetKb(request, env, true);
    return json({ error: "not_found" }, 404);
  }

  return session ? new Response("Not Found", { status: 404, headers: securityHeaders() }) : askBot(404);
}

// GET token'ni ishlatmaydi: havolani oldindan ochib ko'radigan botlar uni yoqib yubormasin
function loginPage(url) {
  const t = url.searchParams.get("t") || "";
  if (!TOKEN_RE.test(t)) {
    return page("Havola noto'g'ri", `<h1>Havola noto'g'ri</h1><p>Botga qaytadan /admin yozing va havolani to'liq oching.</p>`, 400);
  }
  return page(
    "Admin panelga kirish",
    `<h1>Admin panel</h1><p>Kirish uchun tugmani bosing.</p>
<form method="post" action="/admin/login"><input type="hidden" name="t" value="${esc(t)}"><button type="submit">Kirish</button></form>`
  );
}

async function login(request, env) {
  // Bir martalik token o'zi CSRF himoyasi; faqat boshqa saytdan kelgan so'rov rad etiladi
  if (!notCrossSite(request)) {
    return page("Ruxsat yo'q", `<h1>Ruxsat yo'q</h1><p>Botga qaytadan /admin yozing.</p>`, 403);
  }
  let t = "";
  try {
    t = String((await request.formData()).get("t") || "");
  } catch {}
  const expired = () =>
    page("Havola eskirgan", `<h1>Havola eskirgan</h1><p>Botga qaytadan /admin yozing.</p>`, 403);
  if (!TOKEN_RE.test(t)) return expired();

  const loginKey = "login:" + (await sha256(t));
  const data = await env.CHATS.get(loginKey, { type: "json" });
  if (!data) return expired();
  await env.CHATS.delete(loginKey); // bir martalik

  const sess = randomToken();
  await env.CHATS.put("sess:" + (await sha256(sess)), JSON.stringify({ uid: data.uid, created: Date.now() }), {
    expirationTtl: SESSION_TTL
  });
  return new Response(null, {
    status: 303,
    headers: {
      ...securityHeaders(),
      Location: "/admin",
      "Set-Cookie": `adm=${sess}; HttpOnly; Secure; SameSite=Strict; Path=/admin; Max-Age=${SESSION_TTL}`
    }
  });
}

async function getState(env) {
  const [k, ai, prevAgent, prevBilim] = await Promise.all([
    getKb(env, true),
    getAi(env, true),
    env.CHATS.get("kb:agent:prev"),
    env.CHATS.get("kb:bilim:prev")
  ]);
  return json({
    agent: k.agent,
    bilim: k.bilim,
    ai,
    source: k.source,
    prev: { agent: prevAgent != null, bilim: prevBilim != null },
    keys: { claude: !!env.ANTHROPIC_API_KEY, gemini: !!env.GEMINI_API_KEY }
  });
}

async function saveKb(request, env) {
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }

  // Avval hammasini tekshiramiz, keyin yozamiz
  const texts = {};
  for (const which of ["agent", "bilim"]) {
    if (b[which] === undefined) continue;
    const t = String(b[which]);
    if (!t.trim()) return json({ error: `${NAMES[which]} bo'sh bo'lishi mumkin emas` }, 400);
    if (size(t) > MAX_BYTES) return json({ error: `${NAMES[which]} 100 KB dan katta` }, 400);
    texts[which] = t;
  }
  let ai = null;
  if (b.ai !== undefined) {
    const provider = b.ai?.provider;
    const model = String(b.ai?.model || "").trim();
    if (provider !== "claude" && provider !== "gemini") return json({ error: "Provayder noto'g'ri" }, 400);
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(model)) return json({ error: "Model nomi noto'g'ri" }, 400);
    if (provider === "claude" && !env.ANTHROPIC_API_KEY) return json({ error: "ANTHROPIC_API_KEY kiritilmagan" }, 400);
    if (provider === "gemini" && !env.GEMINI_API_KEY) return json({ error: "GEMINI_API_KEY kiritilmagan" }, 400);
    ai = { provider, model };
  }

  const current = await getKb(env, true);
  const notes = [];
  for (const [which, t] of Object.entries(texts)) {
    const old = current[which];
    if (t === old) continue;
    await env.CHATS.put(`kb:${which}:prev`, old); // bitta oldingi nusxa
    await env.CHATS.put(`kb:${which}`, t);
    notes.push(`✏️ Bilim bazasi yangilandi (${NAMES[which]}, ${kb(size(old))} → ${kb(size(t))} KB)`);
  }
  if (ai) {
    const oldAi = await getAi(env, true);
    if (oldAi.provider !== ai.provider || oldAi.model !== ai.model) {
      await env.CHATS.put("cfg:ai", JSON.stringify(ai));
      notes.push(`🤖 AI provayder o'zgardi: ${oldAi.provider}/${oldAi.model} → ${ai.provider}/${ai.model}`);
    }
  }
  if (notes.length) await notifyOwner(env, notes.join("\n"));
  return getState(env);
}

// reset: fayldagi asl holiga qaytaradi; undo: oldingi nusxaga qaytaradi
async function resetKb(request, env, undo) {
  let b;
  try {
    b = await request.json();
  } catch {
    return json({ error: "bad_json" }, 400);
  }
  const which = b?.which;
  if (!NAMES[which]) return json({ error: "which: agent yoki bilim" }, 400);

  const current = (await getKb(env, true))[which];
  let next;
  if (undo) {
    next = await env.CHATS.get(`kb:${which}:prev`);
    if (next == null) return json({ error: "Oldingi nusxa yo'q" }, 400);
    await env.CHATS.put(`kb:${which}`, next);
  } else {
    next = FILES[which];
    await env.CHATS.delete(`kb:${which}`);
  }
  await env.CHATS.put(`kb:${which}:prev`, current);
  const what = undo ? "oldingi nusxaga qaytarildi" : "fayldagi asl holiga qaytarildi";
  await notifyOwner(env, `↩️ ${NAMES[which]} ${what} (${kb(size(current))} → ${kb(size(next))} KB)`);
  return getState(env);
}
