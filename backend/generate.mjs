// POST /api/generate/cloud — the paid lane. One credit per accepted call,
// signed-in accounts only, 30 calls per account per hour. The owner's model
// key stays server-side (never exposed to the frontend); an absent key
// answers 503 api_key_missing and spends nothing. No letter text is stored:
// only counters, per-request token totals and the trial-task accounting row.
import { randomId, rateLimit, readJson, secureJson } from "./util.mjs";
import { balanceFor, ensureUser, sessionOf, spendCredit } from "./account.mjs";
import { recordTrialTask } from "./trial-task.mjs";

const TONES = ["professional", "warm", "direct", "executive"];

// The named cliche list the tool rejects everywhere (owner rule: no
// delve/synergistic/thrilled and friends), shared with the client scorer.
const CLICHE_PHRASES = [
  "delve", "synergistic", "thrilled", "leverage", "utilize", "passionate about", "results-driven",
  "results driven", "team player", "dynamic professional", "thinking outside the box", "outside the box",
  "in today's fast-paced", "hit the ground running", "proven track record", "detail-oriented",
  "detail oriented", "self-starter", "perfect fit", "dream job", "excited to apply", "rockstar", "guru",
];

function buildPrompt({ resume, job, tone, name, company, role }) {
  return [
    "You are an expert cover-letter writer. Write only from the candidate's real experience: never invent employers, dates, numbers or skills that are not in the resume. Avoid AI-cliche phrasing (delve, synergistic, thrilled, leverage, passionate about, proven track record and similar); write plain, specific sentences.",
    "Return STRICT JSON only, no markdown fences:",
    '{"letter": string, "variants": {"direct": string, "warm": string, "executive": string}, "cold_email": string, "follow_up_email": string, "requirement_match": {"covered": string[], "partial": string[], "missing": string[]}}',
    '- "letter": the cover letter in a ' + tone + " tone, 250-400 words, addressed to " + (company || "the hiring team") + (role ? " for the " + role + " role" : "") + (name ? ", signed " + name : ", without a placeholder name.") ,
    '- "variants": the same letter rewritten in the direct, warm and executive tones (each 200-350 words).',
    '- "cold_email": a short (150 words max) cold email to the hiring manager about this application.',
    '- "follow_up_email": a short (120 words max) follow-up email for one week after applying.',
    '- "requirement_match": which stated job-description requirements the letter demonstrably covers ("covered", briefly quoting the requirement), partially covers ("partial"), or does not address ("missing"). At most 6 entries per list, drawn only from the job description text.',
    "",
    "RESUME:",
    resume.slice(0, 20000),
    "",
    "JOB DESCRIPTION:",
    job.slice(0, 20000),
  ].join("\n");
}

async function callGemini(env, prompt, key) {
  const base = String(env.LLM_BASE_URL || "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
  const model = String(env.LLM_MODEL || "gemini-2.5-pro");
  const response = await fetch(base + "/models/" + encodeURIComponent(model) + ":generateContent", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": key },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.7, responseMimeType: "application/json", maxOutputTokens: 8192 },
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) return { error: "upstream " + response.status };
  const data = await response.json();
  const text = (data?.candidates?.[0]?.content?.parts || []).map((part) => part.text || "").join("");
  return { text, tokens: Number(data?.usageMetadata?.totalTokenCount) || 0 };
}

async function callOpenai(env, prompt, key) {
  const base = String(env.LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = String(env.LLM_MODEL || "gpt-4o");
  const response = await fetch(base + "/chat/completions", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + key },
    body: JSON.stringify({
      model,
      messages: [{ role: "user", content: prompt }],
      response_format: { type: "json_object" },
      temperature: 0.7,
    }),
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) return { error: "upstream " + response.status };
  const data = await response.json();
  return { text: String(data?.choices?.[0]?.message?.content || ""), tokens: Number(data?.usage?.total_tokens) || 0 };
}

function hasModelKey(env) {
  return Boolean(env.LLM_API_KEY || env.GEMINI_API_KEY || env.OPENAI_API_KEY);
}

async function callModel(env, prompt) {
  if (env.LLM_API_KEY || env.GEMINI_API_KEY) return callGemini(env, prompt, String(env.LLM_API_KEY || env.GEMINI_API_KEY));
  if (env.OPENAI_API_KEY) return callOpenai(env, prompt, String(env.OPENAI_API_KEY));
  return { error: "api_key_missing" };
}

function parseJsonLoose(text) {
  const stripped = String(text).replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/i, "").trim();
  return JSON.parse(stripped);
}

// The tool's own Human-Voice score, computed with the same rule-based rubric
// client-side: named cliche hits, word variety, sentence length.
function scoreLetter(letter) {
  const lower = letter.toLowerCase();
  const words = lower.match(/[a-z']+/g) || [];
  const cliches = CLICHE_PHRASES.filter((phrase) => lower.includes(phrase)).map((phrase) => ({
    phrase,
    suggestion: "Replace with a plain, specific sentence built on your own experience.",
  }));
  let score = 100 - cliches.length * 9;
  const unique = new Set(words).size;
  if (words.length >= 120 && words.length > 0 && unique / words.length > 0.45) score += 4;
  else score -= 6;
  const sentences = letter.split(/[.!?]+/).filter((s) => s.trim().length > 0);
  const longSentences = sentences.filter((s) => (s.match(/\S+/g) || []).length > 34).length;
  score -= longSentences * 5;
  return { score: Math.max(0, Math.min(100, Math.round(score))), cliches };
}

function normalizeMatch(match) {
  const clean = (list) =>
    Array.isArray(list)
      ? list.filter((entry) => typeof entry === "string" && entry.trim()).slice(0, 8).map((entry) => entry.trim().slice(0, 200))
      : [];
  return { covered: clean(match?.covered), partial: clean(match?.partial), missing: clean(match?.missing) };
}

function normalizeVariants(variants) {
  const one = (value) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 12000) : "");
  return { direct: one(variants?.direct), warm: one(variants?.warm), executive: one(variants?.executive) };
}

export async function handleGenerate(request, env, ctx) {
  if (request.method !== "POST") return secureJson(env, { error: "method_not_allowed" }, 405);
  const session = await sessionOf(request, env);
  if (!session) return secureJson(env, { error: "auth_required", detail: "Sign in to use the credit lane." }, 401);
  const body = await readJson(request, 80000);
  if (!body) return secureJson(env, { error: "invalid_request", detail: "The request body could not be read." }, 400);
  const resume = String(body.resume ?? "").trim();
  const job = String(body.job ?? "").trim();
  const tone = TONES.includes(String(body.tone ?? "")) ? String(body.tone) : "professional";
  if (!resume || resume.length > 20000 || !job || job.length > 20000) {
    return secureJson(env, { error: "invalid_request", detail: "Resume and job description are required (20000 characters each at most)." }, 400);
  }
  const user = await ensureUser(env, session.userSub, session.email);
  if (!user) return secureJson(env, { error: "auth_required" }, 401);
  // A missing model key answers before anything is spent or counted.
  if (!hasModelKey(env)) {
    return secureJson(env, { error: "api_key_missing", detail: "Cloud generation is not connected yet. The free on-page generator still works." }, 503);
  }
  if (!(await rateLimit(env.DB, "gen:" + user.id, 30, 3600000))) {
    return secureJson(env, { error: "rate_limited", detail: "Up to 30 cloud generations per hour. Try again later." }, 429);
  }
  const balance = await balanceFor(env, user.id);
  if (balance < 1) {
    return secureJson(env, { error: "insufficient_credits", detail: "No credits left. Packs are one-time purchases on the pricing page." }, 402);
  }
  const jobId = randomId("job_", 8);
  const prompt = buildPrompt({
    resume,
    job,
    tone,
    name: String(body.name ?? "").slice(0, 120),
    company: String(body.company ?? "").slice(0, 120),
    role: String(body.role ?? "").slice(0, 120),
  });
  const result = await callModel(env, prompt).catch((error) => ({ error: String((error && error.message) || error).slice(0, 120) }));
  const analyticsOn = Boolean(env.ANALYTICS_GA4_ID || env.ANALYTICS_PLAUSIBLE_DOMAIN);
  const realVisitor = !request.headers.get("x-shipsite-qa-visit");
  const completedAt = new Date().toISOString();
  const record = (outcome) => {
    if (!ctx || !ctx.waitUntil) return;
    ctx.waitUntil(
      recordTrialTask(env.DB, {
        projectId: String(env.SHIPSITE_PROJECT_ID || ""),
        jobId,
        completedAt,
        outcome,
        access: "paid",
        allowance: null,
        hit: false,
        costMicros: null,
        coveredFrom: null,
        analyticsAllowed: analyticsOn,
        production: env.SHIPSITE_ENVIRONMENT === "production",
        realVisitor,
        probe: false,
      }).catch(() => {})
    );
  };
  if (result.error) {
    console.error("generate_cloud_failed", String(result.error).slice(0, 160));
    record("error");
    if (result.error === "api_key_missing") {
      return secureJson(env, { error: "api_key_missing", detail: "Cloud generation is not connected yet." }, 503);
    }
    return secureJson(env, { error: "generation_failed", detail: "The model call failed. Nothing was charged — try again." }, 502);
  }
  let parsed;
  try {
    parsed = parseJsonLoose(result.text || "");
  } catch {
    console.error("generate_cloud_unparsable");
    record("error");
    return secureJson(env, { error: "generation_failed", detail: "The model answer was unreadable. Nothing was charged — try again." }, 502);
  }
  const letter = [parsed?.letter, parsed?.variants?.[tone], parsed?.variants?.direct].find(
    (value) => typeof value === "string" && value.trim().length > 40
  );
  const variants = normalizeVariants(parsed?.variants);
  const match = normalizeMatch(parsed?.requirement_match);
  const letters = Object.values(variants);
  const emails = [parsed?.cold_email, parsed?.follow_up_email];
  if (!letter || new Set(letters).size !== 3 || letters.some(text => text.length <= 40) ||
      [...letters, letter, ...emails].some(text => typeof text !== 'string' || !text.trim() || /\b(?:delve|synergistic|thrilled)\b/i.test(text)) ||
      !Object.values(match).some(items => items.length)) {
    console.error("generate_cloud_empty");
    record("error");
    return secureJson(env, { error: "generation_failed", detail: "The model returned an incomplete kit. Nothing was charged — try again." }, 502);
  }
  const createdAt = new Date().toISOString();
  const spent = await spendCredit(env, user.id, "cloud_generation", jobId, createdAt);
  if (!spent) return secureJson(env, { error: "insufficient_credits", detail: "No credits left." }, 402);
  if (result.tokens > 0) {
    await env.DB
      .prepare("INSERT INTO usage_counters (key, count, window_start) VALUES (?, ?, ?) ON CONFLICT(key) DO NOTHING")
      .bind("tok:" + user.id + ":" + jobId, Math.min(result.tokens, 1000000), createdAt)
      .run()
      .catch(() => {});
  }
  const creditsRemaining = await balanceFor(env, user.id);
  record("ok");
  return secureJson(env, {
    letter: letter.trim().slice(0, 20000),
    score: scoreLetter(letter).score,
    word_count: (letter.match(/\S+/g) || []).length,
    cliches: scoreLetter(letter).cliches,
    requirement_match: match,
    credits_remaining: creditsRemaining,
    kit: {
      variants,
      cold_email: String(parsed?.cold_email ?? "").slice(0, 4000),
      follow_up_email: String(parsed?.follow_up_email ?? "").slice(0, 4000),
    },
    job_id: jobId,
  });
}
