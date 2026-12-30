import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const read = (path) => readFile(new URL(path, import.meta.url), 'utf8');

test('header menus close on Escape and return focus', async () => {
  const app = await read('../src/App.tsx');
  assert.match(app, /menuButton\.current\?\.focus\(\)/);
  assert.match(app, /accountButton\.current\?\.focus\(\)/);
  assert.match(app, /className="katoba-skip-link"/);
  assert.match(app, /id="katoba-main"/);
});

test('auth fields submit on Enter but not during IME composition', async () => {
  const auth = await read('../src/pages/Auth.tsx');
  assert.match(auth, /isComposing/);
  assert.match(auth, /onEnter\(confirmReset\)/);
});

test('quiz result is not conveyed by colour alone', async () => {
  const card = await read('../src/components/QuestionCard.tsx');
  assert.match(card, /aria-pressed/);
  assert.match(card, /role="status"/);
});

test('current section follows the view, IME Enter is ignored in Safari', async () => {
  assert.match(await read('../src/App.tsx'), /section === id \\? 'page'/);
  assert.match(await read('../src/pages/Auth.tsx'), /keyCode === 229/);
});

test('reduced motion is respected', async () => {
  assert.match(await read('../src/index.css'), /prefers-reduced-motion:reduce/);
});
