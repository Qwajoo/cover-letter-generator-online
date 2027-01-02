// Sessions, users and credits. The kit's session cookie (shipsite_session)
// carries a raw token whose SHA-256 is the row key in shipsite_sessions; the
// site's own tables (users, credit_balance, credit_ledger) key on the same
// user_sub. Purchases without sign-in bind to a persistent guest account
// (gst_ cookie), so a credit never lands on an unbound "last pending row".
import { cookieValue, randomId, sha256Hex } from "./util.mjs";

const SESSION_COOKIE = "shipsite_session";
const GUEST_COOKIE = "clgo_guest";

export async function sessionOf(request, env) {
  const token = cookieValue(request, SESSION_COOKIE);
  if (!token || token.length < 16) return null;
  try {
    const tokenHash = await sha256Hex(token);
    const row = await env.DB.prepare("SELECT id, user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ? LIMIT 1")
      .bind(tokenHash)
      .first();
    if (!row) return null;
    if (!row.user_sub || !(Date.parse(String(row.expires_at)) > Date.now())) return null;
    return { userSub: String(row.user_sub || ""), email: String(row.user_email || ""), sessionId: String(row.id || "") };
  } catch {
    return null;
  }
}

// The account rows for a user_sub, created on first use.
export async function ensureUser(env, userSub, email = "") {
  const sub = String(userSub || "").slice(0, 200);
  if (!sub) return null;
  try {
    const existing = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ? LIMIT 1").bind(sub).first();
    if (existing && existing.id) return { id: String(existing.id), userSub: sub, email: String(email || "") };
    const id = randomId("usr_", 8);
    await env.DB
      .prepare("INSERT INTO users (id, google_sub, email, created_at) VALUES (?, ?, ?, ?) ON CONFLICT(google_sub) DO NOTHING")
      .bind(id, sub, String(email || "").slice(0, 320), new Date().toISOString())
      .run();
    const row = await env.DB.prepare("SELECT id FROM users WHERE google_sub = ? LIMIT 1").bind(sub).first();
    return row && row.id ? { id: String(row.id), userSub: sub, email: String(email || "") } : null;
  } catch {
    return null;
  }
}

// The signed-in account, else a persistent guest account bound by cookie.
// Returns { user, setCookie? } — set the cookie on the outgoing response.
export async function accountFor(request, env) {
  const session = await sessionOf(request, env);
  if (session) {
    const user = await ensureUser(env, session.userSub, session.email);
    if (user) return { user };
  }
  const guest = cookieValue(request, GUEST_COOKIE);
  if (/^gst_[0-9a-f]{32}$/.test(guest)) {
    const user = await ensureUser(env, "guest:" + guest.slice(4), "");
    if (user) return { user };
  }
  const hex = randomId("", 16);
  const user = await ensureUser(env, "guest:" + hex, "");
  if (!user) return null;
  const secure = new URL(request.url).protocol === "https:";
  return {
    user,
    setCookie: `${GUEST_COOKIE}=gst_${hex}; Path=/; HttpOnly; SameSite=Lax; Max-Age=31536000${secure ? "; Secure" : ""}`,
  };
}

export async function balanceFor(env, userId) {
  try {
    const row = await env.DB.prepare("SELECT credits FROM credit_balance WHERE user_id = ?").bind(userId).first();
    return row ? Number(row.credits) || 0 : 0;
  } catch {
    return 0;
  }
}

// One idempotent grant keyed by (reason, ref_id): the unique index on
// credit_ledger is the concurrency gate, and the balance only moves when the
// ledger row is new. Refunds (delta < 0) never push a balance below zero.
export async function moveCredits(env, userId, delta, reason, refId, createdAt) {
  const id = randomId("led_", 8);
  try {
    const result = await env.DB
      .prepare("INSERT INTO credit_ledger (id, user_id, delta, reason, ref_id, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(reason, ref_id) DO NOTHING")
      .bind(id, userId, delta, reason, String(refId || "").slice(0, 200), createdAt)
      .run();
    if (!result.meta || !result.meta.changes) return false;
    if (delta > 0) {
      await env.DB
        .prepare(
          "INSERT INTO credit_balance (user_id, credits, updated_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET credits = credits + excluded.credits, updated_at = excluded.updated_at"
        )
        .bind(userId, delta, createdAt)
        .run();
    } else {
      await env.DB
        .prepare("UPDATE credit_balance SET credits = MAX(0, credits + ?), updated_at = ? WHERE user_id = ?")
        .bind(delta, createdAt, userId)
        .run();
    }
    return true;
  } catch {
    return false;
  }
}

// Spend exactly one credit: the guarded UPDATE is the gate (a balance that
// already hit zero changes nothing), and the ledger row records the burn.
// A technical failure upstream must not reach this function.
export async function spendCredit(env, userId, reason, refId, createdAt) {
  try {
    const id = randomId('led_', 16);
    const results = await env.DB.batch([
      env.DB.prepare(`INSERT INTO credit_ledger (id,user_id,delta,reason,ref_id,created_at)
        SELECT ?,user_id,-1,?,?,? FROM credit_balance WHERE user_id=? AND credits>=1`)
        .bind(id,reason,String(refId || '').slice(0,200),createdAt,userId),
      env.DB.prepare(`UPDATE credit_balance SET credits=credits-1,updated_at=?
        WHERE user_id=? AND EXISTS(SELECT 1 FROM credit_ledger WHERE id=?)`)
        .bind(createdAt,userId,id)
    ]);
    return results.every(r => r.success && r.meta?.changes === 1);
  } catch {
    return false;
  }
}
