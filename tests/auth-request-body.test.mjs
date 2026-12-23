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

async function bearerToken(user, secret = 'test-secret') {
  const header = base64url(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const payload = base64url(encoder.encode(JSON.stringify({
    sub: user.id, ver: user.auth_version, iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + 3600,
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
    USERS_DB: mockDb(actor), AUTH_SECRET: secret, GOOGLE_CLIENT_ID: '',
    ADMIN_EMAIL: 'owner@katoba.test', ADMIN_KV: kv,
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
  assert.match(body.error, /роль администратора/i);
});

test('student role is denied access to cloud content loading', async () => {
  const { response, body } = await adminInvoke(makeUser('student'), 'admin-content-load');
  assert.equal(response.status, 403);
  assert.match(body.error, /роль редактора/i);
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
  assert.match(body.error, /роль администратора/i);
});

test('administrator who is not the owner cannot assign user roles', async () => {
  const actor = makeUser('admin', 'admin-not-owner@katoba.test');
  const { response, body } = await adminInvoke(actor, 'admin-user-role', {
    body: { userId: 'target-user', role: 'редактор' },
  });
  assert.equal(response.status, 403);
  assert.match(body.error, /только владелец/i);
});
