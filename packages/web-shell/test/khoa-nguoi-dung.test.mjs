// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:12 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 — khoá / mở khoá có lý do (+ xác thực lại khi khoá), bốn trạng thái màn Người dùng (không có quyền ·
//   phiên hết · lỗi có cách sửa · rỗng có việc làm tiếp), "Duyệt…" cho người chờ duyệt, và QUA HTTP thật: lỗi lõi trả cho khoá API ra câu riêng.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const L = await import('../dist/lock-model.js');
const K = await import('../dist/lock-sheet.js');
const S = await import('../dist/users-screen.js');
const W = await import('../dist/index.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const USER = { id: '5', full_name: 'Hoa Võ', email: 'hoa@hoamai.vn', status: 'active' };

test('lỗi khi tải ⇒ khung của u7: phiên hết (401 / AUTH_SESSION_*) · không có quyền (403) · lỗi thường', () => {
  assert.equal(L.loadKind({ code: 'UNAUTHORIZED' }), 'session');
  assert.equal(L.loadKind({ status: 401 }), 'session');
  assert.equal(L.loadKind({ code: 'X', details: { reason: 'AUTH_SESSION_REVOKED' } }), 'session');
  assert.equal(L.loadKind({ code: 'X', details: { reason: 'AUTH_REFRESH_REUSED' } }), 'session');
  assert.equal(L.loadKind({ code: 'FORBIDDEN', details: { reason: 'AUTHZ_NO_ALLOW' } }), 'denied');
  assert.equal(L.loadKind({ status: 403 }), 'denied');
  assert.equal(L.loadKind({ code: 'INTERNAL_ERROR' }), 'error');
  assert.equal(L.loadKind({ code: 'NETWORK_ERROR', status: 0 }), 'error');
  assert.equal(L.loadKind(null), 'error');
});

test('lý do 3–200 ký tự; đầu vào khoá / mở khoá (mật khẩu chỉ gửi khi khoá và có)', () => {
  assert.equal(L.reasonProblem(''), 'lock.err_reason');
  assert.equal(L.reasonProblem('  ab  '), 'lock.err_reason');
  assert.equal(L.reasonProblem('abc'), null);
  assert.equal(L.reasonProblem('x'.repeat(200)), null);
  assert.equal(L.reasonProblem('x'.repeat(201)), 'lock.err_reason_long');
  assert.deepEqual(L.lockInput('lock', '5', ' Nghỉ việc ', 'pw'), { id: '5', reason: 'Nghỉ việc', confirmPassword: 'pw' });
  assert.deepEqual(L.lockInput('lock', '5', 'Nghỉ việc'), { id: '5', reason: 'Nghỉ việc' });
  assert.deepEqual(L.lockInput('unlock', '5', 'Đi làm lại', 'pw'), { id: '5', reason: 'Đi làm lại' }, 'mở khoá không gửi mật khẩu');
  assert.deepEqual(L.LOCK_ACTION, { lock: 'core.users.lock', unlock: 'core.users.unlock' });
});

test('lỗi của lõi khi khoá ⇒ câu riêng + cách sửa; app chặn ⇒ danh sách việc còn dở; xác thực lại ⇒ nút sửa', () => {
  const su = L.lockProblem({ code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' }, requestId: 'r1' }, t);
  assert.deepEqual([su.reason, su.fix, su.requestId], ['AUTH_STEP_UP_REQUIRED', 'step_up', 'r1']);
  const last = L.lockProblem({ code: 'CONFLICT', message: 'x', details: { reason: 'AUTHZ_LAST_OWNER' } }, t);
  assert.deepEqual([last.message, last.hint, last.fix], ['Đây là người quản trị cuối cùng của đơn vị.', 'Chỉ định quản trị khác trước rồi khoá.', undefined]);
  const bl = L.lockProblem({ code: 'CONFLICT', message: 'Chưa khoá được: a; b', details: { blockedBy: ['3 đơn chưa giao', 'ca trực tối nay', ...Array(12).fill('z')] } }, t);
  assert.deepEqual([bl.reason, bl.blockedBy.length, bl.blockedBy[0]], ['BLOCKED', 10, '3 đơn chưa giao']);
  assert.match(bl.hint, /Bàn giao/);
  assert.equal(L.lockProblem({ code: 'CONFLICT', message: 'x', details: { status: 'locked' } }, t).message, 'Trạng thái người này đã đổi — tải lại danh sách.');
  assert.equal(L.lockProblem({ code: 'NOT_FOUND', message: 'x' }, t).reason, 'NOT_FOUND');
  assert.deepEqual([L.lockProblem({ code: 'WEIRD', message: 'Câu lõi' }, t).message, L.lockProblem(null, t).message], ['Câu lõi', 'Chưa làm được.']);
  assert.equal(L.lockProblem({ code: 'CONFLICT', details: { blockedBy: [] } }, t).blockedBy, undefined);
});

test('luồng gửi khoá / mở khoá: đúng action + đầu vào; trạng thái mới từ lõi; lỗi ⇒ problem', async () => {
  const sent = [];
  const ok = async (id, input) => { sent.push([id, input]); return { user: { status: id === 'core.users.lock' ? 'locked' : 'active' } }; };
  assert.deepEqual(await L.runLock(ok, 'lock', '5', 'Nghỉ việc', t, 'pw'), { ok: true, status: 'locked' });
  assert.deepEqual(sent[0], ['core.users.lock', { id: '5', reason: 'Nghỉ việc', confirmPassword: 'pw' }]);
  assert.deepEqual(await L.runLock(ok, 'unlock', '5', 'Đi làm lại', t), { ok: true, status: 'active' });
  assert.deepEqual(await L.runLock(async () => ({}), 'lock', '5', 'abc', t), { ok: true, status: 'locked' }, 'lõi không trả trạng thái ⇒ suy theo việc');
  assert.deepEqual(await L.runLock(async () => ({}), 'unlock', '5', 'abc', t), { ok: true, status: 'active' });
  const bad = await L.runLock(async () => { throw { code: 'FORBIDDEN', details: { reason: 'AUTH_STEP_UP_REQUIRED' } }; }, 'lock', '5', 'abc', t);
  assert.deepEqual([bad.ok, bad.problem.fix], [false, 'step_up']);
});

const sheet = (p) => html(h(K.LockUserSheet, { open: true, call: () => new Promise(noop), action: 'lock', user: USER, onClose: noop, ...p }));

test('sheet khoá: hậu quả trước, lý do bắt buộc, nút nguy hiểm; cần xác thực lại ⇒ ô mật khẩu; app chặn ⇒ danh sách; mở khoá / duyệt đổi chữ; đóng ⇒ không vẽ', () => {
  assert.equal(html(h(K.LockUserSheet, { open: false, call: noop, action: 'lock', user: USER, onClose: noop })), '');
  const lk = sheet();
  assert.match(lk, /aria-label="Khoá Hoa Võ\?"/);
  assert.match(lk, /Hoa Võ \(hoa@hoamai\.vn\) không đăng nhập được nữa; mọi phiên đang mở bị thu hồi ngay\. Không xoá gì/);
  assert.match(lk, /data-field="reason"><label[^>]*>Lý do<span class="bz-req"/);
  assert.match(lk, /class="bz-btn bz-btn-danger"[^>]*>Khoá tài khoản</);
  assert.doesNotMatch(lk, /type="password"/);
  const su = sheet({ initialReason: 'Nghỉ việc', initialProblem: L.lockProblem({ code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTH_STEP_UP_REQUIRED' }, requestId: 'r7' }, t) });
  assert.match(su, /id="bz-lock-pw" type="password"/); assert.match(su, /value="Nghỉ việc"/); assert.match(su, /FORBIDDEN · AUTH_STEP_UP_REQUIRED · r7/);
  const bl = sheet({ initialProblem: L.lockProblem({ code: 'CONFLICT', message: 'x', details: { blockedBy: ['3 đơn chưa giao'] } }, t) });
  assert.match(bl, /Ứng dụng chưa cho khoá — còn việc dở của người này:<\/b> Cách sửa|Ứng dụng chưa cho khoá — còn việc dở của người này:<\/b> Bàn giao/);
  assert.match(bl, /<li>3 đơn chưa giao<\/li>/);
  const ul = sheet({ action: 'unlock', user: { ...USER, status: 'locked' } });
  assert.match(ul, /aria-label="Mở khoá Hoa Võ\?"/); assert.match(ul, /class="bz-btn bz-btn-primary"[^>]*>Mở khoá</); assert.match(ul, /đăng nhập lại được ngay/);
  const ap = sheet({ action: 'unlock', user: { ...USER, status: 'pending_approval' } });
  assert.match(ap, /aria-label="Duyệt Hoa Võ\?"/); assert.match(ap, />Duyệt</); assert.match(ap, /tự đăng ký và đang chờ duyệt/);
  const unnamed = sheet({ user: { id: '6', email: 'x@y.vn' } });
  assert.match(unnamed, /aria-label="Khoá x@y\.vn\?"/);
});

test('màn Người dùng — bốn trạng thái u7: không có quyền (không thử lại), phiên hết (đăng nhập lại), lỗi có cách sửa + mã, rỗng có lời mời', () => {
  const one = (p) => html(h(S.UsersScreen, { call: () => new Promise(noop), search: '', onSearch: noop, initialRoles: [], viewsKey: false, ...p }));
  const den = one({ initial: { error: { code: 'FORBIDDEN', message: 'Thiếu quyền', details: { reason: 'AUTHZ_NO_ALLOW' }, requestId: 'q1' } } });
  assert.match(den, /bz-state-denied/); assert.match(den, /Bạn không có quyền xem người dùng/); assert.match(den, /Cần quyền users:write/);
  assert.match(den, /FORBIDDEN · AUTHZ_NO_ALLOW/); assert.doesNotMatch(den, />Thử lại</);
  const ses = one({ onSignIn: noop, initial: { error: { code: 'UNAUTHORIZED', message: 'Phiên đăng nhập đã hết', details: { reason: 'AUTH_SESSION_REVOKED' } } } });
  assert.match(ses, /Phiên đã hết hạn/); assert.match(ses, /đăng nhập lại\./); assert.match(ses, /data-act="sign-in"[^>]*>Đăng nhập lại</);
  assert.doesNotMatch(one({ initial: { error: { code: 'UNAUTHORIZED', message: 'x' } } }), /data-act="sign-in"/, 'app không đưa onSignIn ⇒ không nút');
  const emp = one({ initial: { rows: [] }, onInvite: noop });
  assert.match(emp, /Chưa có người dùng nào ngoài bạn/); assert.match(emp, /Đơn vị mới chỉ có chủ sở hữu\. Mời đồng nghiệp/); assert.match(emp, /✉ Mời người dùng/);
  assert.match(one({ initial: { rows: [] }, search: '?q=zz' }), /Bỏ bớt bộ lọc hoặc đổi chữ tìm\./);
  const pend = one({ initial: { rows: [{ id: '8', full_name: 'Chờ', email: 'c@c.vn', role: 'staff', status: 'pending_approval', created_at: '2026-01-01' }] } });
  assert.match(pend, /data-verb="unlock"[^>]*>Duyệt…</);
  assert.match(one({ initial: { rows: [{ id: '9', full_name: 'K', email: 'k@k.vn', role: 'staff', status: 'locked', created_at: '2026-01-01' }] } }), /data-verb="unlock"[^>]*>Mở khoá…</);
});

test('tiếng Anh; khoá chữ đủ hai ngôn ngữ', async () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(K.LockUserSheet, { open: true, call: noop, action: 'lock', user: USER, onClose: noop })));
  assert.match(en, /aria-label="Lock Hoa Võ\?"/); assert.match(en, />Lock account</); assert.match(en, /can no longer sign in/);
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  const keys = Object.keys(SHELL_MESSAGES.vi).filter((k) => k.startsWith('lock.'));
  assert.ok(keys.length > 30);
  for (const k of [...keys, 'users.verb_approve', 'users.denied_title', 'users.session_title', 'users.empty_desc', 'users.done_lock', 'users.done_approve']) assert.ok(SHELL_MESSAGES.en[k] && SHELL_MESSAGES.vi[k], k);
});

// ── qua HTTP thật ──
const url = await csdlMoi('oc_t_khoa_nguoi_dung_u7');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  return buildViDuApp({ extraActions: [...USER_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: khoá / mở khoá bằng khoá API ⇒ lõi từ chối, câu riêng (không câu chung); người không tồn tại ⇒ câu tải lại', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const list = await call('core.users.list', {});
  const someone = list.data[0];
  assert.ok(someone, 'app mẫu có người dùng');
  for (const action of ['lock', 'unlock']) {
    const r = await L.runLock(call, action, String(someone.id), 'Kiểm thử u7', t);
    assert.equal(r.ok, false, action);
    assert.notEqual(r.problem.message, t('lock.reason.other'), `${action}: ${r.problem.reason} có câu riêng`);
  }
  const gone = await L.runLock(call, 'unlock', '999999', 'Kiểm thử u7', t);
  assert.equal(gone.ok, false);
  assert.ok(['NOT_FOUND', 'AUTHZ_USER_ONLY', 'FORBIDDEN'].includes(gone.problem.reason), gone.problem.reason);
  const after1 = await call('core.users.list', {});
  assert.equal(after1.data.find((x) => x.id === someone.id).status, someone.status, 'lỗi ⇒ trạng thái không đổi');
});
