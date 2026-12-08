// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 07:41 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — màn Lịch sử vai: lọc trên URL (ngày theo giờ Việt Nam, "đến" gồm cả ngày), đầu vào lõi, chữ từng cột theo loại việc,
//   vẽ bảng / lọc / bốn trạng thái / tải thêm; và QUA HTTP thật (tạo vai + thêm luật ⇒ hai dòng có biên nhận; lọc loại việc ⇒ chỉ dòng đó; từ ngày tương lai ⇒ rỗng).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/role-history-model.js');
const S = await import('../dist/role-history.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const USERS = { 7: 'Hùng Trần', 1: 'Lan Nguyễn' };
const ROLES = { 'r-ql-ch': 'Quản lý cửa hàng', staff: 'Nhân viên', marketer: 'Marketer' };
const A = (x) => ({ id: 'a1-g', at: '2026-12-04T13:31:00.000000Z', source: 'user_role_assignments', actor: { kind: 'user', id: '1', name: 'Lan Nguyễn' }, ...x });
const ITEMS = [
  A({ id: 'a1-r', kind: 'revoked', userId: '7', role: 'r-ql-ch', scope: { type: 'branch', id: '3' }, purpose: 'operate', reason: 'Chuyển sang Quận 1', receipt: 'rcpt-8f21aa00bb' }),
  A({ id: 'a2-g', kind: 'assigned', userId: '7', role: 'r-ql-ch', scope: { type: 'branch', id: '1' }, purpose: 'operate', validFrom: '2026-12-05T00:00:00Z', validTo: '2026-12-31T00:00:00Z', reason: 'Chuyển sang Quận 1', receipt: 'rcpt-8f22' }),
  A({ id: 'r9-a', kind: 'rule_added', source: 'tenant_role_rules', role: 'r-ql-ch', permission: 'cake:all-inbox-xem', effect: 'allow' }),
  A({ id: 'l5', kind: 'role_archived', source: 'audit_logs', role: 'r-tt-2025', reason: 'Hết đợt thực tập', actor: { kind: 'system', id: 'cron' } }),
];

test('URL: đọc / ghi bộ lọc, bỏ giá trị sai; có lọc hay không', () => {
  const u = M.parseHistoryUrl('?from=2026-09-01&to=2026-09-30&user=7&role=r-ql-ch&kind=revoked');
  assert.deepEqual(u, { from: '2026-09-01', to: '2026-09-30', user: '7', role: 'r-ql-ch', kind: 'revoked' });
  assert.equal(M.historyUrl(u), '?from=2026-09-01&to=2026-09-30&user=7&role=r-ql-ch&kind=revoked');
  assert.deepEqual(M.parseHistoryUrl('from=2026-02-30&to=x&user=a7&role=R!&kind=delete'), { from: '', to: '', user: '', role: '', kind: '' });
  assert.equal(M.historyUrl(M.parseHistoryUrl('')), '');
  assert.equal(M.parseHistoryUrl('?from=2026-09-01T10:00').from, '2026-09-01', 'chỉ lấy phần ngày');
  assert.equal(M.hasFilter(M.parseHistoryUrl('')), false);
  for (const k of ['from=2026-09-01', 'to=2026-09-01', 'user=7', 'role=staff', 'kind=assigned']) assert.equal(M.hasFilter(M.parseHistoryUrl(k)), true, k);
});

test('đầu vào lõi: ngày theo giờ Việt Nam, "đến" gồm cả ngày đó, trang 50, con trỏ', () => {
  assert.equal(M.vnDayStart('2026-09-01'), '2026-08-31T17:00:00Z');
  assert.deepEqual(M.historyInput(M.parseHistoryUrl('?from=2026-09-01&to=2026-09-30&user=7&role=staff&kind=assigned'), 'abc'),
    { from: '2026-08-31T17:00:00Z', to: '2026-09-30T17:00:00Z', userId: '7', role: 'staff', kind: 'assigned', limit: '50', cursor: 'abc' });
  assert.deepEqual(M.historyInput(M.parseHistoryUrl('')), { limit: '50' });
  assert.deepEqual(M.historyInput(M.parseHistoryUrl('?to=2026-12-31')), { to: '2026-12-31T17:00:00Z', limit: '50' });
});

test('chữ từng cột: lúc theo giờ Việt Nam; đối tượng theo loại việc; phạm vi · hiệu lực; ai làm; biên nhận rút gọn', () => {
  assert.equal(M.atText('2026-12-04T13:30:00.123456Z'), '04/12/2026 20:30');
  assert.equal(M.atText('2026-12-31T17:05:00Z'), '01/01/2027 00:05');
  assert.equal(M.atText('hôm qua'), 'hôm qua');
  assert.deepEqual(M.subjectOf(ITEMS[0], USERS, ROLES, t), { title: 'Hùng Trần', sub: 'Quản lý cửa hàng' });
  assert.deepEqual(M.subjectOf({ ...ITEMS[0], userId: '99', role: 'r-la' }, USERS, ROLES, t), { title: '#99', sub: 'r-la' }, 'chưa biết tên ⇒ mã');
  assert.deepEqual(M.subjectOf(A({ kind: 'primary_role_changed', userId: '7', previousRole: 'staff', role: 'marketer' }), USERS, ROLES, t), { title: 'Hùng Trần', sub: 'Nhân viên → Marketer' });
  assert.deepEqual(M.subjectOf(ITEMS[2], USERS, ROLES, t), { title: 'Quản lý cửa hàng', sub: '+ Cho cake:all-inbox-xem' });
  assert.deepEqual(M.subjectOf(A({ kind: 'rule_removed', role: 'r-ql-ch', permission: 'reports:export', effect: 'deny' }), USERS, ROLES, t), { title: 'Quản lý cửa hàng', sub: '− Cấm reports:export' });
  assert.deepEqual(M.subjectOf(ITEMS[3], USERS, ROLES, t), { title: 'r-tt-2025', sub: 'Lần gán còn đó, không cấp gì' });
  assert.deepEqual(M.subjectOf(A({ kind: 'role_created', role: 'r-ql-ch' }), USERS, ROLES, t), { title: 'Quản lý cửa hàng', sub: '' });
  assert.equal(M.subjectOf(A({ kind: 'assigned' }), USERS, ROLES, t).title, '—');
  assert.equal(M.subjectOf(A({ kind: 'assigned' }), USERS, ROLES, t).sub, '—');
  assert.equal(M.scopeOf(ITEMS[2], t), '—');
  assert.equal(M.scopeOf(A({ scope: { type: 'tenant' }, purpose: 'operate' }), t), 'Cả đơn vị');
  assert.equal(M.scopeOf(ITEMS[0], t), 'Chi nhánh #3');
  assert.equal(M.scopeOf(A({ scope: { type: 'branch' } }), t), 'Cả đơn vị', 'chi nhánh không mã ⇒ cả đơn vị');
  assert.equal(M.scopeOf(ITEMS[1], t), 'Chi nhánh #1 · 05/12/2026 → 31/12/2026');
  assert.equal(M.scopeOf(A({ scope: { type: 'tenant' }, purpose: 'report', validTo: '2026-12-31T00:00:00Z' }), t), 'Cả đơn vị · mục đích Báo cáo · đến 31/12/2026');
  assert.equal(M.scopeOf(A({ scope: { type: 'tenant' }, validFrom: '2026-12-05T00:00:00Z' }), t), 'Cả đơn vị', 'chỉ có ngày bắt đầu ⇒ không ghi');
  assert.equal(M.actorText(ITEMS[0], t), 'Lan Nguyễn');
  assert.equal(M.actorText(ITEMS[3], t), 'Hệ thống');
  assert.equal(M.actorText(A({ actor: { kind: 'user', id: '5' } }), t), '#5');
  assert.equal(M.shortReceipt('rcpt-8f21aa00bb'), 'rcpt-8f21a…');
  assert.equal(M.shortReceipt('rcpt-8f22'), 'rcpt-8f22');
  assert.equal(M.shortReceipt('123456789012'), '123456789012');
  assert.equal(M.shortReceipt(undefined), '');
  assert.equal(M.HISTORY_KINDS.length, 8);
  assert.deepEqual(Object.keys(M.KIND_TONE), [...M.HISTORY_KINDS]);
});

const uOpts = Object.entries(USERS).map(([key, label]) => ({ key, label }));
const rOpts = Object.entries(ROLES).map(([key, label]) => ({ key, label }));
const view = (p = {}) => html(h(S.RoleHistoryScreen, { call: async () => ({}), search: '', onSearch: () => {}, initial: { data: ITEMS, nextCursor: null }, initialRoles: rOpts, initialUsers: uOpts, ...p }));

test('vẽ: bảng 7 cột, nhãn việc theo màu, lúc / đối tượng / phạm vi / ai làm / lý do / biên nhận; không nút sửa xoá; lọc khớp URL', () => {
  const o = view();
  assert.match(o, /<h1>Lịch sử vai<\/h1>/);
  assert.equal((o.match(/<th>/g) ?? []).length, 7);
  assert.match(o, /<tr data-kind="revoked" data-id="a1-r"><td><time dateTime="2026-12-04T13:31:00.000000Z">04\/12\/2026 20:31<\/time><\/td><td><span class="bz-badge bz-badge-danger">Thu hồi<\/span><\/td><td><b>Hùng Trần<\/b><small>Quản lý cửa hàng<\/small><\/td><td>Chi nhánh #3<\/td><td>Lan Nguyễn<\/td><td>Chuyển sang Quận 1<\/td><td><code title="rcpt-8f21aa00bb">rcpt-8f21a…<\/code><\/td><\/tr>/);
  assert.match(o, /data-kind="assigned"[\s\S]*?bz-badge-success">Gán</);
  assert.match(o, /data-kind="rule_added"[\s\S]*?<small>\+ Cho cake:all-inbox-xem<\/small>[\s\S]*?<td>—<\/td><td>Lan Nguyễn<\/td><td>—<\/td><td><span title="Không có biên nhận cho dòng này">—<\/span>/);
  assert.match(o, /data-kind="role_archived"[\s\S]*?<span class="bz-rhist-plain">Ngừng vai<\/span>[\s\S]*?<td>Hệ thống<\/td>/);
  assert.doesNotMatch(o, /data-act="(edit|delete|clear|more)"/);
  assert.match(o, /Lịch sử chỉ thêm/);
  const f = view({ search: '?user=7&role=r-ql-ch&kind=revoked&from=2026-09-01' });
  assert.match(f, /data-filter="user"[^>]*>[\s\S]*?<option value="7" selected="">Hùng Trần<\/option>/);
  assert.match(f, /data-filter="role"[^>]*>[\s\S]*?<option value="r-ql-ch" selected="">Quản lý cửa hàng<\/option>/);
  assert.match(f, /data-filter="kind"[^>]*>[\s\S]*?<option value="revoked" selected="">Thu hồi<\/option>/);
  assert.match(f, /value="01\/09\/2026"/);
  assert.match(f, /data-act="clear"/);
  const unk = view({ search: '?user=42&role=r-la' });
  assert.match(unk, /<option value="42" selected="">#42<\/option>/, 'người ngoài danh sách vẫn hiện trong ô lọc');
  assert.match(unk, /<option value="r-la" selected="">r-la<\/option>/);
});

test('vẽ bốn trạng thái + tải thêm: đang tải, rỗng (có / không lọc), lỗi có thử lại, không quyền, phiên hết; có trang sau ⇒ nút tải thêm', () => {
  assert.match(html(h(S.RoleHistoryScreen, { call: () => new Promise(() => {}), search: '', onSearch: () => {}, initialRoles: [], initialUsers: [] })), /Đang tải lịch sử vai/);
  assert.match(view({ initial: { data: [] } }), /Chưa có việc nào về vai/);
  const ef = view({ initial: { data: [] }, search: '?kind=revoked' });
  assert.match(ef, /Không có việc nào khớp bộ lọc/);
  assert.equal((ef.match(/data-act="clear"/g) ?? []).length, 2, 'nút xoá lọc ở thanh lọc và ở trạng thái rỗng');
  assert.match(view({ initial: { error: { code: 'INTERNAL_ERROR', message: 'Hỏng', requestId: 'req-1' } } }), /Không tải được lịch sử vai[\s\S]*?Thử lại/);
  assert.match(view({ initial: { error: { code: 'FORBIDDEN', message: 'x' } } }), /Bạn chưa xem được lịch sử vai/);
  assert.match(view({ initial: { error: { code: 'UNAUTHORIZED', message: 'x' } }, onSignIn: () => {} }), /data-act="sign-in"/);
  assert.match(view({ initial: { data: ITEMS, nextCursor: 'c2' } }), /data-act="more"/);
});

// ── qua HTTP thật ──
const url = await csdlMoi('oc_t_lich_su_vai_u6a');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u6a', [{ key: 'u6a_nv', label: 'Nhân viên u6a', permissions: ['documents:read'] }]);
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: tạo vai + thêm luật Cấm ⇒ lịch sử có hai dòng (mới nhất trước, có biên nhận, người làm); lọc loại việc ⇒ chỉ dòng đó; từ ngày mai ⇒ rỗng; vẽ được', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const role = await call('core.roles.create', { code: 'r-thu-u6a', label: 'Thử u6a', kind: 'job', baseRole: 'u6a_nv', reason: 'Thử u6a' });
  await call('core.roles.update', { key: 'r-thu-u6a', version: role.version, addRules: [{ permission: 'documents:read', effect: 'deny' }], reason: 'Chặn xem chứng từ' });
  const all = await call('core.roles.history', M.historyInput(M.parseHistoryUrl('?role=r-thu-u6a')));
  const kinds = all.data.map((x) => x.kind);
  assert.ok(kinds.includes('role_created') && kinds.includes('rule_added') && kinds.includes('role_updated'), kinds.join(','));
  assert.ok(all.data.every((x, i, a) => i === 0 || a[i - 1].at >= x.at), 'mới nhất trước');
  const rule = all.data.find((x) => x.kind === 'rule_added');
  assert.deepEqual([rule.permission, rule.effect, rule.role], ['documents:read', 'deny', 'r-thu-u6a']);
  assert.ok(rule.receipt, 'thêm luật có biên nhận');
  assert.equal(all.meta.nextCursor, null);
  const only = await call('core.roles.history', M.historyInput(M.parseHistoryUrl('?role=r-thu-u6a&kind=rule_added')));
  assert.deepEqual(only.data.map((x) => x.kind), ['rule_added']);
  const tomorrow = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);
  const none = await call('core.roles.history', M.historyInput(M.parseHistoryUrl(`?role=r-thu-u6a&from=${tomorrow}`)));
  assert.equal(none.data.length, 0);
  const o = html(h(S.RoleHistoryScreen, { call, search: '?role=r-thu-u6a', onSearch: () => {}, initial: { data: all.data, nextCursor: null }, initialRoles: [{ key: 'r-thu-u6a', label: 'Thử u6a' }], initialUsers: [] }));
  assert.match(o, /data-kind="rule_added"[\s\S]*?<b>Thử u6a<\/b><small>\+ Cấm documents:read<\/small>/);
  assert.match(o, /data-kind="role_created"[\s\S]*?bz-badge-success">Tạo vai</);
});
