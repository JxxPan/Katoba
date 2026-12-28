import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../functions/api/auth.ts', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
}).outputText;
const authModule = await import(`data:text/javascript;base64,${Buffer.from(compiled).toString('base64')}`);
const onRequestPost = authModule.onRequestPost;
const env = { USERS_DB: {}, AUTH_SECRET: 'test-secret', GOOGLE_CLIENT_ID: '' };

async function invoke(request, overrideEnv = env) {
  const response = await onRequestPost({ request, env: overrideEnv });
  return { response, body: await response.json() };
}

test('auth endpoint rejects when server auth configuration is absent', async () => {
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'login' }),
  }), {});
  assert.equal(response.status, 503);
  assert.match(body.error, /не настроен/i);
});

test('auth endpoint rejects non-POST requests', async () => {
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth'));
  assert.equal(response.status, 405);
  assert.match(body.error, /Метод/i);
});

test('auth endpoint returns 400 for malformed JSON', async () => {
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"action":',
  }));
  assert.equal(response.status, 400);
  assert.match(body.error, /JSON/i);
});

test('auth endpoint rejects JSON values that are not objects', async () => {
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '[]',
  }));
  assert.equal(response.status, 400);
  assert.match(body.error, /JSON-объект/i);
});

test('auth endpoint rejects a request exceeding the limit from Content-Length', async () => {
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': '600001' }, body: '{}',
  }));
  assert.equal(response.status, 413);
  assert.match(body.error, /велик/i);
});

test('auth endpoint rejects oversized streamed body without Content-Length', async () => {
  const oversizedChunk = new Uint8Array(600_001).fill(0x20);
  let cancelled = false;
  const stream = new ReadableStream({
    start(controller) { controller.enqueue(oversizedChunk); },
    cancel() { cancelled = true; },
  });
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: stream, duplex: 'half',
  }));
  assert.equal(response.status, 413);
  assert.match(body.error, /велик/i);
  assert.equal(cancelled, true);
});

test('auth endpoint rejects invalid UTF-8 bytes', async () => {
  const invalidUtf8 = new Uint8Array([0x7b, 0x22, 0x61, 0x22, 0x3a, 0xff, 0x7d]);
  const { response, body } = await invoke(new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: invalidUtf8,
  }));
  assert.equal(response.status, 400);
  assert.match(body.error, /JSON/i);
});

const encoder = new TextEncoder();
const base64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/=/g, '').replaceAll('+', '-').replaceAll('/', '_');

async function bearerToken(user, secret = 'test-secret', expiresAt = Math.floor(Date.now() / 1000) + 3600) {
  const header = base64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = base64url(encoder.encode(JSON.stringify({
    sub: user.id, ver: user.auth_version, iat: Math.floor(Date.now() / 1000),
    exp: expiresAt,
  })));
  const signingInput = `${header}.${payload}`;
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = base64url(new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(signingInput))));
  return `${signingInput}.${signature}`;
}

function makeUser(role, email = `${role}@katoba.test`) {
  return {
    id: `user-${role}`, email, name: role, password_hash: null, google_sub: null,
    profile_json: null, role, auth_version: 0, premium_until: null, premium_lifetime: 0,
  };
}

function mockDb(user) {
  return {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('FROM users WHERE id = ?') && bound[0] === user.id) return user;
          return null;
        },
        async run() { return { success: true, results: [] }; },
      };
      return statement;
    },
  };
}

async function adminInvoke(actor, action, options = {}) {
  const secret = 'test-secret';
  const token = await bearerToken(actor, secret);
  const request = new Request('https://katoba.test/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action, ...(options.body ?? {}) }),
  });
  const kv = options.kv ?? { async get() { return null; }, async put() {}, async delete() {} };
  return invoke(request, {
    USERS_DB: options.db ?? mockDb(actor), AUTH_SECRET: secret, GOOGLE_CLIENT_ID: '',
    ADMIN_EMAIL: 'owner@katoba.test', ADMIN_KV: kv, ...(options.env ?? {}),
  });
}

test('admin actions require a valid authenticated session', async () => {
  const request = new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'admin-users-list' }),
  });
  const { response, body } = await invoke(request, {
    USERS_DB: mockDb(makeUser('student')), AUTH_SECRET: 'test-secret', GOOGLE_CLIENT_ID: '', ADMIN_EMAIL: 'owner@katoba.test',
  });
  assert.equal(response.status, 401);
  assert.match(body.error, /Сессия истекла/i);
});

test('owner can request a password reset for a selected account and the email is sent', async () => {
  const owner = makeUser('owner', 'owner@katoba.test');
  const target = makeUser('student');
  target.password_hash = 'pbkdf2$stored-hash';
  let resetValues = [];
  let auditValues = [];
  const db = { prepare(sql) { let bound=[]; const stmt={bind(...values){bound=values;return stmt;},async first(){if(sql.includes('FROM users WHERE id = ?')) return bound[0]===owner.id?owner:bound[0]===target.id?target:null;return null;},async run(){if(sql.includes('SET reset_token_hash = ?')) resetValues=bound;if(sql.includes('INSERT INTO admin_audit_log'))auditValues=bound;return {success:true,results:[]};}};return stmt;} };
  const originalFetch = globalThis.fetch;
  let mailPayload = null;
  globalThis.fetch = async (_url, options) => { mailPayload = JSON.parse(options.body); return new Response(JSON.stringify({id:'resend-message-id'}),{status:200,headers:{'Content-Type':'application/json'}}); };
  try {
    const { response, body } = await adminInvoke(owner,'admin-password-reset-request',{body:{userId:target.id},db,env:{RESEND_API_KEY:'test-resend-key',RESEND_FROM:'Katoba <noreply@katoba.test>'}});
    assert.equal(response.status,200);
    assert.equal(body.sent,true);
    assert.match(body.message,/student@katoba.test/);
    assert.deepEqual(mailPayload.to,[target.email]);
    assert.match(mailPayload.html,/auth-reset=/);
    assert.equal(resetValues[2],target.id);
    assert.equal(auditValues[3],'password_reset_requested');
    assert.equal(auditValues[4],target.id);
  } finally { globalThis.fetch = originalFetch; }
});

test('administrator who is not owner cannot request password reset for another user', async () => {
  const admin = makeUser('admin','admin@katoba.test');
  const { response, body } = await adminInvoke(admin,'admin-password-reset-request',{body:{userId:'target-user'}});
  assert.equal(response.status,403);
  assert.match(body.error,/только владельцу/i);
});

test('owner password reset reports missing mail configuration instead of success', async () => {
  const owner = makeUser('owner','owner@katoba.test');
  const token = await bearerToken(owner);
  const request = new Request('https://katoba.test/api/auth',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action:'admin-password-reset-request',userId:'target-user'})});
  const { response, body } = await invoke(request,{USERS_DB:mockDb(owner),AUTH_SECRET:'test-secret',GOOGLE_CLIENT_ID:'',ADMIN_EMAIL:'owner@katoba.test'});
  assert.equal(response.status,503);
  assert.match(body.error,/RESEND_API_KEY/i);
});

test('owner can read another user detailed card without exposing password hashes', async () => {
  const owner = makeUser('owner', 'owner@katoba.test');
  const target = makeUser('student');
  target.password_hash = 'pbkdf2$secret-hash-must-never-leak';
  target.google_sub = 'google-sub-123';
  target.profile_json = JSON.stringify({ level: 'N4', days: ['2026-12-01'], done: ['lesson-1'], review: [{id:'r1'}], mistakes: [], attempts: [{id:'a1',level:'N4',mode:'quick',score:8,total:10,at:'2026-12-01T10:00:00Z'}], phone: '+33123456789', country: 'France' });
  const db = { prepare(sql) { let bound=[]; const stmt={bind(...values){bound=values;return stmt;},async first(){if(sql.includes('FROM users WHERE id = ?')) return bound[0]===owner.id?owner:bound[0]===target.id?target:null; if(sql.includes('FROM user_activity')) return {events:4,logins:2,duration_seconds:120,last_seen:'2026-12-01 10:00:00'}; return null;},async run(){if(sql.includes('FROM user_activity')) return {success:true,results:[{event_type:'login',details:'password',duration_seconds:0,created_at:'2026-12-01 10:00:00'}]};return {success:true,results:[]};}};return stmt;} };
  const permissionsKv = { async get(key) { return key === 'katoba:user-permissions:' + target.id ? JSON.stringify({allow:['manage_premium'],deny:['view_audit']}) : null; }, async put() {}, async delete() {} };
  const { response, body } = await adminInvoke(owner, 'admin-user-details', { body: { userId: target.id }, db, kv: permissionsKv });
  assert.equal(response.status, 200);
  assert.equal(body.user.id, target.id);
  assert.equal(body.user.hasPassword, true);
  assert.equal(body.user.googleLinked, true);
  assert.equal(body.user.phone, '+33123456789');
  assert.equal(body.user.country, 'France');
  assert.equal(body.profile.level, 'N4');
  assert.equal(body.profile.attempts[0].score, 8);
  assert.equal(body.stats.logins, 2);
  assert.deepEqual(body.permissions.allow, ['manage_premium']);
  assert.deepEqual(body.permissions.deny, ['view_audit']);
  assert.deepEqual(body.permissions.rolePermissions, []);
  assert.equal(body.stats.duration_seconds, 120);
  assert.equal(body.activity[0].event_type, 'login');
  assert.equal(JSON.stringify(body).includes('secret-hash-must-never-leak'), false);
  assert.equal(JSON.stringify(body).includes('password_hash'), false);
});

test('authenticated logout writes a logout event to user activity', async () => {
  const actor = makeUser('student');
  let inserted = null;
  const db = { prepare(sql) { let bound=[]; const stmt={bind(...values){bound=values;return stmt;},async first(){return actor;},async run(){if(sql.includes('INSERT INTO user_activity')) inserted=bound;return {success:true,results:[]};}};return stmt;} };
  const { response, body } = await adminInvoke(actor, 'logout', { db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true });
  assert.equal(inserted[1], actor.id);
  assert.equal(inserted[2], 'logout');
});

test('heartbeat duration is calculated from server timestamps, not client input', async () => {
  const actor = makeUser('student');
  let inserted = null;
  const db = { prepare(sql) { let bound=[]; const stmt={bind(...values){bound=values;return stmt;},async first(){if(sql.includes('FROM users WHERE id = ?')) return actor; if(sql.includes('julianday')) return {gap_seconds:60}; return null;},async run(){if(sql.includes('INSERT INTO user_activity')) inserted=bound;return {success:true,results:[]};}};return stmt;} };
  const { response, body } = await adminInvoke(actor, 'activity-track', { body: { eventType: 'heartbeat', durationSeconds: 120 }, db });
  assert.equal(response.status, 200);
  assert.equal(body.saved, true);
  assert.equal(inserted[2], 'heartbeat');
  assert.equal(inserted[4], 60);
});

test('administrator cannot read owner-only detailed user cards', async () => {
  const admin = makeUser('admin');
  const { response, body } = await adminInvoke(admin, 'admin-user-details', { body: { userId: admin.id } });
  assert.equal(response.status, 403);
  assert.match(body.error, /только владельцу/i);
});

test('admin endpoints return 503 when ADMIN_EMAIL is not configured', async () => {
  const actor = makeUser('admin');
  const token = await bearerToken(actor);
  const request = new Request('https://katoba.test/api/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ action: 'admin-users-list' }),
  });
  const { response, body } = await invoke(request, { USERS_DB: mockDb(actor), AUTH_SECRET: 'test-secret', GOOGLE_CLIENT_ID: '' });
  assert.equal(response.status, 503);
  assert.match(body.error, /ADMIN_EMAIL/i);
});

test('student role is denied access to administrator user listing', async () => {
  const { response, body } = await adminInvoke(makeUser('student'), 'admin-users-list');
  assert.equal(response.status, 403);
  assert.match(body.error, /недостаточно прав/i);
});

test('student role is denied access to cloud content loading', async () => {
  const { response, body } = await adminInvoke(makeUser('student'), 'admin-content-load');
  assert.equal(response.status, 403);
  assert.match(body.error, /недостаточно прав/i);
});

test('editor role can load published content from KV', async () => {
  const expected = { courses: [], levels: [], lessons: [], questions: [] };
  let requestedKey = '';
  const kv = { async get(key) { requestedKey = key; return JSON.stringify(expected); }, async put() {}, async delete() {} };
  const { response, body } = await adminInvoke(makeUser('editor'), 'admin-content-load', { kv });
  assert.equal(response.status, 200);
  assert.deepEqual(body.content, expected);
  assert.equal(requestedKey, 'katoba:published-content');
});

test('editor role is denied Premium entitlement administration', async () => {
  const { response, body } = await adminInvoke(makeUser('editor'), 'admin-premium-set', {
    body: { userId: 'target-user', premiumAction: 'lifetime' },
  });
  assert.equal(response.status, 403);
  assert.match(body.error, /недостаточно прав/i);
});

test('administrator who is not the owner cannot assign user roles', async () => {
  const actor = makeUser('admin', 'admin-not-owner@katoba.test');
  const { response, body } = await adminInvoke(actor, 'admin-user-role', {
    body: { userId: 'target-user', role: 'редактор' },
  });
  assert.equal(response.status, 403);
  assert.match(body.error, /недостаточно прав/i);
});


test('authenticated profile-save persists the serialized profile to the user row', async () => {
  const actor = makeUser('student');
  let updateSql = '';
  let updateValues = [];
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() { return sql.includes('FROM users WHERE id = ?') && bound[0] === actor.id ? actor : null; },
        async run() {
          if (sql.includes('UPDATE users SET profile_json = ? WHERE id = ?')) {
            updateSql = sql;
            updateValues = bound;
          }
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const profile = { goal: 'JLPT N5', dailyTarget: 15 };
  const { response, body } = await adminInvoke(actor, 'profile-save', { body: { profile }, db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true });
  assert.match(updateSql, /UPDATE users SET profile_json = \? WHERE id = \?/);
  assert.deepEqual(updateValues, [JSON.stringify(profile), actor.id]);
});

test('owner can reset another user sessions and auth_version is incremented', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'target-student', email: 'target@katoba.test' };
  let authVersionTarget = 4;
  let auditWritten = false;
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?') && bound[0] === target.id) return target;
          if (sql.includes('FROM users WHERE id = ?') && bound[0] === owner.id) return owner;
          return null;
        },
        async run() {
          if (sql.includes('UPDATE users SET auth_version = auth_version + 1 WHERE id = ?') && bound[0] === target.id) authVersionTarget += 1;
          if (sql.includes('INSERT INTO admin_audit_log')) auditWritten = true;
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-user-sessions-reset', { body: { userId: target.id }, db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true, userId: target.id, sessionsInvalidated: true });
  assert.equal(authVersionTarget, 5);
  assert.equal(auditWritten, true);
});

test('admin announcement save validates, trims, and persists the announcement to KV', async () => {
  const actor = makeUser('admin');
  let savedKey = '';
  let savedValue = '';
  let auditWritten = false;
  const kv = {
    async get() { return null; },
    async put(key, value) { savedKey = key; savedValue = value; },
    async delete() {},
  };
  const db = {
    prepare(sql) {
      const statement = {
        bind() { return statement; },
        async first() { return actor; },
        async run() { if (sql.includes('INSERT INTO admin_audit_log')) auditWritten = true; return { success: true, results: [] }; },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(actor, 'admin-announcement-save', {
    body: { title: '  Важное обновление  ', message: '  Новые уроки доступны.  ', active: true }, kv, db,
  });
  assert.equal(response.status, 200);
  assert.equal(body.saved, true);
  assert.deepEqual(body.announcement.title, 'Важное обновление');
  assert.deepEqual(body.announcement.message, 'Новые уроки доступны.');
  assert.equal(body.announcement.active, true);
  assert.equal(savedKey, 'katoba:announcement');
  assert.deepEqual(JSON.parse(savedValue), body.announcement);
  assert.equal(auditWritten, true);
});

test('admin announcement clear deletes the KV key and writes an audit entry', async () => {
  const actor = makeUser('admin');
  let deletedKey = '';
  let auditWritten = false;
  const kv = {
    async get() { return null; },
    async put() {},
    async delete(key) { deletedKey = key; },
  };
  const db = {
    prepare(sql) {
      const statement = {
        bind() { return statement; },
        async first() { return actor; },
        async run() { if (sql.includes('INSERT INTO admin_audit_log')) auditWritten = true; return { success: true, results: [] }; },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(actor, 'admin-announcement-clear', { kv, db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true });
  assert.equal(deletedKey, 'katoba:announcement');
  assert.equal(auditWritten, true);
});


test('admin Premium grant rejects invalid duration without changing the entitlement', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'premium-target', email: 'student@katoba.test' };
  let premiumUpdate = false;
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?') && bound[0] === target.id) return target;
          if (sql.includes('SELECT premium_until,premium_lifetime FROM users WHERE id = ?')) return { premium_until: null, premium_lifetime: 0 };
          return owner;
        },
        async run() { if (sql.includes('UPDATE users SET premium_until')) premiumUpdate = true; return { success: true, results: [] }; },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'grant', days: 0 }, db });
  assert.equal(response.status, 400);
  assert.match(body.error, /от 1 до 3650/i);
  assert.equal(premiumUpdate, false);
});

test('owner Premium grant extends from the later of current expiry and now and records audit', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'premium-target', email: 'student@katoba.test' };
  const currentExpiry = Math.floor(Date.now() / 1000) + 10 * 86400;
  let entitlementUpdate = [];
  let auditValues = [];
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?')) return target;
          if (sql.includes('SELECT premium_until,premium_lifetime FROM users WHERE id = ?')) return { premium_until: currentExpiry, premium_lifetime: 0 };
          return owner;
        },
        async run() {
          if (sql.includes('UPDATE users SET premium_until = ?, premium_lifetime = 0')) entitlementUpdate = bound;
          if (sql.includes('INSERT INTO admin_audit_log')) auditValues = bound;
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'grant', days: 30 }, db });
  assert.equal(response.status, 200);
  assert.equal(body.saved, true);
  assert.equal(body.premium, true);
  assert.equal(body.premiumLifetime, false);
  assert.equal(body.premiumUntil, entitlementUpdate[0]);
  assert.ok(entitlementUpdate[0] >= currentExpiry + 30 * 86400);
  assert.deepEqual(entitlementUpdate.slice(1), [target.id]);
  assert.equal(auditValues[3], 'premium_granted');
  assert.equal(auditValues[4], target.id);
  assert.equal(auditValues[7], '30 дней');
});

test('owner Premium lifetime operation clears expiry and writes audit entry', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'premium-target', email: 'student@katoba.test' };
  let entitlementUpdate = [];
  let auditValues = [];
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?')) return target;
          return owner;
        },
        async run() {
          if (sql.includes('UPDATE users SET premium_until = NULL, premium_lifetime = 1')) entitlementUpdate = bound;
          if (sql.includes('INSERT INTO admin_audit_log')) auditValues = bound;
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'lifetime' }, db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true, premium: true, premiumUntil: null, premiumLifetime: true });
  assert.deepEqual(entitlementUpdate, [target.id]);
  assert.equal(auditValues[3], 'premium_lifetime_granted');
  assert.equal(auditValues[4], target.id);
  assert.equal(auditValues[7], 'бессрочно');
});


test('owner Premium revoke clears both expiry and lifetime flag and records audit', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'premium-target', email: 'student@katoba.test' };
  let revokeValues = [];
  let auditValues = [];
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?')) return target;
          return owner;
        },
        async run() {
          if (sql.includes('UPDATE users SET premium_until = NULL, premium_lifetime = 0')) revokeValues = bound;
          if (sql.includes('INSERT INTO admin_audit_log')) auditValues = bound;
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'revoke' }, db });
  assert.equal(response.status, 200);
  assert.deepEqual(body, { saved: true, premium: false, premiumUntil: null, premiumLifetime: false });
  assert.deepEqual(revokeValues, [target.id]);
  assert.equal(auditValues[3], 'premium_revoked');
  assert.equal(auditValues[4], target.id);
  assert.equal(auditValues[7], 'отозван');
});

test('owner cannot extend Premium on an account with lifetime entitlement', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'premium-target', email: 'student@katoba.test' };
  let entitlementUpdate = false;
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?')) return target;
          if (sql.includes('SELECT premium_until,premium_lifetime FROM users WHERE id = ?')) return { premium_until: null, premium_lifetime: 1 };
          return owner;
        },
        async run() { if (sql.includes('UPDATE users SET premium_until')) entitlementUpdate = true; return { success: true, results: [] }; },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'grant', days: 15 }, db });
  assert.equal(response.status, 409);
  assert.match(body.error, /бессрочн/i);
  assert.equal(entitlementUpdate, false);
});

test('owner Premium revoke is safe for an already free account and still audits action', async () => {
  const owner = makeUser('admin', 'owner@katoba.test');
  const target = { id: 'free-target', email: 'free@katoba.test' };
  let revokeValues = [];
  let auditWritten = false;
  const db = {
    prepare(sql) {
      let bound = [];
      const statement = {
        bind(...values) { bound = values; return statement; },
        async first() {
          if (sql.includes('SELECT id,email FROM users WHERE id = ?')) return target;
          return owner;
        },
        async run() {
          if (sql.includes('UPDATE users SET premium_until = NULL, premium_lifetime = 0')) revokeValues = bound;
          if (sql.includes('INSERT INTO admin_audit_log')) auditWritten = true;
          return { success: true, results: [] };
        },
      };
      return statement;
    },
  };
  const { response, body } = await adminInvoke(owner, 'admin-premium-set', { body: { userId: target.id, premiumAction: 'revoke' }, db });
  assert.equal(response.status, 200);
  assert.equal(body.premium, false);
  assert.deepEqual(revokeValues, [target.id]);
  assert.equal(auditWritten, true);
});


test('session endpoint rejects a previously issued token after auth_version changes', async () => {
  const previouslyAuthenticated = makeUser('student');
  const staleToken = await bearerToken(previouslyAuthenticated);
  const currentUser = { ...previouslyAuthenticated, auth_version: previouslyAuthenticated.auth_version + 1 };
  const db = mockDb(currentUser);
  const request = new Request('https://katoba.test/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${staleToken}` },
    body: JSON.stringify({ action: 'session' }),
  });
  const { response, body } = await invoke(request, {
    USERS_DB: db, AUTH_SECRET: 'test-secret', GOOGLE_CLIENT_ID: '',
  });
  assert.equal(response.status, 401);
  assert.match(body.error, /Сессия истекла/i);
});


test('session endpoint rejects a correctly signed but expired JWT', async () => {
  const user = makeUser('student');
  const expiredToken = await bearerToken(user, 'test-secret', Math.floor(Date.now() / 1000) - 60);
  const request = new Request('https://katoba.test/api/auth', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${expiredToken}` },
    body: JSON.stringify({ action: 'session' }),
  });
  const { response, body } = await invoke(request, {
    USERS_DB: mockDb(user), AUTH_SECRET: 'test-secret', GOOGLE_CLIENT_ID: '',
  });
  assert.equal(response.status, 401);
  assert.match(body.error, /Сессия истекла/i);
});
