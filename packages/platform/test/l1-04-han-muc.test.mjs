// [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3) — L1-C03: hạn mức 50 triệu duyệt được 50 triệu, từ chối 60 triệu và nêu hạn mức. Postgres thật + Fastify thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_l1_04');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const R = await import('../dist/core/role-actions.js');
const U = await import('../dist/core/users-admin-actions.js');
const { AUTH_ACTIONS } = await import('../dist/core/auth-actions.js');
const { authPlugin, registerModulePermissions } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions } = await import('../dist/core/actions.js');
const { authorizeDocument, requireDocument } = await import('../dist/core/authz/scope.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { db } = await import('../dist/db/client.js');

registerModulePermissions('phieu', [
  { key: 'phieu:duyet', label: 'Duyệt phiếu', operation: 'approve' },
  { key: 'phieu:sua', label: 'Sửa phiếu', operation: 'update' },
]);
registerRoles('thu', [
  { key: 'quan_ly', label: 'Quản lý', permissions: ['users:write'] },
  { key: 'nhan_vien', label: 'Nhân viên', permissions: ['documents:read'] },
]);

const PW = 'Mat-khau-vai-123';
let app, admin, tA, seq = 0;
const tok = {}, auth = {};
const q = (s, v) => admin.query(s, v);
const call = (path, body) => app.inject({ method: 'POST', url: path, remoteAddress: '203.0.113.9', payload: body, headers: { authorization: `Bearer ${tok.an}`, 'idempotency-key': `idem-l104-${(seq += 1)}-x` } });
const ROLE = 'duyet_phieu';
const assign = (userId, body) => call(`/api/v1/users/${userId}/roles`, { role: ROLE, reason: 'Duyệt phiếu chi nhánh', confirmPassword: PW, ...body });

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const hash = await hashPassword(PW);
  for (const [id, email, role] of [[1, 'an@a.vn', 'owner'], [2, 'binh@a.vn', 'nhan_vien']]) {
    await q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES ($1, $2, $3, $4, $5, $6, now())', [id, tA, email, `Người ${id}`, hash, role]);
  }
  registerRoles('duyet', [{ key: ROLE, label: 'Duyệt', permissions: ['phieu:duyet', 'phieu:sua'] }, { key: 'truong_ca', label: 'Trưởng ca', permissions: ['users:write', 'documents:read', 'phieu:duyet', 'phieu:sua'] }]);
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...AUTH_ACTIONS, R.rolesAssignAction, R.rolesRevokeAction, R.rolesCreateAction, U.usersUpdateAction]);
  app.get('/api/v1/toi', async (req) => { auth.last = req.auth; return { ok: true }; });
  await app.ready();
  for (const [who, email] of [['an', 'an@a.vn'], ['binh', 'binh@a.vn']]) {
    const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `198.51.100.${(seq += 1)}`, payload: { tenantCode: 'dv-a', email, password: PW, refreshTransport: 'body' } });
    assert.equal(r.statusCode, 200, r.body);
    tok[who] = r.json().data.accessToken;
  }
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });
const binh = async () => { await app.inject({ method: 'GET', url: '/api/v1/toi', headers: { authorization: `Bearer ${tok.binh}` } }); return auth.last; };
const doc = async (amount, perm = 'phieu:duyet') => authorizeDocument(await binh(), perm, amount === undefined ? {} : { amount });

test('L1-C03 gán có hạn mức 50 triệu: 50 triệu duyệt được, 60 triệu bị từ chối và nêu hạn mức; phiếu thiếu số tiền bị từ chối', { skip }, async () => {
  const r = await assign(2, { amountMax: 50_000_000 });
  assert.equal(r.statusCode, 201, r.body);
  assert.equal(r.json().data.amountMax, 50_000_000);
  assert.equal((await doc(50_000_000)).allowed, true);
  const over = await doc(60_000_000);
  assert.deepEqual([over.allowed, over.decision.failed.condition, over.decision.failed.need], [false, 'amount_max', 50_000_000]);
  await assert.rejects(async () => requireDocument(await binh(), 'phieu:duyet', { amount: 60_000_000 }), /amount_max 50000000/);
  assert.equal((await doc(undefined)).allowed, false);
  assert.equal((await doc(60_000_000, 'phieu:sua')).allowed, true, 'hạn mức không chặn quyền không phải duyệt');
});

test('gửi hạn mức khác khi lần gán còn mở ⇒ 409; cùng hạn mức ⇒ trả lại lần gán cũ', { skip }, async () => {
  for (const body of [{ amountMax: 90_000_000 }, {}]) assert.equal((await assign(2, body)).statusCode, 409);
  const same = await assign(2, { amountMax: 50_000_000 });
  assert.equal(same.json().data.created, false);
});

test('một lần gán khác còn hiệu lực đủ lớn thì vẫn được; từ chối nêu hạn mức lớn nhất đang có', { skip }, async () => {
  assert.equal((await assign(2, { amountMax: 80_000_000, purpose: 'approve' })).statusCode, 201);
  const d = await authorizeDocument(await binh(), 'phieu:duyet', { amount: 90_000_000 }, 'approve');
  assert.equal(d.allowed, false);
  assert.equal((await authorizeDocument(await binh(), 'phieu:duyet', { amount: 70_000_000 }, 'approve')).allowed, true);
});

test('số không dương bị từ chối', { skip }, async () => {
  for (const amountMax of [0, -1, 'nhieu']) assert.equal((await assign(2, { amountMax, purpose: 'report' })).statusCode, 400, String(amountMax));
});

// [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 (chủ chốt 2026-12-20) — người bị giới hạn không cấp được hạn mức lớn hơn của mình, qua mọi đường
test('người cấp bị giới hạn 10 triệu: cấp tới 10 triệu; hơn hoặc không giới hạn ⇒ 403, kể cả qua vai chính và luật vai riêng; chủ đơn vị cấp tự do', { skip }, async () => {
  const hash = await hashPassword(PW);
  for (const [id, email] of [[3, 'chi@a.vn'], [4, 'dung@a.vn']]) {
    await q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES ($1, $2, $3, $4, $5, $6, now())', [id, tA, email, `Người ${id}`, hash, 'nhan_vien']);
  }
  assert.equal((await assign(3, { role: 'truong_ca', amountMax: 10_000_000 })).statusCode, 201);
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: '198.51.100.99', payload: { tenantCode: 'dv-a', email: 'chi@a.vn', password: PW, refreshTransport: 'body' } });
  const chi = r.json().data.accessToken;
  const as = (method, url, payload) => app.inject({ method, url, remoteAddress: '203.0.113.10', payload, headers: { authorization: `Bearer ${chi}`, 'idempotency-key': `idem-l104c-${(seq += 1)}-x` } });
  const give = (body) => as('POST', '/api/v1/users/4/roles', { role: ROLE, reason: 'Duyệt thay', confirmPassword: PW, ...body });
  for (const body of [{}, { amountMax: 10_000_001 }]) {
    const no = await give(body);
    assert.equal(no.statusCode, 403, no.body);
    assert.match(no.body, /10000000/);
  }
  assert.equal((await give({ amountMax: 10_000_000 })).statusCode, 201);
  const chinh = await as('PATCH', '/api/v1/users/4', { role: ROLE, confirmPassword: PW });
  assert.equal(chinh.statusCode, 403, chinh.body);
  const vai = await as('POST', '/api/v1/roles', { code: 'r-duyet-moi', label: 'Vai duyệt mới', kind: 'job', rules: [{ permission: 'phieu:duyet', effect: 'allow' }], reason: 'Thử cấp vòng', confirmPassword: PW });
  assert.equal(vai.statusCode, 403, vai.body);
  assert.match(vai.body, /10000000/);
});
