interface D1Result<T = unknown> { results?: T[]; success: boolean }
interface D1Stmt { bind(...values: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; run(): Promise<D1Result> }
interface D1Database { prepare(sql: string): D1Stmt }
interface Env { USERS_DB: D1Database; AUTH_SECRET: string; GOOGLE_CLIENT_ID: string }
interface UserRow { id: string; email: string; name: string; password_hash: string | null; google_sub: string | null; profile_json: string | null }
type UserPublic = { id: string; email: string; name: string }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const enc = new TextEncoder();
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64u = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
const publicUser = (u: UserRow): UserPublic => ({ id: u.id, email: u.email, name: u.name });
async function passwordHash(password: string, salt?: Uint8Array) {
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: s, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$100000${b64u(s)}${b64u(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, stored: string) {
  const parts = stored.split('$');
  const scheme = parts[0], iterations = parts[1];
  const combined = parts.length === 3 ? parts[2] : '';
  const salt = parts.length === 4 ? parts[2] : combined.slice(0, 22);
  const hash = parts.length === 4 ? parts[3] : combined.slice(22);
  if (scheme !== 'pbkdf2' || iterations !== '100000' || salt.length !== 22 || hash.length !== 43) return false;
  const actual = await passwordHash(password, fromB64u(salt));
  // Legacy hashes concatenate salt + digest after the iteration prefix.
  // Extract only the digest portion; taking the final '
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sign(payload: Record<string, unknown>, secret: string) {
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const data = `${head}.${body}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${data}.${b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))}`;
}
async function verifyToken(token: string, secret: string): Promise<{ sub: string; exp: number } | null> {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromB64u(signature), enc.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
async function authUser(request: Request, env: Env): Promise<UserRow | null> {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = await verifyToken(header.slice(7), env.AUTH_SECRET);
  if (!claims) return null;
  return env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(claims.sub).first<UserRow>();
}
async function issue(user: UserRow, env: Env) {
  const now = Math.floor(Date.now() / 1000);
  return { token: await sign({ sub: user.id, iat: now, exp: now + 60 * 60 * 24 * 14 }, env.AUTH_SECRET), user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null };
}
async function handle(request: Request, env: Env): Promise<Response> {
  if (!env.USERS_DB || !env.AUTH_SECRET) return fail('Сервер авторизации ещё не настроен (D1, AUTH_SECRET).', 503);
  if (request.method !== 'POST') return fail('Метод не поддерживается.', 405);
  let body: any; try { body = await request.json(); } catch { return fail('Некорректный JSON.'); }
  const action = body?.action;
  if (action === 'register') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2 || name.length > 80) return fail('Имя должно содержать от 2 до 80 символов.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
    const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) return fail('Аккаунт с таким email уже существует.', 409);
    const id = crypto.randomUUID(); const hashed = await passwordHash(password);
    const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
    try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,password_hash,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,hashed,profile).run(); }
    catch { return fail('Аккаунт с таким email уже существует.', 409); }
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
    if (!user) return fail('Не удалось создать аккаунт.', 500);
    return json(await issue(user, env), 201);
  }
  if (action === 'login') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
    if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) return fail('Неверный email или пароль.', 401);
    return json(await issue(user, env));
  }
  if (action === 'google') {
    if (!env.GOOGLE_CLIENT_ID) return fail('Вход через Google ещё не настроен.', 503);
    const credential = typeof body.credential === 'string' ? body.credential : '';
    if (!credential || credential.length > 10000) return fail('Не получен токен Google.');
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!response.ok) return fail('Не удалось подтвердить токен Google.', 401);
    const claims: any = await response.json();
    if (claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss) || claims.email_verified !== 'true' || !claims.sub || !claims.email) return fail('Токен Google не прошёл проверку.', 401);
    const email = String(claims.email).toLowerCase(); const name = String(claims.name || claims.email).slice(0,80);
    let user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE google_sub = ?').bind(String(claims.sub)).first<UserRow>();
    let created = false;
    if (!user) {
      const byEmail = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
      if (byEmail) {
        await env.USERS_DB.prepare('UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL').bind(String(claims.sub),byEmail.id).run();
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(byEmail.id).first<UserRow>();
      } else {
        const id = crypto.randomUUID(); const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
        try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,google_sub,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,String(claims.sub),profile).run(); created = true; }
        catch { return fail('Аккаунт с таким email уже существует. Войдите по email и паролю.',409); }
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
      }
    }
    if (!user) return fail('Не удалось войти через Google.',500);
    return json({ ...(await issue(user, env)), created });
  }
  if (action === 'session' || action === 'profile-get') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    return json({ user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null });
  }
  if (action === 'profile-save') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    const profile = body.profile;
    if (!profile || typeof profile !== 'object' || JSON.stringify(profile).length > 500000) return fail('Профиль некорректен или превышает 500 КБ.',413);
    await env.USERS_DB.prepare('UPDATE users SET profile_json = ? WHERE id = ?').bind(JSON.stringify(profile),user.id).run();
    return json({ saved: true });
  }
  return fail('Неизвестное действие.');
}
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => handle(request, env);
 segment includes the salt too.
  const actualCombined = actual.split('
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sign(payload: Record<string, unknown>, secret: string) {
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const data = `${head}.${body}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${data}.${b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))}`;
}
async function verifyToken(token: string, secret: string): Promise<{ sub: string; exp: number } | null> {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromB64u(signature), enc.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
async function authUser(request: Request, env: Env): Promise<UserRow | null> {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = await verifyToken(header.slice(7), env.AUTH_SECRET);
  if (!claims) return null;
  return env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(claims.sub).first<UserRow>();
}
async function issue(user: UserRow, env: Env) {
  const now = Math.floor(Date.now() / 1000);
  return { token: await sign({ sub: user.id, iat: now, exp: now + 60 * 60 * 24 * 14 }, env.AUTH_SECRET), user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null };
}
async function handle(request: Request, env: Env): Promise<Response> {
  if (!env.USERS_DB || !env.AUTH_SECRET) return fail('Сервер авторизации ещё не настроен (D1, AUTH_SECRET).', 503);
  if (request.method !== 'POST') return fail('Метод не поддерживается.', 405);
  let body: any; try { body = await request.json(); } catch { return fail('Некорректный JSON.'); }
  const action = body?.action;
  if (action === 'register') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2 || name.length > 80) return fail('Имя должно содержать от 2 до 80 символов.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
    const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) return fail('Аккаунт с таким email уже существует.', 409);
    const id = crypto.randomUUID(); const hashed = await passwordHash(password);
    const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
    try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,password_hash,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,hashed,profile).run(); }
    catch { return fail('Аккаунт с таким email уже существует.', 409); }
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
    if (!user) return fail('Не удалось создать аккаунт.', 500);
    return json(await issue(user, env), 201);
  }
  if (action === 'login') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
    if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) return fail('Неверный email или пароль.', 401);
    return json(await issue(user, env));
  }
  if (action === 'google') {
    if (!env.GOOGLE_CLIENT_ID) return fail('Вход через Google ещё не настроен.', 503);
    const credential = typeof body.credential === 'string' ? body.credential : '';
    if (!credential || credential.length > 10000) return fail('Не получен токен Google.');
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!response.ok) return fail('Не удалось подтвердить токен Google.', 401);
    const claims: any = await response.json();
    if (claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss) || claims.email_verified !== 'true' || !claims.sub || !claims.email) return fail('Токен Google не прошёл проверку.', 401);
    const email = String(claims.email).toLowerCase(); const name = String(claims.name || claims.email).slice(0,80);
    let user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE google_sub = ?').bind(String(claims.sub)).first<UserRow>();
    let created = false;
    if (!user) {
      const byEmail = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
      if (byEmail) {
        await env.USERS_DB.prepare('UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL').bind(String(claims.sub),byEmail.id).run();
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(byEmail.id).first<UserRow>();
      } else {
        const id = crypto.randomUUID(); const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
        try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,google_sub,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,String(claims.sub),profile).run(); created = true; }
        catch { return fail('Аккаунт с таким email уже существует. Войдите по email и паролю.',409); }
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
      }
    }
    if (!user) return fail('Не удалось войти через Google.',500);
    return json({ ...(await issue(user, env)), created });
  }
  if (action === 'session' || action === 'profile-get') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    return json({ user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null });
  }
  if (action === 'profile-save') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    const profile = body.profile;
    if (!profile || typeof profile !== 'object' || JSON.stringify(profile).length > 500000) return fail('Профиль некорректен или превышает 500 КБ.',413);
    await env.USERS_DB.prepare('UPDATE users SET profile_json = ? WHERE id = ?').bind(JSON.stringify(profile),user.id).run();
    return json({ saved: true });
  }
  return fail('Неизвестное действие.');
}
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => handle(request, env);
)[2] ?? '';
  const actualHash = actualCombined.slice(22);
  const a = fromB64u(actualHash), b = fromB64u(hash);
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}
async function sign(payload: Record<string, unknown>, secret: string) {
  const head = b64u(enc.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const data = `${head}.${body}`;
  const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return `${data}.${b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(data))))}`;
}
async function verifyToken(token: string, secret: string): Promise<{ sub: string; exp: number } | null> {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromB64u(signature), enc.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
async function authUser(request: Request, env: Env): Promise<UserRow | null> {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = await verifyToken(header.slice(7), env.AUTH_SECRET);
  if (!claims) return null;
  return env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(claims.sub).first<UserRow>();
}
async function issue(user: UserRow, env: Env) {
  const now = Math.floor(Date.now() / 1000);
  return { token: await sign({ sub: user.id, iat: now, exp: now + 60 * 60 * 24 * 14 }, env.AUTH_SECRET), user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null };
}
async function handle(request: Request, env: Env): Promise<Response> {
  if (!env.USERS_DB || !env.AUTH_SECRET) return fail('Сервер авторизации ещё не настроен (D1, AUTH_SECRET).', 503);
  if (request.method !== 'POST') return fail('Метод не поддерживается.', 405);
  let body: any; try { body = await request.json(); } catch { return fail('Некорректный JSON.'); }
  const action = body?.action;
  if (action === 'register') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2 || name.length > 80) return fail('Имя должно содержать от 2 до 80 символов.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
    const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) return fail('Аккаунт с таким email уже существует.', 409);
    const id = crypto.randomUUID(); const hashed = await passwordHash(password);
    const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
    try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,password_hash,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,hashed,profile).run(); }
    catch { return fail('Аккаунт с таким email уже существует.', 409); }
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
    if (!user) return fail('Не удалось создать аккаунт.', 500);
    return json(await issue(user, env), 201);
  }
  if (action === 'login') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
    if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) return fail('Неверный email или пароль.', 401);
    return json(await issue(user, env));
  }
  if (action === 'google') {
    if (!env.GOOGLE_CLIENT_ID) return fail('Вход через Google ещё не настроен.', 503);
    const credential = typeof body.credential === 'string' ? body.credential : '';
    if (!credential || credential.length > 10000) return fail('Не получен токен Google.');
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!response.ok) return fail('Не удалось подтвердить токен Google.', 401);
    const claims: any = await response.json();
    if (claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss) || claims.email_verified !== 'true' || !claims.sub || !claims.email) return fail('Токен Google не прошёл проверку.', 401);
    const email = String(claims.email).toLowerCase(); const name = String(claims.name || claims.email).slice(0,80);
    let user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE google_sub = ?').bind(String(claims.sub)).first<UserRow>();
    let created = false;
    if (!user) {
      const byEmail = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE email = ?').bind(email).first<UserRow>();
      if (byEmail) {
        await env.USERS_DB.prepare('UPDATE users SET google_sub = ? WHERE id = ? AND google_sub IS NULL').bind(String(claims.sub),byEmail.id).run();
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(byEmail.id).first<UserRow>();
      } else {
        const id = crypto.randomUUID(); const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
        try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,google_sub,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,String(claims.sub),profile).run(); created = true; }
        catch { return fail('Аккаунт с таким email уже существует. Войдите по email и паролю.',409); }
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json FROM users WHERE id = ?').bind(id).first<UserRow>();
      }
    }
    if (!user) return fail('Не удалось войти через Google.',500);
    return json({ ...(await issue(user, env)), created });
  }
  if (action === 'session' || action === 'profile-get') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    return json({ user: publicUser(user), profile: user.profile_json ? JSON.parse(user.profile_json) : null });
  }
  if (action === 'profile-save') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    const profile = body.profile;
    if (!profile || typeof profile !== 'object' || JSON.stringify(profile).length > 500000) return fail('Профиль некорректен или превышает 500 КБ.',413);
    await env.USERS_DB.prepare('UPDATE users SET profile_json = ? WHERE id = ?').bind(JSON.stringify(profile),user.id).run();
    return json({ saved: true });
  }
  return fail('Неизвестное действие.');
}
export const onRequestPost = ({ request, env }: { request: Request; env: Env }) => handle(request, env);
