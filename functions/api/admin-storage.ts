interface Env {
  ADMIN_KV: { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> };
  ADMIN_SECRET: string;
}
interface PagesContext { request: Request; env: Env }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
async function equalSecret(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [x, y] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(a)), crypto.subtle.digest('SHA-256', enc.encode(b))]);
  const ax = new Uint8Array(x); const by = new Uint8Array(y); let diff = 0;
  for (let i = 0; i < ax.length; i++) diff |= ax[i] ^ by[i];
  return diff === 0;
}
export const onRequestPost = async ({ request, env }: PagesContext): Promise<Response> => {
  if (!env.ADMIN_SECRET || !env.ADMIN_KV) return json({ error: 'Административное хранилище не настроено.' }, 503);
  const authorization = request.headers.get('Authorization') ?? '';
  const token = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!token || !(await equalSecret(token, env.ADMIN_SECRET))) return json({ error: 'Доступ запрещён.' }, 401);
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > 1_100_000) return json({ error: 'Размер запроса превышает лимит.' }, 413);
  let body: { action?: string; key?: string; value?: unknown };
  try { body = await request.json() as typeof body; } catch { return json({ error: 'Некорректный JSON.' }, 400); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return json({ error: 'Тело запроса должно быть JSON-объектом.' }, 400);
  if (JSON.stringify(body).length > 1_100_000) return json({ error: 'Размер запроса превышает лимит.' }, 413);
  // Keep the allowlist strict while permitting the exact KV key used by the cloud-backup UI.
  if (typeof body.key !== 'string' || !/^katoba:(admin:changes|admin:backup:latest|repo-file:[\w./-]{1,180})$/.test(body.key)) return json({ error: 'Недопустимый ключ.' }, 400);
  if (body.action === 'read') {
    const value = await env.ADMIN_KV.get(body.key);
    if (value === null) return json({ value: null });
    try { return json({ value: JSON.parse(value) }); } catch { return json({ value }); }
  }
  if (body.action !== 'write') return json({ error: 'Недопустимое действие.' }, 400);
  const value = JSON.stringify(body.value);
  if (value.length > 1_000_000) return json({ error: 'Размер данных превышает 1 МБ.' }, 413);
  await env.ADMIN_KV.put(body.key, value);
  return json({ saved: true });
};
