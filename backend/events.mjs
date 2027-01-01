// POST /api/_site/events — the kit's analytics endpoint. Aggregates carry no
// sid (empty when the visitor has not consented); consents carry the sid and
// are stored with it, never joined to anything else. Rate-limited per visitor.
import { readJson, secureJson, rateLimit, visitorKey } from "./util.mjs";

export async function handleEvents(request, env) {
  if (request.method !== "POST") return secureJson(env, { error: "method_not_allowed" }, 405);
  const body = await readJson(request, 4000);
  if (!body) return secureJson(env, { ok: true });
  const name = String(body.name ?? "").slice(0, 80);
  if (!name) return secureJson(env, { ok: true });
  const path = String(body.path ?? "/").slice(0, 300);
  const sid = typeof body.sid === "string" ? body.sid.slice(0, 64) : "";
  let props = body.props && typeof body.props === "object" ? body.props : {};
  try {
    if (JSON.stringify(props).length > 2000) props = { dropped: true };
  } catch {
    props = {};
  }
  const visit = await visitorKey(request);
  if (!(await rateLimit(env.DB, "events:" + visit, 240, 86400000))) return secureJson(env, { ok: true });
  try {
    const bytes = new TextEncoder().encode(name + path + Date.now() + Math.random());
    const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
    const id = "evt_" + [...digest.slice(0, 8)].map((n) => n.toString(16).padStart(2, "0")).join("");
    await env.DB
      .prepare("INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id, name, path, JSON.stringify(props), new Date().toISOString(), sid)
      .run();
  } catch {
    /* a lost event never breaks the page */
  }
  return secureJson(env, { ok: true });
}
