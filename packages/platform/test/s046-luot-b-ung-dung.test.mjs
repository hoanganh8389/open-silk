// [2026-12-08 08:25 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: kết nối app ngoài tiến trình rút từ open-ketoan giữ đúng hợp đồng (5 mã action, đường, quyền,
//   ai: deny, mcp: false); vòng đời kết nối (khoá trả một lần, bật / tắt, phạm vi, xoay khoá thu hồi khoá cũ), vé iframe, đổi vé báo đúng quyền app chọn; Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s046b-app-'));
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_s046_luot_b_app');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { APP_ACTIONS, appInstallations, mountAppRoutes } = await import('../dist/core/apps-actions.js');
const { registerAppManifests } = await import('../dist/core/apps.js');
const { runAction } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { db } = await import('../dist/db/client.js');

registerAppManifests([{
  contract: 'bizcity_module@1', id: 'thu-app', key: 'thu-app', kind: 'app', version: '1.0.0', label: 'App thử', description: 'thử',
  app: { scopes: ['documents:read', 'reports:read'] }, ui: { origin: 'https://app.thu.vn', entry: '/nhung' },
}]);

const HOP_DONG = [
  ['core.app.install', 'POST', '/api/v1/apps/:key/install'], ['core.app.enable', 'POST', '/api/v1/apps/:key/enable'],
  ['core.app.disable', 'POST', '/api/v1/apps/:key/disable'], ['core.app.scope', 'POST', '/api/v1/apps/:key/scope'], ['core.app.rotate', 'POST', '/api/v1/apps/:key/rotate'],
];

test('5 action ghi giữ đúng mã / đường của open-ketoan; users:write, không cho trợ lý / MCP', () => {
  assert.deepEqual(APP_ACTIONS.map((a) => [a.id, a.expose.http.method, a.expose.http.path]), HOP_DONG);
  assert.ok(APP_ACTIONS.every((a) => a.permission === 'users:write' && a.expose.ai === 'deny' && a.expose.mcp === false));
  assert.equal(APP_ACTIONS[0].expose.http.status, 201);
});

let t1, c;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 's046b-app');
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (1, $1, 'an@thu.vn', 'An', 'x', 'owner')`, [t1]);
});
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const admin = () => ({ ...nguoi(t1, 1, 'users:write', 'documents:read'), role: 'owner' });
const goi = (id, key) => runAction(APP_ACTIONS.find((a) => a.id === id), { key }, { auth: admin(), requestId: `r-s046b-app-${++k}`, idempotencyKey: `idem-s046b-app-${k}-x` });
const khoaCon = async () => (await c.query(`SELECT count(*)::int AS n FROM api_keys WHERE tenant_id = $1 AND app_key = 'thu-app' AND revoked_at IS NULL`, [t1])).rows[0].n;

test('kết nối: khoá API trả một lần, kết nối lại ⇒ CONFLICT; tắt / bật; xoay khoá thu hồi khoá cũ; app lạ ⇒ NOT_FOUND', { skip }, async () => {
  const r = (await goi('core.app.install', 'thu-app')).data;
  assert.match(r.apiKey, /^\S{20,}$/); assert.deepEqual(r.permissions, ['documents:read', 'reports:read']); assert.equal(r.webhookSecret, null, 'không webhook ⇒ không bí mật');
  assert.equal(await khoaCon(), 1);
  assert.equal(await ma(goi('core.app.install', 'thu-app')), 'CONFLICT');
  assert.equal((await goi('core.app.disable', 'thu-app')).data.changed, true);
  assert.equal((await goi('core.app.disable', 'thu-app')).data.changed, false, 'tắt lần hai không đổi gì');
  await goi('core.app.enable', 'thu-app');
  const r2 = (await goi('core.app.rotate', 'thu-app')).data;
  assert.notEqual(r2.apiKey, r.apiKey);
  assert.equal(await khoaCon(), 1, 'khoá cũ bị thu hồi');
  assert.equal((await goi('core.app.scope', 'thu-app')).data.version, '1.0.0');
  assert.equal(await ma(goi('core.app.install', 'khong-co')), 'NOT_FOUND');
  const l = await appInstallations.list(admin());
  assert.equal(l[0].installation.status, 'active'); assert.equal(l[0].installation.scopeChanged, false); assert.deepEqual(l[0].ui, { origin: 'https://app.thu.vn', entry: '/nhung' });
});

test('vé iframe: chỉ người dùng; đổi vé bằng khoá app ⇒ ngữ cảnh + quyền lọc theo danh sách app chọn; app khác / vé hỏng ⇒ từ chối', { skip }, async () => {
  const t = await appInstallations.ticket(admin(), 'thu-app');
  assert.equal(t.url, 'https://app.thu.vn/nhung');
  assert.equal(await ma(appInstallations.ticket({ ...admin(), kind: 'apikey' }, 'thu-app')), 'FORBIDDEN');
  const appAuth = { ...nguoi(t1, 9, 'documents:read', 'reports:read', 'thu:rieng'), kind: 'apikey', app: 'thu-app' };
  const ex = await appInstallations.exchange(appAuth, t.ticket);
  assert.equal(ex.user.id, '1'); assert.equal(ex.tenant.code, 's046b-app');
  assert.deepEqual(ex.permissions, ['documents:read', 'reports:read'], 'mặc định: quyền lõi + quyền module đã đăng ký; thu:rieng chưa đăng ký ⇒ không báo');
  assert.equal(await ma(appInstallations.exchange({ ...appAuth, app: 'app-khac' }, t.ticket)), 'FORBIDDEN');
  assert.equal(await ma(appInstallations.exchange(appAuth, 'x'.repeat(40))), 'UNAUTHORIZED');
  // App chọn danh sách quyền báo ra (open-ketoan: danh sách quyền 0.1).
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app); app.decorateRequest('auth', undefined);
  await mountAppRoutes(app, { reportedPermissions: () => ['reports:read'] });
  await app.ready();
  assert.deepEqual((await appInstallations.exchange(appAuth, t.ticket)).permissions, ['reports:read']);
  assert.equal((await app.inject({ method: 'GET', url: '/api/v1/apps' })).statusCode, 401);
  await app.close();
});
