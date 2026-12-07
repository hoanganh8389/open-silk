// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-141 — the page loads EVERY web-shell file it imports: the fixed whitelist must serve every file in
//   packages/web-shell/dist (i18n-core.js was 404 ⇒ blank page), and must still refuse anything that is not a plain file name. No database.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { core } from '../core.mjs'; // TPL-5: the core is located by core.mjs

process.env.DATABASE_URL ??= 'postgres://no-database@web.invalid/none';
const { Fastify } = await import('../deps.mjs');
const { mountWeb, WS } = await import('../serve.mjs');
const dist = new URL(core('web-shell/dist/'));

test('every web-shell module the page can import is served; nothing else is', async () => {
  const app = Fastify({ logger: false }); mountWeb(app, { mode: 'preview' });
  const files = readdirSync(dist).filter((f) => f.endsWith('.js'));
  assert.ok(files.includes('components.js'), 'web-shell is built');
  const missing = [];
  for (const f of files) if ((await app.inject({ method: 'GET', url: `/web-shell/${f}` })).statusCode !== 200) missing.push(f);
  assert.deepEqual(missing, [], 'every dist file must pass the whitelist');
  // every relative import inside web-shell resolves to a served file
  const imports = files.flatMap((f) => [...readFileSync(new URL(f, dist), 'utf8').matchAll(/from\s+['"]\.\/([^'"]+)['"]/g)].map((m) => m[1]));
  assert.deepEqual([...new Set(imports)].filter((x) => !WS.test(x)), []);
  for (const bad of ['..%2Fpackage.json', 'a.b.js', 'X.js', '.hidden.js', 'x.json']) assert.equal((await app.inject({ method: 'GET', url: `/web-shell/${bad}` })).statusCode, 404, bad);
  await app.close();
});
