// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-09 07:52 PM Johnny Chu - Chu Hoàng Anh] S003-15b — thanh công cụ chuẩn theo mockup f15 (chủ duyệt 2026-11-28): thứ tự Thêm | Nạp · Xuất · Nhập | khe app,
//   Xuất nhiều định dạng ⇒ "Xuất ▾" (details), một định dạng ⇒ một nút; nút lưu trữ hàng loạt theo phạm vi (Lưu trữ… hỏi xác nhận / Khôi phục gửi restore:true);
//   runBulk gộp phần input chung. Ca HTTP thật: lưu trữ rồi khôi phục hai nhân viên bằng runBulk trên app mẫu.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_thanh_cong_cu');
const A = await import('../dist/archive-model.js');
const M = await import('../dist/model.js');
const C = await import('../dist/components.js');
const { shellT: t } = await import('../dist/i18n-core.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');

const act = (verb, label) => ({ verb, id: `x.y.${verb}`, label, effect: 'write', permission: 'documents:write' });
const META = { key: 'x.y', entity: 'x.y', class: 'record', label: 'Mục', views: ['list', 'form'],
  list: { action: 'x.y.list', columns: [{ name: 'code', label: 'Mã', type: 'code' }], search: ['code'], filters: [], defaultSort: [], archived: true },
  form: null, detail: null, actions: [act('create', 'Thêm mục'), act('archive', 'Lưu trữ / khôi phục mục')],
  bulk: [act('archive', 'Lưu trữ / khôi phục mục'), act('duyet', 'Duyệt')], import: { verb: 'import', id: 'x.y.import', label: 'Nhập', effect: 'write', permission: 'x' },
  export: { action: 'x.y.export', formats: ['csv', 'json'] } };
const list = (meta, extra = {}) => html(h(C.ListScreen, { meta, call: async () => ({}), search: '', onSearch() {}, initial: { rows: [{ id: '1', code: 'A' }, { id: '2', code: 'B' }] }, ...extra }));

test('thứ tự nút theo f15: Thêm | Nạp lại · Xuất ▾ · Nhập; không có quyền thêm ⇒ không nút Thêm, không vạch ngăn', () => {
  const out = list(META);
  const tb = out.slice(out.indexOf('<div class="bz-tb-actions">'), out.indexOf('</header>'));
  const pos = ['>+ Thêm mục<', 'class="bz-tb-sep"', 'data-act="reload"', '<details class="bz-tb-menu">', 'class="bz-import"'].map((s) => tb.indexOf(s));
  assert.ok(pos.every((p) => p >= 0), `thiếu: ${pos}`);
  assert.deepEqual([...pos].sort((a, b) => a - b), pos, 'đúng thứ tự f15');
  assert.match(tb, /<button type="button" class="bz-reload" data-act="reload">⟳ Nạp lại<\/button>/);
  const ro = list({ ...META, actions: [] });
  assert.doesNotMatch(ro, /\+ Thêm mục|bz-tb-sep/);
  assert.match(ro, /data-act="reload"/, 'Nạp lại luôn có');
});

test('Xuất: nhiều định dạng ⇒ một menu "Xuất ▾" chứa từng định dạng; một định dạng ⇒ một nút; không xuất ⇒ không có', () => {
  const many = list(META);
  assert.match(many, /<details class="bz-tb-menu"><summary>⬇ Xuất ▾<\/summary><div class="bz-tb-pop" role="menu"><button type="button" class="bz-export">Xuất CSV<\/button><button type="button" class="bz-export">Xuất JSON<\/button><\/div><\/details>/);
  const one = list({ ...META, export: { action: 'x.y.export', formats: ['csv'] } });
  assert.match(one, /<button type="button" class="bz-export">Xuất CSV<\/button>/);
  assert.doesNotMatch(one, /bz-tb-menu/);
  assert.doesNotMatch(list({ ...META, export: null }), /bz-export|bz-tb-menu/);
});

test('bulkArchiveVerb + runBulk: verb archive ⇒ theo phạm vi; action khác ⇒ null; phần chung gộp vào từng dòng, id của dòng thắng', async () => {
  const st = { q: '', filters: [], sort: [], cursor: '' };
  assert.equal(A.bulkArchiveVerb({ verb: 'archive' }, st), 'archive');
  assert.equal(A.bulkArchiveVerb({ verb: 'archive' }, { ...st, archived: true }), 'restore');
  assert.equal(A.bulkArchiveVerb({ verb: 'duyet' }, { ...st, archived: true }), null);
  const seen = [];
  const call = async (id, input) => { seen.push([id, input]); if (input.id === 'b') throw { code: 'NOT_FOUND', message: 'x' }; };
  const res = await M.runBulk(call, 'x.y.archive', ['a', 'b'], { restore: true, id: 'khong-duoc' });
  assert.deepEqual(seen, [['x.y.archive', { restore: true, id: 'a' }], ['x.y.archive', { restore: true, id: 'b' }]]);
  assert.deepEqual(res, [{ id: 'a', ok: true }, { id: 'b', ok: false, code: 'NOT_FOUND', message: 'x' }]);
  seen.length = 0;
  await M.runBulk(call, 'x.y.duyet', ['a']);
  assert.deepEqual(seen, [['x.y.duyet', { id: 'a' }]], 'không phần chung ⇒ như cũ');
});

test('thanh thao tác hàng loạt: Đang dùng ⇒ "Lưu trữ…" (không còn nhãn thô), Đã lưu trữ ⇒ "Khôi phục"; action khác giữ nhãn; chưa bấm ⇒ chưa hỏi', () => {
  const on = list(META, { initialPicked: ['1', '2'] });
  assert.ok(on.includes(`<div class="bz-bulk">${t("list.selected", { count: 2 })}`), "thanh hàng loạt hiện với 2 dòng");
  assert.match(on, /<button type="button" aria-busy="false" data-act="archive">Lưu trữ…<\/button>/);
  assert.match(on, /<button type="button" aria-busy="false">Duyệt<\/button>/);
  assert.doesNotMatch(on, /Lưu trữ \/ khôi phục mục/, 'nhãn thô không còn ở đâu');
  assert.doesNotMatch(on, /alertdialog/);
  const off = list(META, { initialPicked: ['1'], search: 'f.archived_at.null=false' });
  assert.match(off, /data-act="restore">Khôi phục<\/button>/);
  assert.doesNotMatch(off, /data-act="archive"/);
  assert.equal(t('archive.bulk_title', { count: 2, label: 'mục' }), 'Lưu trữ 2 mục đã chọn?');
});

test('chữ mới đủ vi + en', async () => {
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  for (const k of ['list.reload', 'list.export_menu', 'archive.bulk_title']) { assert.ok(SHELL_MESSAGES.vi[k], `vi ${k}`); assert.ok(SHELL_MESSAGES.en[k], `en ${k}`); }
  assert.match(SHELL_MESSAGES.en['archive.bulk_title'], /\{count\}.*\{label\}/);
});

const { buildViDuApp } = url ? await import('../../../examples/app.mjs') : {};
const { createHttpCall } = await import('../dist/action-client.js');
const built = url ? await buildViDuApp() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });
const fetchVia = (app) => async (u, init = {}) => {
  const r = await app.inject({ method: init.method ?? 'GET', url: u, headers: init.headers, payload: init.body });
  return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() };
};

test('qua HTTP (vidu.nhan-vien): runBulk lưu trữ hai dòng ⇒ rời Đang dùng; runBulk { restore: true } ⇒ về lại; dòng không có ⇒ lỗi theo dòng, dòng khác vẫn chạy', { skip }, async () => {
  const call = createHttpCall(built.routes, { fetch: fetchVia(built.app), headers: () => ({ 'x-api-key': built.key }) });
  const a = await call('vidu.nhan-vien.create', { code: 'NV-931', name: 'Một' });
  const b = await call('vidu.nhan-vien.create', { code: 'NV-932', name: 'Hai' });
  const codes = async (archived) => (await call('vidu.nhan-vien.list', archived ? { 'f.archived_at.null': 'false' } : {})).data.map((r) => r.code).filter((c) => c.startsWith('NV-93'));
  const st = { q: '', filters: [], sort: [], cursor: '' };
  const v1 = A.bulkArchiveVerb({ verb: 'archive' }, st);
  const r1 = await M.runBulk(call, 'vidu.nhan-vien.archive', [String(a.id), String(b.id), '999999999'], { restore: v1 === 'restore' });
  assert.deepEqual(r1.map((x) => [x.ok, x.code ?? null]), [[true, null], [true, null], [false, 'NOT_FOUND']]);
  assert.deepEqual(await codes(false), []);
  assert.deepEqual((await codes(true)).sort(), ['NV-931', 'NV-932']);
  const v2 = A.bulkArchiveVerb({ verb: 'archive' }, { ...st, archived: true });
  const r2 = await M.runBulk(call, 'vidu.nhan-vien.archive', [String(a.id), String(b.id)], { restore: v2 === 'restore' });
  assert.ok(r2.every((x) => x.ok));
  assert.deepEqual((await codes(false)).sort(), ['NV-931', 'NV-932']);
  assert.deepEqual(await codes(true), []);
});
