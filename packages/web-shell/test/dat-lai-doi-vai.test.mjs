// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:38 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — sheet Đặt lại mật khẩu (email / mật khẩu tạm hiện một lần, xác thực lại) và Đổi vai chính
//   (vai chọn được, hậu quả đăng xuất mọi máy); lỗi lõi ra câu riêng theo vùng chữ; và QUA HTTP thật: lõi từ chối khoá API ⇒ câu riêng, không đổi gì.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const A = await import('../dist/account-model.js');
const S = await import('../dist/account-sheets.js');
const L = await import('../dist/lock-model.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const USER = { id: '5', fullName: 'Hoa Võ', email: 'hoa@hoamai.vn', role: 'staff' };
const ROLES = [
  { key: 'owner', label: 'Chủ sở hữu', type: 'system' }, { key: 'staff', label: 'Nhân viên', type: 'system' }, { key: 'accountant', label: 'Kế toán', type: 'system' },
  { key: 'old', label: 'Vai cũ', type: 'system', isActive: false }, { key: 'ql_kho', label: 'Quản lý kho', type: 'tenant' },
];
const fake = (answers) => { const sent = []; const call = async (id, input) => { sent.push([id, input]); const a = answers[id]; if (a?.err) throw a.err; return a; }; return { call, sent }; };

test('đầu vào đặt lại mật khẩu; mật khẩu xác thực lại chỉ gửi khi có', () => {
  assert.deepEqual(A.RESET_MODES, ['email', 'temporary']);
  assert.deepEqual(A.resetInput('5', 'email'), { id: '5', mode: 'email' });
  assert.deepEqual(A.resetInput('5', 'temporary', 'pw'), { id: '5', mode: 'temporary', confirmPassword: 'pw' });
  assert.deepEqual(A.resetInput('5', 'temporary', ''), { id: '5', mode: 'temporary' });
});

test('runReset: email ⇒ hạn liên kết; tạm ⇒ mật khẩu một lần; lỗi lõi ⇒ câu riêng + cách sửa', async () => {
  const e1 = fake({ 'core.users.reset-password': { ok: true, mode: 'email', expiresAt: '2026-12-08T11:00:00Z' } });
  assert.deepEqual(await A.runReset(e1.call, '5', 'email', t), { ok: true, done: { mode: 'email', expiresAt: '2026-12-08T11:00:00Z' } });
  assert.deepEqual(e1.sent, [['core.users.reset-password', { id: '5', mode: 'email' }]]);
  const e2 = fake({ 'core.users.reset-password': { ok: true, mode: 'temporary', temporaryPassword: 'Tm-1', mustChangePassword: true } });
  assert.deepEqual(await A.runReset(e2.call, '5', 'temporary', t, 'pw'), { ok: true, done: { mode: 'temporary', temporaryPassword: 'Tm-1' } });
  assert.deepEqual(e2.sent[0][1], { id: '5', mode: 'temporary', confirmPassword: 'pw' });
  const e3 = fake({ 'core.users.reset-password': { ok: true, mode: 'email', temporaryPassword: 'lạ' } });
  assert.equal((await A.runReset(e3.call, '5', 'email', t)).done.temporaryPassword, undefined, 'email ⇒ không bao giờ hiện mật khẩu');
  const su = await A.runReset(fake({ 'core.users.reset-password': { err: { code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' } } } }).call, '5', 'temporary', t);
  assert.equal(su.ok, false);
  assert.equal(su.problem.fix, 'step_up');
  assert.equal(su.problem.message, t('pw.reason.auth_step_up_required'));
  const em = await A.runReset(fake({ 'core.users.reset-password': { err: { code: 'VALIDATION_ERROR', message: 'x', details: { reason: 'EMAIL_CHANNEL_MISSING' }, requestId: 'r1' } } }).call, '5', 'email', t);
  assert.equal(em.problem.reason, 'EMAIL_CHANNEL_MISSING');
  assert.equal(em.problem.hint, t('pw.fix.email_channel_missing'));
  assert.equal(em.problem.requestId, 'r1');
  const cf = await A.runReset(fake({ 'core.users.reset-password': { err: { code: 'CONFLICT', message: 'Chỉ đặt lại…', details: { status: 'invited' } } } }).call, '5', 'email', t);
  assert.equal(cf.problem.message, t('pw.reason.conflict'));
  const un = await A.runReset(fake({ 'core.users.reset-password': { err: { code: 'WEIRD', message: 'Câu của lõi' } } }).call, '5', 'email', t);
  assert.equal(un.problem.message, 'Câu của lõi', 'lý do lạ ⇒ câu của lõi');
  const nm = await A.runReset(fake({ 'core.users.reset-password': { err: { code: 'WEIRD' } } }).call, '5', 'email', t);
  assert.equal(nm.problem.message, t('pw.reason.other'));
});

test('problemOf theo vùng chữ; lockProblem giữ nguyên chữ của u7', () => {
  const e = { code: 'CONFLICT', message: 'x', details: { reason: 'AUTHZ_LAST_OWNER' } };
  assert.equal(L.problemOf(e, t, 'role').message, t('role.reason.authz_last_owner'));
  assert.equal(L.problemOf(e, t, 'role').hint, t('role.fix.authz_last_owner'));
  assert.equal(L.lockProblem(e, t).message, t('lock.reason.authz_last_owner'));
  assert.equal(L.lockProblem(e, t).hint, t('lock.fix.authz_last_owner'));
  assert.deepEqual(L.lockProblem({ code: 'CONFLICT', message: 'x', details: { blockedBy: ['Đơn #1'] } }, t).blockedBy, ['Đơn #1']);
});

test('vai chính chọn được: vai hệ thống đang dùng, không Chủ sở hữu, không vai hiện tại; runRoleChange', async () => {
  assert.deepEqual(A.roleChoices(ROLES, 'staff').map((r) => r.key), ['accountant']);
  assert.deepEqual(A.roleChoices(ROLES, 'owner').map((r) => r.key), ['staff', 'accountant']);
  const none = await A.runRoleChange(fake({}).call, '5', '', t);
  assert.deepEqual(none, { ok: false, problem: { reason: 'ROLE_REQUIRED', message: t('role.err_pick') } });
  const ok = fake({ 'core.users.update': { user: { id: '5', role: 'accountant' } } });
  assert.deepEqual(await A.runRoleChange(ok.call, '5', 'accountant', t), { ok: true, role: 'accountant' });
  assert.deepEqual(ok.sent, [['core.users.update', { id: '5', role: 'accountant' }]], 'chỉ gửi id + role');
  const lo = await A.runRoleChange(fake({ 'core.users.update': { err: { code: 'CONFLICT', message: 'x', details: { reason: 'AUTHZ_LAST_OWNER' } } } }).call, '5', 'staff', t);
  assert.equal(lo.problem.message, t('role.reason.authz_last_owner'));
  const va = await A.runRoleChange(fake({ 'core.users.update': { err: { code: 'VALIDATION_ERROR', message: 'x', details: { field: 'role' } } } }).call, '5', 'zz', t);
  assert.equal(va.problem.message, t('role.reason.validation_error'));
});

test('sheet đặt lại: hai cách (email đề xuất), ô mật khẩu chỉ hiện khi lõi đòi; xong ⇒ mật khẩu tạm hiện MỘT lần, email ⇒ hạn liên kết', () => {
  const base = { open: true, call: async () => ({}), user: USER, onClose: () => {} };
  const a = html(h(S.ResetPasswordSheet, base));
  assert.match(a, /Đặt lại mật khẩu · Hoa Võ/);
  assert.match(a, /checked="" value="email"/);
  assert.match(a, /hoa@hoamai\.vn/);
  assert.match(a, /data-act="submit"[^>]*>Gửi liên kết</);
  assert.doesNotMatch(a, /current-password/);
  const b = html(h(S.ResetPasswordSheet, { ...base, initialMode: 'temporary', initialProblem: { reason: 'AUTH_STEP_UP_REQUIRED', message: t('pw.reason.auth_step_up_required'), fix: 'step_up', code: 'FORBIDDEN' } }));
  assert.match(b, /checked="" value="temporary"/);
  assert.match(b, /autoComplete="current-password"|autocomplete="current-password"/);
  assert.match(b, /data-reason="AUTH_STEP_UP_REQUIRED"/);
  assert.match(b, />Tạo mật khẩu tạm</);
  const c = html(h(S.ResetPasswordSheet, { ...base, initialDone: { mode: 'temporary', temporaryPassword: 'Tm-9kq' } }));
  assert.match(c, /<code data-secret="once">Tm-9kq<\/code>/);
  assert.match(c, /Chỉ hiện lần này/);
  assert.match(c, /data-act="close"/);
  assert.doesNotMatch(c, /data-act="submit"/);
  const d = html(h(S.ResetPasswordSheet, { ...base, initialDone: { mode: 'email', expiresAt: '2026-12-08T11:00:00Z' } }));
  assert.match(d, /Đã gửi liên kết · Hoa Võ/);
  assert.match(d, /hết hạn lúc \d/);
  assert.doesNotMatch(d, /data-secret/);
  assert.equal(html(h(S.ResetPasswordSheet, { ...base, open: false })), '');
});

test('sheet đổi vai chính: vai hiện tại, ô chọn đúng vai, hậu quả nói số máy; lỗi trong sheet', () => {
  const base = { open: true, call: async () => ({}), user: USER, roles: ROLES, onClose: () => {} };
  const a = html(h(S.ChangeRoleSheet, { ...base, sessions: 2 }));
  assert.match(a, /Đổi vai chính · Hoa Võ/);
  assert.match(a, /data-role="staff">Nhân viên</);
  assert.match(a, /<option value="accountant">Kế toán<\/option>/);
  assert.doesNotMatch(a, /value="owner"|value="old"|value="ql_kho"|<option value="staff"/);
  assert.match(a, /đăng xuất khỏi 2 máy/);
  assert.match(a, /data-act="submit"[^>]*disabled=""/, 'chưa chọn vai ⇒ nút tắt');
  const b = html(h(S.ChangeRoleSheet, { ...base, sessions: 0, initialRole: 'accountant', initialProblem: { reason: 'AUTHZ_LAST_OWNER', message: t('role.reason.authz_last_owner'), hint: t('role.fix.authz_last_owner'), code: 'CONFLICT', requestId: 'r9' } }));
  assert.match(b, /lần đăng nhập kế, Hoa Võ dùng quyền của Kế toán/);
  assert.match(b, /data-reason="AUTHZ_LAST_OWNER"/);
  assert.match(b, /CONFLICT · AUTHZ_LAST_OWNER · r9/);
  const c = html(h(S.ChangeRoleSheet, { ...base, roles: undefined, call: () => new Promise(() => {}) }));
  assert.match(c, /Đang tải danh sách vai/);
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_dat_lai_doi_vai_u4b');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u4b', [{ key: 'u4b_nv', label: 'Nhân viên u4b', permissions: ['documents:read'] }]); // app mẫu chỉ có Chủ sở hữu
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: vai chọn được từ core.roles.list; khoá API (đứng tên chủ) đặt lại mật khẩu / đổi vai chính mình ⇒ lõi từ chối (AUTHZ_SELF_ASSIGN), câu riêng, không đổi gì', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const roles = (await call('core.roles.list', {})).roles;
  const choices = A.roleChoices(roles, 'owner');
  assert.ok(choices.some((r) => r.key === 'u4b_nv') && !choices.some((r) => r.key === 'owner'));
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const before = (await c.query('SELECT id, role, password_hash FROM users ORDER BY created_at LIMIT 1')).rows[0];
    const r = await A.runReset(call, String(before.id), 'temporary', t);
    assert.equal(r.ok, false);
    assert.equal(r.problem.message, t(`pw.reason.${r.problem.reason.toLowerCase()}`), `lý do ${r.problem.reason} có câu riêng trong bộ chữ`);
    const g = await A.runRoleChange(call, String(before.id), 'u4b_nv', t);
    assert.equal(g.ok, false);
    assert.equal(g.problem.message, t(`role.reason.${g.problem.reason.toLowerCase()}`), `lý do ${g.problem.reason} có câu riêng trong bộ chữ`);
    const after1 = (await c.query('SELECT role, password_hash FROM users WHERE id = $1', [before.id])).rows[0];
    assert.equal(after1.role, before.role, 'vai không đổi');
    assert.equal(after1.password_hash, before.password_hash, 'mật khẩu không đổi');
  } finally { await c.end(); }
});
