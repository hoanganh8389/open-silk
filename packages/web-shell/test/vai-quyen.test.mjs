// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 06:56 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a — màn Vai & quyền (chỉ xem): thứ tự + nhãn vai, ô ma trận (từ vai gốc / Cho / Cấm), lọc chỉ khác / rủi ro cao
//   + tìm không dấu, nhóm theo module, vị trí trên URL; vẽ danh sách (liên kết thật) + ma trận vai riêng / vai hệ thống; bốn trạng thái; và QUA HTTP thật core.roles.list / get.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/roles-model.js');
const S = await import('../dist/roles-screen.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const R = (x) => ({ type: 'system', kind: 'system', admin: false, baseRole: null, isActive: true, version: null, holders: 0, assignments: 0, ...x });
const ROLES = [
  R({ key: 'r-thuc-tap', label: 'Thực tập 2025', type: 'tenant', kind: 'job', baseRole: 'staff', isActive: false, version: 2 }),
  R({ key: 'staff', label: 'Nhân viên chăm sóc', app: 'open-cake', holders: 4 }),
  R({ key: 'r-ql-ch', label: 'Quản lý cửa hàng', type: 'tenant', kind: 'job', baseRole: 'staff', version: 3, holders: 2, assignments: 2 }),
  R({ key: 'owner', label: 'Chủ sở hữu', admin: true, holders: 1 }),
  R({ key: 'auditor', label: 'Kiểm toán', holders: 1 }),
];
const P = (x) => ({ risk: 'low', granted: false, from: null, deniedBy: null, module: 'cake', ...x });
const DETAIL = {
  ...ROLES[2], rules: [{ id: '1', permission: 'cake:all-inbox-xem', effect: 'allow', note: null, createdBy: 'user:1', createdAt: '2026-11-01T00:00:00Z' }],
  permissions: [
    P({ key: 'cake:inbox-xem', label: 'Xem hội thoại', granted: true, from: 'base' }),
    P({ key: 'cake:all-inbox-xem', label: 'Xem mọi hộp thư của cửa hàng', risk: 'high', granted: true, from: 'allow' }),
    P({ key: 'cake:contacts-gop', label: 'Gộp khách', risk: 'high', granted: false, from: 'base', deniedBy: 'cake:contacts-*' }),
    P({ key: 'users:write', label: 'Quản lý người dùng', module: 'core', risk: 'high' }),
    P({ key: 'reports:read', label: 'Xem báo cáo', module: 'core', granted: true, from: 'allow' }),
  ],
};

test('danh sách vai: Chủ sở hữu → hệ thống → vai riêng → ngừng dùng, rồi theo tên; nhãn phụ đúng nhóm', () => {
  assert.deepEqual(M.sortRoles(ROLES).map((r) => r.key), ['owner', 'auditor', 'staff', 'r-ql-ch', 'r-thuc-tap']);
  assert.deepEqual(ROLES.map(M.roleGroup), ['archived', 'system', 'tenant', 'owner', 'system']);
  const lbl = (k) => ({ staff: 'Nhân viên chăm sóc' }[k] ?? k);
  assert.equal(M.roleTag(ROLES[3], t), t('roles.tag_owner'));
  assert.equal(M.roleTag(ROLES[1], t), 'vai hệ thống (open-cake)');
  assert.equal(M.roleTag(ROLES[4], t), 'vai hệ thống');
  assert.equal(M.roleTag(ROLES[2], t, lbl), 'vai riêng · gốc Nhân viên chăm sóc');
  assert.equal(M.roleTag(ROLES[0], t, lbl), t('roles.tag_archived'));
  assert.equal(M.roleTag(R({ key: 'r-han-che', type: 'tenant', kind: 'restriction' }), t), t('roles.kind_restriction'));
});

test('ô ma trận, lọc "chỉ khác vai gốc" / "rủi ro cao", tìm không dấu, nhóm theo module', () => {
  const p = DETAIL.permissions;
  assert.deepEqual(M.matrixCells(p[0]), { fromRole: true, allow: false, deny: null });
  assert.deepEqual(M.matrixCells(p[1]), { fromRole: false, allow: true, deny: null });
  assert.deepEqual(M.matrixCells(p[2]), { fromRole: true, allow: false, deny: 'cake:contacts-*' });
  assert.deepEqual(M.matrixCells(P({ from: 'role' })), { fromRole: true, allow: false, deny: null }, 'vai hệ thống');
  assert.deepEqual(M.matrixCells(p[3]), { fromRole: false, allow: false, deny: null });
  assert.deepEqual(M.filterMatrix(p, 'diff', '').map((r) => r.key), ['cake:all-inbox-xem', 'cake:contacts-gop', 'reports:read']);
  assert.deepEqual(M.filterMatrix(p, 'high', '').map((r) => r.key), ['cake:all-inbox-xem', 'cake:contacts-gop', 'users:write']);
  assert.deepEqual(M.filterMatrix(p, 'all', 'GOP KHACH').map((r) => r.key), ['cake:contacts-gop'], 'không dấu, không hoa');
  assert.deepEqual(M.filterMatrix(p, 'all', 'nguoi dung').map((r) => r.key), ['users:write']);
  assert.deepEqual(M.filterMatrix([P({ key: 'kho:doi-gia', label: 'Đổi đơn giá' })], 'all', 'doi don gia').map((r) => r.key), ['kho:doi-gia'], 'Đ / đ ⇒ d');
  assert.deepEqual(M.filterMatrix(p, 'all', 'users:').map((r) => r.key), ['users:write'], 'tìm theo khoá');
  assert.deepEqual(M.filterMatrix(p, 'high', 'xem').map((r) => r.key), ['cake:all-inbox-xem']);
  assert.equal(M.filterMatrix(p, 'all', '  ').length, 5);
  assert.deepEqual(M.groupByModule(p).map((g) => [g.module, g.rows.length]), [['cake', 3], ['core', 2]]);
  assert.deepEqual(M.groupByModule([P({ key: 'a', module: 'x' }), P({ key: 'b', module: 'y' }), P({ key: 'c', module: 'x' })]).map((g) => g.rows.map((r) => r.key)), [['a', 'c'], ['b']]);
});

test('vị trí trên URL: đọc / ghi role · view · q; giá trị lạ ⇒ mặc định', () => {
  assert.deepEqual(M.parseRolesUrl(''), { role: null, view: 'all', q: '' });
  assert.deepEqual(M.parseRolesUrl('?role=r-ql-ch&view=diff&q=xem'), { role: 'r-ql-ch', view: 'diff', q: 'xem' });
  assert.deepEqual(M.parseRolesUrl('role=staff&view=lạ'), { role: 'staff', view: 'all', q: '' });
  assert.equal(M.parseRolesUrl('?role=../x').role, null);
  assert.equal(M.parseRolesUrl(`?q=${'a'.repeat(200)}`).q.length, 80);
  assert.equal(M.rolesUrl({ role: null, view: 'all', q: '' }), '');
  assert.equal(M.rolesUrl({ role: 'r-ql-ch', view: 'high', q: ' gộp ' }), '?role=r-ql-ch&view=high&q=g%E1%BB%99p');
  assert.equal(M.rolesUrl({ role: 'staff', view: 'all', q: '' }), '?role=staff');
  const d = M.toRoleDetail(null);
  assert.deepEqual([d.key, d.type, d.kind, d.isActive, d.holders, d.rules, d.permissions], ['', 'system', 'system', true, 0, [], []]);
  assert.equal(M.toRoleDetail({ kind: 'lạ', type: 'tenant', holders: 'x', version: 3 }).kind, 'system');
  assert.equal(M.toRoleDetail({ type: 'tenant', version: 3 }).version, 3);
  assert.equal(M.toRoleDetail({ type: 'tenant', isActive: false }).isActive, false);
});

const view = (p = {}) => html(h(S.RolesScreen, { call: async () => ({}), search: '?role=r-ql-ch', onSearch: () => {}, hrefBase: '/vai', initialRoles: ROLES, initialDetail: DETAIL, ...p }));

test('vẽ: danh sách vai là liên kết thật (vai đang xem đánh dấu), ma trận vai riêng nhóm theo module với Từ vai gốc / Cho / Cấm', () => {
  const o = view({ canWrite: false });
  assert.match(o, /<h1>Vai &amp; quyền<\/h1>/);
  assert.match(o, /href="\/vai\?role=owner"/);
  assert.match(o, /href="\/vai\?role=r-ql-ch" aria-current="page"/);
  assert.match(o, /data-group="archived"/);
  assert.ok(o.indexOf('role=owner') < o.indexOf('role=auditor') && o.indexOf('role=staff') < o.indexOf('role=r-ql-ch'), 'thứ tự danh sách');
  assert.match(o, /vai riêng · mã r-ql-ch · phiên bản 3/);
  assert.match(o, /<dd>Nhân viên chăm sóc<\/dd>/, 'vai gốc có tên');
  assert.match(o, /2 người · 2 lần gán còn hiệu lực/);
  assert.match(o, />Chỉ khác vai gốc<span class="bz-n">3<\/span>/);
  assert.match(o, />Rủi ro cao<span class="bz-n">3<\/span>/);
  assert.match(o, />Cho<\/th><th>Cấm<\/th>/);
  assert.match(o, /data-module="cake"[\s\S]*data-module="core"/);
  assert.match(o, /data-perm="cake:all-inbox-xem"[^>]*>[\s\S]*?data-cell="allow"><span class="bz-roles-on"/);
  assert.match(o, /data-perm="cake:contacts-gop"[\s\S]*?data-cell="from"><span class="bz-roles-off"[\s\S]*?data-cell="deny"><span class="bz-roles-deny" title="Bị Cấm theo mẫu cake:contacts-\*/);
  assert.match(o, /Cấm luôn thắng/);
});

test('vẽ: lọc trên URL áp vào ma trận; vai hệ thống chỉ một cột "Có quyền", có ghi chú; rỗng khi lọc không khớp', () => {
  const d = view({ search: '?role=r-ql-ch&view=diff' });
  assert.doesNotMatch(d, /data-perm="cake:inbox-xem"/);
  assert.match(d, /data-perm="reports:read"/);
  assert.match(d, /role="tab" aria-selected="true"[^>]*>Chỉ khác vai gốc/);
  const sys = { ...ROLES[1], rules: [], permissions: [P({ key: 'cake:inbox-xem', label: 'Xem hội thoại', granted: true, from: 'role' })] };
  const s = view({ search: '?role=staff', initialDetail: sys });
  assert.match(s, /data-type="system"/);
  assert.match(s, />Có quyền<\/th><\/tr>/);
  assert.doesNotMatch(s, /data-cell="allow"/);
  assert.match(s, /muốn khác thì tạo vai riêng/);
  const e = view({ search: '?role=r-ql-ch&q=khong-co-dau' });
  assert.match(e, /Không có quyền nào khớp/);
  assert.match(e, /Bỏ lọc hoặc đổi chữ tìm/);
  const own = view({ search: '', initialDetail: { ...ROLES[3], rules: [], permissions: [] } });
  assert.match(own, /href="\/vai\?role=owner" aria-current="page"/, 'không có vai trên URL ⇒ xem vai đầu danh sách');
  assert.match(own, /Chủ sở hữu có mọi quyền/);
});

test('bốn trạng thái: không có quyền · phiên hết · lỗi có thử lại · đang tải; vai không có ⇒ rỗng có lý do', () => {
  const e = (error, p = {}) => view({ initialRoles: { error }, ...p });
  assert.match(e({ code: 'FORBIDDEN', message: 'x', requestId: 'r1' }), /Bạn không có quyền xem vai/);
  const s = e({ code: 'UNAUTHORIZED', message: 'x' }, { onSignIn: () => {} });
  assert.match(s, /Phiên đã hết hạn/);
  assert.match(s, /data-act="sign-in"/);
  const x = e({ code: 'INTERNAL_ERROR', message: 'Hỏng', requestId: 'r2' });
  assert.match(x, /role="alert"/);
  assert.match(x, />Thử lại</);
  assert.match(html(h(S.RolesScreen, { call: () => new Promise(() => {}), search: '', onSearch: () => {} })), /Đang tải danh sách vai/);
  assert.match(view({ initialDetail: { error: { code: 'NOT_FOUND', message: 'x' } } }), /Không có vai này/);
  assert.match(view({ initialDetail: undefined, call: () => new Promise(() => {}) }), /Đang tải quyền của vai/);
});

// ── qua HTTP thật ──
const url = await csdlMoi('oc_t_vai_quyen_u5a');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u5a', [{ key: 'u5a_nv', label: 'Nhân viên u5a', permissions: ['documents:read'] }]);
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: core.roles.list ⇒ danh sách (Chủ sở hữu đầu); core.roles.get ⇒ ma trận đúng khuôn, vẽ được; vai không có ⇒ NOT_FOUND', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const roles = (await call('core.roles.list', {})).roles;
  const sorted = M.sortRoles(roles);
  assert.equal(sorted[0].key, 'owner');
  assert.ok(roles.some((r) => r.key === 'u5a_nv'));
  const d = M.toRoleDetail(await call('core.roles.get', { key: 'u5a_nv' }));
  assert.equal(d.key, 'u5a_nv');
  assert.equal(d.type, 'system');
  assert.ok(d.permissions.length > 0, 'sổ quyền có quyền');
  const g = d.permissions.find((p) => p.key === 'documents:read');
  assert.ok(g?.granted && M.matrixCells(g).fromRole, 'documents:read có từ vai');
  assert.ok(M.groupByModule(d.permissions).length >= 1);
  const o = html(h(S.RolesScreen, { call, search: '?role=u5a_nv', onSearch: () => {}, initialRoles: roles, initialDetail: d }));
  assert.match(o, /data-perm="documents:read" data-granted="true"/);
  const miss = await call('core.roles.get', { key: 'khong_co_vai' }).then(() => null, (e) => e);
  assert.equal(miss?.code, 'NOT_FOUND');
});
