// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:47 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c — gán / thu hồi vai theo đơn vị: kiểm ô (vai, lý do, ngày), đầu vào core.roles.assign / revoke
//   (không gửi thừa), gán lại đúng lần cũ ⇒ không tạo dòng mới, lỗi lõi ra câu riêng; sheet vẽ đúng; và QUA HTTP thật: lõi nhận đúng khuôn và từ chối khoá API.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/assign-model.js');
const S = await import('../dist/assign-sheets.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const TODAY = '2026-12-08';
const F = (x = {}) => ({ ...M.EMPTY_ASSIGN_FORM, ...x });
const USER = { id: '5', fullName: 'Hùng Trần', email: 'hung@hoamai.vn' };
const ROLES = [{ key: 'owner', label: 'Chủ sở hữu', type: 'system' }, { key: 'staff', label: 'Nhân viên', type: 'system' }, { key: 'ql_ch', label: 'Quản lý cửa hàng', type: 'tenant' }, { key: 'cu', label: 'Vai cũ', type: 'tenant', isActive: false }];
const A2 = { id: 'a2', role: 'ql_ch', label: 'Quản lý cửa hàng', kind: 'tenant', scopeType: 'branch', scopeId: '3', purpose: 'operate', validFrom: '2026-10-01T00:00:00Z', validTo: '2026-12-31T00:00:00Z' };
const fake = (answers) => { const sent = []; const call = async (id, input) => { sent.push([id, input]); const a = answers[id]; if (a?.err) throw a.err; return a; }; return { call, sent }; };

test('kiểm ô trước khi gửi: vai bắt buộc, lý do 3–200, ngày đúng khuôn, kết thúc ≥ bắt đầu (hoặc hôm nay)', () => {
  assert.deepEqual(M.assignProblems(F(), TODAY), { role: 'assign.err_role', reason: 'lock.err_reason' });
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca' }), TODAY), {});
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'ab' }), TODAY), { reason: 'lock.err_reason' });
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'x'.repeat(201) }), TODAY), { reason: 'lock.err_reason_long' });
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validTo: '2026-12-07' }), TODAY), { validTo: 'assign.err_valid_to' }, 'trước hôm nay');
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validTo: TODAY }), TODAY), {}, 'đúng hôm nay được');
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validFrom: '2027-01-10', validTo: '2027-01-05' }), TODAY), { validTo: 'assign.err_valid_to' }, 'trước ngày bắt đầu');
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validFrom: '2027-01-10', validTo: '2027-01-10' }), TODAY), {});
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validFrom: '10/01/2027' }), TODAY), { validFrom: 'assign.err_date' });
  assert.deepEqual(M.assignProblems(F({ role: 'ql_ch', reason: 'Lên ca', validTo: '31/12/2026' }), TODAY), { validTo: 'assign.err_valid_to' });
});

test('đầu vào core.roles.assign: cả đơn vị · vận hành · không hạn ⇒ không gửi thừa; đủ ô ⇒ đủ trường', () => {
  assert.deepEqual(M.assignFormInput(F({ role: 'ql_ch', reason: ' Lên ca ' }), '5'), { id: '5', role: 'ql_ch', reason: 'Lên ca' });
  assert.deepEqual(M.assignFormInput(F({ role: 'ql_ch', scope: 'branch:3', purpose: 'report', validFrom: '2026-12-10', validTo: '2026-12-31', reason: 'Lên ca' }), '5', 'pw'),
    { id: '5', role: 'ql_ch', scope: { type: 'branch', id: '3' }, purpose: 'report', validTo: '2026-12-31', reason: 'Lên ca', confirmPassword: 'pw', validFrom: '2026-12-10' });
  assert.equal(M.isAssignDirty(F()), false);
  for (const x of [{ role: 'a' }, { reason: 'a' }, { validFrom: TODAY }, { validTo: TODAY }, { scope: 'branch:3' }, { purpose: 'report' }]) assert.equal(M.isAssignDirty(F(x)), true, JSON.stringify(x));
  assert.equal(M.isAssignDirty(F({ reason: '   ' })), false);
});

test('runAssign / runRevoke: thành công, gán lại đúng lần cũ, lỗi lõi ⇒ câu riêng + cách sửa', async () => {
  const a = fake({ 'core.roles.assign': { id: '77', created: true } });
  assert.deepEqual(await M.runAssign(a.call, F({ role: 'ql_ch', reason: 'Lên ca' }), '5', t), { ok: true, id: '77', created: true });
  assert.deepEqual(a.sent, [['core.roles.assign', { id: '5', role: 'ql_ch', reason: 'Lên ca' }]]);
  assert.deepEqual(await M.runAssign(fake({ 'core.roles.assign': { id: '70', created: false } }).call, F({ role: 'ql_ch', reason: 'Lên ca' }), '5', t), { ok: true, id: '70', created: false });
  const su = await M.runAssign(fake({ 'core.roles.assign': { err: { code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' } } } }).call, F({ role: 'ql_ch', reason: 'Lên ca' }), '5', t);
  assert.equal(su.problem.fix, 'step_up');
  assert.equal(su.problem.message, t('assign.reason.auth_step_up_required'));
  const cf = await M.runAssign(fake({ 'core.roles.assign': { err: { code: 'CONFLICT', message: 'x', details: { field: 'role' } } } }).call, F({ role: 'staff', reason: 'Lên ca' }), '5', t);
  assert.equal(cf.problem.message, t('assign.reason.conflict'));
  assert.equal(cf.problem.hint, t('assign.fix.conflict'));
  const r = fake({ 'core.roles.revoke': { id: 'a2' } });
  assert.deepEqual(await M.runRevoke(r.call, '5', 'a2', ' Chuyển Quận 1 ', t), { ok: true });
  assert.deepEqual(r.sent, [['core.roles.revoke', { id: '5', assignmentId: 'a2', reason: 'Chuyển Quận 1' }]]);
  const lo = await M.runRevoke(fake({ 'core.roles.revoke': { err: { code: 'CONFLICT', message: 'x', details: { reason: 'AUTHZ_LAST_OWNER' }, requestId: 'r7' } } }).call, '5', 'a2', 'Chuyển', t);
  assert.equal(lo.problem.message, t('revoke.reason.authz_last_owner'));
  assert.equal(lo.problem.hint, t('revoke.fix.authz_last_owner'));
  assert.equal(lo.problem.requestId, 'r7');
});

test('sheet gán vai: vai (không Chủ sở hữu, không vai ngừng), vai riêng có nhãn, phạm vi của app, mục đích, hiệu lực, lý do; ô mật khẩu chỉ khi lõi đòi', () => {
  const base = { open: true, call: async () => ({}), user: USER, roles: ROLES, onClose: () => {}, today: TODAY, scopeOptions: [{ type: 'branch', id: '1', label: 'Chi nhánh Quận 1' }, { type: 'tenant', label: 'bỏ' }] };
  const a = html(h(S.AssignRoleSheet, base));
  assert.match(a, /Gán vai · Hùng Trần/);
  assert.match(a, /<option value="staff">Nhân viên<\/option>/);
  assert.match(a, /<option value="ql_ch">Quản lý cửa hàng · vai riêng của đơn vị<\/option>/);
  assert.doesNotMatch(a, /value="owner"|value="cu"/);
  assert.match(a, /<option value="branch:1">Chi nhánh Quận 1<\/option>/);
  assert.equal((a.match(/value="tenant"/g) ?? []).length, 1, 'phạm vi "tenant" của app bị bỏ (đã có Cả đơn vị)');
  assert.match(a, /<option value="report">/);
  assert.match(a, /Từ ngày/);
  assert.match(a, /Đến ngày/);
  assert.match(a, /id="bz-asg-reason"/);
  assert.match(a, /phiên đăng nhập không bị ngắt/);
  assert.doesNotMatch(a, /current-password/);
  const b = html(h(S.AssignRoleSheet, { ...base, initialForm: { role: 'ql_ch', reason: 'Lên ca' }, initialProblem: { reason: 'AUTH_STEP_UP_REQUIRED', message: t('assign.reason.auth_step_up_required'), fix: 'step_up', code: 'FORBIDDEN' } }));
  assert.match(b, /current-password/);
  assert.match(b, /quyền rủi ro cao/);
  assert.match(b, /data-reason="AUTH_STEP_UP_REQUIRED"/);
  assert.match(html(h(S.AssignRoleSheet, { ...base, roles: undefined, call: () => new Promise(() => {}) })), /Đang tải danh sách vai/);
  assert.equal(html(h(S.AssignRoleSheet, { ...base, open: false })), '');
});

test('sheet thu hồi vai: lần gán nào (người, phạm vi, hiệu lực), lý do bắt buộc, hậu quả; lỗi trong sheet', () => {
  const base = { open: true, call: async () => ({}), user: USER, assignment: A2, onClose: () => {} };
  const a = html(h(S.RevokeRoleSheet, base));
  assert.match(a, /Thu hồi vai · Quản lý cửa hàng/);
  assert.match(a, /data-assignment="a2"/);
  assert.match(a, /<dd>Hùng Trần<\/dd>/);
  assert.match(a, /<dd>Chi nhánh #3<\/dd>/);
  assert.match(a, /→/);
  assert.match(a, /Lý do thu hồi/);
  assert.match(a, /Hùng Trần mất quyền của vai này từ lần gọi kế/);
  assert.match(a, /data-act="submit"[^>]*>Thu hồi vai</);
  const b = html(h(S.RevokeRoleSheet, { ...base, initialReason: 'Chuyển', initialProblem: { reason: 'AUTHZ_LAST_OWNER', message: t('revoke.reason.authz_last_owner'), code: 'CONFLICT', requestId: 'r7' } }));
  assert.match(b, /CONFLICT · AUTHZ_LAST_OWNER · r7/);
  assert.match(b, /value="Chuyển"/);
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_gan_thu_hoi_vai_u4c');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u4c', [{ key: 'u4c_nv', label: 'Nhân viên u4c', permissions: ['documents:read'] }]); // app mẫu chỉ có Chủ sở hữu
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: đầu vào gán / thu hồi đúng khuôn lõi nhận (không VALIDATION); khoá API ⇒ lõi từ chối với câu riêng, không ghi dòng nào', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const id = String((await c.query('SELECT id FROM users ORDER BY created_at LIMIT 1')).rows[0].id);
    const n0 = (await c.query('SELECT count(*)::int n FROM user_role_assignments')).rows[0].n;
    const g = await M.runAssign(call, F({ role: 'u4c_nv', purpose: 'report', validTo: '2027-01-31', reason: 'Thử u4c' }), id, t);
    assert.equal(g.ok, false);
    assert.notEqual(g.problem.code, 'VALIDATION_ERROR', `khuôn đầu vào đúng: ${g.problem.reason}`);
    assert.equal(g.problem.message, t(`assign.reason.${g.problem.reason.toLowerCase()}`), `lý do ${g.problem.reason} có câu riêng`);
    const r = await M.runRevoke(call, id, '1', 'Thử u4c', t);
    assert.equal(r.ok, false);
    assert.notEqual(r.problem.code, 'VALIDATION_ERROR', `khuôn đầu vào đúng: ${r.problem.reason}`);
    assert.equal(r.problem.message, t(`revoke.reason.${r.problem.reason.toLowerCase()}`), `lý do ${r.problem.reason} có câu riêng`);
    assert.equal((await c.query('SELECT count(*)::int n FROM user_role_assignments')).rows[0].n, n0, 'không ghi dòng nào');
  } finally { await c.end(); }
});
