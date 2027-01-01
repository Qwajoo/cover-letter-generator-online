import { tester, previewOrigin } from "./preview.mjs";
// Payments (Waffo Pancake): /api/pay/plan, /api/pay/status, /api/pay/checkout,
// /api/pay/return, /api/pay/webhook, /api/pay/portal. Keys and product ids are
// picked by the environment the Worker runs in ([env.preview] vs
// [env.production] vars), never by probing which keys happen to exist. The
// preview charges the owner's test store in test mode; production charges
// live keys only.
import { WaffoPancake, verifyWebhook } from "@waffo/pancake-ts";
import { accountFor, moveCredits } from "./account.mjs";
import { baseHeaders, humanPage, randomId, secureJson } from "./util.mjs";

// The selling contract (pricing.md, contract_version monetization/1.3):
// one-time credit packs, prices in decimal dollars, credits never expire, one
// credit = one cloud generation. Exactly three packs: 25 / 50 / 100 credits.
export const PACKS = [
  { id: "pack-25", name: "25 Credits", price: 4.99, credits: 25, productVar: "WAFFO_PRODUCT_PACK_25" },
  { id: "pack-50", name: "50 Credits", price: 6.99, credits: 50, productVar: "WAFFO_PRODUCT_PACK_50" },
  { id: "pack-100", name: "100 Credits", price: 10.99, credits: 100, productVar: "WAFFO_PRODUCT_PACK_100" },
];

function paymentMode(env) {
  return String(env.PAYMENT_KEY_MODE || "live") === "test" ? "test" : "live";
}

function waffoClient(env) {
  const test = paymentMode(env) === "test";
  const merchantId = test ? env.PAYMENT_TEST_MERCHANT_ID : env.PAYMENT_MERCHANT_ID;
  const rawPem = test ? env.PAYMENT_TEST_PRIVATE_KEY : env.PAYMENT_PRIVATE_KEY;
  if (!merchantId || !rawPem) return null;
  try {
    return new WaffoPancake({
      merchantId: String(merchantId),
      privateKey: String(rawPem).replace(/\\n/g, "\n").trim(),
      environment: test ? "test" : "prod",
    });
  } catch {
    return null;
  }
}

// Probe-safe: answers the catalogue with or without keys, signed in or not.
export async function handlePayPlan(request, env) {
  const account = await accountFor(request, env).catch(() => null);
  const body = {
    free: { drafts_per_day: 3, runs_on: "visitor browser", exports: "text copy only" },
    packs: PACKS.map((pack) => ({
      id: pack.id,
      name: pack.name,
      price_usd: pack.price,
      credits: pack.credits,
      per_letter_usd: Math.round((pack.price / pack.credits) * 100) / 100,
      product_id: env[pack.productVar] || null,
    })),
    credits: { expire: false, one_credit: "one cloud generation: the full kit, a cliche rewrite or an export batch" },
  };
  if (account && account.user) body.credits_remaining = await balanceForUser(env, account.user.id);
  return secureJson(env, body);
}

async function balanceForUser(env, userId) {
  try {
    const row = await env.DB.prepare("SELECT credits FROM credit_balance WHERE user_id = ?").bind(userId).first();
    return row ? Number(row.credits) || 0 : 0;
  } catch {
    return 0;
  }
}

export async function handlePayStatus(request, env) {
  const mode = paymentMode(env);
  const client = waffoClient(env);
  const authorized = await tester(request, env);
  return secureJson(env, {
    authorized,
    provider: "waffo",
    keysBound: Boolean(client),
    mode: client ? mode : "setup",
    ready: authorized && Boolean(client && env.SHIPSITE_PROJECT_ID && env.WAFFO_STORE_ID) && PACKS.every((pack) => env[pack.productVar]),
    project: String(env.SHIPSITE_PROJECT_ID || "") || null,
    products: Object.fromEntries(PACKS.map((pack) => [pack.id, env[pack.productVar] || null])),
  });
}

// Browser navigation into checkout. The kit's inline flow (X-Shipsite-Checkout)
// is converted by checkoutHandoff around the site handler; this path answers
// plain navigations, always with a redirect or a human page — never raw JSON.
export async function handlePayCheckout(request, env) {
  if (request.method !== "GET") return secureJson(env, { error: "method_not_allowed" }, 405);
  const url = new URL(request.url);
  const tierId = url.searchParams.get("plan") || url.searchParams.get("tier") || "";
  const pack = PACKS.find((candidate) => candidate.id === tierId);
  if (!pack) {
    return humanPage(env, {
      title: "Plan not found — Cover Letter Generator Online",
      heading: "That plan is not in the catalogue",
      message: "Choose a credit pack on the pricing page and start checkout from there.",
      href: "/pricing/",
      linkLabel: "See pricing",
    });
  }
  const client = waffoClient(env);
  const productId = env[pack.productVar];
  if (!await tester(request, env) || !client || !productId || !env.WAFFO_STORE_ID || !env.SHIPSITE_PROJECT_ID || !PACKS.every(p => env[p.productVar])) {
    return humanPage(env, {
      title: "Checkout not connected — Cover Letter Generator Online",
      heading: "Checkout is not connected yet",
      message:
        "This site's payment account is still being set up, so credit packs cannot be bought at the moment. The cover letter generator on the home page needs no account and stays free.",
      href: "/pricing/",
      linkLabel: "Back to pricing",
    });
  }
  const account = await accountFor(request, env);
  if (!account) {
    return humanPage(env, {
      title: "Checkout unavailable — Cover Letter Generator Online",
      heading: "Checkout is temporarily unavailable",
      message: "Something failed while preparing your order. Please try again in a minute.",
      href: "/pricing/",
      linkLabel: "Back to pricing",
    });
  }
  const merchantRef = randomId("wfo_", 20);
  const createdAt = new Date().toISOString();
  try {
    await env.DB
      .prepare(
        "INSERT INTO orders (id, user_id, pack_id, amount_usd, provider_ref, status, credits_granted, created_at, currency, store_id, mode, metadata, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        randomId("ord_", 8),
        account.user.id,
        pack.id,
        pack.price,
        merchantRef,
        createdAt,
        "USD",
        String(env.WAFFO_STORE_ID || "") || null,
        paymentMode(env),
        JSON.stringify({ period: "once", tier: pack.id, product_id: productId, project: String(env.SHIPSITE_PROJECT_ID || ""), credits: pack.credits }),
        createdAt
      )
      .run();
  } catch (error) {
    console.error("order_persist_failed", String((error && error.message) || error).slice(0, 160));
    return humanPage(env, {
      title: "Checkout unavailable — Cover Letter Generator Online",
      heading: "Checkout is temporarily unavailable",
      message: "Something failed while preparing your order. Please try again in a minute.",
      href: "/pricing/",
      linkLabel: "Back to pricing",
    });
  }
  let session;
  try {
    session = await client.checkout.anonymous.create({
      productId,
      currency: "USD",
      successUrl: previewOrigin(request) + "/api/pay/return?ref=" + merchantRef,
      metadata: {
        shipsite_project_id: String(env.SHIPSITE_PROJECT_ID || ""),
        shipsite_tier_id: pack.id,
        order_ref: merchantRef,
      },
      orderMerchantExternalId: merchantRef,
    });
  } catch (error) {
    console.error("waffo_checkout_failed", String((error && error.message) || error).slice(0, 200));
    return humanPage(env, {
      title: "Checkout could not start — Cover Letter Generator Online",
      heading: "Checkout could not start",
      message: "The payment provider refused the request just now. Please try again in a minute.",
      href: "/pricing/",
      linkLabel: "Back to pricing",
    });
  }
  if (!session?.sessionId || !session.checkoutUrl) {
    console.error("waffo_checkout_no_url");
    return humanPage(env, {
      title: "Checkout could not start — Cover Letter Generator Online",
      heading: "Checkout could not start",
      message: "The payment provider did not return a checkout page. Please try again in a minute.",
      href: "/pricing/",
      linkLabel: "Back to pricing",
    });
  }
  const bound = await env.DB.prepare("UPDATE orders SET metadata = json_set(metadata, '$.session', ?) WHERE provider_ref = ? AND status = 'pending' AND json_extract(metadata, '$.session') IS NULL")
    .bind(session.sessionId, merchantRef).run();
  if (bound.meta?.changes !== 1) return returnRedirect(env, "unknown");
  const headers = { Location: session.checkoutUrl, "Cache-Control": "no-store", ...baseHeaders(env) };
  if (account.setCookie) headers["Set-Cookie"] = account.setCookie;
  return new Response(null, { status: 302, headers });
}

function packCredits(packId) {
  const pack = PACKS.find((candidate) => candidate.id === packId);
  return pack ? pack.credits : 0;
}

function returnRedirect(env, query) {
  return new Response(null, {
    status: 303,
    headers: { Location: "/pricing/?checkout=" + query + "#packs", "Cache-Control": "no-store", ...baseHeaders(env) },
  });
}
// The order row persisted before the redirect is the only thing that binds
// this visit to a purchase; the provider is queried server-side with this
// environment's credentials, and grants stay keyed by (purchase, provider
// order id) — one grant per order, webhook or return alike. Mismatched,
// pending or unverifiable orders stay ungranted.
export async function handlePayReturn(request, env) {
  const url = new URL(request.url);
  const ref = (url.searchParams.get("ref") || "").slice(0, 128);
  if (!ref) return returnRedirect(env, "unknown");
  let order;
  try {
    order = await env.DB.prepare("SELECT * FROM orders WHERE provider_ref = ? LIMIT 1").bind(ref).first();
  } catch {
    order = null;
  }
  if (!order) return returnRedirect(env, "unknown");
  const client = waffoClient(env);
  let providerOrder = null;
  if (client) {
    try {
      const { data } = await client.graphql.query({
        query:
          "query($storeId: String!){ onetimeOrders(storeId: $storeId, limit: 25){ id status metadata } }",
        variables: { storeId: String(env.WAFFO_STORE_ID || "") },
      });
      const rows = (data && (data.onetimeOrders || data.orders)) || [];
      providerOrder = rows.find((row) => row && (row?.metadata?.order_ref === ref || row?.metadata?.orderMerchantExternalId === ref));
    } catch (error) {
      console.error("waffo_return_lookup_failed", String((error && error.message) || error).slice(0, 160));
    }
  }
  if (!providerOrder) return returnRedirect(env, "pending");
  const status = String(providerOrder.status || "").toLowerCase();
  if (!["paid", "complete", "completed", "settled", "succeeded"].includes(status)) {
    return returnRedirect(env, "pending");
  }
  const meta = providerOrder.metadata && typeof providerOrder.metadata === "object" ? providerOrder.metadata : {};
  if (meta.shipsite_project_id && meta.shipsite_project_id !== String(env.SHIPSITE_PROJECT_ID || "")) {
    console.error("waffo_return_project_mismatch", ref);
    return returnRedirect(env, "mismatch");
  }
  if (meta.order_ref && meta.order_ref !== ref) {
    console.error("waffo_return_ref_mismatch", ref);
    return returnRedirect(env, "mismatch");
  }
  const credits = packCredits(String(order.pack_id));
  if (!credits) return returnRedirect(env, "mismatch");
  const granted = await moveCredits(env, order.user_id, credits, "purchase", String(providerOrder.id), new Date().toISOString());
  if (granted) {
    await env.DB
      .prepare("UPDATE orders SET status = 'paid', credits_granted = ?, updated_at = ? WHERE id = ? AND status = 'pending'")
      .bind(credits, new Date().toISOString(), String(order.id))
      .run()
      .catch(() => {});
  }
  return returnRedirect(env, granted || order.status === "paid" ? "success" : "pending");
}


// The provider's signed callback. Signature first (400 and no write on a bad
// one), then the same atomic grant keyed by (purchase, provider order id).
export async function handlePayWebhook(request, env) {
  if (request.method !== "POST") return secureJson(env, { error: "method_not_allowed" }, 405);
  const raw = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  let event;
  try {
    event = verifyWebhook(raw, signature, { environment: paymentMode(env) === "test" ? "test" : "prod" });
  } catch {
    return secureJson(env, { error: "invalid_signature" }, 400);
  }
  const type = String(event?.type || event?.eventType || "unknown");
  const data = event?.data && typeof event.data === "object" ? event.data : {};
  const candidates = [data.order, data.onetimeOrder, data.checkoutSession?.order].filter((row) => row && typeof row === "object");
  let handled = false;
  for (const providerOrder of candidates) {
    const status = String(providerOrder.status || "").toLowerCase();
    if (!["paid", "complete", "completed", "settled", "succeeded"].includes(status)) continue;
    const meta = providerOrder.metadata && typeof providerOrder.metadata === "object" ? providerOrder.metadata : {};
    const ref = String(meta.order_ref || "");
    let order = null;
    if (ref) {
      try {
        order = await env.DB.prepare("SELECT * FROM orders WHERE provider_ref = ? LIMIT 1").bind(ref.slice(0, 128)).first();
      } catch {
        order = null;
      }
    }
    if (!order) continue;
    if (meta.shipsite_project_id && meta.shipsite_project_id !== String(env.SHIPSITE_PROJECT_ID || "")) continue;
    const credits = packCredits(String(order.pack_id));
    if (!credits) continue;
    const granted = await moveCredits(env, order.user_id, credits, "purchase", String(providerOrder.id || ref), new Date().toISOString());
    if (granted) {
      await env.DB
        .prepare("UPDATE orders SET status = 'paid', credits_granted = ?, updated_at = ? WHERE id = ? AND status = 'pending'")
        .bind(credits, new Date().toISOString(), String(order.id))
        .run()
        .catch(() => {});
    }
    handled = true;
  }
  return secureJson(env, { ok: true, type, handled });
}

// One-time credit packs have no subscription portal; order and refund
// requests go through the contact page.
export function handlePayPortal(request, env) {
  return new Response(null, {
    status: 303,
    headers: { Location: "/pricing/", "Cache-Control": "no-store", ...baseHeaders(env) },
  });
}
