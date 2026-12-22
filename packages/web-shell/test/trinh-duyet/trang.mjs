// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:30 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — máy chủ trang thử: phục vụ dist của gói, React UMD và lớp chuyển ES module, mỗi kịch bản một trang.
//   Gói không bundler (ADR-0005) ⇒ trang dùng importmap: react → /shim/react.js, @bizcity/web-shell/<x> → /dist/<x>.js. Chỉ nghe 127.0.0.1.
import { createServer } from 'node:http';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const GOI = path.resolve(here, '../..');
const DIST = path.join(GOI, 'dist');
const require = createRequire(path.join(GOI, 'package.json'));

// lớp chuyển: xuất đủ tên của React đang cài (không liệt kê tay ⇒ thành phần dùng hook mới không vỡ import)
const ten = (obj) => Object.keys(obj).filter((k) => /^[A-Za-z_$][\w$]*$/.test(k) && k !== 'default');
const shimReact = () => `const R = window.React; export default R; export const { ${ten(require('react')).join(', ')} } = R;`;
const shimDom = () => `const D = window.ReactDOM; export default D; export const { ${ten(require('react-dom')).join(', ')} } = D;`;
// jsxs: con là mảng tĩnh ⇒ trải ra createElement (giữ mảng trong props sẽ sinh cảnh báo key giả)
const SHIM_JSX = 'const R = window.React; export const Fragment = R.Fragment; const k = (p, key) => (key === undefined ? p : { ...p, key }); export function jsx(t, p, key) { return R.createElement(t, k(p, key)); } export function jsxs(t, p, key) { const { children, ...rest } = p; return R.createElement(t, k(rest, key), ...children); } export const jsxDEV = jsx;';

/** Đã build dist chưa (test trình duyệt chạy trên dist, như app dùng). */
export const coDist = () => existsSync(path.join(DIST, 'index.js'));

const trangHtml = (ten) => `<!doctype html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${ten}</title>
<script src="/umd/react.js"></script><script src="/umd/react-dom.js"></script>
<script type="importmap">{"imports":{"react":"/shim/react.js","react/jsx-runtime":"/shim/jsx.js","react-dom":"/shim/react-dom.js","@bizcity/web-shell":"/dist/index.js","@bizcity/web-shell/":"/dist/"}}</script>
<style>html,body{margin:0;font-family:Arial,Helvetica,sans-serif}*{caret-color:transparent}*,*::before,*::after{transition:none!important;animation:none!important}</style>
</head><body><div id="app"></div><script type="module" src="/kich-ban/${ten}.js"></script></body></html>`;

/**
 * Mở máy chủ trang thử. `kichBan` = { tên: mã ES module chạy trong trang }. Trả { url(tên), dong() }.
 * Mã kịch bản có sẵn `window.React`, import được `/dist/*.js`; nên đặt `window.__san = true` khi vẽ xong.
 */
export async function moMayChu(kichBan) {
  const tinh = {
    '/umd/react.js': () => readFileSync(path.join(path.dirname(require.resolve('react')), 'umd/react.development.js')),
    '/umd/react-dom.js': () => readFileSync(path.join(path.dirname(require.resolve('react-dom')), 'umd/react-dom.development.js')),
    '/shim/react.js': shimReact, '/shim/react-dom.js': shimDom, '/shim/jsx.js': () => SHIM_JSX,
  };
  const server = createServer((req, res) => {
    const u = decodeURIComponent((req.url ?? '/').split('?')[0]);
    const js = (body) => { res.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'no-store' }); res.end(body); };
    if (u.startsWith('/dist/')) {
      let f = path.join(GOI, u);
      if (!f.endsWith('.js')) f += '.js';
      if (!f.startsWith(DIST + path.sep) || !existsSync(f)) { res.writeHead(404); return res.end(); }
      return js(readFileSync(f));
    }
    if (tinh[u]) return js(tinh[u]());
    const k = /^\/kich-ban\/([\w-]+)\.js$/.exec(u);
    if (k && kichBan[k[1]] !== undefined) return js(kichBan[k[1]]);
    const t = /^\/t\/([\w-]+)$/.exec(u);
    if (t && kichBan[t[1]] !== undefined) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(trangHtml(t[1])); }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  return {
    url: (ten) => `http://127.0.0.1:${port}/t/${ten}`,
    dong: () => new Promise((r) => { server.closeAllConnections?.(); server.close(() => r()); }),
  };
}
