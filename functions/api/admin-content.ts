interface Env { USERS_DB: D1Database; ADMIN_KV: KVNamespace; AUTH_SECRET: string; ADMIN_EMAIL: string }
interface D1Database { prepare(sql: string): D1Stmt }
interface D1Stmt { bind(...values: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null> }
interface KVNamespace { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void> }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const decode = (v: string) => Uint8Array.from(atob(v.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - v.length % 4) % 4)), c => c.charCodeAt(0));
async function claims(request: Request, env: Env): Promise<{sub:string;exp:number}|null> {
  try {
    const token = (request.headers.get('Authorization') || '').replace(/^Bearer /, '');
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature || !env.AUTH_SECRET) return null;
    const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(env.AUTH_SECRET), {name:'HMAC',hash:'SHA-256'}, false, ['verify']);
    if (!await crypto.subtle.verify('HMAC', key, decode(signature), new TextEncoder().encode(head+'.'+body))) return null;
    const payload = JSON.parse(new TextDecoder().decode(decode(body)));
    return typeof payload.sub === 'string' && typeof payload.exp === 'number' && payload.exp > Math.floor(Date.now()/1000) ? payload : null;
  } catch { return null; }
}
async function admin(request: Request, env: Env): Promise<{id:string;email:string}|null> {
  if (!env.ADMIN_EMAIL?.trim()) return null;
  const c = await claims(request, env); if (!c) return null;
  const user = await env.USERS_DB.prepare('SELECT id,email FROM users WHERE id = ?').bind(c.sub).first<{id:string;email:string}>();
  return user && user.email.toLowerCase() === env.ADMIN_EMAIL.trim().toLowerCase() ? user : null;
}
export async function onRequest({request,env}:{request:Request;env:Env}):Promise<Response> {
  if (!env.ADMIN_KV) return json({error:'Хранилище содержимого не настроено.'},503);
  if (request.method === 'GET') {
    const url = new URL(request.url);
    if (url.pathname.endsWith('/audit')) {
      const owner = await admin(request,env); if (!owner) return json({error:'Доступ запрещён. Войдите под аккаунтом администратора.'},401);
      try { return json({entries:JSON.parse(await env.ADMIN_KV.get('katoba:admin:audit') || '[]')}); } catch { return json({entries:[]}); }
    }
    const raw = await env.ADMIN_KV.get('katoba:admin:content');
    if (!raw) return json({content:null,updatedAt:null});
    try { const value=JSON.parse(raw); return json({content:value.content ?? value,updatedAt:value.updatedAt ?? null}); } catch { return json({error:'Сохранённое содержимое повреждено.'},500); }
  }
  if (request.method !== 'PUT') return json({error:'Метод не поддерживается.'},405);
  const owner = await admin(request,env); if (!owner) return json({error:'Доступ запрещён. Для публикации требуется администратор.'},401);
  let body:any; try { body=await request.json(); } catch { return json({error:'Некорректный JSON.'},400); }
  if (!body?.content || typeof body.content !== 'object' || !Array.isArray(body.content.courses) || !Array.isArray(body.content.lessons) || !Array.isArray(body.content.questions)) return json({error:'Структура содержимого не прошла проверку.'},400);
  const serialized=JSON.stringify(body.content); if (serialized.length>1_000_000) return json({error:'Размер содержимого превышает 1 МБ.'},413);
  const updatedAt=new Date().toISOString();
  await env.ADMIN_KV.put('katoba:admin:content',JSON.stringify({content:body.content,updatedAt,updatedBy:owner.email}));
  let entries:any[]=[]; try { entries=JSON.parse(await env.ADMIN_KV.get('katoba:admin:audit') || '[]'); } catch {}
  entries.unshift({id:crypto.randomUUID(),at:updatedAt,actor:owner.email,action:'publish-content',summary:'Опубликовано содержимое: '+body.content.courses.length+' курсов, '+body.content.lessons.length+' уроков, '+body.content.questions.length+' вопросов.'});
  await env.ADMIN_KV.put('katoba:admin:audit',JSON.stringify(entries.slice(0,200)));
  return json({saved:true,updatedAt});
}
