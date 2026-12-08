// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — màn "Người dùng": nút theo trạng thái (chính mình không sửa), vai theo đơn vị + phạm vi, meta danh sách (URL / chip),
//   vẽ ở máy chủ đủ cột mockup u2 + trạng thái thiếu quyền / rỗng / lỗi, và QUA HTTP thật: core.users.list + core.roles.list của lõi ⇒ hàm thuần của màn ⇒ đúng nút, đúng chữ.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const U = await import('../dist/users-model.js');
const S = await import('../dist/users-screen.js');
const W = await import('../dist/index.js');
const { shellT } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const t = shellT;

const ROWS = [
  { id: '1', full_name: 'Lan Nguyễn', email: 'lan@hoamai.vn', role: 'owner', status: 'active', last_login_at: '2026-12-04T13:41:00Z', created_at: '2026-01-01T00:00:00Z', sessions: '2', assignments: [
    { id: '91', kind: 'system', role: 'owner', label: 'Chủ sở hữu', scopeType: 'tenant', scopeId: null, purpose: 'operate', validFrom: '2026-01-01', validTo: null }] },
  { id: '2', full_name: 'Hùng Trần', email: 'hung@hoamai.vn', role: 'staff', status: 'active', last_login_at: '2026-12-04T10:02:00Z', created_at: '2026-01-02T00:00:00Z', sessions: '0', assignments: [
    { id: '92', kind: 'tenant', role: 'ql_cua_hang', label: 'Quản lý cửa hàng', scopeType: 'branch', scopeId: '3', purpose: 'operate', validFrom: '2026-01-01', validTo: '2026-12-31' }] },
  { id: '3', full_name: 'Mai Phạm', email: 'mai@hoamai.vn', role: 'auditor', status: 'must_change_password', last_login_at: null, created_at: '2026-01-03T00:00:00Z', sessions: 0, assignments: [
    { id: '93', kind: 'tenant', role: 'xem_bc', label: 'Xem báo cáo', scopeType: 'tenant', scopeId: null, purpose: 'report', validFrom: '2026-01-01', validTo: null }] },
  { id: '4', full_name: 'Tuấn Lê', email: 'tuan@hoamai.vn', role: 'staff', status: 'invited', last_login_at: null, created_at: '2026-01-04T00:00:00Z', sessions: null },
  { id: '5', full_name: 'Bình Đỗ', email: 'binh@hoamai.vn', role: 'staff', status: 'temporarily_locked', last_login_at: '2026-12-04T01:30:00Z', created_at: '2026-01-05T00:00:00Z', sessions: '1' },
  { id: '6', full_name: '', email: 'hoa@hoamai.vn', role: 'marketer', status: 'locked', last_login_at: '2026-10-12T02:11:00Z', created_at: '2026-01-06T00:00:00Z', sessions: '0' },
];
const ROLES = [{ key: 'owner', label: 'Chủ sở hữu' }, { key: 'staff', label: 'Nhân viên chăm sóc' }, { key: 'auditor', label: 'Kiểm toán' }];

test('nút theo trạng thái: hoạt động ⇒ Mở / Khoá; đã mời ⇒ gửi lại / thu hồi; tạm khoá ⇒ gỡ; đã khoá ⇒ mở khoá; chính mình ⇒ chỉ Mở', () => {
  const v = (status, me) => U.rowVerbs({ id: '9', status }, me);
  assert.deepEqual(v('active'), ['open', 'lock']);
  assert.deepEqual(v('must_change_password'), ['open', 'lock']);
  assert.deepEqual(v('invited'), ['resend_invite', 'revoke_invite']);
  assert.deepEqual(v('temporarily_locked'), ['open', 'clear_lockout']);
  assert.deepEqual(v('locked'), ['open', 'unlock']);
  assert.deepEqual(v('pending_approval'), ['open', 'unlock'], 'u7: chờ duyệt ⇒ "Duyệt…" = mở khoá');
  assert.deepEqual(v('lạ'), ['open']);
  assert.deepEqual(v('active', '9'), ['open'], 'chính mình');
  assert.deepEqual(v('invited', '8'), ['resend_invite', 'revoke_invite'], 'người khác');
  assert.equal(U.isWriteVerb('open'), false);
  for (const x of ['lock', 'unlock', 'clear_lockout', 'resend_invite', 'revoke_invite']) assert.equal(U.isWriteVerb(x), true, x);
  assert.deepEqual(Object.keys(U.VERB_ACTION).sort(), ['clear_lockout', 'resend_invite', 'revoke_invite'], 'khoá / mở khoá cần lý do + xác thực lại ⇒ sheet của app, màn không tự gọi');
  assert.deepEqual([...U.CONFIRM_VERBS].sort(), ['clear_lockout', 'revoke_invite']);
});

test('dòng của lõi: đọc an toàn, số phiên từ count dạng chuỗi, trạng thái + sắc thái', () => {
  const r = U.toUserRow({ id: 7, full_name: null, email: 'a@b', role: 'staff', status: 'invited', sessions: '3', assignments: 'x' });
  assert.deepEqual([r.id, r.full_name, r.email, r.last_login_at, r.assignments], ['7', '', 'a@b', null, []]);
  assert.equal(U.sessionCount(r), 3);
  assert.equal(U.sessionCount({ sessions: null }), 0);
  assert.equal(U.sessionCount({ sessions: 'x' }), 0);
  assert.equal(U.sessionCount({ sessions: -2 }), 0);
  assert.equal(U.sessionCount({ sessions: 2.7 }), 2);
  assert.deepEqual(U.USER_STATUSES.map(U.statusTone), ['success', 'info', 'warning', 'warning', 'danger', 'info']);
  assert.equal(U.statusTone('lạ'), undefined);
  assert.equal(U.isUserStatus('locked'), true);
  assert.equal(U.isUserStatus('xoa'), false);
});

test('vai theo đơn vị: bỏ lần gán trùng vai chính ở cả đơn vị; phạm vi + mục đích + hạn', () => {
  assert.deepEqual(U.extraAssignments(U.toUserRow(ROWS[0])), [], 'vai chính ở cả đơn vị đã có ở cột Vai chính');
  const keep = { id: 'x', kind: 'system', role: 'owner', label: 'Chủ', scopeType: 'branch', scopeId: '2', purpose: 'operate', validFrom: '2026-01-01', validTo: null };
  assert.equal(U.extraAssignments({ role: 'owner', assignments: [keep] }).length, 1, 'cùng vai nhưng phạm vi chi nhánh ⇒ giữ');
  assert.equal(U.extraAssignments({ role: 'owner', assignments: [{ ...keep, scopeType: 'tenant', purpose: 'report' }] }).length, 1, 'mục đích khác ⇒ giữ');
  assert.equal(U.extraAssignments({ role: 'staff', assignments: [{ ...keep, scopeType: 'tenant' }] }).length, 1, 'vai khác ⇒ giữ');
  assert.equal(U.extraAssignments({ role: 'owner', assignments: [{ ...keep, kind: 'tenant', scopeType: 'tenant' }] }).length, 1, 'vai riêng cùng mã ⇒ giữ');
  assert.equal(U.extraAssignments({ role: 'owner' }).length, 0);
  assert.equal(U.scopeText(ROWS[1].assignments[0], t), 'Chi nhánh #3 · đến 31/12/2026');
  assert.equal(U.scopeText(ROWS[2].assignments[0], t), 'Cả đơn vị · mục đích Báo cáo');
  assert.equal(U.scopeText({ ...keep, scopeType: 'warehouse', scopeId: '5', purpose: 'export' }, t), 'Kho #5 · mục đích Xuất dữ liệu');
  assert.equal(U.scopeText({ ...keep, scopeType: 'org_unit', scopeId: '8', purpose: 'approve' }, t), 'Phòng ban #8 · mục đích Duyệt');
  assert.equal(U.scopeText({ ...keep, scopeType: 'zone', scopeId: '1', purpose: 'audit' }, t), 'Phạm vi #1 · mục đích audit');
  assert.equal(U.scopeText({ ...keep, scopeType: 'branch', scopeId: null }, t), 'Cả đơn vị', 'thiếu id ⇒ cả đơn vị');
});

test('meta danh sách: URL lọc trạng thái / vai đọc lại được, chip có nhãn, trường lạ bị bỏ; xuất CSV qua core.users.export', () => {
  const meta = U.usersMeta(t, ROLES);
  assert.equal(meta.list.action, 'core.users.list');
  assert.deepEqual(meta.export, { action: 'core.users.export', formats: ['csv'] });
  assert.deepEqual(meta.list.search, ['full_name', 'email'], 'đúng các trường lõi khai search');
  const st = W.parseListUrl('?q=lan&f.status.in=active,invited&f.role.eq=staff&f.password_hash.eq=x&sort=-last_login_at', meta);
  assert.deepEqual(st.filters, [{ field: 'status', op: 'in', value: 'active,invited' }, { field: 'role', op: 'eq', value: 'staff' }]);
  assert.deepEqual(st.dropped, ['f.password_hash.eq']);
  assert.deepEqual(st.sort, [{ field: 'last_login_at', dir: 'desc' }]);
  assert.deepEqual(W.listInput(st), { q: 'lan', 'f.role.eq': 'staff', 'f.status.in': 'active,invited', sort: '-last_login_at' });
  const chips = W.filterChips(meta, st, t).map((c) => c.text).join(' | ');
  assert.match(chips, /Hoạt động/); assert.match(chips, /Đã mời — chờ nhận/); assert.match(chips, /Nhân viên chăm sóc/);
  assert.deepEqual(meta.list.filters.find((f) => f.name === 'status').values, [...U.USER_STATUSES]);
});

test('vẽ ở máy chủ (mockup u2): cột, email + "bạn", vai theo đơn vị + phạm vi, số phiên, trạng thái, nút theo trạng thái, chân danh sách', () => {
  const out = html(h(S.UsersScreen, { call: noop, search: '', onSearch: noop, meId: '1', onOpen: noop, onInvite: noop, onCreate: noop, onLock: noop, onUnlock: noop,
    initial: { rows: ROWS, next: null }, initialRoles: ROLES, viewsKey: false }));
  assert.match(out, /<section class="bz-users" aria-label="Người dùng">/);
  for (const col of ['Người dùng', 'Vai chính', 'Vai theo đơn vị (phạm vi)', 'Đăng nhập gần nhất', 'Trạng thái', 'Thao tác']) assert.ok(out.includes(`>${col}<`), col);
  assert.match(out, /<b>Lan Nguyễn<\/b><small>lan@hoamai\.vn · bạn<\/small>/);
  assert.match(out, /<b>hoa@hoamai\.vn<\/b><small>hoa@hoamai\.vn<\/small>/, 'không có tên ⇒ hiện email');
  assert.match(out, /Quản lý cửa hàng<small>Chi nhánh #3 · đến 31\/12\/2026<\/small>/);
  assert.match(out, /04\/12\/2026 20:41<small>2 phiên đang mở<\/small>/, 'giờ Việt Nam + số phiên');
  assert.match(out, /data-status="temporarily_locked"><span class="bz-badge bz-badge-warning">Tạm khoá<\/span>/);
  assert.match(out, /data-status="locked"><span class="bz-badge bz-badge-danger">Đã khoá<\/span>/);
  assert.match(out, /Không tự sửa chính mình/);
  const verbs = (name) => { const row = out.split('<tr').find((x) => x.includes(`>${name}<`)); return [...(row ?? '').matchAll(/data-verb="([a-z_]+)"/g)].map((m) => m[1]); };
  assert.deepEqual(verbs('Lan Nguyễn'), []);
  assert.deepEqual(verbs('Hùng Trần'), ['open', 'lock']);
  assert.deepEqual(verbs('Tuấn Lê'), ['resend_invite', 'revoke_invite']);
  assert.deepEqual(verbs('Bình Đỗ'), ['open', 'clear_lockout']);
  assert.deepEqual(verbs('hoa@hoamai.vn'), ['open', 'unlock']);
  assert.match(out, /class="[^"]*bz-user-dim[^"]*"/, 'dòng đã khoá mờ');
  assert.match(out, /data-act="invite"/); assert.match(out, /data-act="create"/); assert.match(out, /data-act="export"/);
  assert.match(out, /6 người · Không xoá người dùng/);
  assert.doesNotMatch(out, /bz-more/);
});

test('không có sheet của app ⇒ khoá / mở khoá dùng sheet của lõi (u7), không vẽ Mở / mời / tạo; thiếu quyền ⇒ nút ghi khoá kèm lý do; còn trang sau ⇒ "Tải thêm"', () => {
  const bare = html(h(S.UsersScreen, { call: noop, search: '', onSearch: noop, initial: { rows: ROWS, next: 'c1' }, initialRoles: ROLES, viewsKey: false }));
  assert.doesNotMatch(bare, /data-verb="open"/, 'không có onOpen ⇒ không "Mở"');
  assert.match(bare, /data-verb="lock"/); assert.match(bare, /data-verb="unlock"/);
  assert.match(bare, /data-verb="clear_lockout"/, 'màn tự gọi ⇒ vẫn có');
  assert.doesNotMatch(bare, /data-act="(invite|create)"/);
  assert.match(bare, /6 người đầu ·/);
  assert.match(bare, /class="bz-more"/);
  const ro = html(h(S.UsersScreen, { call: noop, search: '', onSearch: noop, canWrite: false, onOpen: noop, onLock: noop, onInvite: noop, initial: { rows: ROWS }, initialRoles: ROLES, viewsKey: false }));
  assert.match(ro, /data-verb="lock" title="Cần quyền quản lý người dùng \(users:write\)" disabled=""/);
  assert.match(ro, /data-verb="open" class=/, '"Mở" không cần quyền ghi');
  assert.match(ro, /data-act="invite" title="Cần quyền[^"]*" disabled=""/);
});

test('trạng thái: đang tải, lỗi có mã + nút thử lại, rỗng (mời ngay) / rỗng theo bộ lọc; tiếng Anh', () => {
  const one = (p) => html(h(S.UsersScreen, { call: () => new Promise(noop), search: '', onSearch: noop, initialRoles: ROLES, viewsKey: false, ...p }));
  assert.match(one({}), /Đang tải người dùng…/);
  const err = one({ initial: { error: { code: 'INTERNAL_ERROR', message: 'Máy chủ không trả lời trong 10 giây', requestId: 'req-a1f4' } } });
  assert.match(err, /Không tải được danh sách người dùng/); assert.match(err, /Máy chủ không trả lời/); assert.match(err, /thử lại; vẫn lỗi thì gửi mã/); assert.match(err, /INTERNAL_ERROR/); assert.match(err, />Thử lại</);
  const empty = one({ initial: { rows: [] }, onInvite: noop });
  assert.match(empty, /Chưa có người dùng nào ngoài bạn/); assert.match(empty, /✉ Mời người dùng/);
  const filtered = one({ initial: { rows: [] }, onInvite: noop, search: '?f.status.eq=locked' });
  assert.match(filtered, /Không có người dùng khớp bộ lọc/);
  assert.doesNotMatch(filtered.split('bz-empty')[1] ?? '', /Mời người dùng/, 'rỗng theo lọc ⇒ không mời');
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(S.UsersScreen, { call: noop, search: '', onSearch: noop, meId: '1', onOpen: noop, initial: { rows: ROWS }, initialRoles: ROLES, viewsKey: false })));
  assert.match(en, /aria-label="Users"/); assert.match(en, />Last sign-in</); assert.match(en, /Invited — not accepted/); assert.match(en, /lan@hoamai\.vn · you/);
});

test('CSS màn Người dùng: chỉ token, tiền tố bz-, ScreenStyles kèm; khoá chữ đủ hai ngôn ngữ', async () => {
  assert.doesNotMatch(S.USERS_CSS, /#[0-9a-f]{3,8}\b|rgba?\(|url\(/i);
  for (const m of S.USERS_CSS.matchAll(/\.([a-z][\w-]*)/g)) assert.match(m[1], /^bz-/, m[1]);
  const { TOKEN_NAMES } = await import('../dist/ui-kit-tokens.js');
  for (const m of S.USERS_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)) assert.ok(TOKEN_NAMES.includes(m[1]), m[1]);
  assert.match(html(h(W.ScreenStyles)), /bz-user-acts/);
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  const keys = Object.keys(SHELL_MESSAGES.vi).filter((k) => k.startsWith('users.'));
  assert.ok(keys.length > 50);
  for (const k of keys) assert.ok(SHELL_MESSAGES.en[k], k);
  for (const s of U.USER_STATUSES) assert.ok(SHELL_MESSAGES.vi[`users.status_${s}`], s);
  for (const v of ['open', 'lock', 'unlock', 'clear_lockout', 'resend_invite', 'revoke_invite']) assert.ok(SHELL_MESSAGES.vi[`users.verb_${v}`], v);
});

// ── qua HTTP thật: app mẫu + action người dùng / vai của lõi ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_nguoi_dung_u2');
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

test('qua HTTP: core.users.list + core.roles.list ⇒ màn đọc đúng trạng thái suy ra, đúng nút; lọc trạng thái trên URL đi tới lõi', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const tn = built.tenantId;
    const add = (email, name, extra) => c.query(`INSERT INTO users (tenant_id, email, full_name, password_hash, role, password_set_at, is_active, must_change_password, invited_at, locked_until)
      VALUES ($1, $2, $3, 'x', 'owner', $4, $5, $6, $7, $8)`, [tn, email, name, extra.set === false ? null : new Date(), extra.active ?? true, extra.must ?? false, extra.invited ?? null, extra.lockedUntil ?? null]);
    await add('u2-hd@vd.vn', 'U2 Hoạt động', {});
    await add('u2-moi@vd.vn', 'U2 Đã mời', { set: false, invited: new Date() });
    await add('u2-tam@vd.vn', 'U2 Tạm khoá', { lockedUntil: new Date(Date.now() + 3600e3) });
    await add('u2-khoa@vd.vn', 'U2 Đã khoá', { active: false });
    await add('u2-doi@vd.vn', 'U2 Đổi mật khẩu', { must: true });
    const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
    const meta = U.usersMeta(t, []);
    const st = W.parseListUrl('?q=u2-&sort=full_name', meta);
    const r = await call('core.users.list', W.listInput(st));
    const rows = r.data.map(U.toUserRow);
    const by = Object.fromEntries(rows.map((x) => [x.email, x]));
    assert.deepEqual(Object.keys(by).sort(), ['u2-doi@vd.vn', 'u2-hd@vd.vn', 'u2-khoa@vd.vn', 'u2-moi@vd.vn', 'u2-tam@vd.vn']);
    assert.deepEqual(['u2-hd', 'u2-moi', 'u2-tam', 'u2-khoa', 'u2-doi'].map((k) => by[`${k}@vd.vn`].status), ['active', 'invited', 'temporarily_locked', 'locked', 'must_change_password']);
    assert.deepEqual(U.rowVerbs(by['u2-moi@vd.vn']), ['resend_invite', 'revoke_invite']);
    assert.deepEqual(U.rowVerbs(by['u2-tam@vd.vn']), ['open', 'clear_lockout']);
    for (const x of rows) { assert.ok(U.isUserStatus(x.status), x.status); assert.equal(U.sessionCount(x), 0); assert.ok(Array.isArray(x.assignments)); }
    for (const x of r.data) assert.ok(!('password_hash' in x), 'không lộ băm mật khẩu');
    const only = await call('core.users.list', W.listInput(W.parseListUrl('?q=u2-&f.status.in=locked,invited', meta)));
    assert.deepEqual(only.data.map((x) => x.email).sort(), ['u2-khoa@vd.vn', 'u2-moi@vd.vn'], 'lọc trạng thái trên URL');
    const roles = await call('core.roles.list', {});
    assert.ok(roles.roles.some((x) => x.key === 'owner' && x.label), 'vai có nhãn cho cột Vai chính');
    const out = html(h(S.UsersScreen, { call, search: '?q=u2-', onSearch: noop, onOpen: noop, onLock: noop, onUnlock: noop, initial: { rows: r.data }, initialRoles: roles.roles, viewsKey: false }));
    assert.match(out, /data-status="temporarily_locked"/);
    assert.match(out, />U2 Đã mời<\/b>/);
  } finally { await c.end(); }
});
