// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 07:04 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5b — sửa vai riêng theo R-CONFIG-MATRIX: ô khoá có lý do, bấm chỉ đánh dấu (về như cũ ⇒ bỏ dấu), đếm thay đổi,
//   trước → sau, đầu vào core.roles.update (thêm / gỡ đúng luật, phiên bản, lý do), lỗi lõi (VERSION_STALE ⇒ tải lại); vẽ nút ô / thanh / hộp lưu; và QUA HTTP thật.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const E = await import('../dist/roles-edit-model.js');
const S = await import('../dist/roles-screen.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const P = (x) => ({ risk: 'low', granted: false, from: null, deniedBy: null, module: 'cake', ...x });
const RULES = [
  { id: '11', permission: 'cake:all-inbox-xem', effect: 'allow', note: null, createdBy: 'user:1', createdAt: '2026-11-01T00:00:00Z' },
  { id: '12', permission: 'cake:contacts-*', effect: 'deny', note: null, createdBy: 'user:1', createdAt: '2026-11-01T00:00:00Z' },
  { id: '13', permission: 'reports:export', effect: 'deny', note: null, createdBy: 'user:1', createdAt: '2026-11-01T00:00:00Z' },
];
const ROLE = {
  key: 'r-ql-ch', label: 'Quản lý cửa hàng', type: 'tenant', kind: 'job', admin: false, baseRole: 'staff', isActive: true, version: 3, holders: 2, assignments: 2, rules: RULES,
  permissions: [
    P({ key: 'cake:inbox-xem', label: 'Xem hội thoại', granted: true, from: 'base' }),
    P({ key: 'cake:all-inbox-xem', label: 'Xem mọi hộp thư', risk: 'high', granted: true, from: 'allow' }),
    P({ key: 'cake:contacts-gop', label: 'Gộp khách', risk: 'high', from: 'base', deniedBy: 'cake:contacts-*' }),
    P({ key: 'reports:read', label: 'Xem báo cáo', module: 'core' }),
    P({ key: 'reports:export', label: 'Xuất báo cáo', module: 'core', risk: 'high', from: 'base', deniedBy: 'reports:export' }),
  ],
};
const row = (k) => ROLE.permissions.find((p) => p.key === k);

test('ô khoá có lý do: vai hệ thống / Chủ sở hữu / ngừng dùng; vai chỉ Cấm không Cho; đã có từ vai gốc; Cấm theo mẫu *', () => {
  assert.equal(E.roleLock(ROLE), null);
  assert.equal(E.roleLock({ ...ROLE, type: 'system', key: 'staff' }), 'roles.lock_system');
  assert.equal(E.roleLock({ ...ROLE, type: 'system', key: 'owner' }), 'roles.lock_owner');
  assert.equal(E.roleLock({ ...ROLE, isActive: false }), 'roles.lock_archived');
  assert.deepEqual(E.cellLock({ ...ROLE, isActive: false }, row('reports:read'), 'allow'), { why: 'roles.lock_archived' });
  assert.deepEqual(E.cellLock({ ...ROLE, kind: 'restriction' }, row('reports:read'), 'allow'), { why: 'roles.lock_restriction' });
  assert.equal(E.cellLock({ ...ROLE, kind: 'restriction' }, row('reports:read'), 'deny'), null, 'vai chỉ Cấm vẫn Cấm được');
  assert.deepEqual(E.cellLock(ROLE, row('cake:inbox-xem'), 'allow'), { why: 'roles.lock_from_base' });
  assert.equal(E.cellLock(ROLE, row('cake:inbox-xem'), 'deny'), null);
  assert.equal(E.cellLock(ROLE, row('cake:all-inbox-xem'), 'allow'), null, 'luật Cho đích danh ⇒ bỏ được');
  assert.deepEqual(E.cellLock(ROLE, row('cake:contacts-gop'), 'deny'), { why: 'roles.lock_pattern', rule: 'cake:contacts-*' });
  assert.equal(E.cellLock(ROLE, row('reports:export'), 'deny'), null, 'Cấm đích danh ⇒ bỏ được');
  assert.equal(E.cellLock(ROLE, row('reports:read'), 'allow'), null);
  assert.equal(E.cellLock({ ...ROLE, rules: [...RULES, { ...RULES[0], id: '14', permission: 'cake:inbox-xem' }] }, row('cake:inbox-xem'), 'allow'), null, 'có luật Cho đích danh dù đã từ gốc ⇒ bỏ được');
  assert.equal(E.cellLock({ ...ROLE, rules: [] }, row('reports:export'), 'deny'), null, 'Cấm bởi chính quyền này (không phải mẫu) ⇒ không khoá');
  assert.equal(E.cellLock({ ...ROLE, rules: [...RULES, { ...RULES[1], id: '15', permission: 'cake:contacts-gop' }] }, row('cake:contacts-gop'), 'deny'), null, 'có cả Cấm đích danh ⇒ bỏ được Cấm đích danh');
});

test('bấm ô chỉ đánh dấu; bấm lại về như cũ ⇒ bỏ dấu; đếm thay đổi (đổi tên tính một); trước → sau theo thứ tự sổ quyền', () => {
  assert.equal(E.exactRule(RULES, 'cake:all-inbox-xem', 'allow').id, '11');
  assert.equal(E.exactRule(RULES, 'cake:contacts-gop', 'deny'), undefined, 'mẫu * không phải luật đích danh');
  assert.equal(E.currentOf(RULES, 'reports:export', 'deny'), true);
  let e = E.toggleCell({}, RULES, 'reports:read', 'allow');
  assert.deepEqual(e, { 'reports:read': { allow: true } });
  e = E.toggleCell(e, RULES, 'cake:all-inbox-xem', 'allow');
  assert.deepEqual(e['cake:all-inbox-xem'], { allow: false });
  e = E.toggleCell(e, RULES, 'reports:export', 'deny');
  e = E.toggleCell(e, RULES, 'reports:read', 'deny');
  assert.equal(E.valueOf(e, RULES, 'reports:read', 'deny'), true);
  assert.equal(E.valueOf(e, RULES, 'cake:inbox-xem', 'deny'), false);
  assert.equal(E.changeCount(e), 4);
  assert.equal(E.changeCount(e, true), 5);
  assert.deepEqual(E.changeLines(ROLE, e).map((l) => `${l.key}:${l.col}:${l.to}`), ['cake:all-inbox-xem:allow:false', 'reports:read:allow:true', 'reports:read:deny:true', 'reports:export:deny:false']);
  assert.equal(E.changeLines(ROLE, e)[0].risk, 'high');
  e = E.toggleCell(e, RULES, 'reports:read', 'allow');
  assert.deepEqual(e['reports:read'], { deny: true }, 'bỏ dấu một cột, giữ cột kia');
  e = E.toggleCell(e, RULES, 'reports:read', 'deny');
  assert.equal(e['reports:read'], undefined, 'hết dấu ⇒ bỏ khỏi danh sách');
  assert.equal(E.changeCount({}), 0);
});

test('đầu vào core.roles.update: thêm luật bật, gỡ đúng ruleId luật tắt (kèm lý do), đổi tên khi khác, phiên bản đang xem; kiểm ô', () => {
  const e = { 'reports:read': { allow: true }, 'cake:all-inbox-xem': { allow: false }, 'reports:export': { deny: false }, 'cake:inbox-xem': { deny: true } };
  assert.deepEqual(E.updateInput(ROLE, e, ' Quản lý ca ', ' Đổi ca '), {
    key: 'r-ql-ch', version: 3, label: 'Quản lý ca',
    addRules: [{ permission: 'reports:read', effect: 'allow' }, { permission: 'cake:inbox-xem', effect: 'deny' }],
    removeRules: [{ ruleId: '11', reason: 'Đổi ca' }, { ruleId: '13', reason: 'Đổi ca' }], reason: 'Đổi ca',
  });
  assert.deepEqual(E.updateInput(ROLE, {}, 'Quản lý cửa hàng', 'Đổi ca'), { key: 'r-ql-ch', version: 3, reason: 'Đổi ca' }, 'không đổi gì ⇒ không gửi thừa');
  assert.deepEqual(E.updateInput({ ...ROLE, version: null }, { 'reports:read': { allow: true } }, '', 'Đổi ca'), { key: 'r-ql-ch', addRules: [{ permission: 'reports:read', effect: 'allow' }], reason: 'Đổi ca' });
  assert.deepEqual(E.updateInput(ROLE, { 'reports:read': { allow: false } }, ROLE.label, 'Đổi ca'), { key: 'r-ql-ch', version: 3, reason: 'Đổi ca' }, 'tắt cái chưa có luật ⇒ không gỡ gì');
  assert.deepEqual(E.updateInput(ROLE, { 'cake:all-inbox-xem': { allow: true } }, ROLE.label, 'Đổi ca'), { key: 'r-ql-ch', version: 3, reason: 'Đổi ca' }, 'bật cái đã có luật ⇒ không thêm trùng');
  assert.deepEqual(E.saveProblems('', 'ab'), { label: 'roles.err_label', reason: 'lock.err_reason' });
  assert.deepEqual(E.saveProblems('x'.repeat(121), 'Đổi ca'), { label: 'roles.err_label' });
  assert.deepEqual(E.saveProblems('Quản lý ca', 'Đổi ca'), {});
});

test('runSave: thành công trả vai mới; VERSION_STALE ⇒ câu riêng + nút tải lại; vượt quyền ⇒ câu riêng + cách sửa', async () => {
  const ok = await E.runSave(async (id, input) => ({ id, input, key: 'r-ql-ch', version: 4 }), { key: 'r-ql-ch' }, t);
  assert.equal(ok.ok, true);
  assert.equal(ok.role.id, 'core.roles.update');
  const st = await E.runSave(async () => { throw { code: 'CONFLICT', message: 'x', details: { reason: 'VERSION_STALE', version: 4 } }; }, {}, t);
  assert.equal(st.problem.reload, true);
  assert.equal(st.problem.message, t('roleedit.reason.version_stale'));
  assert.equal(st.problem.hint, t('roleedit.fix.version_stale'));
  const ex = await E.runSave(async () => { throw { code: 'FORBIDDEN', message: 'x', details: { reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR' } }; }, {}, t);
  assert.equal(ex.problem.reload, undefined);
  assert.equal(ex.problem.message, t('roleedit.reason.authz_role_exceeds_grantor'));
});

const view = (p = {}) => html(h(S.RolesScreen, { call: async () => ({}), search: '?role=r-ql-ch', onSearch: () => {}, initialRoles: [ROLE], initialDetail: ROLE, ...p }));

test('vẽ vai riêng sửa được: ô là nút (aria-pressed), ô khoá tắt kèm lý do, ô tên vai; không có thay đổi ⇒ không thanh', () => {
  const o = view();
  assert.match(o, /id="bz-roles-name" maxLength="120" value="Quản lý cửa hàng"|id="bz-roles-name" value="Quản lý cửa hàng"/);
  assert.match(o, /data-perm="reports:read"[\s\S]*?data-cell="allow"><button type="button" class="bz-roles-tg bz-roles-none" aria-pressed="false"/);
  assert.match(o, /data-perm="cake:inbox-xem"[\s\S]*?data-cell="allow"><button[^>]*disabled=""[^>]*title="Đã có từ vai gốc/);
  assert.match(o, /data-perm="cake:contacts-gop"[\s\S]*?data-cell="deny"><button[^>]*aria-pressed="true" disabled=""[^>]*title="Bị Cấm theo mẫu cake:contacts-\*/);
  assert.match(o, /data-perm="reports:export"[\s\S]*?data-cell="deny"><button type="button" class="bz-roles-tg bz-roles-deny" aria-pressed="true" title="Bị Cấm bởi luật reports:export"/);
  assert.doesNotMatch(o, /bz-roles-bar/);
});

test('vẽ khi đã đánh dấu: ô đánh dấu nổi bật, thanh "N thay đổi chưa lưu"; hộp xem & lưu: trước → sau, cảnh báo rủi ro cao, hậu quả, lý do; VERSION_STALE ⇒ nút tải lại', () => {
  const e = { 'reports:read': { allow: true }, 'cake:all-inbox-xem': { allow: false } };
  const o = view({ initialEdits: e });
  assert.match(o, /data-perm="reports:read" data-pending="true"/);
  assert.match(o, /data-cell="allow" data-pending="true"><button type="button" class="bz-roles-tg bz-roles-on" aria-pressed="true"/);
  assert.match(o, /2 thay đổi chưa lưu/);
  assert.match(o, /data-act="review"/);
  const s = view({ initialEdits: { 'cake:inbox-xem': { deny: true }, 'cake:all-inbox-xem': { allow: false } }, initialSaveOpen: true });
  assert.match(s, /Lưu vai · Quản lý cửa hàng/);
  assert.match(s, /data-change="allow:off"/);
  assert.match(s, /data-change="deny:on"/);
  assert.match(s, /phiên bản 4; quyền của 2 người giữ vai/);
  assert.match(s, /id="bz-roles-reason"/);
  const hi = view({ initialEdits: { 'cake:all-inbox-xem': { allow: true }, 'reports:read': { allow: true } }, initialSaveOpen: true, initialDetail: { ...ROLE, rules: [], permissions: ROLE.permissions.map((p) => (p.key === 'cake:all-inbox-xem' ? { ...p, from: null, granted: false } : p)) } });
  assert.match(hi, /Có 1 quyền rủi ro cao được Cho thêm/);
  const st = view({ initialEdits: e, initialSaveOpen: true, initialProblem: { reason: 'VERSION_STALE', message: t('roleedit.reason.version_stale'), code: 'CONFLICT', reload: true } });
  assert.match(st, /data-reason="VERSION_STALE"/);
  assert.match(st, /data-fix="reload"/);
});

test('vẽ không sửa được: vai ngừng dùng / không có quyền ghi / vai hệ thống ⇒ không nút ô, có câu lý do', () => {
  const a = view({ initialDetail: { ...ROLE, isActive: false } });
  assert.doesNotMatch(a, /bz-roles-tg/);
  assert.match(a, /Vai đã ngừng dùng — không sửa được/);
  const w = view({ canWrite: false });
  assert.doesNotMatch(w, /bz-roles-tg|id="bz-roles-name"/);
  assert.match(w, /Cần quyền quản lý người dùng/);
  const s = view({ search: '?role=staff', initialDetail: { ...ROLE, key: 'staff', type: 'system', kind: 'system', rules: [] } });
  assert.doesNotMatch(s, /bz-roles-tg/);
});

// ── qua HTTP thật ──
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const url = await csdlMoi('oc_t_sua_vai_u5b');
const built = url ? await (async () => {
  const { buildViDuApp } = await import('../../../examples/app.mjs');
  const { USER_ACTIONS } = await import('../../platform/dist/core/auth-actions.js');
  const { ROLE_ACTIONS } = await import('../../platform/dist/core/role-actions.js');
  const { registerRoles } = await import('../../platform/dist/core/roles.js');
  registerRoles('u5b', [{ key: 'u5b_nv', label: 'Nhân viên u5b', permissions: ['documents:read'] }]);
  return buildViDuApp({ extraActions: [...USER_ACTIONS, ...ROLE_ACTIONS] });
})() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP: vai riêng đọc từ lõi ⇒ ma trận sửa được; lưu thật ⇒ phiên bản + 1, luật Cấm có trong CSDL, ô hiện ✕; lưu lại bằng phiên bản cũ ⇒ VERSION_STALE (câu riêng + tải lại)', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const { toRoleDetail } = await import('../dist/roles-model.js');
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    const tenant = (await c.query('SELECT tenant_id FROM users ORDER BY created_at LIMIT 1')).rows[0].tenant_id;
    await c.query("INSERT INTO tenant_roles (tenant_id, code, label, kind, base_role, created_by) VALUES ($1, 'r-thu-u5b', 'Thử u5b', 'job', 'u5b_nv', 'user:1')", [tenant]);
    const d = toRoleDetail(await call('core.roles.get', { key: 'r-thu-u5b' }));
    assert.equal(d.type, 'tenant');
    assert.equal(d.version, 1);
    assert.equal(E.roleLock(d), null);
    assert.match(html(h(S.RolesScreen, { call, search: '?role=r-thu-u5b', onSearch: () => {}, initialRoles: [d], initialDetail: d })), /class="bz-roles-tg/);
    const perm = d.permissions.find((p) => p.key === 'documents:read');
    assert.ok(perm?.granted && perm.from === 'base', 'documents:read có từ vai gốc');
    const input = E.updateInput(d, E.toggleCell({}, d.rules, perm.key, 'deny'), 'Thử u5b đổi tên', 'Thử u5b');
    const r = await E.runSave(call, input, t);
    assert.equal(r.ok, true, JSON.stringify(r.problem ?? null));
    const d2 = toRoleDetail(r.role);
    assert.equal(d2.version, 2);
    assert.equal(d2.label, 'Thử u5b đổi tên');
    const row = (await c.query("SELECT r.permission, r.effect FROM tenant_role_rules r JOIN tenant_roles t ON t.id = r.tenant_role_id WHERE t.code = 'r-thu-u5b' AND r.removed_at IS NULL")).rows;
    assert.deepEqual(row, [{ permission: 'documents:read', effect: 'deny' }]);
    const p2 = d2.permissions.find((p) => p.key === 'documents:read');
    assert.equal(p2.granted, false, 'Cấm luôn thắng');
    assert.match(html(h(S.RolesScreen, { call, search: '?role=r-thu-u5b', onSearch: () => {}, initialRoles: [d2], initialDetail: d2 })),
      /data-perm="documents:read"[\s\S]*?data-cell="deny"><button type="button" class="bz-roles-tg bz-roles-deny" aria-pressed="true"/);
    const stale = await E.runSave(call, E.updateInput(d, { 'documents:read': { allow: true } }, d.label, 'Thử cũ'), t);
    assert.equal(stale.ok, false);
    assert.equal(stale.problem.reason, 'VERSION_STALE');
    assert.equal(stale.problem.reload, true);
    assert.equal(stale.problem.message, t('roleedit.reason.version_stale'));
    assert.equal((await c.query("SELECT version FROM tenant_roles WHERE code = 'r-thu-u5b'")).rows[0].version, 2, 'lần lưu cũ không ghi gì');
  } finally { await c.end(); }
});
