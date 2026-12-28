interface D1Statement { bind(...values: unknown[]): D1Statement; first<T = Record<string, unknown>>(): Promise<T | null>; run(): Promise<unknown> }
interface D1Database { prepare(sql: string): D1Statement; batch<T = unknown>(statements: D1Statement[]): Promise<T[]> }
interface Env {
  USERS_DB: D1Database;
  AUTH_SECRET: string;
  APP_URL?: string;
  STRIPE_SECRET_KEY?: string;
  STRIPE_PRICE_MONTHLY?: string;
  STRIPE_PRICE_YEARLY?: string;
  STRIPE_PRICE_LIFETIME?: string;
  STRIPE_WEBHOOK_SECRET?: string;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const enc = new TextEncoder();
const decode = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
async function authenticate(request: Request, env: Env) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ') || !env.AUTH_SECRET) return null;
  try {
    const [head, body, signature] = auth.slice(7).split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(env.AUTH_SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, decode(signature), enc.encode(head + '.' + body))) return null;
    const claims = JSON.parse(new TextDecoder().decode(decode(body)));
    if (typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || typeof claims.ver !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    const user = await env.USERS_DB.prepare('SELECT id,email,auth_version FROM users WHERE id = ?').bind(claims.sub).first<{id:string;email:string;auth_version:number}>();
    if (!user || Number(user.auth_version) !== claims.ver) return null;
    return user;
  } catch { return null; }
}
const planDetails = {
  monthly: { priceKey: 'STRIPE_PRICE_MONTHLY', days: 30, label: 'Katoba Premium · 30 дней' },
  yearly: { priceKey: 'STRIPE_PRICE_YEARLY', days: 365, label: 'Katoba Premium · 1 год' },
  lifetime: { priceKey: 'STRIPE_PRICE_LIFETIME', days: 0, label: 'Katoba Premium · бессрочно' },
} as const;
type Plan = keyof typeof planDetails;
const isPlan = (value: unknown): value is Plan => typeof value === 'string' && Object.prototype.hasOwnProperty.call(planDetails, value);
export async function checkoutPost({ request, env }: { request: Request; env: Env }) {
  if (request.method !== 'POST') return fail('Метод не поддерживается.',405);
  if (!env.STRIPE_SECRET_KEY) return fail('Оплата пока не настроена: отсутствует STRIPE_SECRET_KEY.',503);
  const user = await authenticate(request, env);
  if (!user) return fail('Войдите в аккаунт для покупки Premium.',401);
  let body: any; try { body = await request.json(); } catch { return fail('Некорректный JSON.'); }
  const plan = body?.plan;
  if (!isPlan(plan)) return fail('Выберите доступный тариф Premium.');
  const details = planDetails[plan];
  const priceId = env[details.priceKey];
  if (!priceId) return fail('Для выбранного тарифа не настроен Stripe Price ID.',503);
  const origin = (env.APP_URL || new URL(request.url).origin).replace(/\/$/,'');
  const form = new URLSearchParams();
  form.set('mode','payment');
  form.set('success_url', origin + '/?payment=success');
  form.set('cancel_url', origin + '/?payment=cancelled');
  form.set('client_reference_id',user.id);
  form.set('customer_email',user.email);
  form.set('line_items[0][price]',priceId);
  form.set('line_items[0][quantity]','1');
  form.set('metadata[userId]',user.id);
  form.set('metadata[plan]',plan);
  form.set('payment_intent_data[metadata][userId]',user.id);
  form.set('payment_intent_data[metadata][plan]',plan);
  const response = await fetch('https://api.stripe.com/v1/checkout/sessions',{method:'POST',headers:{Authorization:'Bearer '+env.STRIPE_SECRET_KEY,'Content-Type':'application/x-www-form-urlencoded'},body:form.toString()});
  const result:any = await response.json().catch(()=>({}));
  if (!response.ok || typeof result.url !== 'string') return fail('Stripe не смог создать платёжную сессию. Проверьте ключ и Price ID.',502);
  return json({url:result.url,sessionId:result.id,plan});
}
async function verifyStripeSignature(payload: string, header: string, secret: string) {
  const values = header.split(',').map(part => part.trim());
  const timestamp = values.find(part => part.startsWith('t='))?.slice(2);
  const signatures = values.filter(part => part.startsWith('v1=')).map(part => part.slice(3));
  if (!timestamp || !signatures.length || Math.abs(Date.now()/1000-Number(timestamp)) > 300) return false;
  const key = await crypto.subtle.importKey('raw',enc.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const digest = new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(timestamp+'.'+payload)));
  const hex = Array.from(digest,b=>b.toString(16).padStart(2,'0')).join('');
  return signatures.some(sig => sig.length === hex.length && sig === hex);
}
export async function webhookPost({ request, env }: { request: Request; env: Env }) {
  if (request.method !== 'POST') return fail('Метод не поддерживается.',405);
  if (!env.STRIPE_WEBHOOK_SECRET) return fail('Stripe webhook не настроен.',503);
  const payload = await request.text();
  const signature = request.headers.get('Stripe-Signature') || '';
  if (!await verifyStripeSignature(payload,signature,env.STRIPE_WEBHOOK_SECRET)) return fail('Подпись Stripe webhook недействительна.',400);
  let event:any; try { event = JSON.parse(payload); } catch { return fail('Некорректное событие Stripe.',400); }
  if (event.type !== 'checkout.session.completed') return json({received:true,ignored:true});
  const session = event.data?.object;
  if (session?.mode !== 'payment' || session?.payment_status !== 'paid') return json({received:true,ignored:true});
  const userId = session.metadata?.userId || session.client_reference_id;
  const plan = session.metadata?.plan;
  if (typeof userId !== 'string' || !isPlan(plan) || typeof session.id !== 'string' || typeof event.id !== 'string') return fail('Данные оплаченной сессии неполны.',400);
  const now = Math.floor(Date.now()/1000);
  const ledgerInsert = env.USERS_DB.prepare('INSERT OR IGNORE INTO billing_events (event_id,checkout_id,user_id,plan,paid_at) VALUES (?,?,?,?,?)').bind(event.id,session.id,userId,plan,now);
  // D1 batch runs transactionally. The entitlement update is conditional on the
  // immediately preceding INSERT having inserted a new ledger row (changes() = 1).
  // This prevents duplicate/replayed webhook deliveries from extending Premium twice.
  const activate = plan === 'lifetime'
    ? env.USERS_DB.prepare('UPDATE users SET premium_until = NULL,premium_lifetime = 1 WHERE id = ? AND changes() = 1').bind(userId)
    : env.USERS_DB.prepare('UPDATE users SET premium_until = CASE WHEN premium_lifetime = 1 THEN premium_until ELSE MAX(?, COALESCE(premium_until,0)) + ? END, premium_lifetime = CASE WHEN premium_lifetime = 1 THEN 1 ELSE 0 END WHERE id = ? AND changes() = 1').bind(now,planDetails[plan].days*86400,userId);
  const results = await env.USERS_DB.batch([ledgerInsert,activate]);
  const inserted = Number((results[0] as any)?.meta?.changes ?? (results[0] as any)?.changes ?? 0);
  if (inserted === 0) return json({received:true,duplicate:true});
  const changed = Number((results[1] as any)?.meta?.changes ?? (results[1] as any)?.changes ?? 0);
  if (changed === 0) return fail('Аккаунт для платежа не найден.',404);
  return json({received:true,activated:true});
}
