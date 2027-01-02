// The site's own API router. Kit modules (relay, auth) answer before this;
// anything under /api that no route claims is a 404 — JSON for fetch callers,
// the site's own 404 page for a visitor's browser.
import { fallbackAuth } from './auth.mjs';
import { stripeWebhook } from './stripe.mjs';
import { handleContact } from "./contact.mjs";
import { handleEvents } from "./events.mjs";
import { handleGenerate } from "./generate.mjs";
import { handlePayCheckout, handlePayPlan, handlePayPortal, handlePayReturn, handlePayStatus, handlePayWebhook } from "./pay.mjs";
import { secureJson } from "./util.mjs";

export async function handleApi(request, env, ctx) {
  let path = "/";
  try {
    path = new URL(request.url).pathname.replace(/\/+$/, "") || "/";
  } catch {
    path = "/";
  }
  const route = request.method + " " + path;
  try {
    if (path.startsWith('/api/auth/')) return await fallbackAuth(request,env,route);
    if (route === 'POST /api/pay/webhook' && request.headers.has('stripe-signature')) return await stripeWebhook(request,env);
    if (route === "POST /api/_site/contact" || route === "POST /api/contact") return await handleContact(request, env);
    if (route === "POST /api/_site/events") return await handleEvents(request, env);
    if (route === "POST /api/generate/cloud") return await handleGenerate(request, env, ctx);
    if (route === "GET /api/pay/plan") return await handlePayPlan(request, env);
    if (route === "GET /api/pay/status") return handlePayStatus(request, env);
    if (route === "GET /api/pay/checkout") return await handlePayCheckout(request, env);
    if (route === "GET /api/pay/return") return await handlePayReturn(request, env);
    if (route === "POST /api/pay/webhook") return await handlePayWebhook(request, env);
    if (route === "GET /api/pay/portal") return handlePayPortal(request, env);
    const wantsPage = request.method === "GET" && (request.headers.get("accept") || "").includes("text/html");
    if (wantsPage) {
      return new Response(null, { status: 302, headers: { Location: "/404.html", "Cache-Control": "no-store" } });
    }
    return secureJson(env, { error: "not_found" }, 404);
  } catch (error) {
    console.error("api_error", route, String((error && error.message) || error).slice(0, 200));
    return secureJson(env, { error: "internal_error" }, 500);
  }
}
