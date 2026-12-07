// [2026-12-05 05:35 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B — B10 lát 3b (PHASE-003 · 50): core.users.* quản trị trên Postgres thật + Fastify thật (inject, đường HTTP của mountActions — L-138),
//   vai ứng dụng oc_app (RLS có hiệu lực). Còn một quản trị, không tự sửa mình, không leo thang, khoá thu hồi phiên và chặn đăng nhập ngay, mở khoá, gỡ tạm khoá + ngưỡng của đơn vị,
//   đặt lại mật khẩu (email dùng lại mã một lần · tạm buộc đổi), xác thực lại (bắt buộc · hết hạn · hãm sai), gửi lại / thu hồi lời mời, tạo với mật khẩu tạm,
//   danh sách / hồ sơ không lộ bí mật hay đơn vị khác, bí mật không vào bằng chứng / phản hồi lưu / sự kiện.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

process.env.DB_SET_ROLE = 'oc_app';
process.env.JWT_SECRET ??= 'khoa-thu-phien-dang-nhap-32-ky-tu-tro-len';
const url = await csdlMoi('oc_t_users_admin_3b');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const A = await import('../dist/core/auth-actions.js');
const U = await import('../dist/core/users-admin-actions.js');
const S = await import('../dist/core/step-up.js');
const M = await import('../dist/core/mailer.js');
const H = await import('../dist/core/hooks.js');
const { authPlugin, PERMISSIONS, listModulePermissions } = await import('../dist/core/auth.js');
const { registerRoles } = await import('../dist/core/roles.js');
const { mountActions } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { registerRequestContext } = await import('../dist/core/request-context.js');
const { hashPassword } = await import('../dist/core/security/password.js');
const { checkSettingValue, settingsRegistry } = await import('../dist/core/settings.js');
const P = await import('../dist/core/security/auth-policy.js');
const { db } = await import('../dist/db/client.js');

registerRoles('thu', [
  { key: 'quan_ly', label: 'Quản lý', permissions: ['users:write', 'documents:read'] },
  { key: 'thu_ngan', label: 'Thu ngân', permissions: ['documents:read'] },
  { key: 'ke_toan', label: 'Kế toán', permissions: ['documents:read', 'documents:write'] },
  { key: 'toan_quyen', label: 'Toàn quyền (không phải quản trị)', permissions: [...PERMISSIONS, ...listModulePermissions().map((p) => p.key)] },
]);
const PW = {
  chu: 'Chu-don-vi-A-1', ql: 'Quan-ly-don-vi-2', nv: 'Nhan-vien-cu-33', khoa: 'Da-khoa-roi-44', t1: 'Thoi-gian-mot-6', t2: 'Thoi-gian-hai-7', tq: 'Toan-quyen-khong-admin-8',
  khac: 'Chu-thu-hai-don-vi-9', su: 'Nhap-lai-mat-khau-10', dk: 'Cho-duyet-xin-vao-11', chuB: 'Chu-don-vi-B-5', nvb: 'Nhan-vien-ben-B-12',
};
const SECRETS = Object.values(PW);
const mailer = M.createRecordingMailer({ quiet: true });
let app, admin, tA, tB;
const q = (s, v) => admin.query(s, v);
let ipSeq = 10;
const nextIp = () => `203.0.113.${(ipSeq += 1)}`;
const call = (method, path, { body, token, ip = nextIp(), idem = method === 'GET' ? undefined : randomUUID() } = {}) => app.inject({
  method, url: path, remoteAddress: ip, ...(body === undefined ? {} : { payload: body }),
  headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(idem ? { 'idempotency-key': idem } : {}) },
});
const login = (tenantCode, email, password) => call('POST', '/api/v1/auth/login', { body: { tenantCode, email, password, refreshTransport: 'body' } });
const tokenOf = async (email, password, tenantCode = 'dv-a') => { const r = await login(tenantCode, email, password); assert.equal(r.statusCode, 200, r.body); return r.json().data.accessToken; };
const errOf = (res) => { const b = res.json(); return { status: res.statusCode, code: b.error?.code, reason: b.error?.details?.reason, message: b.error?.message, details: b.error?.details }; };
const ok = (res) => { assert.ok(res.statusCode < 300, res.body); return res.json().data; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let t = {}; // vé theo tên
const uid = async (email) => (await q('SELECT id FROM users WHERE email = $1', [email])).rows[0].id;
const API = '/api/v1/users';

before(async () => {
  if (!url) return;
  tA = await themDonVi(url, 'dv-a');
  tB = await themDonVi(url, 'dv-b');
  admin = new pg.Client({ connectionString: url });
  await admin.connect();
  await q("UPDATE tenants SET name = 'Cửa hàng A' WHERE id = $1", [tA]);
  await q("UPDATE tenants SET name = 'Cửa hàng B' WHERE id = $1", [tB]);
  const add = async (id, tn, email, pw, role, extra = {}) => q('INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at, is_active, signup_pending) VALUES ($1, $2, $3, $4, $5, $6, now(), $7, $8)',
    [id, tn, email, extra.name ?? `Người ${id}`, await hashPassword(pw), role, extra.active ?? true, extra.pending ?? false]);
  await add(1, tA, 'chu@a.vn', PW.chu, 'owner');
  await add(2, tA, 'ql@a.vn', PW.ql, 'quan_ly');
  await add(3, tA, 'nv@a.vn', PW.nv, 'thu_ngan');
  await add(4, tA, 'khoa@a.vn', PW.khoa, 'thu_ngan', { active: false });
  await add(5, tA, 't1@a.vn', PW.t1, 'thu_ngan');
  await add(6, tA, 't2@a.vn', PW.t2, 'thu_ngan');
  await add(7, tA, 'tq@a.vn', PW.tq, 'toan_quyen');
  await add(9, tA, 'su@a.vn', PW.su, 'thu_ngan');
  await add(12, tA, 'dk@a.vn', PW.dk, 'thu_ngan', { active: false, pending: true });
  await add(10, tB, 'chu@b.vn', PW.chuB, 'owner');
  await add(11, tB, 'nvb@b.vn', PW.nvb, 'thu_ngan');
  await q("SELECT setval('users_id_seq', 100)");
  A.registerMailer(mailer);
  A.registerAuthLinkBase(() => 'https://cua-hang.test/');
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerRequestContext(app);
  registerErrorHandler(app);
  await app.register(authPlugin);
  mountActions(app, [...A.AUTH_ACTIONS, ...A.USER_ACTIONS]);
  await app.ready();
  t.chu = await tokenOf('chu@a.vn', PW.chu);
  t.ql = await tokenOf('ql@a.vn', PW.ql);
  t.nv = await tokenOf('nv@a.vn', PW.nv);
  t.tq = await tokenOf('tq@a.vn', PW.tq);
  t.chuB = await tokenOf('chu@b.vn', PW.chuB, 'dv-b');
});
after(async () => { A.registerMailer(null); A.registerAuthLinkBase(null); await app?.close(); await admin?.end(); await db.destroy(); });

test('bộ action: đủ 14 id + step-up, không mở cho trợ lý, input.omit được (L-138), đầu vào bí mật khai secretInput', async () => {
  const ids = A.USER_ACTIONS.map((d) => d.id);
  for (const id of ['core.users.invite', 'core.users.list', 'core.users.export', 'core.users.get', 'core.users.effective-permissions', 'core.users.invite.resend', 'core.users.invite.revoke',
    'core.users.create', 'core.users.update', 'core.users.lock', 'core.users.unlock', 'core.users.clear-lockout', 'core.users.reset-password', 'core.users.sessions.revoke']) {
    assert.ok(ids.includes(id), id);
  }
  assert.ok(A.AUTH_ACTIONS.some((d) => d.id === 'core.auth.step-up'));
  for (const d of [...A.AUTH_ACTIONS, ...A.USER_ACTIONS]) {
    assert.equal(d.expose.mcp, false, d.id); assert.equal(d.expose.ai, 'deny', d.id);
    assert.doesNotThrow(() => d.input.omit({}), d.id);
  }
  for (const id of ['core.users.lock', 'core.users.create', 'core.users.reset-password', 'core.auth.step-up']) {
    assert.equal([...A.AUTH_ACTIONS, ...A.USER_ACTIONS].find((d) => d.id === id).secretInput, true, `${id} secretInput`);
  }
  const reg = settingsRegistry();
  assert.equal(reg.get('bizcity.auth.lockout_threshold').default, '5');
  assert.equal(checkSettingValue(reg.get('bizcity.auth.lockout_threshold').valueType, 8) !== null, true, 'nới ngưỡng ⇒ từ chối khi lưu');
  assert.equal(checkSettingValue(reg.get('bizcity.auth.lockout_threshold').valueType, 3), null);
  assert.equal(H.HOOKS.includes('user.beforeDeactivate'), true);
});

test('danh sách / hồ sơ: người của đơn vị mình, trạng thái suy ra, không bí mật, không đơn vị khác; thiếu quyền ⇒ 403; lọc theo trạng thái; xuất csv', { skip }, async () => {
  assert.equal((await call('GET', API, { token: t.nv })).statusCode, 403);
  const r = await call('GET', `${API}?limit=100&count=exact`, { token: t.ql });
  assert.equal(r.statusCode, 200, r.body);
  const body = r.json();
  const rows = body.data.data ?? body.data;
  const byEmail = Object.fromEntries(rows.map((x) => [x.email, x]));
  assert.ok(byEmail['chu@a.vn'] && byEmail['khoa@a.vn'], 'có người của đơn vị A');
  assert.equal(byEmail['chu@b.vn'], undefined, 'không thấy đơn vị B');
  assert.equal(byEmail['khoa@a.vn'].status, 'locked');
  assert.equal(byEmail['dk@a.vn'].status, 'pending_approval');
  assert.equal(byEmail['nv@a.vn'].status, 'active');
  assert.ok(Number(byEmail['nv@a.vn'].sessions) >= 1, 'đếm phiên đang mở');
  assert.ok(Array.isArray(byEmail['nv@a.vn'].assignments));
  const dump = JSON.stringify(body);
  for (const s of SECRETS) assert.ok(!dump.includes(s));
  assert.ok(!/password_hash|refresh_hash|token_hash|scrypt\$/.test(dump), 'không băm mật khẩu / vé');
  const locked = (await call('GET', `${API}?f.status.eq=locked`, { token: t.ql })).json();
  const lrows = locked.data.data ?? locked.data;
  assert.deepEqual(lrows.map((x) => x.email), ['khoa@a.vn']);
  const csv = await call('GET', `${API}/export?format=csv`, { token: t.ql });
  assert.equal(csv.statusCode, 200, csv.body);
  assert.ok(!/scrypt\$|password_hash/.test(csv.body));
  assert.equal((await call('GET', `${API}/export?format=csv`, { token: t.nv })).statusCode, 403);
  // hồ sơ
  const id3 = await uid('nv@a.vn');
  const g = ok(await call('GET', `${API}/${id3}`, { token: t.ql }));
  assert.equal(g.user.email, 'nv@a.vn'); assert.equal(g.user.status, 'active');
  assert.ok(g.sessions.length >= 1);
  for (const s of g.sessions) assert.deepEqual(Object.keys(s).filter((k) => !['id', 'createdAt', 'lastUsedAt', 'expiresAt', 'current', 'userAgent', 'ipPrefix'].includes(k)), []);
  assert.ok(!/refresh|hash|password/i.test(JSON.stringify(g)), 'hồ sơ không có băm / mật khẩu');
  // RLS: người của B với A là 404, và ngược lại
  assert.equal((await call('GET', `${API}/10`, { token: t.ql })).statusCode, 404);
  assert.equal((await call('GET', `${API}/${id3}`, { token: t.chuB })).statusCode, 404);
  const rb = (await call('GET', `${API}?limit=100`, { token: t.chuB })).json();
  assert.deepEqual((rb.data.data ?? rb.data).map((x) => x.email).sort(), ['chu@b.vn', 'nvb@b.vn']);
});

test('quyền hiệu lực: nguồn theo vai chính; quyền ngoài vai không có', { skip }, async () => {
  const id3 = await uid('nv@a.vn');
  const e = ok(await call('GET', `${API}/${id3}/effective-permissions`, { token: t.ql }));
  assert.equal(e.role, 'thu_ngan');
  const d = e.permissions.find((p) => p.permission === 'documents:read');
  assert.equal(d.granted, true); assert.deepEqual(d.sources, [{ kind: 'primary_role', via: 'thu_ngan' }]);
  assert.equal(e.permissions.find((p) => p.permission === 'users:write'), undefined);
  assert.equal((await call('GET', `${API}/${id3}/effective-permissions`, { token: t.nv })).statusCode, 403);
});

test('luật máy chủ: không tự sửa mình; không leo thang; không cấp vai quá quyền; quản trị cuối cùng', { skip }, async () => {
  const chu = await uid('chu@a.vn'); const nv = await uid('nv@a.vn'); const ql = await uid('ql@a.vn');
  // tự sửa mình
  for (const [path, body] of [[`${API}/${chu}/lock`, { reason: 'thử khoá mình', confirmPassword: PW.chu }], [`${API}/${chu}/reset-password`, { mode: 'temporary', confirmPassword: PW.chu }], [`${API}/${chu}/sessions/revoke`, {}]]) {
    const e = errOf(await call('POST', path, { token: t.chu, body }));
    assert.deepEqual([e.status, e.reason], [403, 'AUTHZ_SELF_ASSIGN'], path);
  }
  let e = errOf(await call('PATCH', `${API}/${chu}`, { token: t.chu, body: { role: 'thu_ngan' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTHZ_SELF_ASSIGN']);
  assert.equal((await call('PATCH', `${API}/${chu}`, { token: t.chu, body: { fullName: 'Chủ đơn vị A' } })).statusCode, 200, 'họ tên của mình sửa được');
  // leo thang: quản lý không đụng chủ, không cấp vai quá quyền
  e = errOf(await call('POST', `${API}/${chu}/lock`, { token: t.ql, body: { reason: 'thử khoá chủ', confirmPassword: PW.ql } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTHZ_ROLE_EXCEEDS_GRANTOR']);
  e = errOf(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: { role: 'ke_toan' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTHZ_ROLE_EXCEEDS_GRANTOR'], 'ke_toan có documents:write mà quản lý không có');
  e = errOf(await call('POST', API, { token: t.ql, body: { email: 'x@a.vn', fullName: 'X', role: 'ke_toan', confirmPassword: PW.ql } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTHZ_ROLE_EXCEEDS_GRANTOR']);
  e = errOf(await call('POST', `${API}/${ql}/sessions/revoke`, { token: t.nv, body: {} }));
  assert.equal(e.status, 403, 'thu ngân không có users:write');
  // người dùng không có phiên-vé của người (khoá API) bị chặn ở cổng chung: không kiểm ở đây
  // quản trị cuối cùng: tq (đủ mọi quyền, không phải quản trị) khoá chủ / hạ vai chủ ⇒ AUTHZ_LAST_OWNER
  e = errOf(await call('POST', `${API}/${chu}/lock`, { token: t.tq, body: { reason: 'thử khoá chủ cuối', confirmPassword: PW.tq } }));
  assert.deepEqual([e.status, e.code, e.reason], [409, 'CONFLICT', 'AUTHZ_LAST_OWNER']);
  e = errOf(await call('PATCH', `${API}/${chu}`, { token: t.tq, body: { role: 'thu_ngan' } }));
  assert.deepEqual([e.status, e.reason], [409, 'AUTHZ_LAST_OWNER']);
  assert.equal((await q('SELECT is_active FROM users WHERE id = $1', [chu])).rows[0].is_active, true);
  // có quản trị thứ hai ⇒ khoá được một người, người còn lại là cuối cùng
  await q("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role, password_set_at) VALUES (8, $1, 'khac@a.vn', 'Chủ thứ hai', $2, 'owner', now())", [tA, await hashPassword(PW.khac)]);
  const l = ok(await call('POST', `${API}/8/lock`, { token: t.chu, body: { reason: 'nghỉ việc', confirmPassword: PW.chu } }));
  assert.equal(l.user.status, 'locked');
  e = errOf(await call('POST', `${API}/${chu}/lock`, { token: t.tq, body: { reason: 'thử khoá chủ cuối', confirmPassword: PW.tq } }));
  assert.equal(e.reason, 'AUTHZ_LAST_OWNER', 'người thứ hai bị khoá ⇒ chủ là người cuối');
  ok(await call('POST', `${API}/8/unlock`, { token: t.chu, body: { reason: 'quay lại' } }));
  const d = ok(await call('POST', `${API}/${chu}/lock`, { token: t.tq, body: { reason: 'đổi chủ', confirmPassword: PW.tq } }));
  assert.equal(d.user.status, 'locked', 'còn người khác ⇒ khoá được');
  ok(await call('POST', `${API}/${chu}/unlock`, { token: t.tq, body: { reason: 'khôi phục' } }));
  t.chu = await tokenOf('chu@a.vn', PW.chu);
});

test('xác thực lại: bắt buộc cho khoá / đặt lại / tạo tạm; sai mật khẩu không qua; còn hiệu lực ≤ 10 phút rồi hết; tách theo phiên', { skip }, async () => {
  const t1 = await uid('t1@a.vn');
  const body = { reason: 'thử khoá', };
  let e = errOf(await call('POST', `${API}/${t1}/lock`, { token: t.ql, body }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTH_STEP_UP_REQUIRED']);
  e = errOf(await call('POST', `${API}/${t1}/reset-password`, { token: t.ql, body: { mode: 'temporary' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTH_STEP_UP_REQUIRED']);
  e = errOf(await call('POST', API, { token: t.ql, body: { email: 'moi1@a.vn', fullName: 'Mới 1', role: 'thu_ngan' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTH_STEP_UP_REQUIRED']);
  assert.equal((await q("SELECT count(*)::int AS n FROM users WHERE email = 'moi1@a.vn'")).rows[0].n, 0, 'không tạo khi chưa xác thực lại');
  e = errOf(await call('POST', `${API}/${t1}/lock`, { token: t.ql, body: { ...body, confirmPassword: 'sai-mat-khau-day-nhe' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTH_STEP_UP_REQUIRED']);
  assert.equal((await q('SELECT is_active FROM users WHERE id = $1', [t1])).rows[0].is_active, true);
  // action xác thực lại: sai ⇒ 403, đúng ⇒ ghi step_up_at của phiên
  const ssn = (await q("SELECT id FROM user_sessions WHERE user_id = 2 AND revoked_at IS NULL ORDER BY created_at DESC LIMIT 1")).rows[0].id;
  assert.equal((await q('SELECT step_up_at FROM user_sessions WHERE id = $1', [ssn])).rows[0].step_up_at, null);
  e = errOf(await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: 'khong-dung-dau' } }));
  assert.deepEqual([e.status, e.reason], [403, 'AUTH_STEP_UP_REQUIRED']);
  const su = ok(await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: PW.ql } }));
  assert.equal(su.ok, true);
  assert.ok(Math.abs(Date.parse(su.expiresAt) - Date.now() - 600_000) < 5000);
  assert.ok((await q('SELECT step_up_at FROM user_sessions WHERE id = $1', [ssn])).rows[0].step_up_at, 'ghi vào phiên');
  // còn hiệu lực ⇒ không cần mật khẩu; gắn vào phiên chứ không vào người: phiên khác của cùng người vẫn đòi
  const t2 = await tokenOf('ql@a.vn', PW.ql);
  e = errOf(await call('POST', `${API}/${t1}/reset-password`, { token: t2, body: { mode: 'temporary' } }));
  assert.equal(e.reason, 'AUTH_STEP_UP_REQUIRED', 'phiên khác chưa xác thực lại');
  const rp = ok(await call('POST', `${API}/${t1}/reset-password`, { token: t.ql, body: { mode: 'temporary' } }));
  assert.equal(rp.mode, 'temporary');
  // hết hạn: lùi step_up_at 11 phút ⇒ đòi lại
  await q("UPDATE user_sessions SET step_up_at = now() - interval '11 minutes' WHERE id = $1", [ssn]);
  e = errOf(await call('POST', `${API}/${t1}/reset-password`, { token: t.ql, body: { mode: 'temporary' } }));
  assert.equal(e.reason, 'AUTH_STEP_UP_REQUIRED', 'quá 10 phút');
  await q("UPDATE user_sessions SET step_up_at = now() - interval '9 minutes' WHERE id = $1", [ssn]);
  ok(await call('POST', `${API}/${t1}/reset-password`, { token: t.ql, body: { mode: 'temporary' } }));
  // khoá API / vé không có người không qua step-up (không đăng nhập ⇒ 401)
  assert.equal((await call('POST', '/api/v1/auth/step-up', { body: { password: PW.ql } })).statusCode, 401);
});

test('hãm xác thực lại: nhập sai tới ngưỡng ⇒ tạm khoá như đăng nhập (429), kể cả đăng nhập', { skip }, async () => {
  const tok = await tokenOf('su@a.vn', PW.su);
  const results = [];
  for (let i = 0; i < 5; i += 1) results.push(errOf(await call('POST', '/api/v1/auth/step-up', { token: tok, body: { password: `sai-lan-${i}-xxxxxxxx` } })));
  assert.deepEqual(results.slice(0, 4).map((x) => x.status), [403, 403, 403, 403]);
  assert.deepEqual([results[4].status, results[4].reason], [429, 'AUTH_TEMPORARILY_LOCKED']);
  const e = errOf(await call('POST', '/api/v1/auth/step-up', { token: tok, body: { password: PW.su } }));
  assert.equal(e.reason, 'AUTH_TEMPORARILY_LOCKED', 'đang khoá: đúng mật khẩu cũng chưa qua');
  assert.equal(errOf(await login('dv-a', 'su@a.vn', PW.su)).reason, 'AUTH_TEMPORARILY_LOCKED');
  const id = await uid('su@a.vn');
  ok(await call('POST', `${API}/${id}/clear-lockout`, { token: t.ql, body: {} }));
  assert.equal(ok(await call('POST', '/api/v1/auth/step-up', { token: tok, body: { password: PW.su } })).ok, true, 'gỡ khoá ⇒ qua');
});

test('khoá: thu hồi phiên + chặn đăng nhập ngay; hook user.beforeDeactivate chặn được; lý do bắt buộc; mở khoá', { skip }, async () => {
  const nv = await uid('nv@a.vn');
  await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: PW.ql } });
  const old = await tokenOf('nv@a.vn', PW.nv);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: old })).statusCode, 200);
  let e = errOf(await call('POST', `${API}/${nv}/lock`, { token: t.ql, body: { reason: 'ab' } }));
  assert.equal(e.status, 400, 'lý do ≥ 3 ký tự');
  const h = H.defineHook({ id: 'thu.chan-khoa', module: 'thu', hook: 'user.beforeDeactivate', handle: async (_c, i) => (i.userId === String(nv) ? 'còn ca bán đang mở' : null) });
  H.registerHooks([h]);
  e = errOf(await call('POST', `${API}/${nv}/lock`, { token: t.ql, body: { reason: 'nghỉ việc' } }));
  assert.deepEqual([e.status, e.code], [409, 'CONFLICT']);
  assert.match(e.message, /còn ca bán đang mở/);
  assert.equal((await q('SELECT is_active FROM users WHERE id = $1', [nv])).rows[0].is_active, true, 'hook chặn ⇒ không khoá');
  const t6 = await uid('t2@a.vn');
  await tokenOf('t2@a.vn', PW.t2); // có phiên đang mở để khoá phải thu hồi
  assert.equal((await q('SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [t6])).rows[0].n >= 1, true);
  const l = ok(await call('POST', `${API}/${t6}/lock`, { token: t.ql, body: { reason: 'nghỉ việc' } }));
  assert.equal(l.user.status, 'locked');
  const evs = (await q("SELECT data FROM event_outbox WHERE type = 'core.user.locked' AND subject = $1", [`user:${t6}`])).rows;
  assert.equal(evs.length, 1);
  assert.equal(errOf(await call('POST', `${API}/${t6}/lock`, { token: t.ql, body: { reason: 'lần hai' } })).status, 409, 'đã khoá');
  // người t2: vé cũ chết ngay, đăng nhập đúng mật khẩu ⇒ AUTH_ACCOUNT_DISABLED
  assert.equal(errOf(await login('dv-a', 't2@a.vn', PW.t2)).reason, 'AUTH_ACCOUNT_DISABLED');
  assert.equal((await q('SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [t6])).rows[0].n, 0);
  const u = ok(await call('POST', `${API}/${t6}/unlock`, { token: t.ql, body: { reason: 'quay lại làm' } }));
  assert.equal(u.user.status, 'active');
  assert.equal((await login('dv-a', 't2@a.vn', PW.t2)).statusCode, 200, 'mở khoá ⇒ đăng nhập lại được');
  // duyệt người xin vào = unlock
  const dk = await uid('dk@a.vn');
  assert.equal((await login('dv-a', 'dk@a.vn', PW.dk)).statusCode, 401);
  const a = ok(await call('POST', `${API}/${dk}/unlock`, { token: t.ql, body: { reason: 'đã xác minh' } }));
  assert.equal(a.user.status, 'active');
  const types = (await q("SELECT type, data FROM event_outbox WHERE subject = $1 ORDER BY id", [`user:${dk}`])).rows.map((x) => x.type);
  assert.deepEqual(types, ['core.user.unlocked', 'core.user.activated']);
  assert.equal((await login('dv-a', 'dk@a.vn', PW.dk)).statusCode, 200);
});

test('khoá thu hồi vé đang dùng ngay ở yêu cầu kế (vé của người bị khoá ⇒ 401)', { skip }, async () => {
  const su = await uid('su@a.vn');
  const tok = await tokenOf('su@a.vn', PW.su);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: tok })).statusCode, 200);
  await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: PW.ql } });
  ok(await call('POST', `${API}/${su}/lock`, { token: t.ql, body: { reason: 'kiểm vé cũ' } }));
  assert.equal((await call('GET', '/api/v1/auth/me', { token: tok })).statusCode, 401, 'vé cũ chết ngay');
  ok(await call('POST', `${API}/${su}/unlock`, { token: t.ql, body: { reason: 'xong kiểm' } }));
});

test('gỡ tạm khoá: ngưỡng của đơn vị (bizcity.auth.lockout_threshold) hạ 5 → 3; clear-lockout mở lại đăng nhập', { skip }, async () => {
  const v = (await q('SELECT coalesce(max(version), 0) + 1 AS v FROM setting_values WHERE tenant_id = $1 AND key = $2', [tA, 'bizcity.auth.lockout_threshold'])).rows[0].v;
  await q("INSERT INTO setting_values (id, tenant_id, key, scope_type, scope_id, value, version, created_by) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM setting_values), $1, 'bizcity.auth.lockout_threshold', 'tenant', '', '3', $2, 'test')", [tA, v]);
  const nv = await uid('nv@a.vn');
  const codes = [];
  for (let i = 0; i < 3; i += 1) codes.push(errOf(await login('dv-a', 'nv@a.vn', `sai-mat-khau-so-${i}`)));
  assert.deepEqual(codes.map((c) => c.reason), ['AUTH_INVALID_CREDENTIALS', 'AUTH_INVALID_CREDENTIALS', 'AUTH_TEMPORARILY_LOCKED'], 'khoá ở lần thứ 3');
  assert.equal(errOf(await login('dv-a', 'nv@a.vn', PW.nv)).reason, 'AUTH_TEMPORARILY_LOCKED');
  assert.equal((await q('SELECT status FROM (SELECT CASE WHEN locked_until > now() THEN 1 END AS status FROM users WHERE id = $1) s', [nv])).rows[0].status, 1);
  const l = (await call('GET', `${API}?f.status.eq=temporarily_locked`, { token: t.ql })).json();
  assert.deepEqual((l.data.data ?? l.data).map((x) => x.email), ['nv@a.vn'], 'trạng thái suy ra: tạm khoá');
  const c = ok(await call('POST', `${API}/${nv}/clear-lockout`, { token: t.ql, body: {} }));
  assert.equal(c.user.status, 'active');
  assert.equal((await login('dv-a', 'nv@a.vn', PW.nv)).statusCode, 200);
  assert.equal((await q('SELECT failed_login_count FROM users WHERE id = $1', [nv])).rows[0].failed_login_count, 0);
  await q("INSERT INTO setting_values (id, tenant_id, key, scope_type, scope_id, value, version, created_by) VALUES ((SELECT coalesce(max(id), 0) + 1 FROM setting_values), $1, 'bizcity.auth.lockout_threshold', 'tenant', '', '5', $2, 'test')", [tA, v + 1]);
  t.nv = await tokenOf('nv@a.vn', PW.nv);
});

test('đặt lại mật khẩu: tạm — hiện một lần, buộc đổi, thu hồi phiên; email — dùng lại mã một lần, thu hồi phiên, mật khẩu cũ chưa đổi; bí mật không vào phản hồi lưu', { skip }, async () => {
  const nv = await uid('nv@a.vn');
  await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: PW.ql } });
  const old = await tokenOf('nv@a.vn', PW.nv);
  const key = randomUUID();
  const r1 = await call('POST', `${API}/${nv}/reset-password`, { token: t.ql, body: { mode: 'temporary' }, idem: key });
  const d = ok(r1);
  assert.equal(d.mode, 'temporary'); assert.equal(d.mustChangePassword, true);
  assert.equal(P.checkPassword(d.temporaryPassword, { email: 'nv@a.vn', tenantName: 'Cửa hàng A' }), null, 'mật khẩu tạm qua chính sách');
  assert.ok(d.temporaryPassword.length >= 20);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: old })).statusCode, 401, 'phiên cũ bị thu hồi');
  assert.equal(errOf(await login('dv-a', 'nv@a.vn', PW.nv)).reason, 'AUTH_INVALID_CREDENTIALS', 'mật khẩu cũ hết dùng');
  // gửi lặp: không trả lại mật khẩu thật
  const again = await call('POST', `${API}/${nv}/reset-password`, { token: t.ql, body: { mode: 'temporary' }, idem: key });
  assert.equal(again.json().data.temporaryPassword, '***');
  assert.notEqual(again.json().data.temporaryPassword, d.temporaryPassword);
  const lg = await login('dv-a', 'nv@a.vn', d.temporaryPassword);
  assert.equal(lg.statusCode, 200); assert.equal(lg.json().data.mustChangePassword, true);
  const tmpTok = lg.json().data.accessToken;
  assert.equal(errOf(await call('GET', API, { token: tmpTok })).reason, 'AUTH_PASSWORD_CHANGE_REQUIRED');
  const NEW = 'Mat-khau-moi-cua-nv-77';
  const ch = await call('POST', '/api/v1/auth/change-password', { token: tmpTok, body: { currentPassword: d.temporaryPassword, newPassword: NEW, refreshTransport: 'body' } });
  assert.equal(ch.statusCode, 200, ch.body);
  assert.equal(ch.json().data.mustChangePassword, false);
  SECRETS.push(d.temporaryPassword, NEW);
  PW.nv = NEW;
  // email: mã 30 phút, thư kiểu password_reset, mật khẩu cũ vẫn dùng đến khi đặt lại
  const su = await uid('su@a.vn');
  const sess = await tokenOf('su@a.vn', PW.su);
  const before0 = mailer.mails.length;
  const r = ok(await call('POST', `${API}/${su}/reset-password`, { token: t.ql, body: { mode: 'email' } }));
  assert.equal(r.mode, 'email'); assert.equal(r.temporaryPassword, undefined);
  assert.equal(mailer.mails.length, before0 + 1);
  const m = mailer.mails.at(-1);
  assert.equal(m.kind, 'password_reset'); assert.equal(m.to, 'su@a.vn');
  const raw = /token=([A-Za-z0-9_-]{43})$/.exec(m.link)[1];
  assert.equal((await call('GET', '/api/v1/auth/me', { token: sess })).statusCode, 401, 'email cũng thu hồi phiên (R-USER-21)');
  assert.equal((await q('SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [su])).rows[0].n, 0, 'dòng phiên bị thu hồi ở máy chủ, không chỉ vé hết hiệu lực');
  assert.equal((await login('dv-a', 'su@a.vn', PW.su)).statusCode, 200, 'mật khẩu cũ chưa đổi tới khi dùng liên kết');
  const NEW2 = 'Mat-khau-dat-lai-qua-thu-88';
  assert.equal((await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: NEW2 } })).statusCode, 200, 'dùng lại mã một lần của lát 2');
  assert.equal(errOf(await call('POST', '/api/v1/auth/password/reset', { body: { token: raw, newPassword: NEW2 } })).reason, 'AUTH_TOKEN_INVALID', 'dùng một lần');
  SECRETS.push(NEW2); PW.su = NEW2;
  // chưa có bộ gửi ⇒ EMAIL_CHANNEL_MISSING (không tiêu bước xác thực lại)
  A.registerMailer(null);
  const e = errOf(await call('POST', `${API}/${su}/reset-password`, { token: t.ql, body: { mode: 'email' } }));
  assert.deepEqual([e.status, e.reason], [400, 'EMAIL_CHANNEL_MISSING']);
  A.registerMailer(mailer);
  // tài khoản đã khoá / lời mời chưa nhận không đặt lại được
  const kh = await uid('khoa@a.vn');
  assert.equal(errOf(await call('POST', `${API}/${kh}/reset-password`, { token: t.ql, body: { mode: 'temporary' } })).status, 409);
});

test('lời mời: gửi lại (mã mới huỷ mã cũ) · thu hồi (giữ dòng, status locked) · không gửi lại lời mời đã thu hồi / đã nhận', { skip }, async () => {
  t.nv = await tokenOf('nv@a.vn', PW.nv);
  const inv = ok(await call('POST', `${API}/invite`, { token: t.ql, body: { email: 'moi@a.vn', fullName: 'Người mới', role: 'thu_ngan' } }));
  const id = inv.user.id;
  const first = /token=([A-Za-z0-9_-]{43})$/.exec(mailer.mails.filter((m) => m.to === 'moi@a.vn').at(-1).link)[1];
  const n0 = mailer.mails.filter((m) => m.to === 'moi@a.vn').length;
  const rs = ok(await call('POST', `${API}/${id}/invite/resend`, { token: t.ql, body: {} }));
  assert.equal(rs.user.status, 'invited');
  assert.equal(mailer.mails.filter((m) => m.to === 'moi@a.vn').length, n0 + 1);
  const second = /token=([A-Za-z0-9_-]{43})$/.exec(mailer.mails.filter((m) => m.to === 'moi@a.vn').at(-1).link)[1];
  assert.notEqual(first, second);
  assert.equal(errOf(await call('GET', `/api/v1/auth/invite?token=${first}`)).reason, 'AUTH_TOKEN_INVALID', 'mã cũ đã huỷ');
  assert.equal((await call('GET', `/api/v1/auth/invite?token=${second}`)).statusCode, 200);
  assert.equal((await q("SELECT count(*)::int AS n FROM user_tokens WHERE user_id = $1 AND used_at IS NULL AND revoked_at IS NULL", [id])).rows[0].n, 1, 'một mã còn sống');
  // thu hồi
  const rv = ok(await call('POST', `${API}/${id}/invite/revoke`, { token: t.ql, body: {} }));
  assert.equal(rv.user.status, 'locked');
  assert.equal(errOf(await call('GET', `/api/v1/auth/invite?token=${second}`)).reason, 'AUTH_TOKEN_INVALID');
  assert.equal((await q('SELECT count(*)::int AS n FROM users WHERE id = $1', [id])).rows[0].n, 1, 'giữ dòng');
  assert.equal(errOf(await call('POST', `${API}/${id}/invite/resend`, { token: t.ql, body: {} })).status, 409);
  assert.equal(errOf(await call('POST', `${API}/${id}/invite/revoke`, { token: t.ql, body: {} })).status, 409);
  // người đã nhận lời mời không gửi lại được
  const nv = await uid('nv@a.vn');
  assert.equal(errOf(await call('POST', `${API}/${nv}/invite/resend`, { token: t.ql, body: {} })).status, 409);
  // không có bộ gửi ⇒ EMAIL_CHANNEL_MISSING
  const inv2 = ok(await call('POST', `${API}/invite`, { token: t.ql, body: { email: 'moi2@a.vn', fullName: 'Mới hai', role: 'thu_ngan' } }));
  A.registerMailer(null);
  assert.equal(errOf(await call('POST', `${API}/${inv2.user.id}/invite/resend`, { token: t.ql, body: {} })).reason, 'EMAIL_CHANNEL_MISSING');
  A.registerMailer(mailer);
  // đơn vị khác: 404
  assert.equal((await call('POST', `${API}/${inv2.user.id}/invite/revoke`, { token: t.chuB, body: {} })).statusCode, 404);
  // người không đủ quyền: 403
  assert.equal((await call('POST', `${API}/${inv2.user.id}/invite/revoke`, { token: t.nv, body: {} })).statusCode, 403);
});

test('tạo với mật khẩu tạm: trả một lần, phải đổi, email trùng ⇒ USER_EMAIL_TAKEN kèm trạng thái, qua chính sách mật khẩu, sự kiện, không lộ trong bằng chứng', { skip }, async () => {
  t.nv = await tokenOf('nv@a.vn', PW.nv);
  await call('POST', '/api/v1/auth/step-up', { token: t.ql, body: { password: PW.ql } });
  const key = randomUUID();
  const r = await call('POST', API, { token: t.ql, body: { email: ' Tao.Moi@A.vn ', fullName: 'Tạo mới', role: 'thu_ngan' }, idem: key });
  assert.equal(r.statusCode, 201, r.body);
  const d = r.json().data;
  assert.equal(d.user.email, 'tao.moi@a.vn'); assert.equal(d.user.status, 'must_change_password');
  assert.equal(P.checkPassword(d.temporaryPassword, { email: d.user.email, tenantName: 'Cửa hàng A' }), null);
  SECRETS.push(d.temporaryPassword);
  const lg = await login('dv-a', 'tao.moi@a.vn', d.temporaryPassword);
  assert.equal(lg.statusCode, 200); assert.equal(lg.json().data.mustChangePassword, true);
  const again = await call('POST', API, { token: t.ql, body: { email: ' Tao.Moi@A.vn ', fullName: 'Tạo mới', role: 'thu_ngan' }, idem: key });
  assert.equal(again.json().data.temporaryPassword, '***', 'gửi lặp: mật khẩu đã che');
  // trùng
  const e = errOf(await call('POST', API, { token: t.ql, body: { email: 'khoa@a.vn', fullName: 'Trùng', role: 'thu_ngan' } }));
  assert.deepEqual([e.status, e.code, e.reason, e.details.status], [409, 'CONFLICT', 'USER_EMAIL_TAKEN', 'locked']);
  // vai không có trong sổ / email xấu
  assert.equal(errOf(await call('POST', API, { token: t.ql, body: { email: 'x@a.vn', fullName: 'X', role: 'khong_co_vai' } })).status, 400);
  assert.equal(errOf(await call('POST', API, { token: t.ql, body: { email: 'khong-phai-email', fullName: 'X', role: 'thu_ngan' } })).status, 400);
  const ev = (await q("SELECT type FROM event_outbox WHERE subject = $1", [`user:${d.user.id}`])).rows.map((x) => x.type);
  assert.deepEqual(ev, ['core.user.activated']);
  // thiếu quyền
  assert.equal((await call('POST', API, { token: t.nv, body: { email: 'y@a.vn', fullName: 'Y', role: 'thu_ngan' } })).statusCode, 403);
});

test('sửa: họ tên; đổi vai chính có hiệu lực ngay (session_version++, thu hồi phiên, ghi roleChange, sự kiện); vai không có trong sổ ⇒ 400', { skip }, async () => {
  const nv = await uid('nv@a.vn');
  const tok = await tokenOf('nv@a.vn', PW.nv);
  const sv0 = (await q('SELECT session_version FROM users WHERE id = $1', [nv])).rows[0].session_version;
  const n = ok(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: { fullName: 'Nhân viên đã đổi tên' } }));
  assert.equal(n.user.fullName, 'Nhân viên đã đổi tên');
  assert.equal((await call('GET', '/api/v1/auth/me', { token: tok })).statusCode, 200, 'đổi họ tên không đăng xuất');
  assert.equal(errOf(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: {} })).status, 400, 'không có gì để sửa');
  assert.equal(errOf(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: { role: 'khong_co_vai' } })).status, 400);
  const ch = ok(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: { role: 'quan_ly' } }));
  assert.equal(ch.user.role, 'quan_ly');
  assert.equal((await q('SELECT session_version FROM users WHERE id = $1', [nv])).rows[0].session_version, sv0 + 1);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: tok })).statusCode, 401, 'vé cũ chết ngay');
  assert.equal((await q('SELECT count(*)::int AS n FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [nv])).rows[0].n, 0);
  const ev = (await q("SELECT data FROM event_outbox WHERE type = 'core.user.role-changed' AND subject = $1", [`user:${nv}`])).rows;
  assert.equal(ev.length, 1); assert.deepEqual([ev[0].data.from, ev[0].data.to], ['thu_ngan', 'quan_ly']);
  const aud = (await q("SELECT after_data FROM audit_logs WHERE action = 'core.users.update' AND object_id = $1 ORDER BY id DESC LIMIT 1", [String(nv)])).rows[0].after_data;
  assert.deepEqual(aud.notes.roleChange, { userId: String(nv), from: 'thu_ngan', to: 'quan_ly' }, 'bằng chứng có roleChange cho lịch sử vai');
  // trả lại
  ok(await call('PATCH', `${API}/${nv}`, { token: t.ql, body: { role: 'thu_ngan' } }));
  t.nv = await tokenOf('nv@a.vn', PW.nv);
});

test('thu hồi phiên: một phiên hoặc tất cả; phiên của người khác ⇒ 404; vé cũ không phiên cũng hết', { skip }, async () => {
  const nv = await uid('nv@a.vn');
  const a = await tokenOf('nv@a.vn', PW.nv); const b = await tokenOf('nv@a.vn', PW.nv);
  const g = ok(await call('GET', `${API}/${nv}`, { token: t.ql }));
  assert.ok(g.sessions.length >= 2);
  const ssnA = JSON.parse(Buffer.from(a.split('.')[1], 'base64url').toString()).ssn;
  assert.equal(ok(await call('POST', `${API}/${nv}/sessions/revoke`, { token: t.ql, body: { sessionId: ssnA } })).revoked, 1);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: a })).statusCode, 401);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: b })).statusCode, 200, 'phiên khác còn');
  const other = (await q('SELECT id FROM user_sessions WHERE user_id = 2 AND revoked_at IS NULL LIMIT 1')).rows[0].id;
  assert.equal((await call('POST', `${API}/${nv}/sessions/revoke`, { token: t.ql, body: { sessionId: other } })).statusCode, 404, 'phiên của người khác không thu hồi qua người này');
  assert.ok(ok(await call('POST', `${API}/${nv}/sessions/revoke`, { token: t.ql, body: {} })).revoked >= 1);
  assert.equal((await call('GET', '/api/v1/auth/me', { token: b })).statusCode, 401);
  t.nv = await tokenOf('nv@a.vn', PW.nv);
  assert.equal((await call('POST', `${API}/${nv}/sessions/revoke`, { token: t.nv, body: {} })).statusCode, 403);
});

test('cách ly đơn vị: quản trị đơn vị B không thao tác được người của A (mọi action ⇒ 404), không thấy trong danh sách', { skip }, async () => {
  const nv = await uid('nv@a.vn');
  for (const [m, p, b] of [['GET', `${API}/${nv}`], ['GET', `${API}/${nv}/effective-permissions`], ['POST', `${API}/${nv}/unlock`, { reason: 'thử đơn vị khác' }], ['POST', `${API}/${nv}/clear-lockout`, {}],
    ['POST', `${API}/${nv}/sessions/revoke`, {}], ['PATCH', `${API}/${nv}`, { fullName: 'Bị đổi' }], ['POST', `${API}/${nv}/lock`, { reason: 'thử đơn vị khác', confirmPassword: PW.chuB }],
    ['POST', `${API}/${nv}/reset-password`, { mode: 'temporary', confirmPassword: PW.chuB }]]) {
    assert.equal((await call(m, p, { token: t.chuB, body: b })).statusCode, 404, `${m} ${p}`);
  }
  assert.notEqual((await q('SELECT full_name FROM users WHERE id = $1', [nv])).rows[0].full_name, 'Bị đổi');
});

test('bí mật không vào audit_logs / action_requests / event_outbox / notifications (mật khẩu xác nhận, mật khẩu tạm, mã); thư không vào log', { skip }, async () => {
  const dump = JSON.stringify((await q('SELECT * FROM audit_logs')).rows) + JSON.stringify((await q('SELECT * FROM action_requests')).rows)
    + JSON.stringify((await q('SELECT * FROM event_outbox')).rows) + JSON.stringify((await q('SELECT * FROM notifications')).rows);
  for (const s of SECRETS) assert.ok(!dump.includes(s), `lộ bí mật ${s.slice(0, 6)}…`);
  for (const m of mailer.mails) { const raw = /token=([A-Za-z0-9_-]{43})$/.exec(m.link)?.[1]; if (raw) assert.ok(!dump.includes(raw), 'lộ mã một lần'); }
  const acts = new Set((await q("SELECT DISTINCT action FROM audit_logs WHERE action LIKE 'core.users.%' OR action = 'core.auth.step-up'")).rows.map((x) => x.action));
  for (const a of ['core.users.lock', 'core.users.unlock', 'core.users.create', 'core.users.update', 'core.users.reset-password', 'core.users.clear-lockout', 'core.users.sessions.revoke', 'core.users.invite.resend', 'core.users.invite.revoke', 'core.auth.step-up']) {
    assert.ok(acts.has(a), `thiếu bằng chứng ${a}`);
  }
  assert.equal(S.stepUpRequired().details.reason, 'AUTH_STEP_UP_REQUIRED');
  assert.equal(U.generateTemporaryPassword({ email: 'a@a.vn', tenantName: 'A', minLength: 40 }).length >= 40, true, 'mật khẩu tạm theo ngưỡng dài của đơn vị');
});
