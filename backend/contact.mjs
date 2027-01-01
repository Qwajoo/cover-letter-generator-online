// POST /api/_site/contact (the legacy /api/contact path answers the same
// handler): keeps the visitor's message in D1 for the owner's Studio inbox.
// Row shape is fixed by owner-accounts.md — id "msg_" + hex, the page path,
// the payload JSON, an ISO created_at.
import { randomId, readJson, secureJson, rateLimit, visitorKey } from "./util.mjs";

export async function handleContact(request, env) {
  if (request.method !== "POST") return secureJson(env, { error: "method_not_allowed" }, 405);
  const body = await readJson(request, 20000);
  if (!body) return secureJson(env, { error: "bad_request", detail: "The message could not be read." }, 400);
  const email = String(body.email ?? "").trim();
  const message = String(body.message ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) {
    return secureJson(env, { error: "invalid_email", detail: "A valid email address is required." }, 400);
  }
  if (!message || message.length > 8000) {
    return secureJson(env, { error: "invalid_message", detail: "A message of up to 8000 characters is required." }, 400);
  }
  const visit = await visitorKey(request);
  if (!(await rateLimit(env.DB, "contact:" + visit, 5, 86400000))) {
    return secureJson(env, { error: "rate_limited", detail: "Too many messages from this visitor today." }, 429);
  }
  let path = String(body.path ?? "").slice(0, 300);
  if (!path || !path.startsWith("/")) {
    try {
      const referer = new URL(request.headers.get("referer") || "", request.url);
      path = referer.origin === new URL(request.url).origin ? referer.pathname : "/";
    } catch {
      path = "/";
    }
  }
  const payload = { email, message };
  if (body.name) payload.name = String(body.name).slice(0, 200);
  const id = randomId("msg_", 8);
  await env.DB
    .prepare("INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)")
    .bind(id, path, JSON.stringify(payload), new Date().toISOString())
    .run();
  return secureJson(env, { ok: true });
}
