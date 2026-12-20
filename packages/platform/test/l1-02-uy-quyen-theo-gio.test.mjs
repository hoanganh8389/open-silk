// [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — lần gán theo giờ phút: L1-C01 (16:59 được, 17:00 bị từ chối; gọi thẳng API với đệm
//   quyền còn nóng cũng vậy), chưa tới giờ thì chưa có quyền, gán lại sau khi hết hạn không bị dòng cũ chặn. Postgres thật + Fastify thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_l1_02');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const R = await import('../dist/core/role-actions.js');
const { AUTH_ACTIONS } = await import('../dist/core/auth-actions.js');
const { authPlugin, requirePermission } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { loadAuthzSnapshot } = await import('../dist/core/authz/store.js');
const { lanGanTheoChiNhanh } = await import('../dist/core/authz/scope.js');
const { providePort } = await import('../dist/core/ports.js');
const { MASTERDATA } = await import('../dist/core/masterdata-port.js');
const { db } = await import('../dist/db/client.js');

registerRoles('thu', [
  { key: 'quan_ly', label: 'Quản lý', permissions: ['users:write', 'reports:read'] },
  { key: 'nhan_vien', label: 'Nhân viên', permissions: ['documents:read'] },
  { key: 'doc_bao_cao', label: 'Đọc báo cáo', permissions: ['reports:read'] },
]);

const PW = 'Mat-khau-vai-123';
let app, admin, tA, seq = 0;
const tok = {};
const q = (s, v) => admin.query(s, v);
const call = (method, path, { body, token } = {}) => app.inject({
  method, url: path, remoteAddress: '203.0.113.9', ...(body === undefined ? {} : { payload: body }),
  headers: { authorization: `Bearer ${token}`, ...(method !== 'GET' ? { 'idempotency-key': `idem-l102-${(seq += 1)}-x` } : {}) },
});
const login = async (who, email) => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `198.51.100.${(seq += 1) % 250}`, payload: { tenantCode: 'dv-a', email, password: PW, refreshTransport: 'body' } });
  assert.equal(r.statusCode, 200, r.body);
  tok[who] = r.json().data.accessToken;
};
const assign = (userId, body) => call('POST', `/api/v1/users/${userId}/roles`, { token: tok.an, body: { role: 'doc_bao_cao', reason: 'Trực thay ca chiều', ...body } });
const baoCao = async (who) => (await call('GET', '/api/v1/thu-bao-cao', { token: tok[who] })).statusCode;
const sau = (ms) => new Date(Date.now() + ms).toISOString();
const cho = (ms) => new Promise((ok) => setTimeout(ok, ms));

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const hash = await hashPassword(PW);
  for (const [id, email, role] of [[1, 'an@a.vn', 'owner'], [2, 'binh@a.vn', 'nhan_vien'], [3, 'chi@a.vn', 'nhan_vien'], [4, 'dung@a.vn', 'nhan_vien']]) {
    await q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES ($1, $2, $3, $4, $5, $6, now())', [id, tA, email, `Người ${id}`, hash, role]);
  }
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...AUTH_ACTIONS, ...R.ROLE_ACTIONS]);
  app.get('/api/v1/thu-bao-cao', { preHandler: requirePermission('reports:read') }, async () => ({ ok: true }));
  await app.ready();
  await login('an', 'an@a.vn'); await login('binh', 'binh@a.vn'); await login('chi', 'chi@a.vn');
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });

test('L1-C01 bộ tính: uỷ quyền tới 17:00 — 16:59 được, 17:00 bị từ chối', { skip }, async () => {
  const { roleAssignmentToAuthz } = await import('../dist/core/authz/store.js');
  const { authorize } = await import('../dist/core/authz/engine.js');
  const a = roleAssignmentToAuthz('9', {
    id: '1', role: 'doc_bao_cao', tenant_role_id: null, scope_type: 'tenant', scope_id: null, purpose: 'operate', revoked_at: null,
    valid_from: '2027-03-01', valid_to: '2027-03-01', valid_from_at: new Date('2027-03-01T08:00:00+07:00'), valid_until: new Date('2027-03-01T17:00:00+07:00'),
  });
  const ask = (at) => authorize({
    principal: { kind: 'user', id: '9' }, permission: 'x:y', now: new Date(at), authzVersion: 1, assignments: [a],
    catalog: new Map([['x:y', { key: 'x:y', label: 'x', module: 'x', risk: 'low', status: 'active' }]]),
    roles: new Map([[a.roleId, { id: a.roleId, code: 'r', label: 'r', kind: 'system', isActive: true, rules: [{ id: 'k', pattern: 'x:y', effect: 'allow' }] }]]),
  }).allowed;
  assert.equal(ask('2027-03-01T07:59:00+07:00'), false);
  assert.equal(ask('2027-03-01T16:59:00+07:00'), true);
  assert.equal(ask('2027-03-01T17:00:00+07:00'), false);
});

test('L1-C01 gọi thẳng API: trong giờ được; quá giờ bị từ chối dù đệm quyền còn nóng, cùng một vé', { skip }, async () => {
  assert.equal(await baoCao('binh'), 403);
  const until = sau(2500);
  const r = await assign(2, { validUntil: until });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().data.validUntil, until);
  assert.equal(r.json().data.active, true);
  assert.equal(await baoCao('binh'), 200);
  assert.equal(await baoCao('binh'), 200, 'lần hai đọc từ đệm');
  await cho(3000);
  assert.equal(await baoCao('binh'), 403);
  const snap = await loadAuthzSnapshot(db, tA, '2');
  assert.equal(new Date(snap.assignments.at(-1).validTo).toISOString(), until);
});

test('chưa tới giờ bắt đầu: chưa có quyền; tới giờ thì có, không cần thao tác nào thêm', { skip }, async () => {
  const r = await assign(3, { validFromAt: sau(2000) });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().data.active, false);
  assert.equal(await baoCao('chi'), 403);
  await cho(2500);
  assert.equal(await baoCao('chi'), 200);
});

test('hết hạn rồi gán lại: thu hồi dòng cũ, cấp dòng mới (không trả dòng cũ)', { skip }, async () => {
  const first = await assign(4, { validUntil: sau(1500) });
  assert.equal(first.statusCode, 201, first.body);
  await cho(2000);
  const again = await assign(4, { validUntil: sau(60_000) });
  assert.equal(again.statusCode, 201, again.body);
  const d = again.json().data;
  assert.deepEqual([d.created, d.active, d.id !== first.json().data.id], [true, true, true]);
  const old = (await q('SELECT revoked_at, revoke_reason FROM user_role_assignments WHERE id = $1', [first.json().data.id])).rows[0];
  assert.ok(old.revoked_at, 'dòng hết hạn đã thu hồi');
  assert.match(old.revoke_reason, /Hết hạn/);
});

test('phạm vi chi nhánh: lần gán hết giờ không còn ra chi nhánh', { skip }, async () => {
  providePort(MASTERDATA, () => ({ async orgScopes(ids) { return { branch: Object.fromEntries(ids.branch.map((i) => [i, { code: `CN-${i}` }])), warehouse: {}, orgUnit: {} }; } }));
  const ins = (id, until) => q(`INSERT INTO user_role_assignments (tenant_id, user_id, role, scope_type, scope_id, reason, granted_by, valid_until)
    VALUES ($1, 4, 'nhan_vien', 'branch', $2, 'thử giờ', 'test', now() + $3::interval)`, [tA, id, until]);
  await ins(1, '1 hour'); await ins(2, '-1 minute');
  assert.deepEqual((await lanGanTheoChiNhanh(db, tA, '4')).map((r) => r.code), ['CN-1']);
});

test('đầu vào sai: validUntil đã qua, trước validFromAt, hoặc đi cùng validTo ⇒ VALIDATION_ERROR', { skip }, async () => {
  for (const body of [{ validUntil: sau(-60_000) }, { validFromAt: sau(60_000), validUntil: sau(30_000) }, { validUntil: sau(60_000), validTo: '2099-01-01' }, { validFromAt: sau(60_000), validFrom: '2099-01-01' }]) {
    const r = await assign(2, body);
    assert.equal(r.statusCode, 400, `${JSON.stringify(body)} ${r.body}`);
  }
});
