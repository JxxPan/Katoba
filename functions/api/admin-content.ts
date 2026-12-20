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
  if (!env.AUTH_SECRET) return null;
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
  const data=body.content; const issues:string[]=[]; const levels=['N5','N4','N3','N2','N1'];
  const unique=(values:string[])=>new Set(values).size===values.length;
  const courseIds=data.courses.map((x:any)=>String(x?.id??''));
  const lessonIds=data.lessons.map((x:any)=>String(x?.id??''));
  if(courseIds.some((id:string)=>!id.trim())||!unique(courseIds))issues.push('ID курсов должны быть непустыми и уникальными.');
  if(data.courses.some((x:any)=>!String(x?.title??'').trim()))issues.push('У каждого курса должно быть название.');
  if(data.courses.some((x:any)=>!Array.isArray(x?.levels)||!x.levels.length||x.levels.some((lv:any)=>!levels.includes(lv?.level)||(lv.lessons!==null&&(!Number.isInteger(lv.lessons)||lv.lessons<1)))||!unique((x.levels||[]).map((lv:any)=>String(lv?.level)))))issues.push('Проверьте уровни курса и число уроков.');
  if(lessonIds.some((id:string)=>!id.trim())||!unique(lessonIds))issues.push('ID уроков должны быть непустыми и уникальными.');
  if(data.lessons.some((x:any)=>!courseIds.includes(String(x?.courseId))||!levels.includes(x?.level)||!Number.isInteger(x?.number)||x.number<1))issues.push('Уроки должны ссылаться на существующий курс, уровень JLPT и положительный номер.');
  if(data.questions.some((x:any)=>!String(x?.id??'').trim())||!unique(data.questions.map((x:any)=>String(x?.id??''))))issues.push('ID вопросов должны быть непустыми и уникальными.');
  if(data.questions.some((x:any)=>!levels.includes(x?.level)||!String(x?.prompt??'').trim()||!Array.isArray(x?.options)||x.options.length!==4||x.options.some((option:any)=>!String(option??'').trim())||!Number.isInteger(x?.correct)||x.correct<0||x.correct>3||(x.lesson&&!lessonIds.includes(String(x.lesson)))))issues.push('Вопросы должны иметь уровень, текст, четыре ответа, правильный индекс и корректную связь с уроком.');
  const dates=Array.isArray(data.exam?.dates)?data.exam.dates:[];
  if(dates.some((date:any)=>{if(typeof date!=='string'||!/^\\d{4}-\\d{2}-\\d{2}$/.test(date))return true;const [y,m,d]=date.split('-').map(Number);const parsed=new Date(y,m-1,d);return parsed.getFullYear()!==y||parsed.getMonth()!==m-1||parsed.getDate()!==d;}))issues.push('Даты экзамена должны быть корректными календарными датами в формате ГГГГ-ММ-ДД.');
  if(!unique(dates.map((date:any)=>String(date).trim())))issues.push('В расписании экзамена обнаружены повторяющиеся даты.');
  if(issues.length)return json({error:'Публикация отменена: данные не прошли серверную проверку.',issues},400);
  const serialized=JSON.stringify(data); if (serialized.length>1_000_000) return json({error:'Размер содержимого превышает 1 МБ.'},413);
  const updatedAt=new Date().toISOString();
  await env.ADMIN_KV.put('katoba:admin:content',JSON.stringify({content:body.content,updatedAt,updatedBy:owner.email}));
  let entries:any[]=[]; try { entries=JSON.parse(await env.ADMIN_KV.get('katoba:admin:audit') || '[]'); } catch {}
  entries.unshift({id:crypto.randomUUID(),at:updatedAt,actor:owner.email,action:'publish-content',summary:'Опубликовано содержимое: '+body.content.courses.length+' курсов, '+body.content.lessons.length+' уроков, '+body.content.questions.length+' вопросов.'});
  await env.ADMIN_KV.put('katoba:admin:audit',JSON.stringify(entries.slice(0,200)));
  return json({saved:true,updatedAt});
}
