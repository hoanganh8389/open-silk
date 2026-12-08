// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 07:19 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c — tạo vai riêng / ngừng dùng vai: mã gợi ý từ tên, loại + vai gốc (Hạn chế không gốc), lỗi theo ô, đầu vào lõi,
//   lỗi lõi có câu riêng; vẽ nút "＋ Tạo vai…" / "Ngừng dùng…" đúng chỗ, khoá có lý do; và QUA HTTP thật (tạo ⇒ có trong CSDL; trùng mã ⇒ câu riêng; ngừng ⇒ is_active false).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const C = await import('../dist/roles-create-model.js');
const S = await import('../dist/roles-screen.js');
const RS = await import('../dist/roles-sheets.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const R = (x) => ({ type: 'system', kind: 'system', admin: false, baseRole: null, isActive: true, version: null, holders: 0, assignments: 0, ...x });
const ROLES = [
  R({ key: 'owner', label: 'Chủ sở hữu', admin: true }),
  R({ key: 'admin', label: 'Quản trị', admin: true }),
  R({ key: 'staff', label: 'Nhân viên' }),
  R({ key: 'cu', label: 'Vai cũ', isActive: false }),
  R({ key: 'r-ql-ch', label: 'Quản lý cửa hàng', type: 'tenant', kind: 'job', baseRole: 'staff', version: 3, holders: 2, assignments: 3 }),
];
const DETAIL = { ...ROLES[4], rules: [], permissions: [{ key: 'reports:read', label: 'Xem báo cáo', module: 'core', risk: 'low', granted: false, from: null, deniedBy: null }] };

test('mã gợi ý từ tên: bỏ dấu (cả đ), chữ thường, gạch giữa từ, cắt vừa 40 ký tự không để gạch cuối', () => {
  assert.equal(C.slugCode('Quản lý cửa hàng'), 'r-quan-ly-cua-hang');
  assert.equal(C.slugCode('  Đặc biệt — ĐỢT 2! '), 'r-dac-biet-dot-2');
  assert.equal(C.slugCode(''), '');
  assert.equal(C.slugCode('!!!'), '');
  const long = C.slugCode(`${'a'.repeat(37)} bcd`);
  assert.equal(long, `r-${'a'.repeat(37)}`, 'cắt rơi vào gạch ⇒ bỏ gạch cuối');
  assert.ok(C.ROLE_CODE_RE.test(long) && long.length <= 40);
  assert.ok(C.ROLE_CODE_RE.test(C.slugCode('x'.repeat(80))));
});

test('vai gốc chọn được: vai hệ thống còn dùng, không quản trị, không Chủ sở hữu; loại vai đủ ba', () => {
  assert.deepEqual(C.baseChoices(ROLES).map((r) => r.key), ['staff']);
  assert.deepEqual(C.baseChoices([R({ key: 'owner', label: 'Chủ sở hữu' }), ROLES[2]]).map((r) => r.key), ['staff'], 'Chủ sở hữu không làm gốc dù app không đánh dấu admin');
  assert.deepEqual(C.ROLE_KINDS, ['job', 'privilege', 'restriction']);
});

test('nhập: tên kéo mã theo cho tới khi tự sửa mã; mã chữ thường bỏ khoảng; đổi sang Hạn chế bỏ vai gốc; đã nhập ⇒ hỏi khi đóng', () => {
  let f = C.editCreate(C.EMPTY_CREATE_FORM, 'label', 'Thu ngân');
  assert.equal(f.code, 'r-thu-ngan');
  f = C.editCreate(f, 'code', ' R-TN ');
  assert.deepEqual([f.code, f.codeTouched], ['r-tn', true]);
  f = C.editCreate(f, 'label', 'Thu ngân ca tối');
  assert.equal(f.code, 'r-tn', 'đã tự sửa mã ⇒ tên không ghi đè');
  f = C.editCreate(f, 'baseRole', 'staff');
  assert.equal(C.editCreate(f, 'kind', 'privilege').baseRole, 'staff');
  assert.equal(C.editCreate(f, 'kind', 'restriction').baseRole, '');
  assert.equal(C.editCreate(f, 'reason', 'Mở ca tối').reason, 'Mở ca tối');
  assert.equal(C.isCreateDirty(C.EMPTY_CREATE_FORM), false);
  assert.equal(C.isCreateDirty({ ...C.EMPTY_CREATE_FORM, reason: '   ', label: ' ' }), false);
  for (const k of ['label', 'code', 'baseRole', 'reason']) assert.equal(C.isCreateDirty({ ...C.EMPTY_CREATE_FORM, [k]: 'x' }), true, k);
  assert.equal(C.isCreateDirty({ ...C.EMPTY_CREATE_FORM, kind: 'privilege' }), true);
});

test('lỗi theo ô; mã trùng vai đã có (kể cả vai hệ thống) báo ngay; Hạn chế không cần vai gốc; đầu vào lõi', () => {
  assert.deepEqual(C.createProblems(C.EMPTY_CREATE_FORM, ROLES), { label: 'roles.err_label', code: 'rolecreate.err_code', baseRole: 'rolecreate.err_base', reason: 'lock.err_reason' });
  const ok = { label: ' Thu ngân ', code: 'r-thu-ngan', codeTouched: false, kind: 'job', baseRole: 'staff', reason: ' Mở ca tối ' };
  assert.deepEqual(C.createProblems(ok, ROLES), {});
  assert.deepEqual(C.createProblems({ ...ok, label: 'x'.repeat(121) }, ROLES), { label: 'roles.err_label' });
  assert.deepEqual(C.createProblems({ ...ok, code: 'r-ql-ch' }, ROLES), { code: 'rolecreate.err_code_taken' });
  assert.deepEqual(C.createProblems({ ...ok, code: 'staff' }, ROLES), { code: 'rolecreate.err_code' });
  assert.deepEqual(C.createProblems({ ...ok, kind: 'restriction', baseRole: '' }, ROLES), {});
  assert.deepEqual(C.createProblems({ ...ok, reason: 'x'.repeat(201) }, ROLES), { reason: 'lock.err_reason_long' });
  assert.deepEqual(C.createInput(ok), { code: 'r-thu-ngan', label: 'Thu ngân', kind: 'job', baseRole: 'staff', reason: 'Mở ca tối' });
  assert.deepEqual(C.createInput({ ...ok, kind: 'restriction' }), { code: 'r-thu-ngan', label: 'Thu ngân', kind: 'restriction', reason: 'Mở ca tối' }, 'Hạn chế không gửi vai gốc');
  assert.deepEqual(C.createInput({ ...ok, baseRole: '' }), { code: 'r-thu-ngan', label: 'Thu ngân', kind: 'job', reason: 'Mở ca tối' });
});

test('runCreate / runArchive: thành công trả vai; lỗi lõi ⇒ câu riêng + cách sửa; ngừng dùng được chỉ vai riêng còn dùng', async () => {
  const ok = await C.runCreate(async (id, input) => ({ id, input }), { code: 'r-a' }, t);
  assert.deepEqual(ok, { ok: true, role: { id: 'core.roles.create', input: { code: 'r-a' } } });
  const dup = await C.runCreate(async () => { throw { code: 'CONFLICT', message: 'x', details: { reason: 'DB_UNIQUE_VIOLATION', field: 'code' } }; }, {}, t);
  assert.equal(dup.problem.message, t('rolecreate.reason.db_unique_violation'));
  assert.equal(dup.problem.hint, t('rolecreate.fix.db_unique_violation'));
  const sys = await C.runCreate(async () => { throw { code: 'CONFLICT', message: 'x', details: { field: 'code' } }; }, {}, t);
  assert.equal(sys.problem.message, t('rolecreate.reason.conflict'));
  const arc = await C.runArchive(async (id, input) => ({ id, input }), 'r-a', ' Hết đợt ', t);
  assert.deepEqual(arc, { ok: true, role: { id: 'core.roles.archive', input: { key: 'r-a', reason: 'Hết đợt' } } });
  const nf = await C.runArchive(async () => { throw { code: 'NOT_FOUND', message: 'x' }; }, 'r-a', 'Hết đợt', t);
  assert.equal(nf.problem.message, t('roleedit.reason.not_found'));
  assert.equal(C.archiveLock(ROLES[4]), null);
  assert.equal(C.archiveLock({ ...ROLES[4], isActive: false }), 'roles.lock_archived');
  assert.equal(C.archiveLock(ROLES[2]), 'roles.lock_system');
});

const view = (p = {}) => html(h(S.RolesScreen, { call: async () => ({}), search: '?role=r-ql-ch', onSearch: () => {}, initialRoles: ROLES, initialDetail: DETAIL, ...p }));

test('vẽ: "＋ Tạo vai…" ở danh sách và "Ngừng dùng…" ở vai riêng còn dùng; không có quyền ghi / vai đã ngừng / vai hệ thống ⇒ không nút; còn ô đánh dấu ⇒ nút khoá có lý do', () => {
  const o = view();
  assert.match(o, /<nav class="bz-roles-list"[^>]*><button[^>]*data-act="create-role"[^>]*>＋ Tạo vai…<\/button>/);
  assert.match(o, /<header class="bz-roles-head">[\s\S]*?data-act="archive"[^>]*>Ngừng dùng…<\/button>/);
  assert.doesNotMatch(o, /data-act="archive"[^>]*disabled/);
  const w = view({ canWrite: false });
  assert.doesNotMatch(w, /data-act="create-role"|data-act="archive"/);
  assert.doesNotMatch(view({ initialDetail: { ...DETAIL, isActive: false } }), /data-act="archive"/);
  assert.doesNotMatch(view({ search: '?role=staff', initialDetail: { ...DETAIL, ...ROLES[2], rules: [] } }), /data-act="archive"/);
  const p = view({ initialEdits: { 'reports:read': { allow: true } } });
  assert.match(p, /data-act="archive" title="Lưu hoặc bỏ các thay đổi đang đánh dấu trước khi ngừng dùng vai\." disabled=""/);
});

test('vẽ sheet tạo vai: tên, mã (gợi ý), loại + giải thích, vai gốc chỉ vai hợp lệ, hậu quả, lý do; Hạn chế ⇒ câu "không có vai gốc"; lỗi lõi có mã', () => {
  const o = view({ initialCreateOpen: true });
  assert.match(o, /role="dialog"[^>]*aria-label="Tạo vai riêng"/);
  for (const id of ['bz-rc-label', 'bz-rc-code', 'bz-rc-kind', 'bz-rc-base', 'bz-rc-reason']) assert.match(o, new RegExp(`id="${id}"`), id);
  assert.match(o, /Công việc: vai chính hằng ngày/);
  assert.match(o, /<option value="staff">Nhân viên<\/option>/);
  assert.doesNotMatch(o, /<option value="(owner|admin|cu|r-ql-ch)"/);
  assert.match(o, /phiên bản 1, chưa ai giữ/);
  const r = html(h(RS.CreateRoleSheet, { open: true, call: async () => ({}), roles: ROLES, onClose: () => {},
    initialForm: { label: 'Chặn xuất', code: 'r-chan-xuat', kind: 'restriction' }, initialProblem: { reason: 'DB_UNIQUE_VIOLATION', message: t('rolecreate.reason.db_unique_violation'), code: 'CONFLICT' } }));
  assert.match(r, /data-note="no-base"[^>]*>Vai Hạn chế không có vai gốc/);
  assert.doesNotMatch(r, /id="bz-rc-base"/);
  assert.match(r, /value="r-chan-xuat"/);
  assert.match(r, /data-reason="DB_UNIQUE_VIOLATION"/);
  assert.equal(html(h(RS.CreateRoleSheet, { open: false, call: async () => ({}), roles: ROLES, onClose: () => {} })), '');
});

test('vẽ sheet ngừng dùng: hậu quả có số lần gán / số người, lý do bắt buộc, nút nguy hiểm', () => {
  const o = view({ initialArchiveOpen: true });
  assert.match(o, /aria-label="Ngừng dùng vai · Quản lý cửa hàng"/);
  assert.match(o, /3 lần gán của 2 người vẫn giữ để tra cứu nhưng không cấp quyền nào/);
  assert.match(o, /id="bz-ra-reason"/);
  assert.match(o, /class="bz-btn bz-btn-danger[^"]*"[^>]*data-act="submit"|data-act="submit"[^>]*class="bz-btn bz-btn-danger/);
  assert.equal(html(h(RS.ArchiveRoleSheet, { open: false, call: async () => ({}), role: ROLES[4], onClose: () => {} })), '');
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_tao_vai_u5c');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u5c', [{ key: 'u5c_nv', label: 'Nhân viên u5c', permissions: ['documents:read'] }]);
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: vai gốc từ lõi; tạo ⇒ có trong CSDL (phiên bản 1, đúng gốc); tạo lại cùng mã ⇒ câu riêng; ngừng dùng ⇒ is_active false, vai hiện "đã ngừng", không còn nút', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const { toRoleDetail } = await import('../dist/roles-model.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const roles = (await call('core.roles.list', {})).roles;
  assert.ok(C.baseChoices(roles).some((r) => r.key === 'u5c_nv'), 'vai hệ thống của app chọn làm gốc được');
  assert.ok(!C.baseChoices(roles).some((r) => r.admin || r.key === 'owner'));
  let f = C.editCreate(C.EMPTY_CREATE_FORM, 'label', 'Thử tạo u5c');
  f = C.editCreate(C.editCreate(f, 'baseRole', 'u5c_nv'), 'reason', 'Thử u5c');
  assert.deepEqual(C.createProblems(f, roles), {});
  const r = await C.runCreate(call, C.createInput(f), t);
  assert.equal(r.ok, true, JSON.stringify(r.problem ?? null));
  const d = toRoleDetail(r.role);
  assert.deepEqual([d.key, d.type, d.kind, d.baseRole, d.version, d.isActive], ['r-thu-tao-u5c', 'tenant', 'job', 'u5c_nv', 1, true]);
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const row = (await c.query("SELECT label, kind, base_role, version, is_active FROM tenant_roles WHERE code = 'r-thu-tao-u5c'")).rows;
    assert.deepEqual(row, [{ label: 'Thử tạo u5c', kind: 'job', base_role: 'u5c_nv', version: 1, is_active: true }]);
    const dup = await C.runCreate(call, C.createInput(f), t);
    assert.equal(dup.ok, false);
    assert.equal(dup.problem.reason, 'DB_UNIQUE_VIOLATION');
    assert.equal(dup.problem.message, t('rolecreate.reason.db_unique_violation'));
    const after1 = (await call('core.roles.list', {})).roles;
    assert.deepEqual(C.createProblems(f, after1), { code: 'rolecreate.err_code_taken' }, 'danh sách mới ⇒ báo trùng ngay ở ô');
    const a = await C.runArchive(call, d.key, 'Hết thử', t);
    assert.equal(a.ok, true, JSON.stringify(a.problem ?? null));
    const d2 = toRoleDetail(a.role);
    assert.deepEqual([d2.isActive, d2.version], [false, 2]);
    assert.equal((await c.query("SELECT is_active FROM tenant_roles WHERE code = 'r-thu-tao-u5c'")).rows[0].is_active, false);
    const o = html(h(S.RolesScreen, { call, search: `?role=${d.key}`, onSearch: () => {}, initialRoles: after1.map((x) => (x.key === d.key ? { ...x, isActive: false } : x)), initialDetail: d2 }));
    assert.match(o, /Vai đã ngừng dùng — không sửa được/);
    assert.doesNotMatch(o, /data-act="archive"|bz-roles-tg/);
    const sys = await C.runArchive(call, 'u5c_nv', 'Thử', t);
    assert.equal(sys.ok, false);
    assert.equal(sys.problem.message, t('roleedit.reason.conflict'));
  } finally { await c.end(); }
});
