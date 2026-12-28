interface D1Result { results?: unknown[]; success: boolean }
interface D1Stmt { bind(...values: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; run(): Promise<D1Result> }
interface D1Database { prepare(sql: string): D1Stmt }
interface Env {
  ADMIN_KV: { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
  USERS_DB: D1Database;
  AUTH_SECRET: string;
  ADMIN_EMAIL?: string;
}
interface UserRow { id: string; email: string; role: string; auth_version: number }
interface Claims { sub: string; exp: number; ver: number }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const fromB64u = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
async function verifyToken(token: string, secret: string): Promise<Claims | null> {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromB64u(signature), new TextEncoder().encode(`${head}.${body}`)))) return null;
    const claims = JSON.parse(new TextDecoder().decode(fromB64u(body))) as Claims;
    if (typeof claims.sub !== 'string' || typeof claims.exp !== 'number' || typeof claims.ver !== 'number' || claims.exp < Math.floor(Date.now() / 1000)) return null;
    return claims;
  } catch { return null; }
}
export const onRequestPost = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  if (!env.AUTH_SECRET || !env.USERS_DB || !env.ADMIN_KV) return fail('Административное хранилище не настроено.', 503);
  if (request.method !== 'POST') return fail('Метод не поддерживается.', 405);
  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token) return fail('Войдите под администраторским аккаунтом.', 401);
  const claims = await verifyToken(token, env.AUTH_SECRET);
  if (!claims) return fail('Сессия истекла. Войдите снова.', 401);
  const actor = await env.USERS_DB.prepare('SELECT id,email,role,auth_version FROM users WHERE id = ?').bind(claims.sub).first<UserRow>();
  if (!actor || Number(actor.auth_version) !== claims.ver) return fail('Сессия истекла. Войдите снова.', 401);
  const isOwner = Boolean(env.ADMIN_EMAIL && actor.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase());
  if (!isOwner) {
    const role = ({student:'ученик',editor:'редактор',admin:'администратор'} as Record<string,string>)[actor.role] ?? actor.role;
    const defaults = role === 'администратор' ? ['manage_storage'] : [];
    const raw = await env.ADMIN_KV.get('katoba:user-permissions:' + actor.id);
    let overrides: {allow?:string[];deny?:string[]} = {};
    try { overrides = raw ? JSON.parse(raw) : {}; } catch { return fail('Индивидуальные права повреждены.',500); }
    const allowed = Array.isArray(overrides.deny) && overrides.deny.includes('manage_storage') ? false
      : Array.isArray(overrides.allow) && overrides.allow.includes('manage_storage') ? true
      : defaults.includes('manage_storage');
    if (!allowed) return fail('Для работы с административным хранилищем недостаточно прав.',403);
  }
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > 1_100_000) return fail('Размер запроса превышает лимит.', 413);
  let body: { action?: string; key?: string; value?: unknown };
  try { body = await request.json() as typeof body; } catch { return fail('Некорректный JSON.', 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body) || JSON.stringify(body).length > 1_100_000) return fail('Некорректное или слишком большое тело запроса.', 413);
  if (typeof body.key !== 'string' || !/^katoba:(admin:changes|admin:backup:latest|repo-file:[\w./-]{1,180})$/.test(body.key)) return fail('Недопустимый ключ.', 400);
  if (body.action === 'read') {
    const stored = await env.ADMIN_KV.get(body.key);
    let value: unknown = stored;
    if (stored !== null) { try { value = JSON.parse(stored); } catch { /* raw text is supported for source drafts */ } }
    await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'admin_kv_read',body.key,'Cloudflare KV',null,'read').run();
    return json({ value });
  }
  if (body.action !== 'write') return fail('Недопустимое действие.', 400);
  const serialized = JSON.stringify(body.value);
  if (typeof serialized !== 'string') return fail('Не передано содержимое для записи.', 400);
  if (serialized.length > 1_000_000) return fail('Размер данных превышает 1 МБ.', 413);
  await env.ADMIN_KV.put(body.key, serialized);
  await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'admin_kv_write',body.key,'Cloudflare KV',null,'write').run();
  return json({ saved: true });
};
