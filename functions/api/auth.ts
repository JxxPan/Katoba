interface D1Result<T = unknown> { results?: T[]; success: boolean }
interface D1Stmt { bind(...values: unknown[]): D1Stmt; first<T = Record<string, unknown>>(): Promise<T | null>; run(): Promise<D1Result> }
interface D1Database { prepare(sql: string): D1Stmt }
interface Env { USERS_DB: D1Database; ADMIN_KV?: { get(key: string): Promise<string | null>; put(key: string, value: string): Promise<void>; delete(key: string): Promise<void> }; AUTH_SECRET: string; GOOGLE_CLIENT_ID: string; RESEND_API_KEY?: string; RESEND_FROM?: string; APP_URL?: string; ADMIN_EMAIL?: string }
interface UserRow { id: string; email: string; name: string; password_hash: string | null; google_sub: string | null; profile_json: string | null; role: string; auth_version: number; premium_until: number | null; premium_lifetime: number }
type UserPublic = { id: string; email: string; name: string; role: string; premium: boolean; premiumUntil: number | null; premiumLifetime: boolean; googleLinked: boolean; hasPassword: boolean }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const fail = (message: string, status = 400) => json({ error: message }, status);
const enc = new TextEncoder();
const b64u = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
const fromB64u = (value: string) => Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
const roleRu = (role: string): string => ({ student: 'ученик', editor: 'редактор', admin: 'администратор', owner: 'владелец' }[role] ?? role);
const publicUser = (u: UserRow, env?: Env): UserPublic => { const premiumLifetime = Number(u.premium_lifetime ?? 0) === 1; const premiumUntil = u.premium_until == null ? null : Number(u.premium_until); const premium = premiumLifetime || (premiumUntil !== null && premiumUntil > Math.floor(Date.now() / 1000)); return { id: u.id, email: u.email, name: u.name, role: env?.ADMIN_EMAIL && u.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase() ? 'администратор' : roleRu(u.role), premium, premiumUntil, premiumLifetime, googleLinked: Boolean(u.google_sub), hasPassword: Boolean(u.password_hash) }; };
async function passwordHash(password: string, salt?: Uint8Array) {
  const s = salt ?? crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: s as BufferSource, iterations: 100000, hash: 'SHA-256' }, key, 256);
  return `pbkdf2$100000${b64u(s)}${b64u(new Uint8Array(bits))}`;
}
async function verifyPassword(password: string, stored: string) {
  const parts = stored.split('$');
  const scheme = parts[0];
  let iterations = '', salt = '', hash = '';
  if (parts.length === 2) {
    const combined = parts[1];
    iterations = combined.slice(0, 6);
    salt = combined.slice(6, 28);
    hash = combined.slice(28);
  } else if (parts.length === 4) {
    iterations = parts[1]; salt = parts[2]; hash = parts[3];
  }
  if (scheme !== 'pbkdf2' || iterations !== '100000' || salt.length !== 22 || hash.length !== 43) return false;
  const actual = await passwordHash(password, fromB64u(salt));
  const actualCombined = actual.split('$')[1] ?? '';
  const actualHash = actualCombined.slice(28);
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
async function verifyToken(token: string, secret: string): Promise<{ sub: string; exp: number; ver: number } | null> {
  try {
    const [head, body, signature] = token.split('.');
    if (!head || !body || !signature) return null;
    const key = await crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
    if (!(await crypto.subtle.verify('HMAC', key, fromB64u(signature), enc.encode(`${head}.${body}`)))) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromB64u(body)));
    if (typeof payload.sub !== 'string' || typeof payload.exp !== 'number' || typeof payload.ver !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch { return null; }
}
async function authUser(request: Request, env: Env): Promise<UserRow | null> {
  const header = request.headers.get('Authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const claims = await verifyToken(header.slice(7), env.AUTH_SECRET);
  if (!claims) return null;
  const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(claims.sub).first<UserRow>();
  if (!user || Number(user.auth_version) !== claims.ver) return null;
  return user;
}
async function issue(user: UserRow, env: Env) {
  const now = Math.floor(Date.now() / 1000);
  return { token: await sign({ sub: user.id, ver: Number(user.auth_version ?? 0), iat: now, exp: now + 60 * 60 * 24 * 14 }, env.AUTH_SECRET), user: publicUser(user, env), profile: user.profile_json ? JSON.parse(user.profile_json) : null };
}
async function handle(request: Request, env: Env): Promise<Response> {
  if (!env.USERS_DB || !env.AUTH_SECRET) return fail('Сервер авторизации ещё не настроен (D1, AUTH_SECRET).', 503);
  if (request.method !== 'POST') return fail('Метод не поддерживается.', 405);
  const declaredLength = Number(request.headers.get('Content-Length') || 0);
  if (declaredLength > 600_000) return fail('Размер запроса слишком велик.', 413);
  // Enforce the body limit while reading the stream, before JSON parsing allocates
  // the complete payload. Content-Length alone is not reliable for chunked requests.
  let body: any;
  try {
    if (!request.body) return fail('Тело запроса пустое.');
    const reader = request.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > 600_000) {
        await reader.cancel();
        return fail('Размер запроса слишком велик.', 413);
      }
      chunks.push(value);
    }
    const payload = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
      payload.set(chunk, offset);
      offset += chunk.byteLength;
    }
    body = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(payload));
  } catch {
    return fail('Некорректный JSON.');
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) return fail('Тело запроса должно быть JSON-объектом.');
  if (JSON.stringify(body).length > 600_000) return fail('Размер запроса слишком велик.', 413);
  const action = body?.action;
  if (action === 'register') {
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (name.length < 2 || name.length > 80) return fail('Имя должно содержать от 2 до 80 символов.');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) return fail('Регистрация владельца доступна только через заранее созданный защищённый аккаунт.', 403);
    if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
    const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
    if (exists) return fail('Аккаунт с таким email уже существует.', 409);
    const id = crypto.randomUUID(); const hashed = await passwordHash(password);
    const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
    try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,password_hash,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,hashed,profile).run(); }
    catch { return fail('Аккаунт с таким email уже существует.', 409); }
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(id).first<UserRow>();
    if (!user) return fail('Не удалось создать аккаунт.', 500);
    return json(await issue(user, env), 201);
  }
  if (action === 'login') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    const password = typeof body.password === 'string' ? body.password : '';
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE email = ?').bind(email).first<UserRow>();
    if (!user?.password_hash || !(await verifyPassword(password, user.password_hash))) return fail('Неверный email или пароль.', 401);
    await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,'login',null,0).run();
    return json(await issue(user, env));
  }
  if (action === 'logout') {
    const user = await authUser(request, env);
    if (!user) return fail('Сессия истекла. Войдите снова.',401);
    await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,'logout',null,0).run();
    return json({saved:true});
  }
  if (action === 'activity-track') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    const eventType = typeof body.eventType === 'string' ? body.eventType : '';
    if (!['page_view','heartbeat','action'].includes(eventType)) return fail('Недопустимый тип события.');
    const details = typeof body.details === 'string' ? body.details.slice(0,120) : null;
    // Не доверяем durationSeconds от клиента: считаем интервал по серверному времени между heartbeat.
    let duration = 0;
    if (eventType === 'heartbeat') {
      const previous = await env.USERS_DB.prepare("SELECT CAST((julianday('now') - julianday(created_at)) * 86400 AS INTEGER) AS gap_seconds FROM user_activity WHERE user_id = ? AND event_type = 'heartbeat' ORDER BY created_at DESC LIMIT 1").bind(user.id).first<{gap_seconds:number}>();
      const gap = Number(previous?.gap_seconds ?? 0);
      if (Number.isFinite(gap) && gap >= 30 && gap <= 90) duration = gap;
    }
    await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,eventType,details,duration).run();
    return json({saved:true});
  }
  if (action === 'password-reset-request') {
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (!env.RESEND_API_KEY || !env.RESEND_FROM) return fail('Восстановление по email ещё не настроено. Нужны RESEND_API_KEY и RESEND_FROM.', 503);
    const user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash FROM users WHERE email = ?').bind(email).first<{id:string;email:string;name:string;password_hash:string|null}>();
    if (user?.password_hash) {
      const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
      const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
      const expires = Math.floor(Date.now() / 1000) + 1800;
      await env.USERS_DB.prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?').bind(tokenHash, expires, user.id).run();
      const origin = (env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
      const resetUrl = origin + '/#auth-reset=' + encodeURIComponent(token);
      const safeName = user.name.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] || ch));
      const sent = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.RESEND_FROM, to: [user.email], subject: 'Восстановление пароля Katoba', text: 'Здравствуйте, ' + user.name + '! Ссылка действует 30 минут: ' + resetUrl + '\nЕсли вы не запрашивали восстановление, проигнорируйте письмо.', html: '<p>Здравствуйте, ' + safeName + '!</p><p>Ссылка для смены пароля действует 30 минут:</p><p><a href="' + resetUrl + '">Восстановить пароль Katoba</a></p><p>Если вы не запрашивали восстановление, проигнорируйте письмо.</p>' }) });
      if (!sent.ok) return fail('Не удалось отправить письмо. Проверьте настройки почтового сервиса.', 502);
    }
    return json({ message: 'Если аккаунт с таким email существует, письмо для восстановления отправлено.' });
  }
  if (action === 'password-reset-confirm') {
    const token = typeof body.token === 'string' ? body.token : '';
    const password = typeof body.password === 'string' ? body.password : '';
    if (token.length < 40 || token.length > 100) return fail('Ссылка восстановления некорректна или истекла.', 400);
    if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
    const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    const user = await env.USERS_DB.prepare('SELECT id FROM users WHERE reset_token_hash = ? AND reset_expires_at > ?').bind(tokenHash, Math.floor(Date.now() / 1000)).first<{id:string}>();
    if (!user) return fail('Ссылка восстановления некорректна или истекла.', 400);
    const hashed = await passwordHash(password);
    await env.USERS_DB.prepare('UPDATE users SET password_hash = ?, reset_token_hash = NULL, reset_expires_at = NULL, auth_version = auth_version + 1 WHERE id = ?').bind(hashed, user.id).run();
    return json({ message: 'Пароль изменён. Теперь войдите с новым паролем.' });
  }
  if (action === 'account-update-name') {
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите повторно.', 401);
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (name.length < 2 || name.length > 80) return fail('Никнейм должен содержать от 2 до 80 символов.');
    await env.USERS_DB.prepare('UPDATE users SET name = ? WHERE id = ?').bind(name, actor.id).run();
    const refreshed = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(actor.id).first<UserRow>();
    if (!refreshed) return fail('Не удалось обновить никнейм.', 500);
    return json(await issue(refreshed, env));
  }
  if (action === 'password-change') {
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите повторно.', 401);
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (actor.password_hash && !(await verifyPassword(currentPassword, actor.password_hash))) return fail('Текущий пароль указан неверно.', 401);
    if (newPassword.length < 8 || newPassword.length > 128) return fail('Новый пароль должен содержать от 8 до 128 символов.');
    const hashed = await passwordHash(newPassword);
    await env.USERS_DB.prepare('UPDATE users SET password_hash = ?, auth_version = auth_version + 1 WHERE id = ?').bind(hashed, actor.id).run();
    const refreshed = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(actor.id).first<UserRow>();
    if (!refreshed) return fail('Не удалось обновить пароль.', 500);
    return json(await issue(refreshed, env));
  }
  if (action === 'email-change-request') {
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите повторно.', 401);
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
    if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
    if (email === actor.email.trim().toLowerCase()) return fail('Это уже email вашего аккаунта.');
    if (env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) return fail('Этот адрес зарезервирован для администратора.', 403);
    const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first<{id:string}>();
    if (exists) return fail('Этот email уже используется другим аккаунтом.', 409);
    if (!env.RESEND_API_KEY || !env.RESEND_FROM) return fail('Подтверждение email пока не настроено на сервере.', 503);
    const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
    const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    const expires = Math.floor(Date.now() / 1000) + 1800;
    await env.USERS_DB.prepare('UPDATE users SET email_change_token_hash = ?, email_change_expires_at = ?, pending_email = ? WHERE id = ?').bind(tokenHash, expires, email, actor.id).run();
    const origin = (env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
    const verifyUrl = origin + '/#email-change=' + encodeURIComponent(token);
    const sent = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.RESEND_FROM, to: [email], subject: 'Подтверждение нового email Katoba', text: 'Подтвердите новый адрес для Katoba по ссылке (действует 30 минут): ' + verifyUrl, html: '<p>Подтвердите новый адрес для Katoba. Ссылка действует 30 минут:</p><p><a href="' + verifyUrl + '">Подтвердить email</a></p>' }) });
    if (!sent.ok) return fail('Не удалось отправить письмо. Проверьте настройки почтового сервиса.', 502);
    return json({ message: 'Отправили письмо на новый адрес. Перейдите по ссылке, чтобы подтвердить смену email.' });
  }
  if (action === 'email-change-confirm') {
    const token = typeof body.token === 'string' ? body.token : '';
    if (token.length < 40 || token.length > 100) return fail('Ссылка подтверждения некорректна или истекла.');
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
    const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
    const actor = await env.USERS_DB.prepare('SELECT id,pending_email FROM users WHERE email_change_token_hash = ? AND email_change_expires_at > ?').bind(tokenHash, Math.floor(Date.now() / 1000)).first<{id:string;pending_email:string|null}>();
    if (!actor?.pending_email) return fail('Ссылка подтверждения некорректна или истекла.');
    try {
      await env.USERS_DB.prepare('UPDATE users SET email = pending_email, pending_email = NULL, email_change_token_hash = NULL, email_change_expires_at = NULL, auth_version = auth_version + 1 WHERE id = ?').bind(actor.id).run();
    } catch { return fail('Этот email уже используется другим аккаунтом.', 409); }
    return json({ message: 'Email изменён. Войдите в Katoba с новым адресом.' });
  }
  if (action === 'google-unlink') {
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите повторно.', 401);
    if (!actor.google_sub) return fail('Google уже отвязан от аккаунта.', 409);
    // Keep an alternative sign-in method so the user cannot lock themselves out.
    if (!actor.password_hash) return fail('Сначала создайте пароль в настройках профиля, чтобы сохранить альтернативный способ входа.', 409);
    await env.USERS_DB.prepare('UPDATE users SET google_sub = NULL, auth_version = auth_version + 1 WHERE id = ? AND google_sub = ?').bind(actor.id, actor.google_sub).run();
    const refreshed = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(actor.id).first<UserRow>();
    if (!refreshed || refreshed.google_sub) return fail('Не удалось отвязать Google. Повторите попытку.', 409);
    return json(await issue(refreshed, env));
  }
  if (action === 'google-link') {
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите в Katoba по email и паролю, затем повторите привязку.', 401);
    if (!env.GOOGLE_CLIENT_ID) return fail('Вход через Google ещё не настроен.', 503);
    const credential = typeof body.credential === 'string' ? body.credential : '';
    if (!credential || credential.length > 10000) return fail('Не получен токен Google.');
    const response = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(credential)}`);
    if (!response.ok) return fail('Не удалось подтвердить токен Google.', 401);
    const claims: any = await response.json();
    if (claims.aud !== env.GOOGLE_CLIENT_ID || !['accounts.google.com','https://accounts.google.com'].includes(claims.iss) || claims.email_verified !== 'true' || !claims.sub || !claims.email) return fail('Токен Google не прошёл проверку.', 401);
    const googleEmail = String(claims.email).trim().toLowerCase();
    if (googleEmail !== actor.email.trim().toLowerCase()) return fail('Email Google не совпадает с email вашего аккаунта Katoba.', 409);
    if (actor.google_sub && actor.google_sub !== String(claims.sub)) return fail('К аккаунту Katoba уже привязан другой Google-аккаунт. Обратитесь в поддержку.', 409);
    const linked = await env.USERS_DB.prepare('SELECT id,email FROM users WHERE google_sub = ?').bind(String(claims.sub)).first<{id:string;email:string}>();
    if (linked && linked.id !== actor.id) return fail('Этот Google-аккаунт уже привязан к другому аккаунту Katoba.', 409);
    if (!actor.google_sub) {
      await env.USERS_DB.prepare('UPDATE users SET google_sub = ? WHERE id = ? AND (google_sub IS NULL OR google_sub = ?)').bind(String(claims.sub), actor.id, String(claims.sub)).run();
    }
    const refreshed = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE id = ?').bind(actor.id).first<UserRow>();
    if (!refreshed || refreshed.google_sub !== String(claims.sub)) return fail('Не удалось сохранить привязку Google. Повторите попытку.', 409);
    return json({ linked: true, user: publicUser(refreshed, env) });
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
    let user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,auth_version,premium_until,premium_lifetime FROM users WHERE google_sub = ?').bind(String(claims.sub)).first<UserRow>();
    let created = false;
    if (!user) {
      const byEmail = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,premium_until,premium_lifetime FROM users WHERE email = ?').bind(email).first<UserRow>();
      if (byEmail) {
        // Never attach a Google identity to an existing account solely by matching email.
        // This prevents account takeover where the existing account is password-based or owner/admin.
        return fail('Этот email уже зарегистрирован. Войдите в существующий аккаунт; привязка Google пока не поддерживается.', 409);
      } else {
        const id = crypto.randomUUID(); const profile = body.profile && typeof body.profile === 'object' && JSON.stringify(body.profile).length <= 500000 ? JSON.stringify(body.profile) : null;
        try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,google_sub,profile_json) VALUES (?,?,?,?,?)').bind(id,email,name,String(claims.sub),profile).run(); created = true; }
        catch { return fail('Аккаунт с таким email уже существует. Войдите по email и паролю.',409); }
        user = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,premium_until,premium_lifetime FROM users WHERE id = ?').bind(id).first<UserRow>();
      }
    }
    if (!user) return fail('Не удалось войти через Google.',500);
    if (created) await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,'account_created','Регистрация через Google',0).run();
    await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),user.id,'login','Google',0).run();
    return json({ ...(await issue(user, env)), created });
  }
  if (action === 'admin-users-list' || action === 'admin-user-role' || action === 'admin-audit-list' || action === 'admin-content-load' || action === 'admin-content-publish' || action === 'admin-announcement-get' || action === 'admin-announcement-save' || action === 'admin-announcement-clear' || action === 'admin-premium-set' || action === 'admin-user-sessions-reset' || action === 'admin-user-permissions-get' || action === 'admin-user-permissions-set' || action === 'admin-user-delete' || action === 'admin-panel-access-check' || action === 'admin-user-create' || action === 'admin-user-details' || action === 'admin-password-reset-request' || action === 'admin-pin-status' || action === 'admin-pin-verify' || action === 'admin-pin-set') {
    if (!env.ADMIN_EMAIL) return fail('Администратор не настроен: задайте ADMIN_EMAIL в окружении Worker.', 503);
    const actor = await authUser(request, env);
    if (!actor) return fail('Сессия истекла. Войдите снова.', 401);
    const isOwner = actor.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase();
    const permissionIds = ['admin_panel_access','manage_users','manage_roles','manage_permissions','delete_users','manage_premium','reset_sessions','view_audit','manage_content','publish_content','manage_announcements','manage_storage'];
    const roleDefaults: Record<string, string[]> = {
      'ученик': [],
      'редактор': ['admin_panel_access','manage_content','publish_content'],
      'администратор': permissionIds.filter(id => !['manage_roles','manage_permissions','delete_users'].includes(id)),
      'владелец': permissionIds,
    };
    const permissionForAction: Record<string, string> = {
      'admin-users-list':'manage_users','admin-user-role':'manage_roles','admin-audit-list':'view_audit',
      'admin-content-load':'manage_content','admin-content-publish':'publish_content',
      'admin-announcement-get':'manage_announcements','admin-announcement-save':'manage_announcements','admin-announcement-clear':'manage_announcements',
      'admin-premium-set':'manage_premium','admin-user-sessions-reset':'reset_sessions',
      'admin-user-permissions-get':'manage_permissions','admin-user-permissions-set':'manage_permissions','admin-user-delete':'delete_users','admin-panel-access-check':'admin_panel_access','admin-pin-status':'admin_panel_access','admin-pin-verify':'admin_panel_access','admin-pin-set':'admin_panel_access','admin-user-create':'manage_users','admin-user-details':'manage_users','admin-password-reset-request':'manage_users',
    };
    const effectivePermission = async (user: UserRow, permissionId: string): Promise<boolean> => {
      if (env.ADMIN_EMAIL && user.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return true;
      if (!permissionIds.includes(permissionId)) return false;
      const defaults = roleDefaults[roleRu(user.role)] ?? [];
      const overrideRaw = env.ADMIN_KV ? await env.ADMIN_KV.get('katoba:user-permissions:' + user.id) : null;
      let override: { allow?: string[]; deny?: string[] } = {};
      try { override = overrideRaw ? JSON.parse(overrideRaw) : {}; } catch { return false; }
      if (Array.isArray(override.deny) && override.deny.includes(permissionId)) return false;
      if (Array.isArray(override.allow) && override.allow.includes(permissionId)) return true;
      return defaults.includes(permissionId);
    };
    const requiredPermission = permissionForAction[action];
    if (requiredPermission && !await effectivePermission(actor, requiredPermission)) return fail('Недостаточно прав для этого действия.', 403);
    if (['admin-user-role','admin-user-permissions-set','admin-user-delete','admin-user-details','admin-password-reset-request'].includes(action) && !isOwner) return fail('Это действие доступно только владельцу Katoba.', 403);
    if (action === 'admin-password-reset-request') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) return fail('Не указан аккаунт для сброса пароля.');
      if (!env.RESEND_API_KEY || !env.RESEND_FROM) return fail('Восстановление по email не настроено: проверьте RESEND_API_KEY и RESEND_FROM.',503);
      const target = await env.USERS_DB.prepare('SELECT id,email,name,password_hash FROM users WHERE id = ?').bind(userId).first<{id:string;email:string;name:string;password_hash:string|null}>();
      if (!target) return fail('Пользователь не найден.',404);
      if (!target.password_hash) return fail('У этого аккаунта нет пароля для сброса. Он использует вход через Google.',409);
      const token = b64u(crypto.getRandomValues(new Uint8Array(32)));
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(token)));
      const tokenHash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
      const expires = Math.floor(Date.now() / 1000) + 1800;
      await env.USERS_DB.prepare('UPDATE users SET reset_token_hash = ?, reset_expires_at = ? WHERE id = ?').bind(tokenHash, expires, target.id).run();
      const origin = (env.APP_URL || new URL(request.url).origin).replace(/\/$/, '');
      const resetUrl = origin + '/#auth-reset=' + encodeURIComponent(token);
      const safeName = target.name.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] || ch));
      let sent: Response;
      try {
        sent = await fetch('https://api.resend.com/emails', { method:'POST', headers:{ Authorization:'Bearer '+env.RESEND_API_KEY, 'Content-Type':'application/json' }, body:JSON.stringify({ from:env.RESEND_FROM, to:[target.email], subject:'Восстановление пароля Katoba', text:'Здравствуйте, '+target.name+'! Ссылка действует 30 минут: '+resetUrl+'\nЕсли вы не запрашивали восстановление, проигнорируйте письмо.', html:'<p>Здравствуйте, '+safeName+'!</p><p>Ссылка для смены пароля действует 30 минут:</p><p><a href="'+resetUrl+'">Восстановить пароль Katoba</a></p><p>Если вы не запрашивали восстановление, проигнорируйте письмо.</p>' }) });
      } catch {
        await env.USERS_DB.prepare('UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?').bind(target.id).run();
        return fail('Почтовый сервис недоступен. Повторите попытку позже.',502);
      }
      if (!sent.ok) {
        await env.USERS_DB.prepare('UPDATE users SET reset_token_hash = NULL, reset_expires_at = NULL WHERE id = ?').bind(target.id).run();
        return fail('Почтовый сервис отклонил отправку. Проверьте настройки Resend.',502);
      }
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'password_reset_requested',target.id,target.email,null,'email_sent').run();
      return json({sent:true,message:'Письмо со ссылкой для сброса пароля отправлено на '+target.email+'. Ссылка действует 30 минут.'});
    }
    if (action === 'admin-panel-access-check') return json({ allowed: true });
    if (action === 'admin-pin-status') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      return json({ configured: Boolean(await env.ADMIN_KV.get('katoba:admin:shared-pin')), isOwner });
    }
    if (action === 'admin-pin-verify') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const pin = typeof body.pin === 'string' ? body.pin : '';
      if (pin.length < 4 || pin.length > 128) return fail('Введите общий пароль админ-панели.');
      const lockKey = 'katoba:admin:shared-pin:attempts:' + actor.id;
      let state: { count?: number; until?: number } = {};
      try { state = JSON.parse((await env.ADMIN_KV.get(lockKey)) || '{}'); } catch { state = {}; }
      if (Number(state.until) > Date.now()) return fail('Слишком много попыток. Попробуйте позже.', 429);
      const stored = await env.ADMIN_KV.get('katoba:admin:shared-pin');
      if (!stored) return fail('Общий пароль ещё не установлен владельцем.', 409);
      const valid = await verifyPassword(pin, stored);
      if (!valid) {
        const count = Number(state.count || 0) + 1;
        await env.ADMIN_KV.put(lockKey, JSON.stringify(count >= 5 ? { count: 0, until: Date.now() + 60000 } : { count, until: 0 }));
        return fail('Неверный общий пароль.', 401);
      }
      await env.ADMIN_KV.delete(lockKey);
      return json({ valid: true });
    }
    if (action === 'admin-pin-set') {
      if (!isOwner) return fail('Установить или изменить общий пароль может только владелец Katoba.', 403);
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const pin = typeof body.pin === 'string' ? body.pin : '';
      if (pin.length < 8 || pin.length > 128) return fail('Общий пароль должен содержать от 8 до 128 символов.');
      await env.ADMIN_KV.put('katoba:admin:shared-pin', await passwordHash(pin));
      return json({ saved: true });
    }
    if (action === 'admin-content-load') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const stored = await env.ADMIN_KV.get('katoba:published-content');
      if (!stored) return json({ content: null });
      try { return json({ content: JSON.parse(stored) }); } catch { return fail('Опубликованное содержимое в KV повреждено.', 500); }
    }
    if (action === 'admin-content-publish') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const content = body.content;
      if (!content || typeof content !== 'object' || Array.isArray(content) || !Array.isArray(content.courses) || !Array.isArray(content.levels) || !Array.isArray(content.lessons) || !Array.isArray(content.questions)) return fail('Структура содержимого не прошла проверку.');
      const serialized = JSON.stringify(content);
      if (serialized.length > 1_000_000) return fail('Размер содержимого превышает лимит 1 МБ.', 413);
      await env.ADMIN_KV.put('katoba:published-content', serialized);
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'content_published','katoba:published-content','Общий контент Katoba',null,'published').run();
      return json({ saved: true, bytes: serialized.length, savedAt: new Date().toISOString() });
    }
    if (action === 'admin-announcement-get') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const stored = await env.ADMIN_KV.get('katoba:announcement');
      if (!stored) return json({ announcement: null });
      try { return json({ announcement: JSON.parse(stored) }); } catch { return fail('Объявление в KV повреждено.', 500); }
    }
    if (action === 'admin-announcement-save') {
      if (!env.ADMIN_KV) return fail('Облачное хранилище не подключено.', 503);
      const title = typeof body.title === 'string' ? body.title.trim() : '';
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const active = body.active === true;
      if (title.length < 1 || title.length > 120) return fail('Заголовок должен содержать от 1 до 120 символов.');
      if (message.length < 1 || message.length > 2000) return fail('Текст объявления должен содержать от 1 до 2000 символов.');
      const announcement = { title, message, active, updatedAt: new Date().toISOString(), updatedBy: actor.email };
      await env.ADMIN_KV.put('katoba:announcement', JSON.stringify(announcement));
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,active?'announcement_published':'announcement_deactivated','katoba:announcement','Объявление Katoba',null,active?'active':'inactive').run();
      return json({ saved: true, announcement });
    }
    if (action === 'admin-announcement-clear') {
      if (!env.ADMIN_KV || !env.ADMIN_KV.delete) return fail('Облачное хранилище не подключено.', 503);
      await env.ADMIN_KV.delete('katoba:announcement');
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'announcement_deleted','katoba:announcement','Объявление Katoba',null,'deleted').run();
      return json({ saved: true });
    }
    if (action === 'admin-users-list') {
      const rows = await env.USERS_DB.prepare('SELECT id,email,name,role,created_at,premium_until,premium_lifetime FROM users ORDER BY created_at DESC LIMIT 500').bind().run();
      const users = (rows.results ?? []).map((user: any) => ({ ...user, role: env.ADMIN_EMAIL && String(user.email ?? '').toLowerCase() === env.ADMIN_EMAIL.toLowerCase() ? 'владелец' : roleRu(String(user.role ?? 'ученик')), premium: Number(user.premium_lifetime ?? 0) === 1 || Number(user.premium_until ?? 0) > Math.floor(Date.now() / 1000) }));
      return json({ users, total: users.length, isOwner });
    }
    if (action === 'admin-user-create') {
      const name = typeof body.name === 'string' ? body.name.trim() : '';
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      const requestedRole = typeof body.role === 'string' ? body.role : 'ученик';
      if (name.length < 2 || name.length > 80) return fail('Имя должно содержать от 2 до 80 символов.');
      if (!/^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$/.test(email) || email.length > 254) return fail('Введите корректный email.');
      if (password.length < 8 || password.length > 128) return fail('Пароль должен содержать от 8 до 128 символов.');
      if (!['ученик','редактор','администратор'].includes(requestedRole)) return fail('Недопустимая роль.');
      if (!isOwner && requestedRole !== 'ученик') return fail('Администратор может создавать только аккаунты учеников.',403);
      if (env.ADMIN_EMAIL && email === env.ADMIN_EMAIL.trim().toLowerCase()) return fail('Email владельца зарезервирован.',403);
      const exists = await env.USERS_DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
      if (exists) return fail('Аккаунт с таким email уже существует.',409);
      const id = crypto.randomUUID(); const hashed = await passwordHash(password);
      try { await env.USERS_DB.prepare('INSERT INTO users (id,email,name,password_hash,role) VALUES (?,?,?,?,?)').bind(id,email,name,hashed,requestedRole === 'ученик' ? 'student' : requestedRole === 'редактор' ? 'editor' : 'admin').run(); }
      catch { return fail('Не удалось создать аккаунт. Возможно, email уже используется.',409); }
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'user_created',id,email,null,requestedRole).run();
      await env.USERS_DB.prepare('INSERT INTO user_activity (id,user_id,event_type,details,duration_seconds) VALUES (?,?,?,?,?)').bind(crypto.randomUUID(),id,'account_created','Создан через админ-панель',0).run();
      return json({saved:true,user:{id,email,name,role:requestedRole,hasPassword:true,googleLinked:false}},201);
    }
    if (action === 'admin-user-details') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) return fail('Укажите пользователя.');
      const target = await env.USERS_DB.prepare('SELECT id,email,name,password_hash,google_sub,profile_json,role,created_at,premium_until,premium_lifetime FROM users WHERE id = ?').bind(userId).first<any>();
      if (!target) return fail('Пользователь не найден.',404);
      let profile: any = {};
      try { profile = target.profile_json ? JSON.parse(target.profile_json) : {}; } catch { profile = { profileDataUnavailable: true }; }
      const stats = await env.USERS_DB.prepare("SELECT COUNT(*) AS events, SUM(CASE WHEN event_type='login' THEN 1 ELSE 0 END) AS logins, SUM(duration_seconds) AS duration_seconds, MAX(created_at) AS last_seen FROM user_activity WHERE user_id = ?").bind(userId).first<any>();
      const events = await env.USERS_DB.prepare("SELECT event_type,details,duration_seconds,created_at FROM user_activity WHERE user_id = ? AND event_type IN ('login','logout') ORDER BY created_at DESC LIMIT 100").bind(userId).run();
      const rawPermissions = env.ADMIN_KV ? await env.ADMIN_KV.get('katoba:user-permissions:' + userId) : null;
      let permissionOverride: {allow:string[];deny:string[]} = {allow:[],deny:[]};
      try {
        const parsed = rawPermissions ? JSON.parse(rawPermissions) : {};
        permissionOverride = {
          allow: Array.isArray(parsed.allow) ? parsed.allow.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)) : [],
          deny: Array.isArray(parsed.deny) ? parsed.deny.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)) : [],
        };
      } catch { return fail('Индивидуальные права пользователя повреждены.',500); }
      const targetRole = target.email.toLowerCase()===env.ADMIN_EMAIL.toLowerCase()?'владелец':roleRu(target.role);
      const rolePermissions = roleDefaults[targetRole] ?? [];
      return json({
        user:{id:target.id,email:target.email,name:target.name,role:target.email.toLowerCase()===env.ADMIN_EMAIL.toLowerCase()?'владелец':roleRu(target.role),created_at:target.created_at,hasPassword:Boolean(target.password_hash),googleLinked:Boolean(target.google_sub),premium:Number(target.premium_lifetime??0)===1||Number(target.premium_until??0)>Math.floor(Date.now()/1000),premium_until:target.premium_until,premium_lifetime:Number(target.premium_lifetime??0)===1,phone:typeof profile.phone==='string'?profile.phone:null,country:typeof profile.country==='string'?profile.country:null},
        permissions:{...permissionOverride,rolePermissions},
        profile:{
          level:typeof profile.level==='string'?profile.level:null,
          daysCount:Array.isArray(profile.days)?profile.days.length:0,
          doneCount:Array.isArray(profile.done)?profile.done.length:0,
          reviewCount:Array.isArray(profile.review)?profile.review.length:0,
          mistakesCount:Array.isArray(profile.mistakes)?profile.mistakes.length:0,
          attempts:Array.isArray(profile.attempts)?profile.attempts.slice(-10).map((item:any)=>({id:typeof item?.id==='string'?item.id:undefined,mode:typeof item?.mode==='string'?item.mode:undefined,level:typeof item?.level==='string'?item.level:undefined,score:Number.isFinite(item?.score)?item.score:0,total:Number.isFinite(item?.total)?item.total:0,at:typeof item?.at==='string'?item.at:undefined})):[],
        },
        stats:{events:Number(stats?.events??0),logins:Number(stats?.logins??0),duration_seconds:Number(stats?.duration_seconds??0),last_seen:stats?.last_seen??null},
        activity:events.results??[]
      });
    }
    if (action === 'admin-user-permissions-get' || action === 'admin-user-permissions-set') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) return fail('Укажите пользователя.');
      const target = await env.USERS_DB.prepare('SELECT id,email,role FROM users WHERE id = ?').bind(userId).first<{id:string;email:string;role:string}>();
      if (!target) return fail('Пользователь не найден.',404);
      if (target.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return fail('Права владельца нельзя изменять.',403);
      if (action === 'admin-user-permissions-get') {
        const raw = env.ADMIN_KV ? await env.ADMIN_KV.get('katoba:user-permissions:' + userId) : null;
        let permissions: {allow:string[];deny:string[]} = {allow:[],deny:[]};
        try { const parsed = raw ? JSON.parse(raw) : {}; permissions = {allow:Array.isArray(parsed.allow) ? parsed.allow.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)) : [],deny:Array.isArray(parsed.deny) ? parsed.deny.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)) : []}; }
        catch { return fail('Индивидуальные права повреждены.',500); }
        return json({userId,role:roleRu(target.role),permissions,rolePermissions:roleDefaults[roleRu(target.role)] ?? []});
      }
      if (!env.ADMIN_KV) return fail('Для индивидуальных прав необходимо подключить ADMIN_KV.',503);
      const allow = Array.isArray(body.allow) ? [...new Set(body.allow.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)))] : [];
      const deny = Array.isArray(body.deny) ? [...new Set(body.deny.filter((x:unknown):x is string=>typeof x==='string' && permissionIds.includes(x)))].filter((x):x is string=>typeof x==='string' && !allow.includes(x)) : [];
      if (allow.length + deny.length > permissionIds.length) return fail('Список разрешений некорректен.');
      const payload = {allow,deny,updatedAt:new Date().toISOString(),updatedBy:actor.email};
      await env.ADMIN_KV.put('katoba:user-permissions:' + userId,JSON.stringify(payload));
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'user_permissions_changed',target.id,target.email,null,JSON.stringify({allow,deny})).run();
      return json({saved:true,userId,permissions:{allow,deny}});
    }
    if (action === 'admin-user-delete') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId || body.confirm !== true) return fail('Подтвердите удаление аккаунта.');
      const target = await env.USERS_DB.prepare('SELECT id,email,role FROM users WHERE id = ?').bind(userId).first<{id:string;email:string;role:string}>();
      if (!target) return fail('Пользователь не найден.',404);
      if (target.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return fail('Удаление аккаунта владельца запрещено.',403);
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'user_deleted',target.id,target.email,roleRu(target.role),'deleted').run();
      try { await env.USERS_DB.prepare('DELETE FROM users WHERE id = ?').bind(userId).run(); }
      catch { return fail('Не удалось удалить пользователя: у аккаунта есть связанные данные. Требуется безопасное удаление связанных записей.',409); }
      if (env.ADMIN_KV) await env.ADMIN_KV.delete('katoba:user-permissions:' + userId);
      return json({saved:true,userId,deleted:true});
    }
    if (action === 'admin-user-sessions-reset') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      if (!userId) return fail('Укажите аккаунт для сброса сессий.');
      const target = await env.USERS_DB.prepare('SELECT id,email FROM users WHERE id = ?').bind(userId).first<{id:string;email:string}>();
      if (!target) return fail('Пользователь не найден.',404);
      if (target.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return fail('Сессии владельца защищены и не могут быть сброшены через админ-панель.',403);
      await env.USERS_DB.prepare('UPDATE users SET auth_version = auth_version + 1 WHERE id = ?').bind(userId).run();
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'user_sessions_reset',target.id,target.email,null,'sessions_invalidated').run();
      return json({saved:true,userId,sessionsInvalidated:true});
    }
    if (action === 'admin-audit-list') {
      const rows = await env.USERS_DB.prepare('SELECT id,actor_email,action,target_id,target_email,old_role,new_role,created_at FROM admin_audit_log ORDER BY created_at DESC LIMIT 300').bind().run();
      return json({ entries: rows.results ?? [], total: (rows.results ?? []).length });
    }
    if (action === 'admin-premium-set') {
      const userId = typeof body.userId === 'string' ? body.userId.trim() : '';
      const premiumAction = body.premiumAction;
      if (!userId || !['grant','lifetime','revoke'].includes(premiumAction)) return fail('Укажите аккаунт и допустимое действие Premium.');
      const target = await env.USERS_DB.prepare('SELECT id,email FROM users WHERE id = ?').bind(userId).first<{id:string;email:string}>();
      if (!target) return fail('Пользователь не найден.',404);
      if (target.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase() && (!isOwner || target.id !== actor.id)) return fail('Premium владельца может изменять только сам владелец.',403);
      const now = Math.floor(Date.now() / 1000);
      if (premiumAction === 'grant') {
        const days = Number(body.days);
        if (!Number.isInteger(days) || days < 1 || days > 3650) return fail('Срок Premium должен быть от 1 до 3650 дней.');
        const current = await env.USERS_DB.prepare('SELECT premium_until,premium_lifetime FROM users WHERE id = ?').bind(userId).first<{premium_until:number|null;premium_lifetime:number}>();
        if (Number(current?.premium_lifetime ?? 0) === 1) return fail('У пользователя уже действует бессрочный Premium. Сначала отзовите его.',409);
        const base = Math.max(now, Number(current?.premium_until ?? 0));
        const until = base + days * 86400;
        await env.USERS_DB.prepare('UPDATE users SET premium_until = ?, premium_lifetime = 0 WHERE id = ?').bind(until,userId).run();
        await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'premium_granted',target.id,target.email,null,String(days)+' дней').run();
        return json({saved:true,premium:true,premiumUntil:until,premiumLifetime:false});
      }
      if (premiumAction === 'lifetime') {
        await env.USERS_DB.prepare('UPDATE users SET premium_until = NULL, premium_lifetime = 1 WHERE id = ?').bind(userId).run();
        await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'premium_lifetime_granted',target.id,target.email,null,'бессрочно').run();
        return json({saved:true,premium:true,premiumUntil:null,premiumLifetime:true});
      }
      await env.USERS_DB.prepare('UPDATE users SET premium_until = NULL, premium_lifetime = 0 WHERE id = ?').bind(userId).run();
      await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'premium_revoked',target.id,target.email,null,'отозван').run();
      return json({saved:true,premium:false,premiumUntil:null,premiumLifetime:false});
    }
    const id = typeof body.userId === 'string' ? body.userId.trim() : '';
    const role = body.role;
    if (!id || !['ученик','редактор','администратор'].includes(role)) return fail('Укажите пользователя и допустимую роль.');
    const target = await env.USERS_DB.prepare('SELECT id,email FROM users WHERE id = ?').bind(id).first<{id:string;email:string}>();
    if (!target) return fail('Пользователь не найден.', 404);
    if (target.email.toLowerCase() === env.ADMIN_EMAIL.toLowerCase()) return fail('Роль владельца нельзя изменять, включая самим владельцем.', 403);
    const previous = await env.USERS_DB.prepare('SELECT role FROM users WHERE id = ?').bind(id).first<{role:string}>();
    await env.USERS_DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(role, id).run();
    await env.USERS_DB.prepare('INSERT INTO admin_audit_log (id,actor_id,actor_email,action,target_id,target_email,old_role,new_role) VALUES (?,?,?,?,?,?,?,?)').bind(crypto.randomUUID(),actor.id,actor.email,'user_role_changed',target.id,target.email,previous ? roleRu(previous.role) : null,role).run();
    return json({ saved: true, userId: id, role });
  }
  if (action === 'session' || action === 'profile-get') {
    const user = await authUser(request, env); if (!user) return fail('Сессия истекла. Войдите снова.',401);
    return json({ user: publicUser(user, env), profile: user.profile_json ? JSON.parse(user.profile_json) : null });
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
