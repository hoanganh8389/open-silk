// [2026-12-05 03:30 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 — B10 lát 3a (PHASE-003 · 50): ROLE_ACTIONS trên Postgres thật + Fastify thật (inject, đường HTTP của
//   mountActions — L-138), vai ứng dụng oc_app (RLS có hiệu lực). Không leo thang (vai / luật / người được gán), người quản trị cuối, gán / thu hồi lặp không đổi gì,
//   gán / thu hồi có hiệu lực ngay trên CÙNG vé, cô lập đơn vị và phạm vi chi nhánh, lịch sử đủ + lọc + con trỏ + biên nhận, vai hệ thống bất biến, xác thực lại.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_role_actions');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const R = await import('../dist/core/role-actions.js');
const { AUTH_ACTIONS } = await import('../dist/core/auth-actions.js');
const { authPlugin, requirePermission, registerModulePermissions, listModulePermissions, PERMISSIONS } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions, runAction } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext, withRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { db } = await import('../dist/db/client.js');

registerModulePermissions('kho', [
  { key: 'kho:xem', label: 'Xem kho', roles: ['quan_ly'] },
  { key: 'kho:xuat-huy', label: 'Xuất huỷ', risk: 'high' },
]);
registerRoles('thu', [
  { key: 'quan_ly', label: 'Quản lý', permissions: ['users:write', 'reports:read', 'documents:read', 'documents:write'] },
  { key: 'nhan_vien', label: 'Nhân viên', permissions: ['documents:read'] },
  { key: 'doc_bao_cao', label: 'Đọc báo cáo', permissions: ['reports:read'] },
  // Không phải vai quản trị nhưng giữ MỌI quyền — để thử "người quản trị cuối" (người thu hồi không phải chính quản trị đó).
  { key: 'sieu_nv', label: 'Siêu nhân viên', permissions: [...PERMISSIONS, ...listModulePermissions().map((p) => p.key)] },
]);

const PW = 'Mat-khau-vai-123';
let app, admin, tA, tB, tC;
const q = (s, v) => admin.query(s, v);
let seq = 0;
const call = (method, path, { body, token, idem = true } = {}) => app.inject({
  method, url: path, remoteAddress: '203.0.113.9', ...(body === undefined ? {} : { payload: body }),
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem && method !== 'GET' ? { 'idempotency-key': `idem-role-${(seq += 1)}-x` } : {}) },
});
const errOf = (res) => { const b = res.json(); return { status: res.statusCode, code: b.error?.code, reason: b.error?.details?.reason }; };
const tok = {};
const login = async (who, tenantCode, email) => {
  const r = await app.inject({ method: 'POST', url: '/api/v1/auth/login', remoteAddress: `198.51.100.${(seq += 1) % 250}`, payload: { tenantCode, email, password: PW, refreshTransport: 'body' } });
  assert.equal(r.statusCode, 200, r.body);
  tok[who] = r.json().data.accessToken;
};

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a'); tB = await themDonVi(url, 'dv-b'); tC = await themDonVi(url, 'dv-c');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  const hash = await hashPassword(PW);
  const add = (id, t, email, role) => q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES ($1, $2, $3, $4, $5, $6, now())', [id, t, email, `Người ${id}`, hash, role]);
  await add(1, tA, 'an@a.vn', 'owner');
  await add(2, tA, 'binh@a.vn', 'quan_ly');
  await add(3, tA, 'chi@a.vn', 'nhan_vien');
  await add(4, tA, 'dung@a.vn', 'nhan_vien');
  await add(5, tA, 'em@a.vn', 'sieu_nv');
  await add(6, tB, 'an@b.vn', 'owner');
  await add(7, tB, 'giang@b.vn', 'nhan_vien');
  await add(8, tC, 'hoa@c.vn', 'nhan_vien'); // quản trị duy nhất của C — qua lần gán owner, không qua vai chính
  await add(9, tC, 'ich@c.vn', 'sieu_nv');
  await add(10, tC, 'kim@c.vn', 'nhan_vien');
  await q("INSERT INTO user_role_assignments (tenant_id, user_id, role, reason, granted_by) VALUES ($1, 8, 'owner', 'Chủ cửa hàng C', 'system:seed')", [tC]);
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...AUTH_ACTIONS, ...R.ROLE_ACTIONS]);
  app.get('/api/v1/thu-bao-cao', { preHandler: requirePermission('reports:read') }, async () => ({ ok: true }));
  await app.ready();
  await login('an', 'dv-a', 'an@a.vn'); await login('binh', 'dv-a', 'binh@a.vn'); await login('dung', 'dv-a', 'dung@a.vn'); await login('chi', 'dv-a', 'chi@a.vn');
  await login('anB', 'dv-b', 'an@b.vn'); await login('ich', 'dv-c', 'ich@c.vn');
});
after(async () => { await app?.close(); await admin?.end(); await db.destroy(); });

// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — thêm core.roles.matrix + core.roles.restore (11 id)
test('bộ action: đủ 9 id chuẩn §16.2 + ma trận + dùng lại, gác users:write (thời kỳ chuyển), không mở cho trợ lý, gắn HTTP được (input.omit — L-138)', () => {
  assert.deepEqual(R.ROLE_ACTIONS.map((d) => d.id).sort(), ['core.roles.archive', 'core.roles.assign', 'core.roles.create', 'core.roles.get', 'core.roles.history', 'core.roles.list', 'core.roles.matrix', 'core.roles.permissions', 'core.roles.restore', 'core.roles.revoke', 'core.roles.update']);
  for (const d of R.ROLE_ACTIONS) {
    assert.equal(d.expose.mcp, false, d.id); assert.equal(d.expose.ai, 'deny', d.id);
    assert.equal(d.permission, 'users:write', d.id);
    assert.doesNotThrow(() => d.input.omit({}), d.id);
  }
  assert.equal(R.rolesAssignAction.secretInput, true, 'confirmPassword là đầu vào bí mật');
});

test('vector RoleHistoryItem (schema/users/auth.schema.json): bản hợp lệ qua, bản sai bị chặn', () => {
  const v = JSON.parse(readFileSync(new URL('../../contracts/vectors/users-auth.vectors.json', import.meta.url), 'utf8'));
  const c = v.cases.find((x) => x.def === 'RoleHistoryItem');
  const s = R.roleHistoryItemSchema(true);
  for (const ok of c.valid) assert.ok(s.safeParse(ok).success, `hợp lệ: ${ok.id}`);
  for (const bad of c.invalid) assert.ok(!s.safeParse(bad).success, `sai: ${bad.id}`);
});

test('danh sách / xem / sổ quyền: vai hệ thống kèm app, số người giữ; ma trận từ vai; vai không có ⇒ 404', { skip }, async () => {
  const l = await call('GET', '/api/v1/roles', { token: tok.an });
  assert.equal(l.statusCode, 200, l.body);
  const byKey = Object.fromEntries(l.json().data.roles.map((r) => [r.key, r]));
  assert.deepEqual({ type: byKey.owner.type, admin: byKey.owner.admin, app: byKey.owner.app, holders: byKey.owner.holders }, { type: 'system', admin: true, app: 'platform', holders: 1 });
  assert.equal(byKey.nhan_vien.holders, 2);
  assert.equal(byKey.quan_ly.app, 'thu');
  const g = await call('GET', '/api/v1/roles/quan_ly', { token: tok.an });
  assert.equal(g.statusCode, 200, g.body);
  const m = Object.fromEntries(g.json().data.permissions.map((p) => [p.key, p]));
  assert.deepEqual([m['users:write'].granted, m['users:write'].from, m['users:write'].risk], [true, 'role', 'high']);
  assert.equal(m['kho:xem'].granted, true, 'quyền module khai roles: [quan_ly]');
  assert.equal(m['kho:xuat-huy'].granted, false);
  assert.deepEqual(errOf(await call('GET', '/api/v1/roles/khong_co', { token: tok.an })), { status: 404, code: 'NOT_FOUND', reason: undefined });
  const p = await call('GET', '/api/v1/roles/permissions', { token: tok.an });
  assert.ok(p.json().data.permissions.some((x) => x.key === 'kho:xuat-huy' && x.risk === 'high'));
  assert.equal(errOf(await call('GET', '/api/v1/roles', { token: tok.chi })).status, 403, 'nhân viên không có users:write');
});

test('tạo vai riêng: r-<slug>, luật Cho / Cấm, version 1; mã sai / trùng vai hệ thống / restriction có gốc / Cho * / quyền lạ / gốc quản trị ⇒ từ chối', { skip }, async () => {
  const r = await call('POST', '/api/v1/roles', { token: tok.an, body: { code: 'r-thu-ngan', label: 'Thu ngân', kind: 'job', baseRole: 'nhan_vien', rules: [{ permission: 'kho:xem', effect: 'allow' }, { permission: 'documents:write', effect: 'deny', note: 'Không lập phiếu' }], reason: 'Mở ca thu ngân' } });
  assert.equal(r.statusCode, 201, r.body);
  const d = r.json().data;
  assert.deepEqual([d.key, d.type, d.kind, d.baseRole, d.version, d.isActive, d.rules.length], ['r-thu-ngan', 'tenant', 'job', 'nhan_vien', 1, true, 2]);
  assert.ok(r.json().meta.receipt?.evidenceId, 'có biên nhận');
  const bad = async (body) => errOf(await call('POST', '/api/v1/roles', { token: tok.an, body: { label: 'X', kind: 'job', ...body } }));
  assert.equal((await bad({ code: 'quan_ly' })).code, 'VALIDATION_ERROR', 'không có tiền tố r-');
  assert.equal((await bad({ code: 'r-thu-ngan' })).code, 'CONFLICT');
  assert.equal((await bad({ code: 'r-han-che', kind: 'restriction', baseRole: 'nhan_vien' })).code, 'VALIDATION_ERROR');
  assert.equal((await bad({ code: 'r-han-che', kind: 'restriction', rules: [{ permission: 'kho:xem', effect: 'allow' }] })).code, 'VALIDATION_ERROR', 'restriction chỉ Cấm');
  assert.equal((await bad({ code: 'r-sao', rules: [{ permission: 'kho:*', effect: 'allow' }] })).code, 'VALIDATION_ERROR');
  assert.deepEqual(await bad({ code: 'r-la', rules: [{ permission: 'kho:bay', effect: 'allow' }] }), { status: 400, code: 'VALIDATION_ERROR', reason: 'AUTHZ_PERM_UNKNOWN' });
  assert.equal((await bad({ code: 'r-goc-chu', baseRole: 'owner' })).code, 'VALIDATION_ERROR');
  assert.equal((await call('POST', '/api/v1/roles', { token: tok.an, body: { code: 'r-thieu-khoa', label: 'X', kind: 'job' }, idem: false })).statusCode, 400, 'thiếu Idempotency-Key');
});

test('không leo thang: Cho quyền mình không có, vai gốc vượt quyền, gán vai vượt quyền, đụng người giữ quyền mình không có, gỡ Cấm mở quyền mình không có ⇒ AUTHZ_ROLE_EXCEEDS_GRANTOR', { skip }, async () => {
  const exceeds = { status: 403, code: 'FORBIDDEN', reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR' };
  assert.deepEqual(errOf(await call('POST', '/api/v1/roles', { token: tok.binh, body: { code: 'r-kho', label: 'Kho', kind: 'privilege', rules: [{ permission: 'kho:xuat-huy', effect: 'allow' }] } })), exceeds);
  assert.deepEqual(errOf(await call('POST', '/api/v1/roles', { token: tok.binh, body: { code: 'r-kho', label: 'Kho', kind: 'job', baseRole: 'sieu_nv' } })), exceeds);
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'owner', reason: 'Thử leo thang' } })), exceeds);
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/1/roles', { token: tok.binh, body: { role: 'doc_bao_cao', reason: 'Thử sửa chủ' } })), exceeds, 'người được gán giữ quyền người gán không có');
  await q("INSERT INTO tenant_roles (tenant_id, code, label, kind, created_by) VALUES ($1, 'r-cam-cau-hinh', 'Cấm cấu hình', 'restriction', 'user:1')", [tA]);
  const rule = (await q("INSERT INTO tenant_role_rules (tenant_id, tenant_role_id, permission, effect, created_by) SELECT $1, id, 'settings:*', 'deny', 'user:1' FROM tenant_roles WHERE code = 'r-cam-cau-hinh' RETURNING id", [tA])).rows[0].id;
  assert.deepEqual(errOf(await call('PATCH', '/api/v1/roles/r-cam-cau-hinh', { token: tok.binh, body: { removeRules: [{ ruleId: String(rule), reason: 'Mở cấu hình' }] } })), exceeds);
  assert.equal((await q('SELECT count(*)::int AS n FROM tenant_roles WHERE code = $1', ['r-kho'])).rows[0].n, 0, 'không ghi gì');
});

test('không tự gán / thu hồi của mình ⇒ AUTHZ_SELF_ASSIGN; khoá API không gọi được action ghi ⇒ AUTHZ_USER_ONLY', { skip }, async () => {
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/1/roles', { token: tok.an, body: { role: 'doc_bao_cao', reason: 'Tự gán' } })), { status: 403, code: 'FORBIDDEN', reason: 'AUTHZ_SELF_ASSIGN' });
  const key = { tenantId: tA, actor: 'apikey:1', actorName: 'Khoá', kind: 'apikey', role: null, permissions: new Set(['users:write']) };
  const e = await withRequestContext({ requestId: 'r-role-key-1', correlationId: 'c-role-key-1', tenantId: tA },
    () => runAction(R.rolesCreateAction, { code: 'r-khoa', label: 'Khoá', kind: 'job' }, { auth: key, requestId: 'r-role-key-1', idempotencyKey: 'idem-role-key-1' })).catch((x) => x);
  assert.equal(e.details?.reason, 'AUTHZ_USER_ONLY');
});

test('xác thực lại (R-USER-29): vai có quyền rủi ro cao ⇒ AUTH_STEP_UP_REQUIRED; sai mật khẩu ⇒ vẫn từ chối; đúng ⇒ ghi step_up_at của phiên, 10 phút sau không hỏi lại', { skip }, async () => {
  const stepUp = { status: 403, code: 'FORBIDDEN', reason: 'AUTH_STEP_UP_REQUIRED' };
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'quan_ly', scope: { type: 'branch', id: '5' }, reason: 'Quản lý chi nhánh 5' } })), stepUp);
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'quan_ly', scope: { type: 'branch', id: '5' }, reason: 'Quản lý chi nhánh 5', confirmPassword: 'sai-mat-khau-1' } })), stepUp);
  const ok = await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'quan_ly', scope: { type: 'branch', id: '5' }, reason: 'Quản lý chi nhánh 5', confirmPassword: PW } });
  assert.equal(ok.statusCode, 201, ok.body);
  assert.deepEqual(ok.json().data.scope, { type: 'branch', id: '5' });
  const ssn = JSON.parse(Buffer.from(tok.binh.split('.')[1], 'base64url').toString('utf8')).ssn;
  assert.equal((await q('SELECT step_up_at IS NOT NULL AS ok FROM user_sessions WHERE id = $1', [ssn])).rows[0].ok, true);
  const again = await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'quan_ly', scope: { type: 'warehouse', id: '9' }, reason: 'Quản lý kho 9' } });
  assert.equal(again.statusCode, 201, again.body);
  await q("UPDATE user_sessions SET step_up_at = now() - interval '11 minutes' WHERE id = $1", [ssn]);
  assert.deepEqual(errOf(await call('POST', '/api/v1/users/3/roles', { token: tok.binh, body: { role: 'quan_ly', scope: { type: 'org_unit', id: '2' }, reason: 'Quản lý tổ 2' } })), stepUp, 'quá 10 phút');
  const dump = JSON.stringify((await q('SELECT * FROM audit_logs')).rows) + JSON.stringify((await q('SELECT * FROM action_requests')).rows);
  assert.ok(!dump.includes(PW), 'mật khẩu xác nhận không vào bằng chứng');
});

test('phạm vi chi nhánh: lưu và hiện đúng, KHÔNG cấp quyền cả đơn vị (Q-U-11)', { skip }, async () => {
  assert.equal((await call('GET', '/api/v1/thu-bao-cao', { token: tok.chi })).statusCode, 403, 'Chi có quan_ly ở chi nhánh 5 nhưng không có reports:read toàn đơn vị');
  const h = await call('GET', '/api/v1/roles/history?scopeType=branch', { token: tok.an });
  assert.equal(h.statusCode, 200, h.body);
  assert.ok(h.json().data.data.length >= 1);
  for (const it of h.json().data.data) assert.deepEqual(it.scope, { type: 'branch', id: '5' });
});

test('gán / thu hồi lặp: gán lại dòng đang mở trả dòng cũ (created false, không thêm); cùng khoá ⇒ phát lại; thu hồi lại ⇒ alreadyRevoked, không đổi', { skip }, async () => {
  const body = { role: 'r-thu-ngan', reason: 'Ca sáng' };
  const a1 = await call('POST', '/api/v1/users/4/roles', { token: tok.an, body });
  assert.equal(a1.statusCode, 201, a1.body);
  assert.equal(a1.json().data.created, true);
  const id = a1.json().data.id;
  const a2 = await call('POST', '/api/v1/users/4/roles', { token: tok.an, body });
  assert.deepEqual([a2.json().data.id, a2.json().data.created], [id, false]);
  const k = { 'idempotency-key': 'idem-role-cung-khoa-1' };
  const p1 = await app.inject({ method: 'POST', url: '/api/v1/users/4/roles', headers: { authorization: `Bearer ${tok.an}`, ...k }, payload: { role: 'doc_bao_cao', scope: { type: 'branch', id: '7' }, reason: 'Báo cáo chi nhánh 7' } });
  const p2 = await app.inject({ method: 'POST', url: '/api/v1/users/4/roles', headers: { authorization: `Bearer ${tok.an}`, ...k }, payload: { role: 'doc_bao_cao', scope: { type: 'branch', id: '7' }, reason: 'Báo cáo chi nhánh 7' } });
  assert.equal(p2.json().meta.idempotency, 'replayed');
  assert.equal(p2.json().data.id, p1.json().data.id);
  assert.equal((await q("SELECT count(*)::int AS n FROM user_role_assignments WHERE user_id = 4 AND revoked_at IS NULL")).rows[0].n, 2);
  const r1 = await call('POST', `/api/v1/users/4/roles/${id}/revoke`, { token: tok.an, body: { reason: 'Hết ca' } });
  assert.equal(r1.statusCode, 200, r1.body);
  assert.ok(r1.json().data.revokedAt);
  const r2 = await call('POST', `/api/v1/users/4/roles/${id}/revoke`, { token: tok.an, body: { reason: 'Hết ca lần hai' } });
  assert.deepEqual([r2.json().data.alreadyRevoked, r2.json().data.revokedAt, r2.json().data.revokeReason], [true, r1.json().data.revokedAt, 'Hết ca']);
  assert.equal(errOf(await call('POST', `/api/v1/users/4/roles/${id}/revoke`, { token: tok.an, body: { reason: 'ok' } })).code, 'VALIDATION_ERROR', 'lý do ≥ 3 ký tự');
  assert.equal(errOf(await call('POST', `/api/v1/users/3/roles/${id}/revoke`, { token: tok.an, body: { reason: 'Sai người' } })).status, 404, 'dòng gán không thuộc người này');
});

test('có hiệu lực ngay: CÙNG vé cũ của người được gán đổi quyền ở yêu cầu kế (gán ⇒ 200, thu hồi ⇒ 403); authz_version tăng', { skip }, async () => {
  assert.equal((await call('GET', '/api/v1/thu-bao-cao', { token: tok.dung })).statusCode, 403);
  const v0 = Number((await q('SELECT authz_version FROM tenants WHERE id = $1', [tA])).rows[0].authz_version);
  const a = await call('POST', '/api/v1/users/4/roles', { token: tok.an, body: { role: 'doc_bao_cao', reason: 'Xem báo cáo tháng' } });
  assert.equal(a.statusCode, 201, a.body);
  assert.ok(Number((await q('SELECT authz_version FROM tenants WHERE id = $1', [tA])).rows[0].authz_version) > v0);
  assert.equal((await call('GET', '/api/v1/thu-bao-cao', { token: tok.dung })).statusCode, 200, 'vé cũ, quyền mới');
  const r = await call('POST', `/api/v1/users/4/roles/${a.json().data.id}/revoke`, { token: tok.an, body: { reason: 'Hết tháng' } });
  assert.equal(r.statusCode, 200, r.body);
  assert.equal((await call('GET', '/api/v1/thu-bao-cao', { token: tok.dung })).statusCode, 403, 'vé cũ, mất quyền ngay');
  const ev = (await q("SELECT type, count(*)::int AS n FROM event_outbox WHERE tenant_id = $1 AND type LIKE 'core.role.%' GROUP BY type ORDER BY type", [tA])).rows;
  assert.ok(ev.find((x) => x.type === 'core.role.assigned')?.n >= 2 && ev.find((x) => x.type === 'core.role.revoked')?.n >= 2 && ev.find((x) => x.type === 'core.role.changed')?.n >= 1, JSON.stringify(ev));
});

test('người quản trị cuối: thu hồi lần gán owner của quản trị duy nhất ⇒ CONFLICT AUTHZ_LAST_OWNER; có quản trị khác thì được', { skip }, async () => {
  const own = (await q("SELECT id FROM user_role_assignments WHERE tenant_id = $1 AND user_id = 8 AND role = 'owner'", [tC])).rows[0].id;
  assert.deepEqual(errOf(await call('POST', `/api/v1/users/8/roles/${own}/revoke`, { token: tok.ich, body: { reason: 'Chuyển chủ' } })), { status: 409, code: 'CONFLICT', reason: 'AUTHZ_LAST_OWNER' });
  assert.equal((await q('SELECT revoked_at FROM user_role_assignments WHERE id = $1', [own])).rows[0].revoked_at, null);
  await q("INSERT INTO user_role_assignments (tenant_id, user_id, role, reason, granted_by) VALUES ($1, 10, 'owner', 'Chủ mới của C', 'system:seed')", [tC]);
  const ok = await call('POST', `/api/v1/users/8/roles/${own}/revoke`, { token: tok.ich, body: { reason: 'Chuyển chủ' } });
  assert.equal(ok.statusCode, 200, ok.body);
});

test('cô lập đơn vị: không gán cho người của đơn vị khác, không thấy vai / lịch sử của đơn vị khác', { skip }, async () => {
  assert.equal(errOf(await call('POST', '/api/v1/users/7/roles', { token: tok.an, body: { role: 'doc_bao_cao', reason: 'Khác đơn vị' } })).status, 404);
  const b = await call('POST', '/api/v1/roles', { token: tok.anB, body: { code: 'r-chi-b', label: 'Chỉ B', kind: 'job', baseRole: 'nhan_vien' } });
  assert.equal(b.statusCode, 201, b.body);
  const gb = await call('POST', '/api/v1/users/7/roles', { token: tok.anB, body: { role: 'r-chi-b', reason: 'Vai của B' } });
  assert.equal(gb.statusCode, 201, gb.body);
  assert.equal(errOf(await call('GET', '/api/v1/roles/r-chi-b', { token: tok.an })).status, 404);
  assert.ok(!(await call('GET', '/api/v1/roles', { token: tok.an })).json().data.roles.some((r) => r.key === 'r-chi-b'));
  assert.equal(errOf(await call('POST', `/api/v1/users/7/roles/${gb.json().data.id}/revoke`, { token: tok.an, body: { reason: 'Khác đơn vị' } })).status, 404);
  const hA = (await call('GET', '/api/v1/roles/history?limit=200', { token: tok.an })).json().data.data;
  assert.ok(!hA.some((x) => x.role === 'r-chi-b' || x.userId === '7'));
  const hB = (await call('GET', '/api/v1/roles/history?limit=200', { token: tok.anB })).json().data.data;
  assert.deepEqual(hB.map((x) => x.kind).sort(), ['assigned', 'role_created']);
});

test('vai hệ thống bất biến; sửa vai riêng: tên + thêm / gỡ luật (lý do) + version, bản cũ ⇒ VERSION_STALE; ngừng dùng ⇒ không gán mới, không cấp quyền nữa', { skip }, async () => {
  assert.equal(errOf(await call('PATCH', '/api/v1/roles/quan_ly', { token: tok.an, body: { label: 'Khác' } })).code, 'CONFLICT');
  assert.equal(errOf(await call('POST', '/api/v1/roles/owner/archive', { token: tok.an, body: { reason: 'Thử ngừng chủ' } })).code, 'CONFLICT');
  // Chi giữ r-thu-ngan (Cho kho:xem) ⇒ quyền có ngay; sau khi ngừng dùng ⇒ mất ngay
  const g = await call('POST', '/api/v1/users/3/roles', { token: tok.an, body: { role: 'r-thu-ngan', reason: 'Ca chiều' } });
  assert.equal(g.statusCode, 201, g.body);
  const perms = async () => (await call('GET', '/api/v1/auth/me', { token: tok.chi })).json().data.permissions;
  assert.ok((await perms()).includes('kho:xem'));
  const cur = (await call('GET', '/api/v1/roles/r-thu-ngan', { token: tok.an })).json().data;
  const deny = cur.rules.find((x) => x.effect === 'deny');
  const u = await call('PATCH', '/api/v1/roles/r-thu-ngan', { token: tok.an, body: { version: cur.version, label: 'Thu ngân ca', addRules: [{ permission: 'reports:read', effect: 'allow' }], removeRules: [{ ruleId: deny.id, reason: 'Cho lập phiếu' }], reason: 'Đổi ca' } });
  assert.equal(u.statusCode, 200, u.body);
  assert.deepEqual([u.json().data.version, u.json().data.label, u.json().data.rules.map((x) => x.permission).sort()], [cur.version + 1, 'Thu ngân ca', ['kho:xem', 'reports:read']]);
  assert.ok((await perms()).includes('reports:read'), 'luật mới có hiệu lực ngay');
  assert.deepEqual(errOf(await call('PATCH', '/api/v1/roles/r-thu-ngan', { token: tok.an, body: { version: cur.version, label: 'Cũ' } })), { status: 409, code: 'CONFLICT', reason: 'VERSION_STALE' });
  assert.equal(errOf(await call('PATCH', '/api/v1/roles/r-thu-ngan', { token: tok.an, body: { removeRules: [{ ruleId: deny.id, reason: 'Gỡ lần hai' }] } })).code, 'CONFLICT', 'luật đã gỡ');
  const ar = await call('POST', '/api/v1/roles/r-thu-ngan/archive', { token: tok.an, body: { reason: 'Bỏ ca thu ngân' } });
  assert.equal(ar.statusCode, 200, ar.body);
  assert.equal(ar.json().data.isActive, false);
  assert.ok(!(await perms()).includes('kho:xem'), 'vai ngừng dùng không cấp quyền');
  const ar2 = await call('POST', '/api/v1/roles/r-thu-ngan/archive', { token: tok.an, body: { reason: 'Bỏ lần hai' } });
  assert.deepEqual([ar2.statusCode, ar2.json().data.version], [200, ar.json().data.version], 'gọi lại không đổi gì');
  assert.equal(errOf(await call('POST', '/api/v1/users/4/roles', { token: tok.an, body: { role: 'r-thu-ngan', reason: 'Gán vai đã ngừng' } })).code, 'CONFLICT');
  assert.equal(errOf(await call('PATCH', '/api/v1/roles/r-thu-ngan', { token: tok.an, body: { label: 'Sau ngừng' } })).code, 'CONFLICT');
  const l = (await call('GET', '/api/v1/roles', { token: tok.an })).json().data.roles.find((x) => x.key === 'r-thu-ngan');
  assert.deepEqual([l.isActive, l.assignments >= 1], [false, true], 'vai ngừng vẫn trong danh sách, lần gán còn');
});

test('lịch sử: đủ mọi loại cho vai, khớp RoleHistoryItem, biên nhận cho dòng do action ghi; lọc theo người / vai / loại / thời gian; con trỏ không sót không trùng', { skip }, async () => {
  const get = async (qs) => { const r = await call('GET', `/api/v1/roles/history${qs}`, { token: tok.an }); assert.equal(r.statusCode, 200, r.body); return r.json().data; };
  const all = (await get('?limit=200')).data;
  const s = R.roleHistoryItemSchema();
  for (const it of all) assert.ok(s.safeParse(it).success, JSON.stringify(it));
  const byRole = (await get('?role=r-thu-ngan&limit=200')).data;
  const kinds = new Set(byRole.map((x) => x.kind));
  for (const k of ['role_created', 'rule_added', 'rule_removed', 'role_updated', 'role_archived', 'assigned', 'revoked']) assert.ok(kinds.has(k), `thiếu ${k}`);
  for (const it of byRole) assert.equal(it.role, 'r-thu-ngan');
  for (const it of byRole.filter((x) => ['assigned', 'revoked', 'rule_added', 'rule_removed', 'role_created', 'role_archived'].includes(x.kind))) assert.ok(it.receipt, `${it.kind} ${it.id} cần biên nhận`);
  const created = byRole.find((x) => x.kind === 'role_created');
  assert.deepEqual([created.actor.kind, created.actor.id, created.actor.name, created.reason], ['user', '1', 'Người 1', 'Mở ca thu ngân']);
  const removed = byRole.find((x) => x.kind === 'rule_removed');
  assert.deepEqual([removed.permission, removed.effect, removed.reason], ['documents:write', 'deny', 'Cho lập phiếu']);
  assert.equal(byRole.filter((x) => x.kind === 'role_archived').length, 1, 'ngừng lần hai không thành dòng');
  const dung = (await get('?userId=4&limit=200')).data;
  assert.ok(dung.length >= 4);
  for (const it of dung) assert.equal(it.userId, '4');
  const revokes = (await get('?userId=4&kind=revoked')).data;
  assert.ok(revokes.length >= 2 && revokes.every((x) => x.kind === 'revoked' && x.reason));
  assert.equal((await get(`?from=${encodeURIComponent('2099-01-01T00:00:00Z')}`)).data.length, 0);
  // thứ tự mới nhất trước + con trỏ: gom từng trang 3 dòng ⇒ đúng bằng bản một trang
  const pages = []; let cursor = null; let n = 0;
  do { const p = await get(`?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`); pages.push(...p.data); cursor = p.meta.nextCursor; n += 1; } while (cursor && n < 100);
  assert.deepEqual(pages.map((x) => x.id), all.map((x) => x.id));
  assert.equal(new Set(pages.map((x) => x.id)).size, pages.length);
  for (let i = 1; i < all.length; i += 1) assert.ok(all[i - 1].at >= all[i].at, 'mới nhất trước');
  assert.equal(errOf(await call('GET', '/api/v1/roles/history?cursor=hong', { token: tok.an })).code, 'VALIDATION_ERROR');
});

// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5d-2c (open-silk #577) — ma trận quyền × vai cùng bộ tính với core.roles.get; dùng lại vai đã ngừng (lý do, quyền về ngay, gọi lại không đổi, lịch sử role_updated)
test('ma trận quyền × vai: mọi vai hệ thống + vai riêng đang dùng, ô khớp core.roles.get; includeArchived kèm vai đã ngừng; không có users:write ⇒ 403', { skip }, async () => {
  const m = await call('GET', '/api/v1/roles/matrix', { token: tok.an });
  assert.equal(m.statusCode, 200, m.body);
  const d = m.json().data;
  const keys = d.roles.map((r) => r.key);
  for (const k of ['owner', 'quan_ly', 'nhan_vien']) assert.ok(keys.includes(k), k);
  assert.ok(!keys.includes('r-thu-ngan'), 'vai đã ngừng không có khi không xin');
  const row = Object.fromEntries(d.permissions.map((p) => [p.key, p]));
  assert.deepEqual(row['users:write'].cells.quan_ly, { granted: true, from: 'role', deniedBy: null });
  assert.deepEqual(row['users:write'].cells.nhan_vien, { granted: false, from: null, deniedBy: null });
  assert.equal(row['kho:xuat-huy'].cells.owner.granted, true, 'vai quản trị có mọi quyền');
  const g = (await call('GET', '/api/v1/roles/quan_ly', { token: tok.an })).json().data;
  for (const p of g.permissions) assert.deepEqual(row[p.key].cells.quan_ly, { granted: p.granted, from: p.from, deniedBy: p.deniedBy }, p.key);
  const a = (await call('GET', '/api/v1/roles/matrix?includeArchived=1', { token: tok.an })).json().data;
  const thu = a.roles.find((r) => r.key === 'r-thu-ngan');
  assert.deepEqual([thu?.type, thu?.isActive], ['tenant', false]);
  const ra = Object.fromEntries(a.permissions.map((p) => [p.key, p]));
  assert.deepEqual(ra['kho:xem'].cells['r-thu-ngan'], { granted: true, from: 'allow', deniedBy: null });
  assert.deepEqual(ra['documents:read'].cells['r-thu-ngan'], { granted: true, from: 'base', deniedBy: null });
  assert.equal(errOf(await call('GET', '/api/v1/roles/matrix', { token: tok.chi })).status, 403);
  const b = (await call('GET', '/api/v1/roles/matrix', { token: tok.anB })).json().data;
  assert.ok(!b.roles.some((r) => r.key === 'r-thu-ngan'), 'cô lập đơn vị');
});

test('dùng lại vai đã ngừng: lý do bắt buộc, quyền về ngay, gọi lại không đổi, vai hệ thống / không có ⇒ từ chối; lịch sử ghi role_updated', { skip }, async () => {
  const perms = async () => (await call('GET', '/api/v1/auth/me', { token: tok.chi })).json().data.permissions;
  assert.ok(!(await perms()).includes('kho:xem'));
  assert.equal(errOf(await call('POST', '/api/v1/roles/r-thu-ngan/restore', { token: tok.an, body: {} })).code, 'VALIDATION_ERROR', 'thiếu lý do');
  assert.equal(errOf(await call('POST', '/api/v1/roles/quan_ly/restore', { token: tok.an, body: { reason: 'Thử vai hệ thống' } })).code, 'CONFLICT');
  assert.equal(errOf(await call('POST', '/api/v1/roles/r-khong-co/restore', { token: tok.an, body: { reason: 'Không có vai' } })).status, 404);
  assert.equal(errOf(await call('POST', '/api/v1/roles/r-thu-ngan/restore', { token: tok.anB, body: { reason: 'Đơn vị khác' } })).status, 404, 'cô lập đơn vị');
  const before = (await call('GET', '/api/v1/roles/r-thu-ngan', { token: tok.an })).json().data;
  const r = await call('POST', '/api/v1/roles/r-thu-ngan/restore', { token: tok.an, body: { reason: 'Mở lại ca thu ngân' } });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual([r.json().data.isActive, r.json().data.version], [true, before.version + 1]);
  assert.ok((await perms()).includes('kho:xem'), 'lần gán còn giữ cấp quyền lại ngay');
  const r2 = await call('POST', '/api/v1/roles/r-thu-ngan/restore', { token: tok.an, body: { reason: 'Mở lại lần hai' } });
  assert.deepEqual([r2.statusCode, r2.json().data.version], [200, before.version + 1], 'gọi lại không đổi gì');
  const h = (await call('GET', '/api/v1/roles/history?role=r-thu-ngan&limit=200', { token: tok.an })).json().data.data;
  const restored = h.filter((x) => x.kind === 'role_updated' && x.reason === 'Mở lại ca thu ngân');
  assert.equal(restored.length, 1, 'một dòng cho lần dùng lại thật');
  assert.ok(restored[0].receipt);
  assert.ok(!h.some((x) => x.reason === 'Mở lại lần hai'), 'gọi lại không thành dòng');
  for (const it of h) assert.ok(R.roleHistoryItemSchema().safeParse(it).success, JSON.stringify(it));
});
