// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:02 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 — sheet "Mời / tạo người dùng": vai chọn được, kiểm ô, đầu vào gửi lõi (mời · tạo · gán vai theo đơn vị),
//   lỗi của lõi ⇒ câu + cách sửa + nút sửa nhanh, vẽ đủ khung mockup u3 (hai cách, lỗi trong sheet, mật khẩu tạm một lần, gán hỏng nói rõ), và QUA HTTP thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/invite-model.js');
const S = await import('../dist/invite-sheet.js');
const W = await import('../dist/index.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const ROLES = [
  { key: 'owner', label: 'Chủ sở hữu', type: 'system', isActive: true },
  { key: 'staff', label: 'Nhân viên chăm sóc', type: 'system', isActive: true },
  { key: 'old', label: 'Vai cũ', type: 'system', isActive: false },
  { key: 'ql_cua_hang', label: 'Quản lý cửa hàng', type: 'tenant', isActive: true },
];
const F = (x = {}) => ({ ...M.EMPTY_ADD_FORM, email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff', ...x });

test('vai chọn được: vai chính = vai hệ thống đang dùng, không Chủ sở hữu; vai theo đơn vị = mọi vai đang dùng trừ Chủ sở hữu', () => {
  assert.deepEqual(M.primaryRoles(ROLES).map((r) => r.key), ['staff']);
  assert.deepEqual(M.extraRoles(ROLES).map((r) => r.key), ['staff', 'ql_cua_hang']);
  assert.deepEqual(M.primaryRoles([{ key: 'a', label: 'A' }]).map((r) => r.key), ['a'], 'thiếu type / isActive ⇒ coi là vai hệ thống đang dùng');
});

test('phạm vi: khoá ô chọn ↔ phạm vi gửi lõi; id lạ ⇒ cả đơn vị', () => {
  assert.equal(M.scopeKey({ type: 'tenant' }), 'tenant');
  assert.equal(M.scopeKey({ type: 'branch', id: '3' }), 'branch:3');
  assert.equal(M.scopeKey({ type: 'branch' }), 'tenant');
  assert.deepEqual(M.scopeOf('branch:3'), { type: 'branch', id: '3' });
  assert.deepEqual(M.scopeOf('warehouse:12'), { type: 'warehouse', id: '12' });
  assert.deepEqual(M.scopeOf('org_unit:7'), { type: 'org_unit', id: '7' });
  assert.deepEqual(M.scopeOf('branch:0'), { type: 'tenant' });
  assert.deepEqual(M.scopeOf('branch:x'), { type: 'tenant' });
  assert.deepEqual(M.scopeOf('branch'), { type: 'tenant' });
  assert.deepEqual(M.scopeOf('zone:3'), { type: 'tenant' });
});

test('kiểm ô trước khi gửi: email, họ tên, vai chính; có vai theo đơn vị ⇒ lý do ≥ 3 ký tự, đến ngày ≥ hôm nay', () => {
  assert.deepEqual(M.addProblems(F(), '2026-12-08'), {});
  assert.deepEqual(M.addProblems({ ...M.EMPTY_ADD_FORM }, '2026-12-08'), { email: 'invite.err_required', fullName: 'invite.err_required', role: 'invite.err_role' });
  assert.equal(M.addProblems(F({ email: 'tuan@' }), '2026-12-08').email, 'invite.err_email');
  assert.equal(M.addProblems(F({ email: ' a@b.vn ' }), '2026-12-08').email, undefined, 'bỏ khoảng trắng hai đầu');
  assert.equal(M.addProblems(F({ fullName: '   ' }), '2026-12-08').fullName, 'invite.err_required');
  assert.deepEqual(M.addProblems(F({ extraRole: 'ql_cua_hang' }), '2026-12-08'), { reason: 'invite.err_reason' });
  assert.deepEqual(M.addProblems(F({ extraRole: 'ql_cua_hang', reason: ' ab ' }), '2026-12-08'), { reason: 'invite.err_reason' });
  assert.deepEqual(M.addProblems(F({ extraRole: 'ql_cua_hang', reason: 'Ca tối', validTo: '2026-12-07' }), '2026-12-08'), { validTo: 'invite.err_valid_to' });
  assert.deepEqual(M.addProblems(F({ extraRole: 'ql_cua_hang', reason: 'Ca tối', validTo: '2026-12-08' }), '2026-12-08'), {}, 'hôm nay được');
  assert.deepEqual(M.addProblems(F({ extraRole: 'ql_cua_hang', reason: 'Ca tối', validTo: '31/12/2026' }), '2026-12-08'), { validTo: 'invite.err_valid_to' });
  assert.deepEqual(M.addProblems(F({ reason: '', validTo: '2020-01-01' }), '2026-12-08'), {}, 'không gán thêm ⇒ không kiểm lý do / hạn');
});

test('đầu vào gửi lõi: mời / tạo (mật khẩu xác thực lại chỉ khi tạo và có), gán vai theo đơn vị (phạm vi, mục đích, hạn, lý do)', () => {
  assert.deepEqual(M.addInput(F({ email: ' Tuan@HoaMai.vn ', fullName: ' Tuấn Lê ' })), { email: 'Tuan@HoaMai.vn', fullName: 'Tuấn Lê', role: 'staff' });
  assert.deepEqual(M.addInput(F(), 'pw'), { email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff' }, 'mời ⇒ không gửi mật khẩu');
  assert.deepEqual(M.addInput(F({ mode: 'create' }), 'pw'), { email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff', confirmPassword: 'pw' });
  assert.deepEqual(M.addInput(F({ mode: 'create' }), ''), { email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff' });
  assert.equal(M.assignInput(F(), '9'), null);
  assert.deepEqual(M.assignInput(F({ extraRole: 'ql_cua_hang', reason: ' Ca tối ' }), '9'), { id: '9', role: 'ql_cua_hang', reason: 'Ca tối' }, 'cả đơn vị · vận hành · không hạn ⇒ không gửi thừa');
  assert.deepEqual(M.assignInput(F({ extraRole: 'ql_cua_hang', scope: 'branch:3', purpose: 'report', validTo: '2026-12-31', reason: 'Ca tối' }), '9', 'pw'),
    { id: '9', role: 'ql_cua_hang', scope: { type: 'branch', id: '3' }, purpose: 'report', validTo: '2026-12-31', reason: 'Ca tối', confirmPassword: 'pw' });
  assert.equal(M.isDirty({ ...M.EMPTY_ADD_FORM }), false);
  assert.equal(M.isDirty({ ...M.EMPTY_ADD_FORM, mode: 'create' }), false, 'đổi cách thêm chưa là nhập');
  for (const k of ['email', 'fullName', 'role', 'extraRole', 'reason', 'validTo']) assert.equal(M.isDirty({ ...M.EMPTY_ADD_FORM, [k]: 'x' }), true, k);
  assert.equal(M.isDirty({ ...M.EMPTY_ADD_FORM, email: '  ' }), false);
});

test('lỗi của lõi ⇒ câu riêng + cách sửa + nút sửa nhanh + ô gắn lỗi; lý do lạ ⇒ câu của lõi', () => {
  const e = (reason, extra = {}) => ({ code: reason === 'AUTH_STEP_UP_REQUIRED' || reason === 'AUTHZ_ROLE_EXCEEDS_GRANTOR' ? 'FORBIDDEN' : 'CONFLICT', message: 'câu lõi', details: { reason, ...extra }, requestId: 'req-1' });
  const taken = M.addProblem(e('USER_EMAIL_TAKEN', { status: 'locked' }), t);
  assert.deepEqual([taken.message, taken.fix, taken.field, taken.status], ['Email này đã có tài khoản trong đơn vị (Đã khoá).', 'open_existing', 'email', 'locked']);
  assert.match(taken.hint, /mở tài khoản cũ/);
  const ch = M.addProblem({ code: 'VALIDATION_ERROR', message: 'x', details: { reason: 'EMAIL_CHANNEL_MISSING' } }, t);
  assert.deepEqual([ch.fix, ch.field], ['switch_create', undefined]);
  assert.match(ch.hint, /Cài đặt › Kết nối/);
  assert.equal(M.addProblem(e('AUTH_STEP_UP_REQUIRED'), t).fix, 'step_up');
  const over = M.addProblem(e('AUTHZ_ROLE_EXCEEDS_GRANTOR'), t);
  assert.deepEqual([over.field, over.fix], ['role', undefined]);
  assert.deepEqual(M.addProblem({ code: 'VALIDATION_ERROR', message: 'Sai ô', details: { field: 'fullName' } }, t).field, 'fullName');
  const odd = M.addProblem({ code: 'INTERNAL_ERROR', message: 'Lõi hỏng', requestId: 'r9' }, t);
  assert.deepEqual([odd.reason, odd.message, odd.hint, odd.requestId], ['INTERNAL_ERROR', 'Lõi hỏng', undefined, 'r9']);
  assert.equal(M.addProblem(null, t).message, 'Chưa thêm được người dùng.');
  assert.equal(M.addProblem({ details: { reason: 'FORBIDDEN' } }, t).message, 'Bạn chưa có quyền quản lý người dùng.');
});

test('luồng gửi: mời ⇒ gán vai; tạo cần xác thực lại ⇒ lỗi, chưa tạo; gán hỏng ⇒ vẫn xong + lỗi gán, KHÔNG gửi lại lời thêm', async () => {
  const fake = (answers) => { const sent = []; const call = async (id, input) => { sent.push([id, input]); const a = answers[id]; if (a instanceof Error || a?.err) throw a.err ?? a; return a; }; return { call, sent }; };
  const inv = fake({ 'core.users.invite': { user: { id: '9', email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff', status: 'invited' }, inviteExpiresAt: '2026-12-11T03:00:00Z' }, 'core.roles.assign': { id: 'a1' } });
  const r1 = await M.runAdd(inv.call, F({ extraRole: 'ql_cua_hang', scope: 'branch:1', reason: 'Ca tối' }), t);
  assert.deepEqual(inv.sent.map((x) => x[0]), ['core.users.invite', 'core.roles.assign']);
  assert.deepEqual(inv.sent[1][1], { id: '9', role: 'ql_cua_hang', scope: { type: 'branch', id: '1' }, reason: 'Ca tối' });
  assert.deepEqual([r1.ok, r1.assigned, r1.done.inviteExpiresAt, r1.done.temporaryPassword], [true, true, '2026-12-11T03:00:00Z', undefined]);
  const only = fake({ 'core.users.invite': { user: { id: '9', email: 'x', fullName: 'X', role: 'staff', status: 'invited' } } });
  const r0 = await M.runAdd(only.call, F(), t);
  assert.deepEqual([only.sent.length, r0.assigned], [1, false], 'không chọn vai theo đơn vị ⇒ không gán');
  const su = fake({ 'core.users.create': { err: { code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' } } } });
  const r2 = await M.runAdd(su.call, F({ mode: 'create', extraRole: 'ql_cua_hang', reason: 'Ca tối' }), t);
  assert.deepEqual([r2.ok, r2.problem.fix, su.sent.length], [false, 'step_up', 1], 'thêm hỏng ⇒ không gán');
  const cr = fake({ 'core.users.create': { user: { id: '10', email: 'b@b.vn', fullName: 'B', role: 'staff', status: 'must_change_password' }, temporaryPassword: 'Tmp-1' },
    'core.roles.assign': { err: { code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR' } } } });
  const r3 = await M.runAdd(cr.call, F({ mode: 'create', extraRole: 'ql_cua_hang', reason: 'Ca tối' }), t, 'pw');
  assert.deepEqual(cr.sent.map((x) => x[0]), ['core.users.create', 'core.roles.assign']);
  assert.equal(cr.sent[0][1].confirmPassword, 'pw'); assert.equal(cr.sent[1][1].confirmPassword, 'pw');
  assert.deepEqual([r3.ok, r3.assigned, r3.done.temporaryPassword, r3.done.assignProblem.reason], [true, false, 'Tmp-1', 'AUTHZ_ROLE_EXCEEDS_GRANTOR']);
  const noId = fake({ 'core.users.invite': {} });
  const r4 = await M.runAdd(noId.call, F({ email: ' z@z.vn ', extraRole: 'ql_cua_hang', reason: 'Ca tối' }), t);
  assert.deepEqual([noId.sent.length, r4.done.user.email, r4.assigned], [1, 'z@z.vn', false], 'lõi không trả id ⇒ không gán mù');
  const snake = fake({ 'core.users.invite': { user: { id: '1', full_name: 'Snake' } } });
  assert.equal((await M.runAdd(snake.call, F(), t)).done.user.fullName, 'Snake');
});

const sheet = (p) => html(h(S.InviteUserSheet, { open: true, call: () => new Promise(noop), onClose: noop, roles: ROLES, today: '2026-12-08', ...p }));

test('vẽ sheet (mockup u3): hai cách thêm, ô bắt buộc, vai chính lọc Chủ sở hữu, vai theo đơn vị + phạm vi của app, ghi chú 72 giờ; đóng ⇒ không vẽ', () => {
  assert.equal(html(h(S.InviteUserSheet, { open: false, call: noop, onClose: noop })), '');
  const out = sheet({ scopeOptions: [{ type: 'branch', id: '1', label: 'Chi nhánh Quận 1' }, { type: 'tenant', label: 'bỏ' }, { type: 'warehouse', label: 'thiếu id' }] });
  assert.match(out, /role="dialog" aria-modal="true" aria-label="Mời người dùng"/);
  assert.match(out, /checked="" value="invite"/);
  assert.match(out, /<b>Gửi lời mời qua email<\/b><small>Người được mời tự đặt mật khẩu/);
  assert.match(out, /<b>Tạo ngay với mật khẩu tạm<\/b>/);
  for (const n of ['email', 'fullName', 'role']) assert.match(out, new RegExp(`data-field="${n}"><label[^>]*>[^<]*<span class="bz-req"`), n);
  const role = out.match(/<select id="bz-inv-role"[\s\S]*?<\/select>/)[0];
  assert.deepEqual([...role.matchAll(/<option value="([^"]*)"/g)].map((m) => m[1]), ['', 'staff']);
  assert.match(out, /<option value="branch:1">Chi nhánh Quận 1<\/option>/);
  assert.doesNotMatch(out, /bỏ|thiếu id/, 'phạm vi không có id bị bỏ');
  assert.doesNotMatch(out, /data-field="reason"/, 'chưa chọn vai theo đơn vị ⇒ chưa hỏi lý do');
  assert.match(out, /Lời mời hết hạn sau 72 giờ/);
  assert.match(out, /data-act="submit"[^>]*>Gửi lời mời</);
  assert.doesNotMatch(out, /type="password"/);
});

test('vẽ sheet: tạo + có vai theo đơn vị ⇒ hỏi hạn + lý do; cần xác thực lại ⇒ ô mật khẩu của chính mình; lỗi trong sheet có mã + nút sửa nhanh', () => {
  const c = sheet({ mode: 'create', initialForm: F({ mode: 'create', extraRole: 'ql_cua_hang' }), initialProblem: M.addProblem({ code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' }, requestId: 'req-7' }, t) });
  assert.match(c, /aria-label="Tạo người dùng"/);
  assert.match(c, /data-field="validTo"/); assert.match(c, /data-field="reason"/);
  assert.match(c, /id="bz-inv-pw" type="password" autoComplete="current-password"|id="bz-inv-pw" type="password" autocomplete="current-password"/);
  assert.match(c, /data-reason="AUTH_STEP_UP_REQUIRED"/); assert.match(c, /FORBIDDEN · AUTH_STEP_UP_REQUIRED · req-7/);
  assert.match(c, /data-act="submit"[^>]*>Tạo người dùng</);
  const ch = sheet({ initialForm: F(), initialProblem: M.addProblem({ code: 'VALIDATION_ERROR', message: 'x', details: { reason: 'EMAIL_CHANNEL_MISSING' } }, t) });
  assert.match(ch, /Kênh email chưa cấu hình — không gửi được lời mời\.<\/b> Cách sửa:/);
  assert.match(ch, /data-fix="switch_create"[^>]*>Chuyển sang tạo với mật khẩu tạm</);
  const tk = sheet({ initialForm: F(), onOpenExisting: noop, initialProblem: M.addProblem({ code: 'CONFLICT', message: 'x', details: { reason: 'USER_EMAIL_TAKEN', status: 'locked' } }, t) });
  assert.match(tk, /data-fix="open_existing"/);
  assert.doesNotMatch(sheet({ initialForm: F(), initialProblem: M.addProblem({ details: { reason: 'USER_EMAIL_TAKEN' } }, t) }), /data-fix=/, 'app không mở được tài khoản cũ ⇒ không có nút');
});

test('vẽ sheet đã xong: mật khẩu tạm hiện một lần + nút Chép; lời mời có giờ hết hạn; gán vai hỏng ⇒ nói rõ người dùng ĐÃ được thêm', () => {
  const u = { id: '9', email: 'tuan@hoamai.vn', fullName: 'Tuấn Lê', role: 'staff', status: 'must_change_password' };
  const c = sheet({ initialDone: { user: u, temporaryPassword: 'Hm-7kq2-Xv9p-r4' } });
  assert.match(c, /aria-label="Đã tạo · Mật khẩu tạm"/);
  assert.match(c, /Đã tạo Tuấn Lê \(tuan@hoamai\.vn\), vai Nhân viên chăm sóc\./);
  assert.match(c, /<code data-secret="once">Hm-7kq2-Xv9p-r4<\/code><button[^>]*>Chép<\/button>/);
  assert.match(c, /data-act="done"[^>]*>Xong</);
  assert.doesNotMatch(c, /data-act="submit"/);
  const i = sheet({ initialDone: { user: { ...u, status: 'invited' }, inviteExpiresAt: '2026-12-11T03:00:00Z' } });
  assert.match(i, /Lời mời hết hạn lúc 11\/12\/2026 10:00\./);
  assert.doesNotMatch(i, /data-secret/);
  const a = sheet({ initialForm: F({ extraRole: 'ql_cua_hang' }), initialDone: { user: u, assignProblem: M.addProblem({ code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR' } }, t) } });
  assert.match(a, /Người dùng đã được thêm, nhưng chưa gán được vai Quản lý cửa hàng: Vai này có quyền bạn không có/);
});

test('tiếng Anh; CSS chỉ token, tiền tố bz-, ScreenStyles kèm; khoá chữ đủ hai ngôn ngữ', async () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(S.InviteUserSheet, { open: true, call: noop, onClose: noop, roles: ROLES, today: '2026-12-08' })));
  assert.match(en, /aria-label="Invite user"/); assert.match(en, />Send invite</); assert.match(en, /The invite expires after 72 hours/);
  assert.doesNotMatch(S.INVITE_CSS, /#[0-9a-f]{3,8}\b|rgba?\(|url\(/i);
  for (const m of S.INVITE_CSS.matchAll(/\.([a-z][\w-]*)/g)) assert.match(m[1], /^bz-/, m[1]);
  const { TOKEN_NAMES } = await import('../dist/ui-kit-tokens.js');
  for (const m of S.INVITE_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)) assert.ok(TOKEN_NAMES.includes(m[1]), m[1]);
  assert.match(html(h(W.ScreenStyles)), /bz-inv-pw/);
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  const keys = Object.keys(SHELL_MESSAGES.vi).filter((k) => k.startsWith('invite.'));
  assert.ok(keys.length > 50);
  for (const k of keys) assert.ok(SHELL_MESSAGES.en[k], k);
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_moi_nguoi_dung_u3');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u3', [{ key: 'u3_nv', label: 'Nhân viên u3', permissions: ['documents:read'] }]); // app mẫu chỉ có Chủ sở hữu
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: vai từ core.roles.list ⇒ ô chọn; lời gọi mời / tạo đúng khuôn lõi nhận; lỗi thật của lõi ra câu riêng (không rơi về câu chung)', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const roles = (await call('core.roles.list', {})).roles;
  const prim = M.primaryRoles(roles);
  assert.ok(prim.length > 0 && !prim.some((r) => r.key === 'owner'), 'có vai chính chọn được, không Chủ sở hữu');
  const f = F({ email: 'u3-moi@vd.vn', role: prim[0].key });
  assert.deepEqual(M.addProblems(f, '2026-12-08'), {});
  const loi = async (p) => { try { await p; return null; } catch (e) { return e; } };
  for (const mode of ['invite', 'create']) {
    const e = await loi(call(mode === 'invite' ? 'core.users.invite' : 'core.users.create', M.addInput({ ...f, mode })));
    assert.ok(e, `${mode}: khoá API không thêm được người dùng thật (lõi đòi người dùng / kênh email)`);
    const p = M.addProblem(e, t);
    assert.notEqual(p.message, t('invite.reason.other'), `${mode}: lý do ${p.reason} có câu riêng`);
    assert.ok(['AUTHZ_USER_ONLY', 'EMAIL_CHANNEL_MISSING', 'AUTH_STEP_UP_REQUIRED', 'FORBIDDEN'].includes(p.reason), `${mode}: ${p.reason}`);
  }
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { assert.equal((await c.query("SELECT count(*)::int n FROM users WHERE email = 'u3-moi@vd.vn'")).rows[0].n, 0, 'lỗi ⇒ không tạo nửa chừng'); } finally { await c.end(); }
});
