// ============================================================
// REJAUL AI — Cloudflare Worker backend (rejaul-ai-api)
// Endpoints:
//   GET  /  or /health    service + provider/binding detail (no keys)
//   GET  /calendar        Forex Factory calendar (KV cache, stale-if-error)
//   POST /news-analysis   Firebase-token required. Chain: Gemini -> Groq ->
//                         OpenRouter -> Cloudflare AI
//   POST /analyze-image   Firebase-token required. Vision chain: Gemini ->
//                         Groq -> OpenRouter -> Cloudflare AI
//   POST /admin/set-key   Admin-only; key is test-called BEFORE it is saved
//   POST /admin/delete-key Admin-only; removes the KV key for a provider
//   GET  /admin/status    Admin-only, provider connected booleans + source
// Auth: Firebase ID tokens are verified locally (RS256 signature against
// Google's securetoken JWKS + aud/iss/exp/iat claims). No tokeninfo call.
// Keys: Workers KV first (admin panel, so a replaced key wins), then Worker
// secrets (env.*). Keys are never logged, never returned, never in code.
// ============================================================

const ALLOWED_ORIGINS = new Set([
  "https://rejaul-ai.web.app",
  "https://rejaul-ai.firebaseapp.com",
  "http://localhost:8000",
  "http://localhost:5500",
  "http://127.0.0.1:8000",
  "http://127.0.0.1:5500",
  // APK / WebView / local-file origins (Capacitor + file:// pages send these)
  "capacitor://localhost",
  "https://localhost", // Capacitor Android default origin
  "http://localhost",
  "file://",
  "null", // sandboxed iframe / file:// pages send Origin: null
]);

const CALENDAR_URL = "https://nfs.faireconomy.media/ff_calendar_thisweek.json";
const CALENDAR_KV_KEY = "calendar:v1";
const CALENDAR_FRESH_MS = 5 * 60 * 1000;
const PROVIDERS = ["gemini", "groq", "openrouter"];
const JWKS_URL =
  "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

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
function fetchT(url, opts = {}, ms = 15000) {
  return fetch(url, { ...opts, signal: AbortSignal.timeout(ms) });
}
function withTimeout(promise, ms, label) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error(label || "timeout")), ms)),
  ]);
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
  const data = JSON.parse(text || "{}");
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error("bad_json");
  return data;
}

// Key resolution: KV first (admin panel replacement wins over an old secret),
// then Worker secret.
async function getKey(env, provider) {
  if (env.KEYS) {
    try {
      const kvKey = await env.KEYS.get("key:" + provider);
      if (kvKey) return kvKey;
    } catch { /* fall through to secret */ }
  }
  const envName = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" }[provider];
  return env[envName] || null;
}
async function keySource(env, provider) {
  if (env.KEYS) {
    try { if (await env.KEYS.get("key:" + provider)) return "kv"; } catch { /* ignore */ }
  }
  const envName = { gemini: "GEMINI_API_KEY", groq: "GROQ_API_KEY", openrouter: "OPENROUTER_API_KEY" }[provider];
  return env[envName] ? "secret" : null;
}

// ---------- Firebase ID token verification (RS256 + JWKS) ----------
let jwksCache = { keys: null, expiresAt: 0 };
async function getJwks() {
  if (jwksCache.keys && Date.now() < jwksCache.expiresAt) return jwksCache.keys;
  const res = await fetchT(JWKS_URL, { headers: { Accept: "application/json" } }, 5000);
  if (!res.ok) throw new Error("jwks_http_" + res.status);
  const data = await res.json();
  const keys = Array.isArray(data.keys) ? data.keys : [];
  if (!keys.length) throw new Error("jwks_empty");
  const cc = res.headers.get("Cache-Control") || "";
  const m = cc.match(/max-age=(\d+)/);
  const maxAgeMs = m ? Math.min(Number(m[1]), 86400) * 1000 : 3600 * 1000;
  jwksCache = { keys, expiresAt: Date.now() + maxAgeMs };
  return keys;
}
function b64urlToBytes(s) {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
function b64urlToJson(s) {
  return JSON.parse(new TextDecoder().decode(b64urlToBytes(s)));
}
// Returns verified claims, or null. Signature + aud/iss/exp/iat/sub checked.
async function verifyFirebaseToken(token, env) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return null;
  let header, claims;
  try {
    header = b64urlToJson(parts[0]);
    claims = b64urlToJson(parts[1]);
  } catch { return null; }
  if (header.alg !== "RS256" || !header.kid) return null;
  const projectId = env.FIREBASE_PROJECT_ID || "rejaul-ai";
  const nowSec = Math.floor(Date.now() / 1000);
  if (
    claims.aud !== projectId ||
    claims.iss !== `https://securetoken.google.com/${projectId}` ||
    typeof claims.sub !== "string" || !claims.sub ||
    typeof claims.exp !== "number" || claims.exp <= nowSec ||
    typeof claims.iat !== "number" || claims.iat > nowSec + 300 ||
    (typeof claims.auth_time === "number" && claims.auth_time > nowSec + 300)
  ) return null;
  let jwk = (await getJwks()).find((k) => k.kid === header.kid);
  if (!jwk) { // key rotation: force one JWKS refresh and retry
    jwksCache = { keys: null, expiresAt: 0 };
    jwk = (await getJwks()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
  }
  try {
    const key = await crypto.subtle.importKey(
      "jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]
    );
    const ok = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", key,
      b64urlToBytes(parts[2]),
      new TextEncoder().encode(parts[0] + "." + parts[1])
    );
    return ok ? claims : null;
  } catch { return null; }
}
async function requireUser(request, env) {
  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return { error: "missing_token", status: 401 };
  let claims = null;
  try { claims = await verifyFirebaseToken(token, env); } catch { claims = null; }
  if (!claims) return { error: "invalid_token", status: 401 };
  if (claims.email_verified !== true) return { error: "email_not_verified", status: 403 };
  return { uid: claims.sub, email: String(claims.email || "").toLowerCase(), claims };
}
async function requireAdmin(request, env) {
  const user = await requireUser(request, env);
  if (user.error) return user;
  const adminEmail = (env.ADMIN_EMAIL || "qytewu2@gmail.com").toLowerCase();
  if (user.email !== adminEmail) return { error: "not_admin", status: 403 };
  return user;
}

// ---------- AI providers ----------
// Model defaults verified 2026-12-25 (env vars can still override):
// gemini-3.5-flash-lite (GA), Groq text openai/gpt-oss-120b (production),
// Groq vision qwen/qwen3.8-27b (preview, vision), OpenRouter openrouter/free
// router (picks a free model that supports the request, incl. images).
function modelFor(env, provider, image) {
  if (provider === "gemini") return env.GEMINI_MODEL || "gemini-3.5-flash-lite";
  if (provider === "groq")
    return image ? env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b"
                 : env.GROQ_MODEL || "openai/gpt-oss-120b";
  return image ? env.OPENROUTER_VISION_MODEL || "openrouter/free"
               : env.OPENROUTER_MODEL || "openrouter/free";
}

async function cfText(env, system, user) {
  if (!env.AI) throw new Error("cf_ai_not_bound");
  const model = env.CF_TEXT_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast";
  const r = await withTimeout(env.AI.run(model, {
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    max_tokens: 700,
  }), 30000, "cf_ai_timeout");
  const text = (r && (r.response || r.result?.response)) || "";
  if (!text) throw new Error("cf_ai_empty");
  return text.trim();
}

async function geminiCall(env, key, system, user, image, maxTokens = 1200) {
  const model = modelFor(env, "gemini", image);
  const parts = [{ text: system + "\n\n" + user }];
  if (image) parts.push({ inline_data: { mime_type: image.mime, data: image.base64 } });
  const res = await fetchT(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({ contents: [{ parts }], generationConfig: { maxOutputTokens: maxTokens, temperature: 0.4 } }),
    },
    image ? 45000 : 30000
  );
  if (!res.ok) throw new Error("gemini_http_" + res.status);
  const d = await res.json();
  const text = d?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "";
  if (!text) throw new Error("gemini_empty");
  return text.trim();
}
async function gemini(env, system, user, image) {
  const key = await getKey(env, "gemini");
  if (!key) throw new Error("gemini_not_configured");
  return geminiCall(env, key, system, user, image);
}

async function openAiCompatCall(env, provider, key, system, user, image, maxTokens = 1200) {
  const isGroq = provider === "groq";
  const url = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";
  const model = modelFor(env, provider, image);
  const content = image
    ? [
        { type: "text", text: system + "\n\n" + user },
        { type: "image_url", image_url: { url: `data:${image.mime};base64,${image.base64}` } },
      ]
    : system + "\n\n" + user;
  const body = { model, messages: [{ role: "user", content }], max_tokens: maxTokens, temperature: 0.4 };
  // Groq reasoning models: keep thinking short so content is not starved.
  if (isGroq) body.reasoning_effort = image ? "none" : "low";
  const res = await fetchT(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + key,
      ...(isGroq ? {} : { "HTTP-Referer": "https://rejaul-ai.web.app", "X-Title": "REJAUL AI" }),
    },
    body: JSON.stringify(body),
  }, image ? 45000 : 30000);
  if (!res.ok) throw new Error(provider + "_http_" + res.status);
  const d = await res.json();
  const text = d?.choices?.[0]?.message?.content || "";
  if (!text) throw new Error(provider + "_empty");
  return String(text).trim();
}
async function openAiCompat(env, provider, system, user, image) {
  const key = await getKey(env, provider);
  if (!key) throw new Error(provider + "_not_configured");
  return openAiCompatCall(env, provider, key, system, user, image);
}

async function cfVision(env, system, user, image) {
  if (!env.AI) throw new Error("cf_ai_not_bound");
  const model = env.CF_VISION_MODEL || "@cf/meta/llama-3.2-11b-vision-instruct";
  const bytes = Uint8Array.from(atob(image.base64), (c) => c.charCodeAt(0));
  const r = await withTimeout(env.AI.run(model, {
    image: [...bytes],
    prompt: system + "\n\n" + user,
    max_tokens: 700,
  }), 45000, "cf_vision_timeout");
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

// Test-call a candidate key BEFORE saving it. A 429 means the key was
// accepted but rate-limited/quota — reported as a warning, still saved.
// 400/401/403 (bad/revoked key) and network failures are NOT saved.
async function testKey(env, provider, key) {
  try {
    if (provider === "gemini") await geminiCall(env, key, "Reply with OK.", "OK?", null, 64);
    else await openAiCompatCall(env, provider, key, "Reply with OK.", "OK?", null, 64);
    return { ok: true };
  } catch (e) {
    const msg = e.message || "error";
    if (/_http_429$/.test(msg)) return { ok: true, warning: "rate_limited" };
    // Reasoning model may spend the tiny test budget thinking: HTTP was fine.
    if (/_empty$/.test(msg)) return { ok: true };
    return { ok: false, detail: msg };
  }
}

// ---------- calendar (KV cache, validate, retry, stale-if-error) ----------
const IMPACTS = new Set(["High", "Medium", "Low", "Holiday", "Non-Economic", ""]);
function sanitizeCalendar(data) {
  const arr = Array.isArray(data) ? data : data && Array.isArray(data.events) ? data.events : null;
  if (!arr) return null;
  const out = [];
  for (const e of arr.slice(0, 500)) {
    if (!e || typeof e !== "object") continue;
    const title = String(e.title || "").slice(0, 200);
    const country = String(e.country || "").slice(0, 10);
    const date = String(e.date || "").slice(0, 40);
    if (!title || !country || !date || Number.isNaN(Date.parse(date))) continue;
    out.push({
      title, country, date,
      impact: IMPACTS.has(String(e.impact || "")) ? String(e.impact || "") : "",
      forecast: String(e.forecast ?? "").slice(0, 40),
      previous: String(e.previous ?? "").slice(0, 40),
      actual: String(e.actual ?? "").slice(0, 40),
    });
  }
  return out.length ? out : null; // empty/garbage feed counts as failure
}
async function fetchCalendarFresh() {
  let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const res = await fetchT(CALENDAR_URL, {
        headers: { "User-Agent": "Mozilla/5.0 (REJAUL AI calendar proxy)", Accept: "application/json" },
      }, 8000);
      if (!res.ok) throw new Error("calendar_http_" + res.status);
      const events = sanitizeCalendar(await res.json());
      if (!events) throw new Error("calendar_invalid");
      return events;
    } catch (e) {
      lastErr = e;
      if (attempt === 0) await new Promise((r) => setTimeout(r, 600));
    }
  }
  throw lastErr || new Error("calendar_failed");
}
async function handleCalendar(request, env, ctx) {
  let cached = null;
  if (env.KEYS) {
    try {
      const raw = await env.KEYS.get(CALENDAR_KV_KEY);
      if (raw) cached = JSON.parse(raw);
    } catch { cached = null; }
  }
  const serve = (body, cacheState) => new Response(body, {
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "public, max-age=300",
      "X-Cache": cacheState,
      ...corsHeaders(request),
    },
  });
  if (cached && cached.body && Date.now() - cached.fetchedAt < CALENDAR_FRESH_MS) {
    return serve(cached.body, "HIT");
  }
  try {
    const events = await fetchCalendarFresh();
    const body = JSON.stringify(events);
    if (env.KEYS) {
      const put = env.KEYS.put(CALENDAR_KV_KEY, JSON.stringify({ fetchedAt: Date.now(), body }))
        .catch(() => {});
      if (ctx?.waitUntil) ctx.waitUntil(put); else await put;
    }
    return serve(body, "MISS");
  } catch (e) {
    if (cached && cached.body) return serve(cached.body, "STALE"); // stale-if-error
    return json(request, { error: "calendar_fetch_failed", detail: e.message || "error" }, 502);
  }
}

// ---------- news analysis (whitelisted input, Dhaka date, Gemini first) ----------
const NEWS_SYSTEM =
  "You are REJAUL AI news analyst. Read ONLY the given Forex Factory events, bias and signal. " +
  "Never invent actual values that are not given. Never claim accuracy or win-rate. " +
  "Reply short: Bengali + English mix, simple words. Cover: today's main risk, which currency/market is affected, " +
  "trade-or-wait guidance around high-impact releases, and why. If no high-impact news, say so honestly.";

function dhakaToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
}
function sanitizeNewsBody(body) {
  const events = (Array.isArray(body.events) ? body.events : []).slice(0, 60)
    .map((e) => (e && typeof e === "object" ? e : {}))
    .map((e) => ({
      title: String(e.title || "").slice(0, 160),
      country: String(e.country || "").slice(0, 10),
      date: String(e.date || "").slice(0, 40),
      impact: IMPACTS.has(String(e.impact || "")) ? String(e.impact || "") : "",
      forecast: String(e.forecast ?? "").slice(0, 40),
      previous: String(e.previous ?? "").slice(0, 40),
      actual: String(e.actual ?? "").slice(0, 40),
    }))
    .filter((e) => e.title && e.country && !Number.isNaN(Date.parse(e.date)));
  const bias = {};
  if (body.bias && typeof body.bias === "object" && !Array.isArray(body.bias)) {
    for (const [k, v] of Object.entries(body.bias).slice(0, 20)) {
      if (/^[A-Z]{3}$/.test(k) && typeof v === "number" && Number.isFinite(v)) {
        bias[k] = Math.max(-10, Math.min(10, v));
      }
    }
  }
  const sig = body.signal && typeof body.signal === "object" && !Array.isArray(body.signal) ? body.signal : {};
  const isoOrNull = (v) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v.slice(0, 40) : null);
  const signal = {
    market: String(sig.market || "").slice(0, 30),
    direction: ["CALL", "PUT", "UP", "DOWN", "BUY", "SELL", "WAIT"].includes(String(sig.direction || "").toUpperCase())
      ? String(sig.direction).toUpperCase() : "",
    newsTime: isoOrNull(sig.newsTime),
    entryTime: isoOrNull(sig.entryTime),
  };
  return { events, bias, signal };
}

async function handleNewsAnalysis(request, env) {
  const user = await requireUser(request, env);
  if (user.error) return json(request, { error: user.error }, user.status);
  let body;
  try { body = await readJson(request, 120000); } catch { return json(request, { error: "bad_json" }, 400); }
  const { events, bias, signal } = sanitizeNewsBody(body);
  const prompt =
    "Today in Asia/Dhaka: " + dhakaToday() + "\n" +
    "Events (Asia/Dhaka context):\n" + JSON.stringify(events) +
    "\n\nBias: " + JSON.stringify(bias) +
    "\nSignal: " + JSON.stringify(signal) +
    "\n\nGive the news analysis now.";
  try {
    const { text, provider } = await runChain([
      ["gemini", () => gemini(env, NEWS_SYSTEM, prompt)],
      ["groq", () => openAiCompat(env, "groq", NEWS_SYSTEM, prompt)],
      ["openrouter", () => openAiCompat(env, "openrouter", NEWS_SYSTEM, prompt)],
      ["cloudflare", () => cfText(env, NEWS_SYSTEM, prompt)],
    ]);
    return json(request, { analysis: text, provider });
  } catch (e) {
    return json(request, { error: "ai_not_configured", details: e.details || [] }, 503);
  }
}

// ---------- screenshot analyzer (image sniff + size cap, strict parse) ----------
const VISION_SYSTEM =
  "You are REJAUL AI Screenshot Analyzer. Read the trading chart image carefully: market/pair if visible, " +
  "trend, candle patterns, support/resistance, momentum. Decide direction for the NEXT candle: CALL (up) or PUT (down). " +
  "If the image is not a trading chart, direction must be WRONG. Never claim accuracy or win-rate. " +
  'Reply ONLY with JSON: {"direction":"CALL|PUT|WRONG","market":"pair or unknown","reasons":["short Bengali+English reason", "..."]} ' +
  "Reasons: 3-5 short lines, Bengali + English mix, simple words.";

// Strict: only a JSON object with a valid direction counts. No keyword
// guessing from prose (a stray "BUY" in a refusal must not become a signal).
function parseVision(text) {
  const cleaned = String(text || "").replace(/```(?:json)?/gi, "").trim();
  const m = cleaned.match(/\{[\s\S]*\}/);
  if (!m) return null;
  let d;
  try { d = JSON.parse(m[0]); } catch { return null; }
  const dir = String(d.direction || "").toUpperCase();
  if (!["CALL", "PUT", "WRONG"].includes(dir)) return null;
  const reasons = (Array.isArray(d.reasons) ? d.reasons : [])
    .map((r) => String(r).trim().slice(0, 200)).filter(Boolean).slice(0, 6);
  if (dir !== "WRONG" && !reasons.length) return null;
  return { direction: dir, market: String(d.market || "unknown").slice(0, 40), reasons };
}

// Sniff real image type from magic bytes; the client-claimed mime is ignored.
// Cap: ~4 MB decoded (base64 length checked before decoding).
const MAX_IMAGE_B64 = 5600000;
function sniffImage(base64) {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return null;
  let head;
  try { head = atob(base64.slice(0, 64)); } catch { return null; }
  const b = [...head].map((c) => c.charCodeAt(0));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (head.startsWith("RIFF") && head.slice(8, 12) === "WEBP") return "image/webp";
  if (head.startsWith("GIF8")) return "image/gif";
  return null;
}

async function handleAnalyzeImage(request, env) {
  const user = await requireUser(request, env);
  if (user.error) return json(request, { error: user.error }, user.status);
  let body;
  try { body = await readJson(request, MAX_IMAGE_B64 + 100000); }
  catch { return json(request, { error: "bad_json_or_too_large" }, 400); }
  const base64 = String(body.imageBase64 || "").replace(/^data:[^;]+;base64,/, "").replace(/\s/g, "");
  if (!base64 || base64.length < 100) return json(request, { error: "image_required" }, 400);
  if (base64.length > MAX_IMAGE_B64) return json(request, { error: "image_too_large" }, 413);
  const mime = sniffImage(base64);
  if (!mime) return json(request, { error: "not_an_image" }, 400);
  const image = { base64, mime };
  const pair = String(body.pair || "unknown").replace(/[^\w/ .-]/g, "").slice(0, 30) || "unknown";
  const prompt = "Pair hint: " + pair + ". Analyze this chart screenshot for the next candle.";
  const steps = [
    ["gemini", () => gemini(env, VISION_SYSTEM, prompt, image)],
    ["groq", () => openAiCompat(env, "groq", VISION_SYSTEM, prompt, image)],
    ["openrouter", () => openAiCompat(env, "openrouter", VISION_SYSTEM, prompt, image)],
    ["cloudflare", () => cfVision(env, VISION_SYSTEM, prompt, image)],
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

// ---------- admin key management ----------
async function handleAdminSetKey(request, env) {
  const admin = await requireAdmin(request, env);
  if (admin.error) return json(request, { error: admin.error }, admin.status);
  if (!env.KEYS) return json(request, { error: "kv_not_bound" }, 503);
  let body;
  try { body = await readJson(request, 10000); } catch { return json(request, { error: "bad_json" }, 400); }
  const provider = String(body.provider || "").toLowerCase();
  const key = String(body.key || "").trim();
  if (!PROVIDERS.includes(provider)) return json(request, { error: "bad_provider" }, 400);
  if (key.length < 10 || key.length > 500 || /\s/.test(key)) return json(request, { error: "bad_key" }, 400);
  const test = await testKey(env, provider, key); // never log/return the key
  if (!test.ok) return json(request, { error: "key_test_failed", provider, detail: test.detail }, 422);
  await env.KEYS.put("key:" + provider, key);
  return json(request, { ok: true, provider, connected: true, source: "kv", ...(test.warning ? { warning: test.warning } : {}) });
}

async function handleAdminDeleteKey(request, env) {
  const admin = await requireAdmin(request, env);
  if (admin.error) return json(request, { error: admin.error }, admin.status);
  if (!env.KEYS) return json(request, { error: "kv_not_bound" }, 503);
  let body;
  try { body = await readJson(request, 10000); } catch { return json(request, { error: "bad_json" }, 400); }
  const provider = String(body.provider || "").toLowerCase();
  if (!PROVIDERS.includes(provider)) return json(request, { error: "bad_provider" }, 400);
  await env.KEYS.delete("key:" + provider);
  const source = await keySource(env, provider); // a Worker secret may still exist
  return json(request, { ok: true, provider, connected: !!source, source });
}

async function handleAdminStatus(request, env) {
  const admin = await requireAdmin(request, env);
  if (admin.error) return json(request, { error: admin.error }, admin.status);
  const providers = { cloudflareAI: !!env.AI, kv: !!env.KEYS };
  const sources = {};
  for (const p of PROVIDERS) {
    sources[p] = await keySource(env, p);
    providers[p] = !!sources[p];
  }
  return json(request, { ok: true, providers, sources });
}

async function handleHealth(request, env) {
  const providers = { cloudflareAI: !!env.AI, kv: !!env.KEYS };
  for (const p of PROVIDERS) providers[p] = !!(await keySource(env, p));
  return json(request, {
    ok: true,
    service: "rejaul-ai-api",
    time: new Date().toISOString(),
    dhakaDate: dhakaToday(),
    providers,
    models: {
      gemini: modelFor(env, "gemini", false),
      groqText: modelFor(env, "groq", false),
      groqVision: modelFor(env, "groq", true),
      openrouter: modelFor(env, "openrouter", false),
      cloudflareText: env.CF_TEXT_MODEL || "@cf/meta/llama-3.1-8b-instruct-fast",
      cloudflareVision: env.CF_VISION_MODEL || "@cf/meta/llama-3.2-11b-vision-instruct",
    },
    endpoints: ["/calendar", "/news-analysis", "/analyze-image", "/admin/status", "/admin/set-key", "/admin/delete-key"],
  });
}

// ---------- router (405 for known path + wrong method) ----------
const ROUTES = {
  "/": ["GET", (req, env) => handleHealth(req, env)],
  "/health": ["GET", (req, env) => handleHealth(req, env)],
  "/calendar": ["GET", (req, env, ctx) => handleCalendar(req, env, ctx)],
  "/news-analysis": ["POST", (req, env) => handleNewsAnalysis(req, env)],
  "/analyze-image": ["POST", (req, env) => handleAnalyzeImage(req, env)],
  "/admin/set-key": ["POST", (req, env) => handleAdminSetKey(req, env)],
  "/admin/delete-key": ["POST", (req, env) => handleAdminDeleteKey(req, env)],
  "/admin/status": ["GET", (req, env) => handleAdminStatus(req, env)],
};

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: corsHeaders(request) });
    }

    const route = ROUTES[path];
    if (!route) return json(request, { error: "not_found" }, 404);
    if (request.method !== route[0]) {
      return json(request, { error: "method_not_allowed" }, 405, { Allow: route[0] + ", OPTIONS" });
    }

    const isAi = path === "/news-analysis" || path === "/analyze-image";
    if (rateLimited(request, isAi ? 20 : 60)) {
      return json(request, { error: "rate_limited" }, 429);
    }

    try {
      return await route[1](request, env, ctx);
    } catch (e) {
      return json(request, { error: "server_error" }, 500);
    }
  },
};
