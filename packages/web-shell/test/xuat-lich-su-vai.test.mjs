// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 08:08 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — xuất CSV lịch sử vai: ô CSV an toàn (chặn công thức, ngoặc kép), tệp có BOM + tiêu đề + chữ giống màn,
//   lấy đủ các trang (200 / lần) tới giới hạn, nút xuất khoá khi chưa có dòng; liên kết "Lịch sử" ở màn Vai & quyền là <a href> thật; và QUA HTTP thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const M = await import('../dist/role-history-model.js');
const S = await import('../dist/role-history.js');
const RS = await import('../dist/roles-screen.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const A = (x) => ({ id: 'a1-g', at: '2026-12-04T13:31:00Z', source: 'user_role_assignments', actor: { kind: 'user', id: '1', name: 'Lan Nguyễn' }, ...x });

test('ô CSV: chữ thường giữ nguyên; phẩy / chấm phẩy / xuống dòng / ngoặc kép ⇒ bọc ngoặc; bắt đầu bằng = + - @ ⇒ thêm \' (chặn công thức)', () => {
  assert.equal(M.csvCell('Gán'), 'Gán');
  assert.equal(M.csvCell('a,b'), '"a,b"');
  assert.equal(M.csvCell('a;b'), '"a;b"');
  assert.equal(M.csvCell('dòng 1\ndòng 2'), '"dòng 1\ndòng 2"');
  assert.equal(M.csvCell('nói "ừ"'), '"nói ""ừ"""');
  for (const v of ['=SUM(A1)', '+1', '-5', '@cmd']) assert.equal(M.csvCell(v), `'${v}`, v);
  assert.equal(M.csvCell('=1,2'), `"'=1,2"`);
  assert.equal(M.csvCell(''), '');
});

test('tệp CSV: BOM, dòng tiêu đề 9 cột, mỗi việc một dòng với chữ giống màn (lúc giờ VN, việc, đối tượng, chi tiết, phạm vi, ai làm, lý do, biên nhận đủ, mã dòng)', () => {
  const items = [
    A({ id: 'a2-g', kind: 'assigned', userId: '7', role: 'r-ql-ch', scope: { type: 'tenant' }, purpose: 'operate', reason: 'Mở ca, tối', receipt: 'rcpt-8f22aa00bb' }),
    A({ id: 'r9-a', kind: 'rule_added', source: 'tenant_role_rules', role: 'r-ql-ch', permission: 'reports:read', effect: 'allow' }),
  ];
  const csv = M.historyCsv(items, { 7: 'Hùng Trần' }, { 'r-ql-ch': 'Quản lý cửa hàng' }, t);
  assert.ok(csv.startsWith('﻿'), 'BOM để Excel đọc đúng tiếng Việt');
  assert.ok(csv.endsWith('\r\n'));
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'Lúc,Việc,Người được gán / vai,Chi tiết,Phạm vi · hiệu lực,Ai làm,Lý do,Bằng chứng,Mã dòng');
  assert.equal(lines[1], '04/12/2026 20:31,Gán,Hùng Trần,Quản lý cửa hàng,Cả đơn vị,Lan Nguyễn,"Mở ca, tối",rcpt-8f22aa00bb,a2-g');
  assert.equal(lines[2], "04/12/2026 20:31,Thêm luật,Quản lý cửa hàng,'+ Cho reports:read,—,Lan Nguyễn,,,r9-a");
  assert.equal(M.historyFileName('2026-12-08'), 'lich-su-vai-2026-12-08.csv');
});

test('lấy đủ các trang theo bộ lọc (200 / lần, nối con trỏ); quá giới hạn ⇒ cắt + báo cắt; lỗi lõi ⇒ ném ra', async () => {
  const pages = { '': { data: [A({ id: '1' }), A({ id: '2' })], meta: { nextCursor: 'c2' } }, c2: { data: [A({ id: '3' }), A({ id: '4' })], meta: { nextCursor: 'c3' } }, c3: { data: [A({ id: '5' })], meta: { nextCursor: null } } };
  const seen = [];
  const call = async (id, input) => { seen.push({ id, ...input }); return pages[input.cursor ?? '']; };
  const all = await M.collectHistory(call, M.parseHistoryUrl('?kind=assigned'));
  assert.deepEqual(all.items.map((x) => x.id), ['1', '2', '3', '4', '5']);
  assert.equal(all.truncated, false);
  assert.deepEqual(seen.map((x) => [x.id, x.limit, x.kind, x.cursor]), [['core.roles.history', '200', 'assigned', undefined], ['core.roles.history', '200', 'assigned', 'c2'], ['core.roles.history', '200', 'assigned', 'c3']]);
  seen.length = 0;
  const cut = await M.collectHistory(call, M.parseHistoryUrl(''), 3);
  assert.deepEqual([cut.items.map((x) => x.id), cut.truncated], [['1', '2', '3'], true]);
  assert.equal(seen.length, 2, 'đủ giới hạn ⇒ dừng, không gọi thêm trang');
  const exact = await M.collectHistory(call, M.parseHistoryUrl(''), 4);
  assert.deepEqual([exact.items.length, exact.truncated], [4, true], 'đủ giới hạn mà máy chủ còn trang ⇒ vẫn báo cắt');
  const odd = await M.collectHistory(async () => ({ data: [A({ id: '1' }), A({ id: '2' }), A({ id: '3' })], meta: { nextCursor: null } }), M.parseHistoryUrl(''), 2);
  assert.deepEqual([odd.items.length, odd.truncated], [2, true], 'một trang nhiều hơn giới hạn ⇒ cắt + báo');
  const empty = await M.collectHistory(async () => ({}), M.parseHistoryUrl(''));
  assert.deepEqual(empty, { items: [], truncated: false });
  await assert.rejects(M.collectHistory(async () => { throw { code: 'FORBIDDEN' }; }, M.parseHistoryUrl('')), (e) => e.code === 'FORBIDDEN');
  assert.equal(M.EXPORT_CAP, 5000);
});

const ITEMS = [A({ id: 'a1-g', kind: 'assigned', userId: '7', role: 'staff', scope: { type: 'tenant' }, purpose: 'operate', reason: 'Vào làm' })];
const view = (p = {}) => html(h(S.RoleHistoryScreen, { call: async () => ({}), search: '', onSearch: () => {}, initial: { data: ITEMS }, initialRoles: [], initialUsers: [], ...p }));

test('vẽ: nút "⬇ Xuất CSV" ở đầu màn (có dòng ⇒ bấm được, có giải thích); chưa có dòng / đang tải ⇒ khoá kèm lý do', () => {
  assert.match(view(), /<button type="button" data-act="export" title="Xuất mọi dòng khớp bộ lọc \(tối đa 5000\)[^"]*" class="bz-btn">⬇ Xuất CSV<\/button>/);
  assert.match(view({ initial: { data: [] } }), /data-act="export" title="Chưa có dòng nào để xuất\." disabled=""/);
  assert.match(html(h(S.RoleHistoryScreen, { call: () => new Promise(() => {}), search: '', onSearch: () => {}, initialRoles: [], initialUsers: [] })), /data-act="export"[^>]*disabled=""/);
});

test('màn Vai & quyền: có historyHref ⇒ liên kết thật "Lịch sử" tới lịch sử của vai đang xem; không có ⇒ không nút', () => {
  const R = { key: 'r-ql-ch', label: 'Quản lý cửa hàng', type: 'tenant', kind: 'job', admin: false, baseRole: 'staff', isActive: true, version: 1, holders: 0, assignments: 0 };
  const D = { ...R, rules: [], permissions: [] };
  const v = (p) => html(h(RS.RolesScreen, { call: async () => ({}), search: '?role=r-ql-ch', onSearch: () => {}, initialRoles: [R], initialDetail: D, ...p }));
  assert.match(v({ historyHref: (k) => `/vai/lich-su?role=${k}` }), /<a class="bz-btn bz-btn-sm" data-act="history" href="\/vai\/lich-su\?role=r-ql-ch">Lịch sử<\/a>/);
  assert.doesNotMatch(v({}), /data-act="history"/);
});

// ── qua HTTP thật ──
const url = await csdlMoi('oc_t_xuat_lich_su_vai_u6b');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u6b', [{ key: 'u6b_nv', label: 'Nhân viên u6b', permissions: ['documents:read'] }]);
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: tạo vai + hai lần sửa ⇒ lấy đủ theo vai, giới hạn 2 ⇒ cắt + báo; CSV có tên vai, loại việc, biên nhận đủ', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const r1 = await call('core.roles.create', { code: 'r-thu-u6b', label: 'Thử u6b', kind: 'job', baseRole: 'u6b_nv', reason: 'Thử u6b' });
  const r2 = await call('core.roles.update', { key: 'r-thu-u6b', version: r1.version, addRules: [{ permission: 'documents:read', effect: 'deny' }], reason: 'Chặn xem' });
  await call('core.roles.update', { key: 'r-thu-u6b', version: r2.version, label: 'Thử u6b mới', reason: 'Đổi tên' });
  const u = M.parseHistoryUrl('?role=r-thu-u6b');
  const all = await M.collectHistory(call, u);
  assert.equal(all.truncated, false);
  assert.ok(all.items.length >= 4, `${all.items.length} dòng`);
  const cut = await M.collectHistory(call, u, 2);
  assert.deepEqual([cut.items.length, cut.truncated], [2, true]);
  assert.deepEqual(cut.items.map((x) => x.id), all.items.slice(0, 2).map((x) => x.id), 'cắt giữ dòng mới nhất');
  const csv = M.historyCsv(all.items, {}, { 'r-thu-u6b': 'Thử u6b mới' }, t);
  const lines = csv.slice(1).trimEnd().split('\r\n');
  assert.equal(lines.length, all.items.length + 1);
  assert.ok(lines.some((l) => l.includes(',Thêm luật,Thử u6b mới,') && l.includes('documents:read')), 'dòng thêm luật');
  assert.ok(lines.some((l) => l.includes(',Tạo vai,Thử u6b mới,')), 'dòng tạo vai');
  const withRc = all.items.find((x) => x.receipt);
  assert.ok(withRc && csv.includes(withRc.receipt), 'biên nhận đủ trong CSV');
});
