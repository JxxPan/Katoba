import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('ad slots stay disabled unless explicit Vite flag is true', async () => {
  const component = await read('../src/components/AdSlot.tsx');
  assert.match(component, /VITE_KATOBA_ADS_ENABLED === 'true'/);
  assert.match(component, /if \(!ADS_ENABLED \|\| premium\) return null/);
  assert.match(component, /aria-label="Рекламный блок"/);
});

test('approved Monetag tag is injected into document head, not body', async () => {
  const component = await read('../src/components/AdSlot.tsx');
  assert.match(component, /MONETAG_ZONE_ID = '12607608'/);
  assert.match(component, /script\.src = 'https:\/\/nap5k\.com\/tag\.min\.js'/);
  assert.match(component, /document\.head\.prepend\(script\)/);
  assert.doesNotMatch(component, /document\.body\.appendChild\(script\)/);
});

test('production deploy cannot be silently disabled by a stale GitHub variable', async () => {
  const workflow = await read('../.github/workflows/deploy-worker.yml');
  assert.match(workflow, /VITE_KATOBA_ADS_ENABLED: 'true'/);
  assert.doesNotMatch(workflow, /vars\.VITE_KATOBA_ADS_ENABLED/);
});

test('ad slots are placed only on home and practice overview', async () => {
  const home = await read('../src/pages/Home.tsx');
  const practice = await read('../src/pages/Practice.tsx');
  assert.match(home, /<AdSlot slot="home-inline"/);
  assert.match(practice, /<AdSlot slot="practice-footer"/);
});

test('Stripe checkout routes and payment UI are removed', async () => {
  const worker = await read('../workers/index.ts');
  const premium = await read('../src/pages/Premium.tsx');
  const readme = await read('../README.md');
  assert.doesNotMatch(worker, /\/api\/billing\/(checkout|webhook)/);
  assert.doesNotMatch(worker, /STRIPE_/);
  assert.doesNotMatch(premium, /Stripe|checkout|Оплатить через/i);
  assert.doesNotMatch(readme, /Stripe|\/api\/billing\//i);
});
