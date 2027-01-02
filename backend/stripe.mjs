import { PACKS } from './pay.mjs';
import { randomId, secureJson } from './util.mjs';

export async function stripeWebhook(request, env) {
  const secret = env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return secureJson(env, {error:'webhook_not_configured'},503);
  const fields = request.headers.get('stripe-signature').split(',').map(s=>s.trim());
  const time = fields.find(s=>s.startsWith('t='))?.slice(2);
  const raw = await request.text();
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  let valid = false;
  if (/^\d+$/.test(time) && Math.abs(Date.now()/1000-Number(time)) <= 300) {
    for (const sig of fields.filter(s=>/^v1=[0-9a-f]{64}$/i.test(s))) {
      const bytes = Uint8Array.from(sig.slice(3).match(/../g), h=>parseInt(h,16));
      if (await crypto.subtle.verify('HMAC',key,bytes,enc.encode(`${time}.${raw}`))) valid=true;
    }
  }
  if (!valid) return secureJson(env,{error:'invalid_signature'},400);
  const result = await fulfillStripeEvent(JSON.parse(raw),env);
  return result ? secureJson(env,result) : secureJson(env,{error:'unconfirmed'},503);
}

// Already authenticated by the relay or the direct webhook. This catalogue
// only sells one-time packs. Never infer a Stripe order from a Waffo row.
export async function fulfillStripeEvent(event, env) {
  const obj = event?.data?.object;
  const meta = obj?.metadata;
  const received = {received:true};
  const refund = event.type === 'charge.refunded';
  if (!refund && !['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(event.type)) return received;
  if (!env.SHIPSITE_PROJECT_ID || meta?.shipsite_project_id !== env.SHIPSITE_PROJECT_ID) return received;
  if (!event.id || !meta.order_id || !obj.id) return false;
  const order = await env.DB.prepare('SELECT * FROM orders WHERE id=?').bind(meta.order_id).first();
  if (!order) return false;
  const saved = JSON.parse(order.metadata || '{}');
  const pack = PACKS.find(p=>p.id===order.pack_id);
  const mode = env.SHIPSITE_ENVIRONMENT === 'production' ? 'live' : 'test';
  if (!pack || saved.provider !== 'stripe' || !saved.session || saved.period !== 'once' ||
      saved.project !== env.SHIPSITE_PROJECT_ID || meta.shipsite_tier_id !== pack.id ||
      order.mode !== mode || event.livemode !== (mode==='live') || (obj.livemode != null && obj.livemode !== event.livemode) ||
      obj.currency !== 'usd' || order.currency.toLowerCase() !== 'usd' || order.amount_usd !== pack.price ||
      (refund ? obj.amount : obj.amount_total) !== Math.round(pack.price*100) ||
      (meta.user_id && meta.user_id !== order.user_id) || (saved.customer && obj.customer !== saved.customer)) return false;
  if (refund) {
    if (!obj.refunded || obj.amount_refunded !== obj.amount) return received;
    if (!saved.intent || saved.intent !== obj.payment_intent) return false;
  } else {
    if (obj.mode !== 'payment' || obj.id !== saved.session || (obj.client_reference_id && obj.client_reference_id !== order.id) ||
        !saved.price_id || obj.total_details?.amount_discount || (obj.amount_subtotal != null && obj.amount_subtotal !== obj.amount_total) ||
        (obj.line_items && (obj.line_items.data?.length !== 1 || obj.line_items.data[0].price?.id !== saved.price_id || obj.line_items.data[0].quantity !== 1))) return false;
    if (obj.payment_status !== 'paid') return received;
    if (!obj.payment_intent || (saved.intent && saved.intent !== obj.payment_intent)) return false;
  }
  // Both unique keys must win: the Stripe event and the order transition.
  const id = randomId('led_',16);
  const now = new Date().toISOString();
  const delta = refund ? -pack.credits : pack.credits;
  const sql = (query,...args)=>env.DB.prepare(query).bind(...args);
  const results = await env.DB.batch([
    sql(`INSERT INTO credit_ledger (id,user_id,delta,reason,ref_id,created_at)
         SELECT ?,user_id,?,?,?,? FROM orders WHERE id=? AND user_id=? AND status=?
         AND NOT EXISTS(SELECT 1 FROM credit_ledger WHERE ref_id=?) ON CONFLICT DO NOTHING`,
        id,delta,refund?'refund':'purchase','stripe:'+event.id,now,order.id,order.user_id,refund?'paid':'pending','stripe:'+event.id),
    sql(`INSERT INTO credit_balance(user_id,credits,updated_at)
         SELECT user_id,MAX(0,delta),created_at FROM credit_ledger WHERE id=?
         ON CONFLICT(user_id) DO UPDATE SET credits=MAX(0,credits+?),updated_at=excluded.updated_at`,id,delta),
    sql(`UPDATE orders SET status=?,credits_granted=?,metadata=json_set(metadata,'$.intent',?),updated_at=?
         WHERE id=? AND EXISTS(SELECT 1 FROM credit_ledger WHERE id=?)`,refund?'refunded':'paid',refund?0:pack.credits,obj.payment_intent,now,order.id,id)
  ]);
  if (results.some(r=>!r.success)) return false;
  return received;
}
