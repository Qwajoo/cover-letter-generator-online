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
// credit = one cloud generation. Approved tiers: 25 credits $4.99 and 100 credits $9.99.
export const PACKS = [
  { id: "pack-25", name: "25 Credits", price: 4.99, credits: 25, maxInputCharacters: 40000, productVar: "WAFFO_PRODUCT_PACK_25" },
  { id: "pack-100", name: "100 Credits", price: 9.99, credits: 100, maxInputCharacters: 40000, productVar: "WAFFO_PRODUCT_PACK_100" },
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


function parseMeta(raw) {
  if (!raw) return {};
  if (typeof raw === 'string') { try { return JSON.parse(raw) || {}; } catch { return {}; } }
  return typeof raw === 'object' ? raw : {};
}
function priceAmounts(row) {
  const prices = row && row.prices;
  if (Array.isArray(prices)) {
    return prices.map((p) => ({ currency: String(p?.currency || ''), amount: String(p?.priceInfo?.amount ?? p?.amount ?? '') }));
  }
  if (prices && typeof prices === 'object') {
    return Object.entries(prices).map(([currency, info]) => ({ currency, amount: String(info?.amount ?? '') }));
  }
  return [];
}
const packCache = new Map();
function packRowMatches(row, pack, env) {
  if (!row || !row.id || String(row.status || "active").toLowerCase() !== "active") return false;
  const usd = priceAmounts(row).find((p) => p.currency.toUpperCase() === "USD");
  if (!usd || Number(usd.amount).toFixed(2) !== pack.price.toFixed(2)) return false;
  const meta = parseMeta(row.metadata);
  const projectId = env.SHIPSITE_PROJECT_ID ? String(env.SHIPSITE_PROJECT_ID) : "";
  if (projectId && String(meta.shipsite_project_id || "") !== projectId) return false;
  const tier = meta.shipsite_tier_id || meta.tier || meta.pack_id;
  if (tier) return String(tier) === pack.id;
  return String(row.name || "").trim().toLowerCase() === pack.name.toLowerCase();
}
function findPackMatch(rows, pack, env) {
  const candidates = rows.filter((row) => packRowMatches(row, pack, env));
  return candidates.length === 1 ? String(candidates[0].id) : null;
}
async function listStoreProducts(client, storeId) {
  const { data, errors } = await client.graphql.query({
    query: 'query($storeId: String!){ onetimeProducts(storeId: $storeId, limit: 100){ id name status metadata prices { currency priceInfo { amount } } } }',
    variables: { storeId },
  });
  if (errors || !data || !Array.isArray(data.onetimeProducts)) throw new Error("store_read_failed");
  return data.onetimeProducts;
}
// Pure verified lookup against this project's own store: never creates products,
// never trusts an env override that fails project/tier/price verification, and
// lets store-read errors throw so callers distinguish them from missing products.
export async function resolvePackProducts(env, client) {
  const storeId = String(env.WAFFO_STORE_ID || "");
  if (!client || !storeId || !env.SHIPSITE_PROJECT_ID) return {};
  const cacheKey = [storeId, paymentMode(env), env.SHIPSITE_PROJECT_ID, ...PACKS.map((p) => String(env[p.productVar] || ""))].join("|");
  const cached = packCache.get(cacheKey);
  if (cached && Date.now() - cached.at < 60000) return { ...cached.ids };
  const rows = await listStoreProducts(client, storeId);
  const out = {};
  for (const pack of PACKS) {
    const pinnedId = env[pack.productVar] ? String(env[pack.productVar]) : "";
    const pinned = pinnedId ? rows.find((row) => row && String(row.id) === pinnedId) : null;
    if (pinned && packRowMatches(pinned, pack, env)) {
      out[pack.id] = String(pinned.id);
      continue;
    }
    const matched = findPackMatch(rows, pack, env);
    if (matched) out[pack.id] = matched;
  }
  packCache.set(cacheKey, { at: Date.now(), ids: { ...out } });
  return out;
}
async function fetchProviderOrder(client, storeId, order) {
  const meta = parseMeta(order.metadata);
  const sessionId = meta.session ? String(meta.session) : '';
  let rows = [];
  try {
    const { data } = await client.graphql.query({
      query: 'query($storeId: String!){ onetimeOrders(storeId: $storeId, limit: 50){ id storeId status currency total { amount currency } subtotal { amount currency } discountAmount { amount currency } orderMerchantExternalId metadata onetimeProduct { id } } }',
      variables: { storeId },
    });
    rows = Array.isArray(data?.onetimeOrders) ? data.onetimeOrders : [];
  } catch {}
  return rows.find((row) => {
    if (!row) return false;
    if (row.orderMerchantExternalId && String(row.orderMerchantExternalId) === String(order.provider_ref)) return true;
    const m = parseMeta(row.metadata);
    if (m.order_ref && String(m.order_ref) === String(order.provider_ref)) return true;
    if (sessionId && row.sessionId && String(row.sessionId) === sessionId) return true;
    return false;
  }) || null;
}
async function verifyAndGrant(env, client, order) {
  if (!order || String(order.status) === 'refunded') return { ok: false, state: 'pending' };
  const storeId = String(env.WAFFO_STORE_ID || '');
  if (!storeId || String(order.store_id || storeId) !== storeId) return { ok: false, state: 'mismatch' };
  const pack = PACKS.find((p) => p.id === String(order.pack_id));
  if (!pack || Number(order.amount_usd).toFixed(2) !== pack.price.toFixed(2)) return { ok: false, state: 'mismatch' };
  if (String(order.mode || paymentMode(env)) !== paymentMode(env)) return { ok: false, state: 'mismatch' };
  const po = await fetchProviderOrder(client, storeId, order).catch(() => null);
  if (!po) return { ok: false, state: 'pending' };
  const status = String(po.status || '').toLowerCase();
  if (status === 'refunded') return { ok: false, state: 'mismatch' };
  if (!['paid', 'complete', 'completed', 'settled', 'succeeded'].includes(status)) return { ok: false, state: 'pending' };
  if (po.storeId && String(po.storeId) !== storeId) return { ok: false, state: 'mismatch' };
  if (po.currency && String(po.currency).toUpperCase() !== 'USD') return { ok: false, state: 'mismatch' };
  if (po.total && Number(po.total.amount).toFixed(2) !== pack.price.toFixed(2)) return { ok: false, state: 'mismatch' };
  if (po.discountAmount && Number(po.discountAmount.amount) !== 0) return { ok: false, state: 'mismatch' };
  const meta = parseMeta(po.metadata);
  if (meta.shipsite_project_id && String(meta.shipsite_project_id) !== String(env.SHIPSITE_PROJECT_ID)) return { ok: false, state: 'mismatch' };
  if (po.onetimeProduct?.id && String(po.onetimeProduct.id) !== String(meta.product_id || orderProductId(order))) return { ok: false, state: 'mismatch' };
  if (po.id) {
    await env.DB.prepare("UPDATE orders SET provider_order_id = ? WHERE id = ? AND (provider_order_id IS NULL OR provider_order_id = '')").bind(String(po.id), String(order.id)).run().catch(() => {});
  }
  const credits = pack.credits;
  const granted = await moveCredits(env, order.user_id, credits, 'purchase', String(po.id || order.provider_ref), new Date().toISOString());
  if (granted || order.status === 'paid') {
    await env.DB.prepare("UPDATE orders SET status = 'paid', credits_granted = ?, updated_at = ? WHERE id = ? AND status IN ('pending','paid')")
      .bind(credits, new Date().toISOString(), String(order.id)).run().catch(() => {});
  }
  return { ok: Boolean(granted) || order.status === 'paid', state: granted || order.status === 'paid' ? 'success' : 'pending' };
}
function orderProductId(order) {
  return String(parseMeta(order.metadata).product_id || '');
}

// Probe-safe: answers the catalogue with or without keys, signed in or not.
export async function handlePayPlan(request, env) {
  const account = await accountFor(request, env).catch(() => null);
  const body = {
    free: { drafts_per_day: 3, runs_on: "visitor browser", exports: "text copy only", max_input_characters: 30000 },
    plans: {
      free: { limits: { free_drafts_per_day: 3, max_input_characters: 30000 } },
      ...Object.fromEntries(PACKS.map((pack) => [pack.id, {
        price_usd: pack.price,
        credits_added: pack.credits,
        limits: { max_kit_variants: 3, credits_added: pack.credits, usage_per_month: pack.credits, max_input_characters: pack.maxInputCharacters },
      }])),
    },
    packs: PACKS.map((pack) => ({
      id: pack.id,
      name: pack.name,
      price_usd: pack.price,
      credits: pack.credits,
      per_letter_usd: Math.round((pack.price / pack.credits) * 100) / 100,
      max_input_characters: pack.maxInputCharacters,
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
  let storeRead = "ok";
  const resolved = client ? await resolvePackProducts(env, client).catch(() => { storeRead = "error"; return {}; }) : {};
  const allReady = PACKS.every((pack) => Boolean(resolved[pack.id]));
  return secureJson(env, {
    authorized,
    provider: "waffo",
    keysBound: Boolean(client),
    mode: client ? mode : "setup",
    ready: Boolean(client && env.SHIPSITE_PROJECT_ID && env.WAFFO_STORE_ID && storeRead === "ok" && allReady),
    storeRead,
    project: String(env.SHIPSITE_PROJECT_ID || "") || null,
    products: Object.fromEntries(PACKS.map((pack) => [pack.id, resolved[pack.id] || null])),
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
  if (!pack || ["period", "interval"].some(key => url.searchParams.getAll(key).some(value => value !== "once"))) {
    return humanPage(env, {
      title: "Plan not found — Cover Letter Generator Online",
      heading: "That plan is not in the catalogue",
      message: "Choose a credit pack on the pricing page and start checkout from there.",
      href: "/pricing/",
      linkLabel: "See pricing",
    });
  }
  const client = waffoClient(env);
  const allowed = await tester(request, env);
  const resolved = client && allowed ? await resolvePackProducts(env, client).catch(() => ({})) : {};
  const productId = resolved[pack.id] || null;
  if (!allowed || !client || !productId || !env.WAFFO_STORE_ID || !env.SHIPSITE_PROJECT_ID) {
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
  const orderId = randomId("ord_", 8);
  const merchantRef = randomId("wfo_", 20);
  const createdAt = new Date().toISOString();
  try {
    await env.DB
      .prepare(
        "INSERT INTO orders (id, user_id, pack_id, amount_usd, provider_ref, status, credits_granted, created_at, currency, store_id, mode, metadata, updated_at) VALUES (?, ?, ?, ?, ?, 'pending', 0, ?, ?, ?, ?, ?, ?)"
      )
      .bind(
        orderId,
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
        order_id: orderId,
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
  let order = null;
  try { order = await env.DB.prepare("SELECT * FROM orders WHERE provider_ref = ? LIMIT 1").bind(ref).first(); } catch {}
  if (!order) return returnRedirect(env, "unknown");
  const account = await accountFor(request, env).catch(() => null);
  if (account?.user?.id && String(account.user.id) !== String(order.user_id)) return returnRedirect(env, "mismatch");
  if (account && account.guestId && String(order.user_id) !== String(account.user?.id || '')) {
    // Guest orders bind to the issuing session's user id, checked below.
  }
  const client = waffoClient(env);
  if (!client) return returnRedirect(env, "pending");
  const res = await verifyAndGrant(env, client, order);
  return returnRedirect(env, res.state);
}

// The provider's signed callback. Signature first (400 and no write on a bad
// one), then the same atomic grant keyed by (purchase, provider order id).
export async function handlePayWebhook(request, env) {
  if (request.method !== "POST") return secureJson(env, { error: "method_not_allowed" }, 405);
  const raw = await request.text();
  const signature = request.headers.get("x-waffo-signature");
  let event;
  try {
    event = await verifyWebhook(raw, signature, { environment: paymentMode(env) === "test" ? "test" : "prod" });
  } catch {
    return secureJson(env, { error: "invalid_signature" }, 400);
  }
  const type = String(event?.type || event?.eventType || "unknown");
  const data = event?.data && typeof event.data === "object" ? event.data : {};
  const client = waffoClient(env);
  const mode = paymentMode(env);
  if (mode !== "live" && event?.mode && String(event.mode) !== mode) return secureJson(env, { ok: true, type, handled: false });
  let handled = false;
  if (client && (type === "order.completed" || type === "order.paid" || data.orderId || data.order_id)) {
    const orderId = String(data.orderId || data.order_id || "");
    const dataMeta = parseMeta(data.orderMetadata || data.metadata);
    const ref = String(data.orderMerchantExternalId || dataMeta.order_ref || dataMeta.merchant_ref || "");
    let order = null;
    try {
      if (ref) order = await env.DB.prepare("SELECT * FROM orders WHERE provider_ref = ? LIMIT 1").bind(ref).first();
      if (!order && orderId) order = await env.DB.prepare("SELECT * FROM orders WHERE provider_order_id = ? LIMIT 1").bind(orderId).first();
    } catch {}
    if (order) {
      const res = await verifyAndGrant(env, client, order);
      handled = Boolean(res.ok);
    }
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
