// Run against a local production build. These requests read public pages or exercise signed-out access.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pages } from '../src/pages.mjs';
import { accountsBasePath, accountsPath } from '../accounts/path.mjs';

const origin = new URL(process.env.PRESSZILA_TEST_URL || 'http://127.0.0.1:3000');
const get = (path) => fetch(new URL(path, origin), { redirect: 'manual' });

for (const file of Object.keys(pages)) {
  const path = file === 'index.html' ? '/' : '/' + file;
  const page = await get(path);
  assert.equal(page.status, 200, path);
  const expected = await readFile(new URL('../dist/' + file, import.meta.url), 'utf8');
  assert.ok((await page.text()) === expected, 'Unexpected content for ' + path);
}

const entry = await get(accountsBasePath);
assert.equal(entry.status, 307);
assert.equal(new URL(entry.headers.get('location'), origin).pathname, accountsPath('/admin'));

const signIn = await get(accountsPath('/admin'));
assert.equal(signIn.status, 200);
assert.match(signIn.headers.get('x-robots-tag'), /noindex/);
const html = await signIn.text();
assert.ok(html.includes('Company admin sign-in'), 'Missing company sign-in form');
assert.ok(html.includes(accountsPath('/owner-setup')));
const scripts = Array.from(html.matchAll(/<script[^>]* src="([^"]+)"/g), match => match[1]);
assert.ok(scripts.length > 0);
for (const path of scripts) {
  assert.ok(path.startsWith(accountsPath('/_next/')), path);
  assert.equal((await get(path)).status, 200, path);
}

for (const path of ['/api/books','/api/documents?id=missing','/api/team/history']) {
  assert.equal((await get(accountsPath(path))).status, 401, path);
  assert.equal((await get(path)).status, 404, path);
}
for (const path of ['/brand/presszila-mark-v1.png','/fonts/DejaVuSans.ttf']) {
  assert.equal((await get(accountsPath(path))).status, 200, path);
}
console.log('Verified public website pages, Accounts sign-in, protected routes, and assets.');
