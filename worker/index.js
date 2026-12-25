// ============================================================
// REJAUL AI — Cloudflare Worker backend (rejaul-ai-api)
// Endpoints:
//   GET  /calendar        Forex Factory calendar (CORS + 5min cache)
//   POST /news-analysis   AI chain: Cloudflare AI -> Gemini -> Groq -> OpenRouter
//   POST /analyze-image   Vision chain: Gemini -> Groq -> OpenRouter -> Cloudflare AI
//   POST /admin/set-key   Admin-only (Firebase ID token, qytewu2@gmail.com)
//   GET  /admin/status    Admin-only, provider connected booleans
// Keys: Worker secrets (env.*) OR Workers KV (env.KEYS, set via admin panel).
// Keys are never logged, never returned, never in code.
// ============================================================

const ALLOWED_ORIGINS = new Set([
  "https://rejaul-ai.web.app",
  "https://rejaul-ai.firebaseapp.com",
  "http://localhost:8000",
  "http://localhost:5500",
  "http://127.0.0.1:8000",
  "http://127.0.0.1:5500",
]);

const CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const PROVIDERS = ["gemini", "groq", "openrouter"];

// ---------- helpers ----------
function corsHeaders(request) {
  const origin = request.headers.get("Origin") || "";
  const allowed = ALLOWED_ORIGINS.has(origin) ? origin : "https://rejaul-ai.web.app";
  return {
    "Access-Control-Allow-Origin": allowed,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}
function json(request, data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders(request), ...extra },
  });
}

// Basic per-IP rate limit (per isolate; good enough as abuse brake)
const buckets = new Map();
function rateLimited(request, limit, windowMs = 60000) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const now = Date.now();
  const key = ip + ":" + limit;
  const arr = (buckets.get(key) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  buckets.set(key, arr);
  if (buckets.size > 5000) buckets.clear();
  return arr.length > limit;
}

async function readJson(request, maxChars = 200000) {
  const text = await request.text();
  if (text.length > maxChars) throw new Error("body_too_large");
  return JSON.parse(text || "{}");
}

// Key resolution: Worker secret first, then KV (admin panel)
async function getKey(env, provider) {
  const envName = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" }[provider];
  if (env[envName]) return env[envName];
  if (env.KEYS) {
    try { return (await env.KEYS.get("key:" + provider)) || null; } catch { return null; }
  }
  return null;
}

// ---------- AI providers (text) ----------
async function cfText(env, system, user) {
  if (!env.AI) throw new Error("cf_ai_not_bound");
  const model = env.CF_TEXT_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
  const r = await env.AI.run(model, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: 700,
  });
  const text = (r && (r.response || r.result?.response)) || "";
  if (!text) throw new Error("cf_ai_empty");
  return text.trim();
}

async function gemini(env, system, user, image) {
  const key = await getKey(env, "gemini");
  if (!key) throw new Error("gemini_not_configured");
  const model = env.GEMINI_MODEL || "gemini-2.5-flash";
  const parts = [{ text: system + "\n\n" + user }];
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.base64 } });
  const res = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { maxOutputTokens: 800, temperature: 0.4 } }),
    }
  );
  if (!res.ok) throw new Error("gemini_http_" + res.status);
  const d = await res.json();
  const text = d?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!text) throw new Error("gemini_empty");
  return text.trim();
}

async function openAiCompat(env, provider, system, user, image) {
  const key = await getKey(env, provider);
  if (!key) throw new Error(provider + "_not_configured");
  const isGroq = provider === "groq";
  const url = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const model = image
    ? (isGroq ? env.GROQ_VISION_MODEL || "meta-llama/llama-4-scout-17b-16e-instruct"
              : env.OPENROUTER_VISION_MODEL || "google/gemini-2.0-flash-exp:free")
    : (isGroq ? env.GROQ_MODEL || "llama-3.3-70b-versatile"
              : env.OPENROUTER_MODEL || "meta-llama/llama-3.3-70b-instruct:free");
  const content = image
    ? [
        { type: "text", text: system + "\n\n" + user },
        { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } },
      ]
    : system + "\n\n" + user;
  const res = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
      ...(isGroq ? {} : { "HTTP-Referer": "https://rejaul-ai.web.app", "X-Title": "REJAUL AI" }),
    },
    body: JSON.stringify({ model, messages: [{ role: "user", content }], max_tokens: 800, temperature: 0.4 }),
  });
  if (!res.ok) throw new Error(provider + "_http_" + res.status);
  const d = await res.json();
  const text = d?.choices?.[0]?.message?.content || "";
  if (!text) throw new Error(provider + "_empty");
  return String(text).trim();
}

async function cfVision(env, system, user, image) {
  if (!env.AI) throw new Error("cf_ai_not_bound");
  const model = env.CF_VISION_MODEL || "@cf/meta/llama-3.2-11b-vision-instruct";
  const bytes = Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0));
  const r = await env.AI.run(model, {
    image: [...bytes],
    prompt: system + "\n\n" + user,
    max_tokens: 700,
  });
  const text = (r && (r.response || r.description || r.result?.response)) || "";
  if (!text) throw new Error("cf_vision_empty");
  return String(text).trim();
}

// Run chain until one provider answers; collect honest failure codes
async function runChain(steps) {
  const errors = [];
  for (const [name, fn] of steps) {
    try {
      const text = await fn();
      return { text, provider: name };
    } catch (e) {
      errors.push(name + ":" + (e.message || "error"));
    }
  }
  const err = new Error("no_provider_available");
  err.details = errors;
  throw err;
}

// ---------- admin auth (Firebase ID token via Google tokeninfo) ----------
async function requireAdmin(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { error: "missing_token", status: 401 };
  const projectId = env.FIREBASE_PROJECT_ID || "rejaul-ai";
  const adminEmail = (env.ADMIN_EMAIL || "qytewu2@gmail.com").toLowerCase();
  const res = await fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token));
  if (!res.ok) return { error: "invalid_token", status: 401 };
  const d = await res.json();
  const ok =
    d.aud === projectId &&
    d.iss === `https://securetoken.google.com/${projectId}` &&
    String(d.email || "").toLowerCase() === adminEmail &&
    (d.email_verified === true || d.email_verified === "true") &&
    Number(d.exp) * 1000 > Date.now();
  if (!ok) return { error: "not_admin", status: 403 };
  return { email: d.email };
}

// ---------- endpoints ----------
async function handleCalendar(request, ctx) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const cacheKey = new Request("https://rejaul-ai-api.internal/calendar");
  if (cache) {
    const hit = await cache.match(cacheKey);
    if (hit) {
      const body = await hit.text();
      return new Response(body, {
        headers: { "Content-Type": "application/json", "X-Cache": "HIT", ...corsHeaders(request) },
      });
    }
  }
  const res = await fetch(CALENDAR_URL, {
    headers: { "User-Agent": "Mozilla/5.0 (REJAUL AI calendar proxy)", Accept: "application/json" },
  });
  if (!res.ok) return json(request, { error: "calendar_fetch_failed", status: res.status }, 502);
  const data = await res.json();
  const body = JSON.stringify(Array.isArray(data) ? data : data.events || []);
  if (cache && ctx?.waitUntil) {
    ctx.waitUntil(
      cache.put(cacheKey, new Response(body, {
        headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300" },
      }))
    );
  }
  return new Response(body, {
    headers: { "Content-Type": "application/json", "Cache-Control": "public, max-age=300", "X-Cache": "MISS", ...corsHeaders(request) },
  });
}

const NEWS_SYSTEM =
  "You are REJAUL AI news analyst. Read ONLY the given Forex Factory events, bias and signal. " +
  "Never invent actual values that are not given. Never claim accuracy or win-rate. " +
  "Reply short: Bengali + English mix, simple words. Cover: today's main risk, which currency/market is affected, " +
  "trade-or-wait guidance around high-impact releases, and why. If no high-impact news, say so honestly.";

async function handleNewsAnalysis(request, env) {
  let body;
  try { body = await readJson(request, 120000); } catch { return json(request, { error: "bad_json" }, 400); }
  const events = Array.isArray(body.events) ? body.events.slice(0, 60) : [];
  const user =
    "Events (Asia/Dhaka context):\n" + JSON.stringify(events) +
    "\n\nBias: " + JSON.stringify(body.bias || {}) +
    "\nSignal: " + JSON.stringify(body.signal || {}) +
    "\n\nGive the news analysis now.";
  try {
    const { text, provider } = await runChain([
      ["cloudflare", () => cfText(env, NEWS_SYSTEM, user)],
      ["gemini", () => gemini(env, NEWS_SYSTEM, user)],
      ["groq", () => openAiCompat(env, "groq", NEWS_SYSTEM, user)],
      ["openrouter", () => openAiCompat(env, "openrouter", NEWS_SYSTEM, user)],
    ]);
    return json(request, { analysis: text, provider });
  } catch (e) {
    return json(request, { error: "ai_not_configured", details: e.details || [] }, 503);
  }
}

const VISION_SYSTEM =
  "You are REJAUL AI Screenshot Analyzer. Read the trading chart image carefully: market/pair if visible, " +
  "trend, candle patterns, support/resistance, momentum. Decide direction for the NEXT candle: CALL (up) or PUT (down). " +
  "If the image is not a trading chart, direction must be WRONG. Never claim accuracy or win-rate. " +
  'Reply ONLY with JSON: {"direction":"CALL|PUT|WRONG","market":"pair or unknown","reasons":["short Bengali+English reason", "..."]} ' +
  "Reasons: 3-5 short lines, Bengali + English mix, simple words.";

function parseVision(text) {
  const m = text.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      const d = JSON.parse(m[0]);
      const dir = String(d.direction || "").toUpperCase();
      if (["CALL", "PUT", "WRONG"].includes(dir)) {
        return {
          direction: dir,
          market: String(d.market || "unknown").slice(0, 40),
          reasons: (Array.isArray(d.reasons) ? d.reasons : []).map((r) => String(r).slice(0, 200)).slice(0, 6),
        };
      }
    } catch { /* fall through */ }
  }
  const up = /\bCALL\b|\bUP\b|BUY/i.test(text);
  const down = /\bPUT\b|\bDOWN\b|SELL/i.test(text);
  if (up !== down) return { direction: up ? "CALL" : "PUT", market: "unknown", reasons: [text.slice(0, 300)] };
  return null;
}

async function handleAnalyzeImage(request, env) {
  let body;
  try { body = await readJson(request, 9000000); } catch { return json(request, { error: "bad_json_or_too_large" }, 400); }
  const base64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "");
  const mime = ["image/png", "image/jpeg", "image/webp"].includes(body.mime) ? body.mime : "image/png";
  if (!base64 || base64.length < 100) return json(request, { error: "image_required" }, 400);
  const image = { base64, mime };
  const user = "Pair hint: " + String(body.pair || "unknown").slice(0, 30) + ". Analyze this chart screenshot for the next candle.";
  const steps = [
    ["gemini", () => gemini(env, VISION_SYSTEM, user, image)],
    ["groq", () => openAiCompat(env, "groq", VISION_SYSTEM, user, image)],
    ["openrouter", () => openAiCompat(env, "openrouter", VISION_SYSTEM, user, image)],
    ["cloudflare", () => cfVision(env, VISION_SYSTEM, user, image)],
  ];
  const errors = [];
  for (const [name, fn] of steps) {
    try {
      const parsed = parseVision(await fn());
      if (parsed) return json(request, { ...parsed, provider: name });
      errors.push(name + ":unparseable");
    } catch (e) {
      errors.push(name + ":" + (e.message || "error"));
    }
  }
  return json(request, { error: "ai_not_configured", details: errors }, 503);
}

async function handleAdminSetKey(request, env) {
  const admin = await requireAdmin(request, env);
  if (admin.error) return json(request, { error: admin.error }, admin.status);
  if (!env.KEYS) return json(request, { error: "kv_not_bound" }, 503);
  let body;
  try { body = await readJson(request, 10000); } catch { return json(request, { error: "bad_json" }, 400); }
  const provider = String(body.provider || "").toLowerCase();
  const key = String(body.key || "").trim();
  if (!PROVIDERS.includes(provider)) return json(request, { error: "bad_provider" }, 400);
  if (key.length < 10 || key.length > 500) return json(request, { error: "bad_key" }, 400);
  await env.KEYS.put("key:" + provider, key); // never log/return the key
  return json(request, { ok: true, provider, connected: true });
}

async function handleAdminStatus(request, env) {
  const admin = await requireAdmin(request, env);
  if (admin.error) return json(request, { error: admin.error }, admin.status);
  const status = { cloudflareAI: !!env.AI, kv: !!env.KEYS };
  for (const p of PROVIDERS) status[p] = !!(await getKey(env, p));
  return json(request, { ok: true, providers: status });
}

// ---------- router ----------
export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const isAi = path === "/news-analysis" || path === "/analyze-image";
    if (rateLimited(request, isAi ? 20 : 60)) {
      return json(request, { error: "rate_limited" }, 429);
    }

    try {
      if (path === "/" || path === "/health") return json(request, { ok: true, service: "rejaul-ai-api" });
      if (path === "/calendar" && request.method === "GET") return await handleCalendar(request, ctx);
      if (path === "/news-analysis" && request.method === "POST") return await handleNewsAnalysis(request, env);
      if (path === "/analyze-image" && request.method === "POST") return await handleAnalyzeImage(request, env);
      if (path === "/admin/set-key" && request.method === "POST") return await handleAdminSetKey(request, env);
      if (path === "/admin/status" && request.method === "GET") return await handleAdminStatus(request, env);
      return json(request, { error: "not_found" }, 404);
    } catch (e) {
      return json(request, { error: "server_error" }, 500);
    }
  },
};
