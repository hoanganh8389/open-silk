// [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-05B V4 (L-193) — CORS preflight trên đường Runner, Postgres thật:
//   app gắn CORS trong `extend` (như open-ketoan main-uar.ts gắn @fastify/cors) ⇒ hook xác thực của lõi chạy TRƯỚC. Trước sửa: preflight ⇒ 401, giao diện khác origin bị chặn.
//   Sau sửa: preflight (OPTIONS + Access-Control-Request-Method, route bắt-tất-cả `*`) ⇒ tới handler CORS (204). Không lách được: OPTIONS thiếu header ⇒ 401;
//   route OPTIONS app tự khai ⇒ 401; GET mang header preflight ⇒ 401; không có CORS ⇒ 404, không 2xx.
//   Handler `*` dưới đây làm đúng việc của @fastify/cors (preflight: true ⇒ route OPTIONS '*'); repo không mang gói đó.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

await csdlMoi('oc_t_v4_cors');
process.env.LOG_LEVEL = 'error';
const S = await import('../dist/index.js');

const handles = [];
after(async () => { for (const h of handles) await h.close().catch(() => {}); });
const ORIGIN = 'http://localhost:5173';
const pre = (url, extra = {}) => ({ method: 'OPTIONS', url, headers: { origin: ORIGIN, 'access-control-request-method': 'POST', 'access-control-request-headers': 'authorization,content-type', ...extra } });

test('V4 preflight qua đường Runner ⇒ tới CORS của app (204); không lách được xác thực', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev', logger: false, extend: (app) => {
    app.options('*', async (req, reply) => reply.code(204).header('access-control-allow-origin', req.headers.origin).header('access-control-allow-methods', 'GET,POST').header('access-control-allow-headers', 'authorization,content-type').send());
    app.options('/api/v1/v4/own', async () => ({ ok: true, data: { secret: 'app OPTIONS route' } }));
  } });
  handles.push(s);
  for (const url of ['/api/v1/modules', '/api/v1/system/repair/plan', '/mcp']) {
    const r = await s.app.inject(pre(url));
    assert.equal(r.statusCode, 204, `${url}: ${r.body}`);
    assert.equal(r.headers['access-control-allow-origin'], ORIGIN, url);
  }
  const noAcrm = await s.app.inject({ method: 'OPTIONS', url: '/api/v1/modules', headers: { origin: ORIGIN } });
  assert.equal(noAcrm.statusCode, 401, 'OPTIONS không phải preflight ⇒ vẫn xác thực');
  const own = await s.app.inject(pre('/api/v1/v4/own'));
  assert.equal(own.statusCode, 401, 'route OPTIONS app tự khai ⇒ vẫn xác thực');
  const get = await s.app.inject({ method: 'GET', url: '/api/v1/modules', headers: { origin: ORIGIN, 'access-control-request-method': 'GET' } });
  assert.equal(get.statusCode, 401, 'GET mang header preflight ⇒ vẫn xác thực');
  const ghost = await s.app.inject({ method: 'GET', url: '/api/v1/khong-co', headers: { origin: ORIGIN, 'access-control-request-method': 'GET' } });
  assert.equal(ghost.statusCode, 401, 'GET mang header preflight tới đường không có ⇒ 401 như cũ (không lộ đường nào tồn tại)');
});

test('V4 không có CORS ⇒ preflight 404 (không 2xx, không lộ gì)', { skip }, async () => {
  const s = await S.createServer({ profile: 'dev', logger: false });
  handles.push(s);
  const r = await s.app.inject(pre('/api/v1/modules'));
  assert.equal(r.statusCode, 404, r.body);
  assert.equal(r.headers['access-control-allow-origin'], undefined);
});
