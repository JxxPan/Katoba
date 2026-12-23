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
