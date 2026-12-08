// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:53 PM Johnny Chu - Chu Hoàng Anh] S003-15a — Lưu trữ / Khôi phục trên màn thực thể: phạm vi "Đang dùng / Đã lưu trữ" trên URL (không thành chip, sheet lọc / ô lọc /
//   bộ lọc đã lưu giữ nó), nút ở đầu chi tiết theo trạng thái bản ghi (Lưu trữ… hỏi xác nhận, Khôi phục một bấm), lỗi lõi ⇒ câu riêng + cách sửa;
//   ca HTTP thật trên vidu.nhan-vien: lưu trữ ⇒ rời danh sách mặc định, hiện ở phạm vi Đã lưu trữ; khôi phục ⇒ về lại.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_luu_tru');
const A = await import('../dist/archive-model.js');
const M = await import('../dist/model.js');
const C = await import('../dist/components.js');
const V = await import('../dist/saved-views-model.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const ARCH = { verb: 'archive', id: 'x.y.archive', label: 'Lưu trữ / khôi phục mục', effect: 'write', permission: 'documents:write' };
const DUYET = { verb: 'duyet', id: 'x.y.duyet', label: 'Duyệt', effect: 'write', permission: 'documents:write' };
const META = { key: 'x.y', entity: 'x.y', class: 'record', label: 'Mục', views: ['list', 'detail'],
  list: { action: 'x.y.list', columns: [{ name: 'code', label: 'Mã', type: 'code', sort: true }], search: ['code'],
    filters: [{ name: 'loai', label: 'Loại', type: 'enum', ops: ['eq'], values: ['xe'] }], defaultSort: [], archived: true },
  form: null, detail: { action: 'x.y.get', activities: false }, actions: [ARCH, DUYET], bulk: [], import: null, export: null };
const NOARCH = { ...META, list: { ...META.list, archived: false }, actions: [DUYET] };

test('phạm vi Đã lưu trữ trên URL: đọc / ghi đúng tham số lõi, không thành chip, sheet lọc + bộ lọc đã lưu giữ nó; thực thể không lưu trữ được ⇒ bỏ', () => {
  const st = M.parseListUrl('q=a&f.archived_at.null=false&f.loai.eq=xe', META);
  assert.equal(st.archived, true);
  assert.deepEqual(st.filters, [{ field: 'loai', op: 'eq', value: 'xe' }], 'không nằm trong filters');
  assert.deepEqual(st.dropped, []);
  assert.equal(M.listUrl(st), '?q=a&f.archived_at.null=false&f.loai.eq=xe', 'cùng thứ tự cố định với bộ lọc');
  assert.deepEqual(M.listInput(st), { q: 'a', 'f.archived_at.null': 'false', 'f.loai.eq': 'xe' }, 'action list nhận đúng tham số lõi');
  assert.deepEqual(M.filterChips(META, st, t).map((c) => c.field), ['loai'], 'không có chip "Lưu trữ lúc"');
  assert.equal(M.filterChips(META, st, t)[0].without.archived, true, 'bỏ chip khác vẫn giữ phạm vi');
  assert.equal(M.applyFilterDraft(st, []).archived, true, 'sheet Tất cả bộ lọc giữ phạm vi');
  assert.equal(V.normSearch('f.archived_at.null=false&cursor=x', META), 'f.archived_at.null=false', 'bộ lọc đã lưu giữ phạm vi');
  for (const [s, meta] of [['f.archived_at.null=false', NOARCH], ['f.archived_at.null=true', META], ['f.archived_at.null=', META]]) {
    const x = M.parseListUrl(s, meta);
    assert.equal(x.archived, undefined, s);
    assert.deepEqual(x.dropped, ['f.archived_at.null'], `${s} ⇒ bỏ, báo dropped`);
  }
  assert.equal(M.listUrl(M.parseListUrl('', META)), '', 'mặc định (Đang dùng) không thêm tham số');
  const own = { ...META, list: { ...META.list, filters: [...META.list.filters, { name: 'archived_at', label: 'Lưu trữ lúc', type: 'datetime', ops: ['null'] }] } };
  const o = M.parseListUrl('f.archived_at.null=false', own);
  assert.deepEqual([o.archived, o.filters.length], [undefined, 1], 'app tự khai archived_at làm bộ lọc ⇒ đi đường bộ lọc thường (chip)');
});

test('đổi phạm vi: về trang đầu, giữ tìm / lọc / sắp; Đang dùng xoá hẳn cờ', () => {
  const st = { q: 'a', filters: [{ field: 'loai', op: 'eq', value: 'xe' }], sort: [{ field: 'code', dir: 'desc' }], cursor: 'c1' };
  const ar = A.withScope(st, 'archived');
  assert.deepEqual(ar, { ...st, cursor: '', archived: true });
  assert.equal(A.scopeOf(ar), 'archived');
  const back = A.withScope(ar, 'active');
  assert.ok(!('archived' in back), 'không còn khoá archived');
  assert.deepEqual([A.scopeOf(back), back.cursor, back.q], ['active', '', 'a']);
  assert.equal(A.hasArchiveScope(META), true);
  assert.equal(A.hasArchiveScope(NOARCH), false);
  assert.equal(A.hasArchiveScope({ ...META, list: null }), false);
});

test('nút ở đầu chi tiết theo trạng thái: đang dùng ⇒ Lưu trữ…; đã lưu trữ ⇒ Khôi phục; không action / chưa có bản ghi ⇒ không nút; đầu vào lõi + tên trong câu hỏi', () => {
  assert.equal(A.archiveVerbFor(META, { id: '1', archived: false }), 'archive');
  assert.equal(A.archiveVerbFor(META, { id: '1' }), 'archive');
  assert.equal(A.archiveVerbFor(META, { id: '1', archived: true }), 'restore');
  assert.equal(A.archiveVerbFor(NOARCH, { id: '1' }), null);
  assert.equal(A.archiveVerbFor(META, null), null);
  assert.equal(A.archiveActionOf(META).id, 'x.y.archive');
  assert.deepEqual(A.archiveInput('7', 'archive'), { id: '7', restore: false });
  assert.deepEqual(A.archiveInput('7', 'restore'), { id: '7', restore: true });
  assert.equal(A.recordName({ code: 'NV-001', name: 'Lan' }, '7'), 'NV-001');
  assert.equal(A.recordName({ name: 'Lan' }, '7'), 'Lan');
  assert.equal(A.recordName(null, '7'), '7');
});

test('runArchive: gửi đúng action + đầu vào; thành công ⇒ cờ của lõi (thiếu ⇒ theo việc vừa làm); lỗi ⇒ câu riêng + cách sửa, lý do lạ ⇒ câu của lõi', async () => {
  const seen = [];
  const ok = await A.runArchive(async (id, input) => { seen.push([id, input]); return { id: '7', archived: true }; }, 'x.y.archive', '7', 'archive', t);
  assert.deepEqual(ok, { ok: true, archived: true });
  assert.deepEqual(seen, [['x.y.archive', { id: '7', restore: false }]]);
  assert.deepEqual(await A.runArchive(async () => ({ id: '7', archived: false }), 'x.y.archive', '7', 'restore', t), { ok: true, archived: false });
  assert.deepEqual(await A.runArchive(async () => ({ archived: true }), 'x.y.archive', '7', 'restore', t), { ok: true, archived: true }, 'cờ của lõi thắng việc vừa bấm');
  assert.deepEqual(await A.runArchive(async () => ({}), 'x.y.archive', '7', 'archive', t), { ok: true, archived: true }, 'lõi không trả cờ ⇒ theo việc');
  assert.deepEqual(await A.runArchive(async () => null, 'x.y.archive', '7', 'restore', t), { ok: true, archived: false });
  const den = await A.runArchive(async () => { throw { code: 'FORBIDDEN', message: 'x', requestId: 'r1' }; }, 'x.y.archive', '7', 'archive', t);
  assert.equal(den.ok, false);
  assert.equal(den.problem.message, t('archive.reason.forbidden'));
  assert.equal(den.problem.hint, t('archive.fix.forbidden'));
  assert.equal(den.problem.requestId, 'r1');
  const lost = await A.runArchive(async () => { throw { code: 'NOT_FOUND' }; }, 'x.y.archive', '7', 'archive', t);
  assert.deepEqual([lost.problem.message, lost.problem.hint], [t('archive.reason.not_found'), t('archive.fix.not_found')]);
  const odd = await A.runArchive(async () => { throw { code: 'TEAPOT', message: 'Lõi nói thế này' }; }, 'x.y.archive', '7', 'archive', t);
  assert.equal(odd.problem.message, 'Lõi nói thế này');
  assert.equal(odd.problem.hint, undefined);
});

test('ListScreen: nhóm Đang dùng / Đã lưu trữ đúng nút đang chọn; phạm vi Đã lưu trữ rỗng ⇒ câu riêng; thực thể không lưu trữ được ⇒ không có nhóm', () => {
  const a = html(h(C.ListScreen, { meta: META, call: async () => ({}), search: '', onSearch() {}, initial: { rows: [{ id: '1', code: 'A' }] } }));
  assert.match(a, /<span class="bz-scope" role="group" aria-label="Phạm vi danh sách"><button type="button" data-scope="active" aria-pressed="true">Đang dùng<\/button><button type="button" data-scope="archived" aria-pressed="false">Đã lưu trữ<\/button><\/span>/);
  const b = html(h(C.ListScreen, { meta: META, call: async () => ({}), search: 'f.archived_at.null=false', onSearch() {}, initial: { rows: [] } }));
  assert.match(b, /data-scope="archived" aria-pressed="true"/);
  assert.match(b, /Chưa có mục nào đã lưu trữ\./);
  assert.doesNotMatch(b, /Lưu trữ lúc/, 'không có chip');
  const c = html(h(C.ListScreen, { meta: NOARCH, call: async () => ({}), search: '', onSearch() {}, initial: { rows: [] } }));
  assert.doesNotMatch(c, /bz-scope/);
  assert.doesNotMatch(c, /đã lưu trữ/);
});

test('DetailScreen: đang dùng ⇒ nút "Lưu trữ…" (không còn nút thô của action), Duyệt vẫn còn; đã lưu trữ ⇒ "Khôi phục", ẩn Sửa; hộp xác nhận nói hệ quả và là hộp giữa màn', () => {
  const on = html(h(C.DetailScreen, { meta: META, call: async () => ({}), id: '7', initial: { id: '7', code: 'NV-001', archived: false } }));
  assert.match(on, /<button type="button" data-act="archive">Lưu trữ…<\/button>/);
  assert.doesNotMatch(on, /Lưu trữ \/ khôi phục mục/, 'nút thô (gọi thẳng không hỏi) không còn');
  assert.doesNotMatch(on, /data-act="restore"/);
  assert.match(on, />Duyệt<\/button>/);
  assert.doesNotMatch(on, /role="alertdialog"/, 'chưa bấm ⇒ chưa hỏi');
  const off = html(h(C.DetailScreen, { meta: META, call: async () => ({}), id: '7', initial: { id: '7', code: 'NV-001', archived: true } }));
  assert.match(off, /<span class="bz-badge">Đã lưu trữ<\/span>/);
  assert.match(off, /<button type="button" data-act="restore" aria-busy="false">Khôi phục<\/button>/);
  assert.doesNotMatch(off, /data-act="archive"/);
  const ask = html(h(C.DetailScreen, { meta: META, call: async () => ({}), id: '7', initial: { id: '7', code: 'NV-001', archived: false }, initialArchiveConfirm: true }));
  assert.match(ask, /<div class="bz-overlay bz-overlay-center"><section class="bz-panel bz-dialog" role="alertdialog" aria-modal="true" aria-label="Lưu trữ mục · NV-001\?">/);
  assert.match(ask, /dữ liệu, chứng từ cũ và lịch sử giữ nguyên/);
  assert.match(ask, />Lưu trữ<\/button>/);
  const askOff = html(h(C.DetailScreen, { meta: META, call: async () => ({}), id: '7', initial: { id: '7', code: 'NV-001', archived: true }, initialArchiveConfirm: true }));
  assert.doesNotMatch(askOff, /alertdialog/, 'bản đã lưu trữ không hỏi lưu trữ');
  const none = html(h(C.DetailScreen, { meta: NOARCH, call: async () => ({}), id: '7', initial: { id: '7', code: 'NV-001' } }));
  assert.doesNotMatch(none, /data-act="(archive|restore)"/);
});

test('chữ archive.* đủ cả tiếng Việt và tiếng Anh', async () => {
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  const vi = Object.keys(SHELL_MESSAGES.vi ?? SHELL_MESSAGES['vi-VN'] ?? {}).filter((k) => k.startsWith('archive.'));
  const en = Object.keys(SHELL_MESSAGES.en ?? SHELL_MESSAGES['en-US'] ?? {}).filter((k) => k.startsWith('archive.'));
  assert.ok(vi.length >= 18, `vi có ${vi.length}`);
  assert.deepEqual([...en].sort(), [...vi].sort());
});

const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP (vidu.nhan-vien): lưu trữ ⇒ rời danh sách mặc định, hiện ở phạm vi Đã lưu trữ; khôi phục ⇒ về lại; Hoạt động ghi archive / restore', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.nhan-vien' })).screens[0];
  assert.equal(A.hasArchiveScope(man), true, 'lõi gửi list.archived');
  assert.equal(A.archiveActionOf(man).id, 'vidu.nhan-vien.archive');
  const nv = await call('vidu.nhan-vien.create', { code: 'NV-901', name: 'Lan' });
  const codes = async (search) => (await call(man.list.action, M.listInput(M.parseListUrl(search, man)))).data.map((r) => r.code);
  const active = M.listUrl(A.withScope(M.parseListUrl('', man), 'active'));
  const archived = M.listUrl(A.withScope(M.parseListUrl('', man), 'archived'));
  assert.ok((await codes(active)).includes('NV-901'));
  assert.ok(!(await codes(archived)).includes('NV-901'));
  assert.equal(A.archiveVerbFor(man, await call(man.detail.action, { id: nv.id })), 'archive');
  assert.deepEqual(await A.runArchive(call, A.archiveActionOf(man).id, nv.id, 'archive', t), { ok: true, archived: true });
  assert.ok(!(await codes(active)).includes('NV-901'), 'rời danh sách Đang dùng');
  assert.deepEqual(await codes(archived), ['NV-901'], 'chỉ bản đã lưu trữ');
  assert.equal(A.archiveVerbFor(man, await call(man.detail.action, { id: nv.id })), 'restore');
  assert.deepEqual(await A.runArchive(call, A.archiveActionOf(man).id, nv.id, 'restore', t), { ok: true, archived: false });
  assert.ok((await codes(active)).includes('NV-901'), 'về lại Đang dùng');
  assert.ok(!(await codes(archived)).includes('NV-901'));
  const lost = await A.runArchive(call, A.archiveActionOf(man).id, '999999999', 'archive', t);
  assert.equal(lost.ok, false);
  assert.equal(lost.problem.message, t('archive.reason.not_found'));
  const act = await call(`${man.entity}.activities`, { id: nv.id });
  const kinds = act.activities.map((x) => x.kind);
  assert.ok(kinds.includes('archive') && kinds.includes('restore'), `Hoạt động: ${kinds.join(',')}`);
});
