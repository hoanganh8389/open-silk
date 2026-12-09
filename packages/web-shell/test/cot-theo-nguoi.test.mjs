// [2026-12-09 10:33 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn của danh sách lưu theo NGƯỜI (PHASE-005 · 42, chủ chốt 2026-12-04: user_meta, như bộ lọc đã lưu):
//   giá trị theo mã màn, đọc / ghi / đặt lại; bảng ẩn đúng cột đã lưu; không có khoá ⇒ như cũ (nhớ theo máy); chạy thật qua HTTP (core.me.meta).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_cot_theo_nguoi');
const C = await import('../dist/column-prefs-model.js');
const W = await import('../dist/index.js');
const { ListScreen } = await import('../dist/components.js');
const { DataGrid } = await import('../dist/data-grid.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const strip = (s) => s.replace(/<!-- -->/g, '');

test('giá trị theo mã màn: đọc (thiếu / hỏng ⇒ chưa lưu), ghi giữ màn khác, [] là "hiện hết", Đặt lại bỏ mục; lọc mục rác, bỏ trùng, chặn số mục', () => {
  assert.equal(C.hiddenColumnsOf(undefined, 'm'), undefined);
  assert.equal(C.hiddenColumnsOf({ x: ['a'] }, 'm'), undefined, 'màn khác');
  assert.equal(C.hiddenColumnsOf({ m: 'gia' }, 'm'), undefined, 'không phải mảng');
  assert.equal(C.hiddenColumnsOf(['m'], 'm'), undefined);
  assert.equal(C.hiddenColumnsOf({}, 'toString'), undefined, 'không đọc thuộc tính của Object');
  assert.deepEqual(C.hiddenColumnsOf({ m: ['gia', 'gia', 3, '', '!ghi'] }, 'm'), ['gia', '!ghi']);
  assert.deepEqual(C.hiddenColumnsOf({ m: [] }, 'm'), [], '[] = đã chọn hiện hết (khác chưa lưu)');
  assert.equal(C.hiddenColumnsOf({ m: Array.from({ length: 300 }, (_, i) => `c${i}`) }, 'm').length, C.COLUMN_PREFS_MAX);
  const v = { a: ['x'], bad: 'y', m: ['old'] };
  assert.deepEqual(C.withHiddenColumns(v, 'm', ['gia']), { a: ['x'], m: ['gia'] });
  assert.deepEqual(C.withHiddenColumns(undefined, 'm', []), { m: [] });
  assert.deepEqual(C.withoutHiddenColumns(v, 'm'), { a: ['x'] });
  assert.deepEqual(C.nextColumnsValue(v, 'm', null), { a: ['x'] }, 'null = Đặt lại');
  assert.deepEqual(C.nextColumnsValue(v, 'm', ['ghi']), { a: ['x'], m: ['ghi'] });
  assert.ok('hiddenColumnsOf' in W && 'nextColumnsValue' in W, 'xuất ở gói');
  for (const lang of ['vi', 'en']) assert.match(SHELL_MESSAGES[lang]['list.columns_save_failed'], /\{message\}/);
});

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'ten', label: 'Tên', type: 'text' }, { name: 'gia', label: 'Giá', type: 'money' }, { name: 'ghi', label: 'Ghi chú', type: 'text' }],
    search: [], defaultSort: [], archived: false, filters: [] }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const rows = [{ id: '1', ten: 'Bàn', gia: 10, ghi: 'x' }];
const heads = (p) => [...strip(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows, next: null }, ...p })))
  .matchAll(/<th scope="col"[^>]*>([^<]+)</g)].map((m) => m[1]);

test('danh sách: có khoá + giá trị đã đọc ⇒ ẩn đúng cột của màn này; chưa lưu / màn khác / không khoá ⇒ hiện hết như cũ', () => {
  assert.deepEqual(heads({}), ['Tên', 'Giá', 'Ghi chú']);
  assert.deepEqual(heads({ columnsKey: 'vidu.cot_an', initialColumns: { m: ['gia'] } }), ['Tên', 'Ghi chú']);
  assert.deepEqual(heads({ columnsKey: 'vidu.cot_an', initialColumns: { khac: ['gia'] } }), ['Tên', 'Giá', 'Ghi chú']);
  assert.deepEqual(heads({ initialColumns: { m: ['gia'] } }), ['Tên', 'Giá', 'Ghi chú'], 'không có khoá ⇒ bỏ qua giá trị');
});

test('DataGrid: hiddenColumns.value đè lựa chọn của máy; value undefined ⇒ như không truyền', () => {
  const g = (hc) => [...renderToStaticMarkup(h(DataGrid, { rows, rowKey: (r) => r.id, columns: [{ key: 'ten', header: 'Tên' }, { key: 'gia', header: 'Giá' }], ...(hc ? { hiddenColumns: hc } : {}) }))
    .matchAll(/<th scope="col"[^>]*>(?:<button[^>]*>)?([^<]+)</g)].map((m) => m[1]);
  assert.deepEqual(g(), ['Tên', 'Giá']);
  assert.deepEqual(g({ value: ['ten'], onChange: () => {} }), ['Giá']);
  assert.deepEqual(g({ value: undefined, onChange: () => {} }), ['Tên', 'Giá']);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('qua HTTP (core.me.meta): app mẫu khai khoá cột; ghi ⇒ đọc lại đúng cột ẩn; Đặt lại ⇒ chưa lưu; giữ màn khác', { skip }, async () => {
  const { COLUMNS_KEY } = await import('../../../examples/app.mjs');
  const { createHttpCall } = await import('../dist/action-client.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  const col = man.list.columns.at(-1).name;
  const read = async () => (await call('core.me.meta.list', { prefix: COLUMNS_KEY })).values[COLUMNS_KEY];
  let v = C.nextColumnsValue(await read(), 'vidu.khac', ['a']);
  await call('core.me.meta.set', { key: COLUMNS_KEY, value: v });
  v = C.nextColumnsValue(await read(), man.key, [col]);
  await call('core.me.meta.set', { key: COLUMNS_KEY, value: v });
  assert.deepEqual(C.hiddenColumnsOf(await read(), man.key), [col]);
  const head = (val) => [...strip(renderToStaticMarkup(h(ListScreen, { meta: man, call, search: '', onSearch: () => {}, initial: { rows: [], next: null }, columnsKey: COLUMNS_KEY, initialColumns: val })))
    .matchAll(/<th scope="col"[^>]*>(?:<button[^>]*>)?([^<]+)</g)].map((m) => m[1]);
  assert.ok(!head(await read()).includes(man.list.columns.at(-1).label), 'cột đã lưu ẩn trên màn');
  await call('core.me.meta.set', { key: COLUMNS_KEY, value: C.nextColumnsValue(await read(), man.key, null) });
  assert.equal(C.hiddenColumnsOf(await read(), man.key), undefined, 'Đặt lại');
  assert.deepEqual(C.hiddenColumnsOf(await read(), 'vidu.khac'), ['a'], 'màn khác giữ');
});
