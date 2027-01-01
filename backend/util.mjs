// Shared helpers for the site's own Worker API routes. The asset pipeline
// sets the platform's security headers on pages; every API answer sets the
// same base here, so the header rules hold on /api responses too.

const HEX = "0123456789abcdef";

export function randomId(prefix, bytes = 8) {
  const raw = new Uint8Array(bytes);
  crypto.getRandomValues(raw);
  let id = prefix;
  for (const b of raw) id += HEX[b >> 4] + HEX[b & 15];
  return id;
}

export async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });
}

export function secureJson(env, data, status = 200, headers = {}) {
  return json(data, status, { ...baseHeaders(env), ...headers });
}

export async function readJson(request, maxChars = 120000) {
  const raw = await request.text();
  if (!raw || raw.length > maxChars) return null;
  try {
    const body = JSON.parse(raw);
    return body && typeof body === "object" ? body : null;
  } catch {
    return null;
  }
}

export function baseHeaders(env) {
  let policy = "strict-origin-when-cross-origin";
  try {
    const host = new URL(String(env.NEXT_PUBLIC_SITE_URL || "")).hostname.toLowerCase();
    if (host === "workers.dev" || host.endsWith(".workers.dev")) policy = "same-origin";
  } catch {
    policy = "same-origin";
  }
  const headers = {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": policy,
    "Permissions-Policy": "camera=(), microphone=(self), geolocation=()",
  };
  if (env.SHIPSITE_ENVIRONMENT !== "production") {
    headers["X-Robots-Tag"] = "noindex, nofollow";
    if (env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) headers["X-Shipsite-Worker-Version"] = env.CF_VERSION_METADATA.id;
  }
  return headers;
}

export function cookieValue(request, name) {
  const raw = request.headers.get("cookie") || "";
  for (const part of raw.split(/;\s*/)) {
    const eq = part.indexOf("=");
    if (eq > 0 && part.slice(0, eq) === name) {
      try {
        return decodeURIComponent(part.slice(eq + 1));
      } catch {
        return part.slice(eq + 1);
      }
    }
  }
  return "";
}

// Stable per-visitor key for rate limits: QA's visit header when present (QA
// browsers share one address, so a preview never limits on the address alone),
// otherwise a hash of the edge IP + user agent. Only the hash reaches the
// database, never the raw address.
export async function visitorKey(request) {
  const qa = request.headers.get("x-shipsite-qa-visit");
  if (qa) return "qa:" + (await sha256Hex(String(qa).slice(0, 200)));
  const ip = request.headers.get("cf-connecting-ip") || "";
  const ua = request.headers.get("user-agent") || "";
  return "v:" + (await sha256Hex(ip + "|" + ua));
}

// Fixed-window counter on usage_counters (rows purged after 7 days). Returns
// true while the call is within `limit` for the window. A counter failure
// never blocks a visitor-facing action, so errors resolve to "allowed".
export async function rateLimit(db, key, limit, windowMs, now = Date.now()) {
  const windowStart = new Date(now - (now % windowMs)).toISOString();
  try {
    await db
      .prepare(
        "INSERT INTO usage_counters (key, count, window_start) VALUES (?, 1, ?) " +
          "ON CONFLICT(key) DO UPDATE SET count = CASE WHEN usage_counters.window_start = excluded.window_start THEN usage_counters.count + 1 ELSE 1 END, window_start = excluded.window_start"
      )
      .bind(key, windowStart, windowStart)
      .run();
    const row = await db.prepare("SELECT count, window_start FROM usage_counters WHERE key = ?").bind(key).first();
    if (!row || row.window_start !== windowStart) return true;
    if (Math.random() < 0.02) await purgeOld(db, now);
    return Number(row.count) <= limit;
  } catch {
    return true;
  }
}

// Best-effort housekeeping: counters older than 7 days, sessions past their
// expiry. Called from settlement paths only.
export async function purgeOld(db, now = Date.now()) {
  try {
    await db.prepare("DELETE FROM usage_counters WHERE window_start < ?").bind(new Date(now - 7 * 86400000).toISOString()).run();
    await db.prepare("DELETE FROM shipsite_sessions WHERE expires_at < ?").bind(new Date(now).toISOString()).run();
  } catch {
    /* housekeeping never breaks a live request */
  }
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch]));
}

// A human-readable page for a visitor who opens a backend address directly
// (checkout with keys missing, an unknown plan) — never raw JSON, never a
// bare error.
export function humanPage(env, { title, heading, message, href = "/", linkLabel = "Back to the site", status = 200 }) {
  const html =
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">' +
    '<meta name="robots" content="noindex"><title>' +
    escapeHtml(title) +
    '</title><style>body{margin:0;background:#faf7f2;color:#26221c;font:16px/1.6 Georgia,"Times New Roman",serif}main{max-width:34rem;margin:14vh auto 0;padding:0 1.25rem}h1{font-size:1.6rem;line-height:1.25;margin:0 0 .75rem}p{margin:0 0 1.5rem}a{color:#26221c}</style></head><body><main><h1>' +
    escapeHtml(heading) +
    "</h1><p>" +
    escapeHtml(message) +
    '</p><p><a href="' +
    escapeHtml(href) +
    '">' +
    escapeHtml(linkLabel) +
    "</a></p></main></body></html>";
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; base-uri 'none'; form-action 'none'",
      ...baseHeaders(env),
    },
  });
}
