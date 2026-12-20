// [2026-12-20 08:35 PM Johnny Chu - Chu Hoàng Anh] L1-03 (ADR-0021 D2 + D4) — L1-C02: người lập có quyền duyệt TOÀN ĐƠN VỊ vẫn không duyệt được phiếu của mình;
//   thiếu mã người lập thì từ chối; không luật vai nào tắt được. Postgres thật + Fastify thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { z } from 'zod';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_l1_03');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { AUTH_ACTIONS } = await import('../dist/core/auth-actions.js');
const { authPlugin, registerModulePermissions } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions, defineAction, } = await import('../dist/core/actions.js');
const { authorizeDocument, requireDocument } = await import('../dist/core/authz/scope.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { db } = await import('../dist/db/client.js');

registerModulePermissions('phieu', [
  { key: 'phieu:duyet', label: 'Duyệt phiếu', roles: ['quan_ly'], operation: 'approve', separation: 'not_creator' },
  { key: 'phieu:sua', label: 'Sửa phiếu', roles: ['quan_ly'] },
]);
registerRoles('thu', [{ key: 'quan_ly', label: 'Quản lý', permissions: ['documents:read'] }]);

const duyet = defineAction({
  id: 'phieu.phieu.duyet', title: 'Duyệt phiếu', permission: 'phieu:duyet', effect: 'write', idempotency: 'natural', sideEffects: ['audit.write'],
  input: z.object({ nguoiLap: z.string() }), output: z.object({ ok: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/phieu/duyet' }, mcp: false, ai: 'deny' },
  async handler(ctx, input) { await ctx.authz.require('phieu:duyet', { createdBy: input.nguoiLap }); return { ok: true }; },
});

const PW = 'Mat-khau-vai-123';
let app, admin, tA, seq = 0;
const auth = {};
const q = (s, v) => admin.query(s, v);

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const hash = await hashPassword(PW);
  for (const [id, email, role] of [[1, 'an@a.vn', 'quan_ly'], [2, 'binh@a.vn', 'quan_ly'], [3, 'chi@a.vn', 'viewer']]) {
    await q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES ($1, $2, $3, $4, $5, $6, now())', [id, tA, email, `Người ${id}`, hash, role]);
  }
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...AUTH_ACTIONS, duyet]);
  app.get('/api/v1/toi', async (req) => { auth.last = req.auth; return { ok: true }; });
  await app.ready();
  for (const [who, email] of [['an', 'an@a.vn'], ['binh', 'binh@a.vn'], ['chi', 'chi@a.vn']]) {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `198.51.100.${(seq += 1)}`, payload: { tenantCode: 'dv-a', email, password: PW, refreshTransport: 'body' } });
    assert.equal(r.statusCode, 200, r.body);
    auth[`t_${who}`] = r.json().data.accessToken;
    await app.inject({ method: 'GET', url: '/api/v1/toi', headers: { authorization: `Bearer ${auth[`t_${who}`]}` } });
    auth[who] = auth.last;
  }
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });

const goi = (who, nguoiLap) => app.inject({ method: 'POST', url: '/api/v1/phieu/duyet', headers: { authorization: `Bearer ${auth[`t_${who}`]}`, 'idempotency-key': `idem-l103-${(seq += 1)}-x` }, payload: { nguoiLap } });

test('L1-C02 qua action: người lập có quyền duyệt toàn đơn vị ⇒ 403; người khác ⇒ 200', { skip }, async () => {
  assert.ok(auth.an.permissions.has('phieu:duyet'), 'có quyền toàn đơn vị');
  const own = await goi('an', 'user:1');
  assert.equal(own.statusCode, 403, own.body);
  assert.match(own.body, /AUTHZ-SEPARATION/);
  assert.equal((await goi('binh', 'user:1')).statusCode, 200);
});

test('L1-C02 thiếu mã người lập ⇒ từ chối; người sửa cuối cũng không duyệt được', { skip }, async () => {
  for (const resource of [{}, { createdBy: null }, { createdBy: '' }, { createdBy: 'user:2', alsoMadeBy: ['user:1'] }]) {
    const d = await authorizeDocument(auth.an, 'phieu:duyet', resource);
    assert.deepEqual([d.allowed, d.reasonCode], [false, 'AUTHZ-SEPARATION'], JSON.stringify(resource));
  }
  await assert.rejects(() => requireDocument(auth.an, 'phieu:duyet', {}), (e) => e.code === 'FORBIDDEN');
  assert.equal((await authorizeDocument(auth.an, 'phieu:sua', { createdBy: 'user:1' })).allowed, true, 'quyền không khai tách nhiệm: như thường');
});

test('khoá API không làm người thứ hai; phiên SSO không được nhiều hơn quyền đã cấp; quyền không có ⇒ từ chối', { skip }, async () => {
  const key = { tenantId: auth.an.tenantId, actor: 'apikey:7', actorName: 'k', kind: 'apikey', role: null, permissions: new Set(['phieu:duyet', 'phieu:sua']) };
  assert.equal((await authorizeDocument(key, 'phieu:duyet', { createdBy: 'user:1' })).allowed, false);
  assert.equal((await authorizeDocument(key, 'phieu:sua', {})).allowed, true);
  const sso = { ...auth.binh, roles: undefined, permissions: new Set(['phieu:sua']) };
  assert.equal((await authorizeDocument(sso, 'phieu:duyet', { createdBy: 'user:1' })).allowed, false);
  assert.equal((await authorizeDocument({ ...sso, permissions: new Set(['phieu:duyet']) }, 'phieu:duyet', { createdBy: 'user:1' })).allowed, true);
  assert.equal((await authorizeDocument(auth.chi, 'phieu:duyet', { createdBy: 'user:1' })).allowed, false);
});

test('người chỉ có quyền ở một chi nhánh: tài nguyên không có vị trí ⇒ từ chối; đúng chi nhánh ⇒ được, vẫn chịu tách nhiệm', { skip }, async () => {
  await q("INSERT INTO user_role_assignments (tenant_id, user_id, role, scope_type, scope_id, reason, granted_by) VALUES ($1, 3, 'quan_ly', 'branch', 5, 'thử phạm vi', 'test')", [tA]);
  const ask = (resource) => authorizeDocument(auth.chi, 'phieu:duyet', resource);
  assert.equal((await ask({ createdBy: 'user:1' })).allowed, false);
  assert.equal((await ask({ createdBy: 'user:1', branchId: '5' })).allowed, true);
  assert.equal((await ask({ createdBy: 'user:1', branchId: '6' })).allowed, false);
  assert.equal((await ask({ createdBy: 'user:3', branchId: '5' })).reasonCode, 'AUTHZ-SEPARATION');
});

test('luật vai riêng Cho creator: all không tắt được tách nhiệm', { skip }, async () => {
  const { authorize } = await import('../dist/core/authz/engine.js');
  const d = authorize({
    principal: { kind: 'user', id: '1' }, permission: 'x:duyet', resource: { createdBy: 'user:1' }, now: new Date(), authzVersion: 1,
    catalog: new Map([['x:duyet', { key: 'x:duyet', label: 'x', module: 'x', risk: 'low', status: 'active', separation: 'not_creator' }]]),
    assignments: [{ id: 'a', principalKind: 'user', principalId: '1', roleId: 'r', scopes: [{ kind: 'all' }], purposes: ['operate'] }],
    roles: new Map([['r', { id: 'r', code: 'r', label: 'r', kind: 'job', isActive: true, rules: [{ id: 'k', pattern: 'x:duyet', effect: 'allow', conditions: { creator: 'all' } }] }]]),
  });
  assert.deepEqual([d.allowed, d.reasonCode], [false, 'AUTHZ-SEPARATION']);
});
