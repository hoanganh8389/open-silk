// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — static page of personal-assets for both servers (mockup + app): a FIXED list of files, no directory browsing.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { coreRoot } from './core.mjs'; // TPL-5: the core is located by core.mjs

const here = path.dirname(fileURLToPath(import.meta.url));
const root = coreRoot;
const UMD = (pkg, f) => path.join(root, 'node_modules', '.pnpm', pkg === 'react' ? 'react@18.3.1' : 'react-dom@18.3.1_react@18.3.1', 'node_modules', pkg, 'umd', f);
const FILES = {
  '/': [path.join(here, 'web', 'index.html'), 'text/html; charset=utf-8'],
  '/pa.mjs': [path.join(here, 'web', 'pa.mjs'), 'text/javascript'],
  '/app.css': [path.join(here, 'web', 'app.css'), 'text/css'],
  // [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — khung trang chung của mọi app mẫu (một nguồn)
  '/shell.css': [path.join(root, 'examples', 'web', 'app.css'), 'text/css'],
  '/cards.mjs': [path.join(here, 'cards.mjs'), 'text/javascript'],
  '/tokens.css': [path.join(root, 'docs', 'ui', 'mockup-src', 'tokens.css'), 'text/css'],
  '/vendor/react.js': [UMD('react', 'react.development.js'), 'text/javascript'],
  '/vendor/react-dom.js': [UMD('react-dom', 'react-dom.development.js'), 'text/javascript'],
  '/vendor/react.mjs': [path.join(root, 'examples', 'web', 'vendor', 'react.mjs'), 'text/javascript'],
  '/vendor/jsx-runtime.mjs': [path.join(root, 'examples', 'web', 'vendor', 'jsx-runtime.mjs'), 'text/javascript'],
  '/vendor/react-dom-client.mjs': [path.join(root, 'examples', 'web', 'vendor', 'react-dom-client.mjs'), 'text/javascript'],
};
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-141 — digits allowed (web-shell i18n-core.js, i18n.js); still no dot / slash ⇒ no path escape
export const WS = /^[a-z][a-z0-9-]*\.js$/;

/** Mount the page on a Fastify app. mode 'preview' | 'app'; `key` = dev-only API key put into the page (app mode only). */
export function mountWeb(app, { mode, key = '' }) {
  for (const [url, [file, type]] of Object.entries(FILES)) {
    app.get(url, async (_req, reply) => {
      let body = readFileSync(file, 'utf8');
      if (url === '/') body = body.replace('__PA_MODE__', mode).replace('__PA_KEY__', mode === 'app' ? key : '');
      return reply.type(type).header('cache-control', 'no-store').send(body);
    });
  }
  app.get('/web-shell/:file', async (req, reply) => {
    const f = req.params.file;
    if (!WS.test(f)) return reply.code(404).send('');
    try { return reply.type('text/javascript').header('cache-control', 'no-store').send(readFileSync(path.join(root, 'packages', 'web-shell', 'dist', f), 'utf8')); }
    catch { return reply.code(404).send(''); }
  });
}
