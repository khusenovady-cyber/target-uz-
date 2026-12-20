// Agent miyasi: qaysi kanaldan kelganiga qaramaydi.
// answer(env, userKey, text) -> { reply, handoff, lead }

import Anthropic from "@anthropic-ai/sdk";
import AGENT_FILE from "../AGENT.md";
import BILIM_FILE from "../BILIM.md";

export const FILES = { agent: AGENT_FILE, bilim: BILIM_FILE };
export const DEFAULT_AI = { provider: "claude", model: "claude-haiku-5-5" };
const HISTORY_MAX = 200;
const MAX_TOKENS = 1024;

// Ishlayotgan matnlar KV'da (kb:agent, kb:bilim). Yozuv bo'lmasa, fayldagi nusxa.
// fresh=true admin panel uchun: kesh ishlatilmaydi.
export async function getKb(env, fresh = false) {
  const opt = fresh ? {} : { cacheTtl: 60 };
  const [agent, bilim] = await Promise.all([
    env.CHATS.get("kb:agent", opt),
    env.CHATS.get("kb:bilim", opt)
  ]);
  return {
    agent: agent ?? FILES.agent,
    bilim: bilim ?? FILES.bilim,
    source: { agent: agent == null ? "fayl" : "kv", bilim: bilim == null ? "fayl" : "kv" }
  };
}

export async function getAi(env, fresh = false) {
  const cfg = await env.CHATS.get("cfg:ai", fresh ? { type: "json" } : { type: "json", cacheTtl: 60 });
  return cfg && cfg.provider && cfg.model ? cfg : DEFAULT_AI;
}

async function callClaude(env, system, messages, model) {
  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  const res = await client.messages.create({
    model,
    max_tokens: MAX_TOKENS,
    output_config: { effort: "low" },
    system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
    messages
  });
  // Rad etilgan javob: egasiga uzatamiz
  if (res.stop_reason === "refusal") return "[UZATISH]";
  return res.content
    .filter((b) => b.type === "text")
    .map((b) => b.text)
    .join("")
    .trim();
}

async function callGemini(env, system, messages, model) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content }]
      })),
      generationConfig: { maxOutputTokens: MAX_TOKENS }
    })
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const data = await res.json();
  const parts = data?.candidates?.[0]?.content?.parts || [];
  return parts.map((p) => p.text || "").join("").trim();
}

// Javob oxiridagi [UZATISH] va [LID] qatorlarini ajratib oladi
function parseMarkers(raw) {
  const lines = raw.split("\n");
  let handoff = false;
  let lead = null;
  while (lines.length) {
    const last = lines[lines.length - 1].trim();
    if (last === "") {
      lines.pop();
    } else if (last === "[UZATISH]") {
      handoff = true;
      lines.pop();
    } else if (last.startsWith("[LID]")) {
      const [name = "", phone = "", need = ""] = last.slice(5).split("|").map((s) => s.trim());
      lead = { name, phone, need };
      lines.pop();
    } else {
      break;
    }
  }
  return { reply: lines.join("\n").trim(), handoff, lead };
}

export async function answer(env, userKey, text) {
  const key = "chat:" + userKey;
  const [kb, ai, history] = await Promise.all([
    getKb(env),
    getAi(env),
    env.CHATS.get(key, { type: "json" })
  ]);
  const past = Array.isArray(history) ? history : [];
  const system = kb.agent + "\n\n# BILIM BAZASI\n\n" + kb.bilim;
  const messages = [...past, { role: "user", content: text }];

  const raw =
    ai.provider === "gemini"
      ? await callGemini(env, system, messages, ai.model)
      : await callClaude(env, system, messages, ai.model);

  const out = parseMarkers(raw);
  if (!out.reply) {
    if (!out.handoff && !out.lead) throw new Error("AI bo'sh javob qaytardi");
    if (out.handoff) out.reply = "Bu savolni egamizga uzatdim, tez orada javob beradi.";
    else out.reply = "Rahmat! Tez orada siz bilan bog'lanamiz.";
  }

  const next = [...messages, { role: "assistant", content: out.reply }].slice(-HISTORY_MAX);
  await env.CHATS.put(key, JSON.stringify(next));
  return out;
}
