// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-30 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — máy chủ CHẠY THỬ của hai app mẫu (chỉ máy phát triển): migration, khoá dùng thử, gắn action, trang web
// [2026-11-30 08:35 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-62 — phần dựng app chuyển sang app.mjs (test HTTP dùng chung); tệp này chỉ còn trang tĩnh + nghe cổng
/**
 *   pnpm run build
 *   VI_DU_DEV=1 DATABASE_URL=postgres://… node examples/server.mjs        ⇒ http://127.0.0.1:8130
 *
 * Không phải mẫu cho máy thật:
 *   - đăng nhập = MỘT khoá dùng thử sinh mỗi lần chạy (chèn vào trang) — app thật dùng phiên / SSO của nó;
 *   - chỉ nghe 127.0.0.1; thiếu VI_DU_DEV=1 ⇒ không chạy;
 *   - phục vụ tệp tĩnh theo DANH SÁCH cố định (không duyệt thư mục).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

if (process.env.VI_DU_DEV !== '1') { console.error('Máy chủ chạy thử: đặt VI_DU_DEV=1 (chỉ dùng trên máy phát triển).'); process.exit(2); }
if (!process.env.DATABASE_URL) { console.error('Thiếu DATABASE_URL (CSDL thử, sẽ áp migration lõi + app mẫu).'); process.exit(2); }

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..');
const { buildViDuApp } = await import('./app.mjs');
const { app, key, viewerKey } = await buildViDuApp({ log: (m) => console.log(`migration: ${m}`) });

// Trang web: danh sách tệp cố định
const UMD = (pkg, f) => path.join(root, 'node_modules', '.pnpm', pkg === 'react' ? 'react@18.3.1' : 'react-dom@18.3.1_react@18.3.1', 'node_modules', pkg, 'umd', f);
const STATIC = {
  '/': [path.join(here, 'web', 'index.html'), 'text/html; charset=utf-8'],
  '/app.mjs': [path.join(here, 'web', 'app.mjs'), 'text/javascript'],
  '/app.css': [path.join(here, 'web', 'app.css'), 'text/css'],
  // [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — thẻ màn Tổng quan (tệp thuần dùng chung với test)
  '/tong-quan.mjs': [path.join(here, 'tong-quan.mjs'), 'text/javascript'],
  // [2026-12-02 08:07 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 — tên bản cài / trục THỬ (dùng chung với máy chủ)
  '/ket-noi.mjs': [path.join(here, 'ket-noi.mjs'), 'text/javascript'],
  '/ket-noi-view.mjs': [path.join(here, 'web', 'ket-noi-view.mjs'), 'text/javascript'],
  '/tokens.css': [path.join(root, 'docs', 'ui', 'mockup-src', 'tokens.css'), 'text/css'],
  // [2026-12-09 11:38 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn Tình trạng nền tảng đọc scoreboard của repo (chỉ đọc, không khoá)
  '/scoreboard.json': [path.join(root, 'docs', 'scoreboard', 'scoreboard.json'), 'application/json'],
  '/vendor/react.js': [UMD('react', 'react.development.js'), 'text/javascript'],
  '/vendor/react-dom.js': [UMD('react-dom', 'react-dom.development.js'), 'text/javascript'],
  '/vendor/react.mjs': [path.join(here, 'web', 'vendor', 'react.mjs'), 'text/javascript'],
  '/vendor/jsx-runtime.mjs': [path.join(here, 'web', 'vendor', 'jsx-runtime.mjs'), 'text/javascript'],
  '/vendor/react-dom-client.mjs': [path.join(here, 'web', 'vendor', 'react-dom-client.mjs'), 'text/javascript'],
};
for (const [url, [file, type]] of Object.entries(STATIC)) {
  app.get(url, async (_req, reply) => {
    let body = readFileSync(file, 'utf8');
    if (url === '/') body = body.replace('__VI_DU_KEY__', key); // chỉ trang của máy chạy thử
    // [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — khoá chỉ xem cho self-check bơm lỗi; không bơm lỗi ⇒ để trống
    if (url === '/') body = body.replace('__VI_DU_KEY_XEM__', viewerKey ?? '');
    return reply.type(type).header('cache-control', 'no-store').send(body);
  });
}
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-141 — chữ số được phép (web-shell i18n-core.js, i18n.js: thiếu ⇒ 404 ⇒ trang trắng); vẫn không dấu chấm / gạch chéo ⇒ không thoát thư mục
const WS = /^[a-z][a-z0-9-]*\.js$/;
app.get('/web-shell/:file', async (req, reply) => {
  const f = req.params.file;
  if (!WS.test(f)) return reply.code(404).send('');
  try { return reply.type('text/javascript').header('cache-control', 'no-store').send(readFileSync(path.join(root, 'packages', 'web-shell', 'dist', f), 'utf8')); }
  catch { return reply.code(404).send(''); }
});

const port = Number(process.env.PORT ?? 8130);
await app.listen({ host: '127.0.0.1', port });
console.log(`App mẫu chạy tại http://127.0.0.1:${port}  ·  khoá dùng thử (chỉ máy này): ${key.slice(0, 9)}…`);
