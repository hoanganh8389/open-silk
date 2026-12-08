// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:25 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — màn Chi tiết người dùng: đọc core.users.get an toàn, nút theo trạng thái (chính mình ⇒ không nút),
//   tên máy từ user agent, "dùng N phút trước", hiệu lực lần gán; vẽ hồ sơ / vai theo đơn vị / phiên; bốn trạng thái; và QUA HTTP thật: lõi trả đúng khuôn màn đọc.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/user-detail-model.js');
const D = await import('../dist/user-detail.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => Promise.resolve({});
const NOW = Date.parse('2026-12-08T10:00:00Z');
const GET = {
  user: { id: '5', email: 'hoa@hoamai.vn', fullName: 'Hoa Võ', role: 'staff', status: 'active', isActive: true, lastLoginAt: '2026-12-08T09:40:00Z', createdAt: '2026-10-01T02:00:00Z', invitedAt: '2026-09-30T02:00:00Z' },
  assignments: [
    { id: 'a1', role: 'staff', label: 'Nhân viên', kind: 'system', scopeType: 'tenant', scopeId: null, purpose: 'operate', validFrom: '2026-10-01T00:00:00Z', validTo: null },
    { id: 'a2', role: 'ql_kho', label: 'Quản lý kho', kind: 'tenant', scopeType: 'warehouse', scopeId: '3', purpose: 'approve', validFrom: '2026-11-15T00:00:00Z', validTo: '2026-12-31T00:00:00Z' },
  ],
  sessions: [
    { id: 's1', createdAt: '2026-12-08T08:00:00Z', lastUsedAt: '2026-12-08T09:55:00Z', expiresAt: '2026-12-09T08:00:00Z', current: true, userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36', ipPrefix: '113.161.x.x' },
    { id: 's2', createdAt: '2026-12-06T08:00:00Z', lastUsedAt: '2026-12-06T08:00:00Z', expiresAt: '2026-12-09T08:00:00Z', userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605 Version/18 Mobile Safari/604.1' },
  ],
};

test('toDetail đọc an toàn: thiếu trường ⇒ rỗng / null, không vỡ màn', () => {
  const d = M.toDetail(GET);
  assert.equal(d.user.fullName, 'Hoa Võ');
  assert.equal(d.user.isActive, true);
  assert.equal(d.user.invitedAt, '2026-09-30T02:00:00Z');
  assert.equal(d.sessions.length, 2);
  const e = M.toDetail(null);
  assert.deepEqual(e.user, { id: '', email: '', fullName: '', role: '', status: '', isActive: false, lastLoginAt: null, createdAt: '', invitedAt: null });
  assert.deepEqual([e.assignments, e.sessions], [[], []]);
  assert.deepEqual(M.toDetail({ user: { id: 7, lastLoginAt: '' }, assignments: 'x', sessions: {} }).user.id, '7');
  assert.equal(M.toDetail({ user: { lastLoginAt: '' } }).user.lastLoginAt, null);
});

test('nút đầu màn theo trạng thái (mockup u4); chính mình ⇒ không nút; không có phiên ⇒ không "Đăng xuất mọi máy"', () => {
  const v = (status, n = 1, me) => M.detailVerbs({ id: '5', status }, n, me);
  assert.deepEqual(v('active'), ['reset_password', 'logout_all', 'lock']);
  assert.deepEqual(v('active', 0), ['reset_password', 'lock']);
  assert.deepEqual(v('must_change_password'), ['reset_password', 'logout_all', 'lock']);
  assert.deepEqual(v('temporarily_locked'), ['clear_lockout', 'reset_password', 'logout_all', 'lock']);
  assert.deepEqual(v('temporarily_locked', 0), ['clear_lockout', 'reset_password', 'lock']);
  assert.deepEqual(v('invited'), ['resend_invite', 'revoke_invite']);
  assert.deepEqual(v('locked'), ['unlock']);
  assert.deepEqual(v('pending_approval'), ['unlock']);
  assert.deepEqual(v('la'), []);
  assert.deepEqual(v('active', 2, '5'), [], 'chính mình');
  assert.deepEqual(v('active', 2, '6'), ['reset_password', 'logout_all', 'lock']);
  assert.deepEqual(M.DETAIL_ACTION, { logout_all: 'core.users.sessions.revoke', clear_lockout: 'core.users.clear-lockout', resend_invite: 'core.users.invite.resend', revoke_invite: 'core.users.invite.revoke' });
  assert.deepEqual([...M.DETAIL_CONFIRM].sort(), ['clear_lockout', 'logout_all', 'revoke_invite']);
});

test('tên máy · "dùng … trước" · hiệu lực lần gán', () => {
  assert.equal(M.deviceName(GET.sessions[0].userAgent), 'Chrome · Windows');
  assert.equal(M.deviceName(GET.sessions[1].userAgent), 'Safari · iPhone');
  assert.equal(M.deviceName('Mozilla/5.0 (Windows NT 10.0) Chrome/131 Safari/537.36 Edg/131'), 'Edge · Windows');
  assert.equal(M.deviceName('Mozilla/5.0 (X11; Linux x86_64; rv:133) Gecko Firefox/133'), 'Firefox · Linux');
  assert.equal(M.deviceName('Mozilla/5.0 (Macintosh; Intel Mac OS X) OPR/110 Chrome/124 Safari/537'), 'Opera · macOS');
  assert.equal(M.deviceName('Mozilla/5.0 (Linux; Android 14) CriOS/131 Mobile Safari'), 'Chrome · Android');
  assert.equal(M.deviceName('curl/8'), null);
  assert.equal(M.deviceName(''), null);
  assert.equal(M.deviceName(undefined), null);
  assert.equal(M.deviceName('Mozilla (iPad) Gecko'), 'iPad');
  assert.equal(M.ago('2026-12-08T09:59:30Z', NOW, t), t('detail.ago_now'));
  assert.equal(M.ago('2026-12-08T10:05:00Z', NOW, t), t('detail.ago_now'), 'mốc tương lai ⇒ vừa xong');
  assert.equal(M.ago('2026-12-08T09:55:00Z', NOW, t), '5 phút trước');
  assert.equal(M.ago('2026-12-08T09:01:00Z', NOW, t), '59 phút trước');
  assert.equal(M.ago('2026-12-08T09:00:00Z', NOW, t), '1 giờ trước');
  assert.equal(M.ago('2026-12-07T10:00:01Z', NOW, t), '23 giờ trước');
  assert.equal(M.ago('2026-12-07T10:00:00Z', NOW, t), '1 ngày trước', 'đúng 24 giờ');
  assert.equal(M.ago('2026-12-06T10:00:00Z', NOW, t), '2 ngày trước');
  assert.equal(M.ago('hỏng', NOW, t), '');
  assert.match(M.validity(GET.assignments[1], t), /^\d{2}\/\d{2}\/2026 → \d{2}\/\d{2}\/2026$/);
  assert.match(M.validity(GET.assignments[0], t), /^từ \d{2}\/\d{2}\/2026$/);
  assert.deepEqual(M.detailAssignments(M.toDetail(GET)).map((a) => a.id), ['a2'], 'bỏ dòng trùng vai chính ở cả đơn vị');
  assert.equal(D.noteKey('users.clear_lockout', 'done'), 'users.done_clear_lockout');
  assert.equal(D.noteKey('detail.logout_all', 'confirm', '_title'), 'detail.confirm_logout_all_title');
  for (const k of ['done', 'failed']) for (const ns of ['users.clear_lockout', 'users.resend_invite', 'users.revoke_invite', 'detail.logout_all', 'detail.revoke_session'])
    assert.notEqual(t(D.noteKey(ns, k)), D.noteKey(ns, k), `có chữ ${D.noteKey(ns, k)}`);
  for (const ns of ['users.clear_lockout', 'users.revoke_invite', 'detail.logout_all', 'detail.revoke_session']) for (const s of ['_title', '_body'])
    assert.notEqual(t(D.noteKey(ns, 'confirm', s)), D.noteKey(ns, 'confirm', s), `có chữ ${D.noteKey(ns, 'confirm', s)}`);
});

const view = (p = {}) => html(h(D.UserDetail, { call: noop, id: '5', initial: GET, now: NOW, ...p }));

test('vẽ: đầu màn (tên, trạng thái, nút) · hồ sơ · vai theo đơn vị · phiên đang mở', () => {
  const o = view({ roleLabels: { staff: 'Nhân viên' }, onResetPassword: noop, onHistory: noop, onPermissions: noop });
  assert.match(o, /<h1>Hoa Võ<\/h1>/);
  assert.match(o, /data-status="active"/);
  assert.match(o, /Đang hoạt động|Hoạt động/);
  assert.match(o, /data-verb="reset_password"[^>]*>Đặt lại mật khẩu…</);
  assert.match(o, /data-verb="logout_all"[^>]*>Đăng xuất mọi máy</);
  assert.match(o, /data-verb="lock"[^>]*>Khoá…</);
  assert.match(o, /hoa@hoamai\.vn/);
  assert.match(o, /<dd>Nhân viên<button/, 'vai chính có tên, kèm nút Đổi… (sheet của lõi)');
  assert.match(o, /qua lời mời/);
  assert.match(o, /data-assignment="a2"/);
  assert.doesNotMatch(o, /data-assignment="a1"/);
  assert.match(o, /Quản lý kho/);
  assert.match(o, /vai riêng của đơn vị/);
  assert.match(o, /Kho #3/);
  assert.match(o, /→/);
  assert.match(o, /Lịch sử vai của Hoa Võ/);
  assert.match(o, /Quyền hiệu lực của Hoa Võ/);
  assert.match(o, /data-session="current"/);
  assert.match(o, /Chrome · Windows/);
  assert.match(o, /máy này/);
  assert.match(o, /IP 113\.161\.x\.x/);
  assert.match(o, /dùng 5 phút trước/);
  assert.match(o, /Safari · iPhone/);
  assert.match(o, /dùng 2 ngày trước/);
  assert.equal((o.match(/data-act="revoke-session"/g) ?? []).length, 2);
  assert.match(o, /data-act="change-role"/, 'u4b: đổi vai chính mặc định dùng sheet của lõi');
  assert.match(o, /data-act="assign"/, 'u4c: gán vai mặc định dùng sheet của lõi');
  assert.equal((o.match(/data-act="revoke-role"/g) ?? []).length, 1, 'u4c: một nút thu hồi cho mỗi lần gán hiện ra');
});

// [2026-12-08 06:37 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b — đặt lại mật khẩu / đổi vai chính luôn có nút (thiếu hàm của app ⇒ sheet của lõi)
test('nút theo chỗ cắm và quyền: đặt lại / đổi vai luôn có (sheet lõi); không quyền ghi ⇒ nút khoá kèm lý do; chính mình ⇒ không nút ghi', () => {
  const a = view();
  assert.match(a, /data-verb="reset_password"/);
  assert.match(a, /data-act="change-role"/);
  assert.doesNotMatch(a, /Lịch sử vai/);
  const b = view({ canWrite: false, onChangeRole: noop });
  assert.match(b, /data-verb="lock" title="Cần quyền quản lý người dùng \(users:write\)" disabled=""/);
  assert.match(b, /disabled=""[^>]*data-act="change-role"|data-act="change-role"[^>]*disabled=""|title="Cần quyền[^"]*" disabled="" data-act="change-role"/);
  const c = view({ meId: '5', onChangeRole: noop, onAssign: noop, onRevokeAssignment: noop });
  assert.doesNotMatch(c, /data-verb=/);
  assert.doesNotMatch(c, /data-act="(change-role|assign|revoke-role|revoke-session)"/);
  assert.match(c, /Đây là bạn/);
  const d = view({ onChangeRole: noop, onAssign: noop, onRevokeAssignment: noop });
  assert.match(d, /data-act="change-role"/);
  assert.match(d, /data-act="assign"/);
  assert.match(d, /data-act="revoke-role"/);
});

test('trạng thái: chờ duyệt ⇒ "Duyệt…"; đã mời ⇒ gửi lại / thu hồi; không vai, không phiên ⇒ câu rỗng có lý do', () => {
  const g = (status) => ({ ...GET, user: { ...GET.user, status }, assignments: [], sessions: [] });
  const nv = view({ initial: { ...GET, user: { ...GET.user, invitedAt: null } } });
  assert.doesNotMatch(nv, /qua lời mời/, 'tạo thẳng (không mời) ⇒ không ghi qua lời mời');
  const p = view({ initial: g('pending_approval') });
  assert.match(p, /data-verb="unlock"[^>]*>Duyệt…</);
  const i = view({ initial: g('invited') });
  assert.match(i, /data-verb="resend_invite"/);
  assert.match(i, /data-verb="revoke_invite"[^>]*class="[^"]*danger/);
  assert.match(i, /Chưa có vai theo đơn vị/);
  assert.match(i, /Không có phiên nào đang mở/);
  assert.doesNotMatch(i, /data-verb="logout_all"/);
});

test('bốn trạng thái khi tải lỗi: phiên hết · không có quyền · không tìm thấy · lỗi có thử lại; đang tải', () => {
  const e = (error, p = {}) => html(h(D.UserDetail, { call: noop, id: '5', initial: { error }, ...p }));
  const s = e({ code: 'UNAUTHORIZED', message: 'x', details: { reason: 'AUTH_SESSION_REVOKED' } }, { onSignIn: noop });
  assert.match(s, /Phiên đã hết hạn/);
  assert.match(s, /data-act="sign-in"/);
  const dn = e({ code: 'FORBIDDEN', message: 'Không có quyền', requestId: 'r1' }, { onBack: noop });
  assert.match(dn, /bz-state-denied/);
  assert.match(dn, /r1/);
  assert.match(dn, /← Danh sách/);
  const nf = e({ code: 'NOT_FOUND', message: 'x' });
  assert.match(nf, /Không tìm thấy người dùng/);
  const er = e({ code: 'INTERNAL_ERROR', message: 'Hỏng', requestId: 'r2' });
  assert.match(er, /role="alert"/);
  assert.match(er, /Thử lại/);
  assert.match(er, /thử lại; vẫn lỗi/);
  const ld = html(h(D.UserDetail, { call: () => new Promise(() => {}), id: '5' }));
  assert.match(ld, /aria-busy="true"/);
  assert.match(ld, /Đang tải người dùng/);
});

test('CSS chỉ token, lớp bz-udetail; ScreenStyles kèm', async () => {
  assert.doesNotMatch(D.USER_DETAIL_CSS, /#[0-9a-f]{3,6}\b|rgb\(/i);
  assert.ok(D.USER_DETAIL_CSS.split('\n').filter((l) => l.startsWith('.')).every((l) => l.startsWith('.bz-udetail')));
  const { ScreenStyles } = await import('../dist/screen-css.js');
  assert.match(html(h(ScreenStyles)), /bz-udetail-sessions/);
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_chi_tiet_nguoi_dung_u4');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: core.users.get trả đúng khuôn màn đọc; id không có ⇒ NOT_FOUND ⇒ màn "Không tìm thấy"', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  let id;
  try { id = (await c.query('SELECT id FROM users ORDER BY created_at LIMIT 1')).rows[0]?.id; } finally { await c.end(); }
  assert.ok(id, 'app mẫu có ít nhất một người dùng (chủ sở hữu)');
  const r = await call('core.users.get', { id: String(id) });
  const d = M.toDetail(r);
  assert.equal(d.user.id, String(id));
  assert.ok(d.user.email.includes('@'));
  assert.ok(d.user.createdAt && d.user.status);
  assert.ok(Array.isArray(r.assignments) && Array.isArray(r.sessions), 'lõi trả assignments + sessions');
  const o = html(h(D.UserDetail, { call, id: String(id), initial: r }));
  assert.match(o, new RegExp('<h1>' + (d.user.fullName || d.user.email) + '</h1>'));
  assert.match(o, new RegExp('data-status="' + d.user.status + '"'));
  const miss = await call('core.users.get', { id: '987654321' }).then(() => null, (e) => e);
  assert.equal(miss?.code, 'NOT_FOUND', JSON.stringify(miss));
  assert.match(html(h(D.UserDetail, { call, id: '987654321', initial: { error: miss } })), /Không tìm thấy người dùng/);
});
