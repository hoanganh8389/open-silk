// [2026-12-09 10:55 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4, chủ duyệt Q-XC-1…3 ngày 2026-12-09): nút Xuất gửi `columns` = cột đang hiện khi có cột ẩn;
//   không ẩn ⇒ không gửi (tệp như cũ); lõi chưa có A1 TỪ CHỐI khoá columns ⇒ thử lại không columns, giao tệp đủ cột + câu báo (đo qua HTTP).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_xuat_theo_cot');
const C = await import('../dist/column-prefs-model.js');
const { ListScreen } = await import('../dist/components.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const strip = (s) => s.replace(/<!-- -->/g, '');

test('cột gửi khi xuất: cột đã khai trừ cột ẩn, đúng thứ tự khai; không ẩn / ẩn hết ⇒ không gửi; "!cột" (cột ẩn sẵn đã bật) là cột hiện', () => {
  const d = ['ten', 'gia', 'ghi', 'ngay'];
  assert.deepEqual(C.exportColumns(d, ['ghi', 'ten']), ['gia', 'ngay']);
  assert.equal(C.exportColumns(d, []), undefined, 'A2');
  assert.equal(C.exportColumns(d, ['la']), undefined, 'cột lạ không tính');
  assert.equal(C.exportColumns(d, d), undefined, 'ẩn hết ⇒ không gửi danh sách rỗng (A3)');
  assert.deepEqual(C.exportColumns(d, ['!gia', 'ngay']), ['ten', 'gia', 'ghi']);
  assert.deepEqual(C.withExportColumns({ format: 'csv', q: 'a' }, ['gia', 'ngay']), { format: 'csv', q: 'a', columns: 'gia,ngay' });
  const same = { format: 'csv' };
  assert.equal(C.withExportColumns(same, undefined), same, 'không cột ⇒ giữ nguyên input, không khoá columns');
});

test('lõi đã làm theo chưa (A9): kết quả phải có columns trùng từng cột, đúng thứ tự; không gửi ⇒ luôn đúng', () => {
  assert.equal(C.exportColumnsHonored(undefined, {}), true);
  assert.equal(C.exportColumnsHonored(['a', 'b'], { columns: ['a', 'b'] }), true);
  for (const r of [{}, null, { columns: 'a,b' }, { columns: ['b', 'a'] }, { columns: ['a'] }, { columns: ['a', 'b', 'c'] }]) assert.equal(C.exportColumnsHonored(['a', 'b'], r), false, JSON.stringify(r));
  for (const lang of ['vi', 'en']) { assert.match(SHELL_MESSAGES[lang]['list.export_cols'], /\{shown\}.*\{total\}/); assert.match(SHELL_MESSAGES[lang]['list.export_cols_unsupported'], /\{total\}/); }
});

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'ten', label: 'Tên', type: 'text' }, { name: 'gia', label: 'Giá', type: 'money' }, { name: 'ghi', label: 'Ghi chú', type: 'text' }],
    search: [], defaultSort: [], archived: false, filters: [] }, form: null, detail: null, actions: [], bulk: [], import: null, export: { action: 'e.export', formats: ['csv', 'json'] } };
const list = (p) => strip(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [{ id: '1' }], next: null }, ...p })));

test('menu Xuất: đang ẩn cột ⇒ câu "Xuất N / M cột đang hiện" đầu menu; không ẩn ⇒ không có câu', () => {
  assert.match(list({ columnsKey: 'vidu.cot_an', initialColumns: { m: ['ghi'] } }),
    /<div class="bz-tb-pop" role="menu"><small class="bz-export-cols" data-cols="2">Xuất 2 \/ 3 cột đang hiện<\/small><button type="button" class="bz-export">Xuất CSV/);
  assert.doesNotMatch(list({}), /bz-export-cols/);
  assert.doesNotMatch(list({ columnsKey: 'vidu.cot_an', initialColumns: { m: [] } }), /bz-export-cols/);
  assert.match(strip(renderToStaticMarkup(h(ListScreen, { meta: { ...meta, export: { action: 'e.export', formats: ['csv'] } }, call: async () => ({}), search: '', onSearch: () => {},
    initial: { rows: [], next: null }, columnsKey: 'k.k', initialColumns: { m: ['ten', 'gia'] } }))), /class="bz-export">Xuất CSV<\/button><small class="bz-export-cols" data-cols="1">Xuất 1 \/ 3 cột đang hiện/);
});

const built = url ? await (async () => { const { buildViDuApp } = await import('../../../examples/app.mjs'); return buildViDuApp(); })() : null;
after(async () => { await built?.app.close(); await built?.db.destroy(); });

test('runExport: lõi làm theo ⇒ một lần gọi; lõi từ chối columns ⇒ thử lại một lần KHÔNG columns, báo đủ cột; lỗi khác / không có cột ⇒ ném nguyên', async () => {
  const calls = [];
  const mk = (fn) => async (a, i) => { calls.push(i); return fn(i, calls.length); };
  const rej = Object.assign(new Error('tham số lạ: columns'), { code: 'VALIDATION_ERROR', details: { field: 'columns' } });
  let r = await C.runExport(mk((i) => ({ columns: i.columns.split(',') })), 'e.export', { format: 'csv' }, ['a', 'b']);
  assert.deepEqual([r.allColumns, calls.length, calls[0]], [false, 1, { format: 'csv', columns: 'a,b' }]);
  calls.length = 0;
  r = await C.runExport(mk((i, n) => { if (n === 1) throw rej; return { ok: n }; }), 'e.export', { format: 'csv' }, ['a']);
  assert.deepEqual([r.allColumns, r.result, calls], [true, { ok: 2 }, [{ format: 'csv', columns: 'a' }, { format: 'csv' }]]);
  calls.length = 0;
  r = await C.runExport(mk(() => ({})), 'e.export', { format: 'csv' }, ['a']);
  assert.deepEqual([r.allColumns, calls.length], [true, 1], 'thành công nhưng không xác nhận cột (A9) ⇒ báo đủ cột');
  calls.length = 0;
  await assert.rejects(C.runExport(mk(() => { throw rej; }), 'e.export', { format: 'csv' }, undefined), /tham số lạ/);
  assert.equal(calls.length, 1, 'không gửi cột ⇒ không thử lại');
  const other = Object.assign(new Error('Không có quyền'), { code: 'FORBIDDEN' });
  calls.length = 0;
  await assert.rejects(C.runExport(mk(() => { throw other; }), 'e.export', { format: 'csv' }, ['a']), /Không có quyền/);
  assert.equal(calls.length, 1, 'lỗi khác ⇒ không thử lại');
  assert.equal(C.isColumnsRejected({ code: 'VALIDATION_ERROR', details: { field: 'q' } }), false);
  assert.equal(C.isColumnsRejected(null), false);
});

test('qua HTTP (lõi hôm nay, chưa có A1): lõi từ chối columns (VALIDATION_ERROR field columns) ⇒ thử lại, tệp đủ cột, màn báo', { skip }, async () => {
  const { createHttpCall } = await import('../dist/action-client.js');
  const M = await import('../dist/model.js');
  const fv = async (u, i = {}) => { const r = await built.app.inject({ method: i.method ?? 'GET', url: u, headers: i.headers, payload: i.body }); return { status: r.statusCode, ok: r.statusCode < 400, json: async () => r.json() }; };
  const call = createHttpCall(built.routes, { fetch: fv, headers: () => ({ 'x-api-key': built.key }) });
  const man = (await call('core.meta.screens', { key: 'vidu.tai-san' })).screens[0];
  assert.ok(man.export?.action, 'app mẫu: Tài sản xuất được');
  const declared = man.list.columns.map((c) => c.name);
  const cols = C.exportColumns(declared, [declared.at(-1)]);
  const input = { ...man.list.fixed, ...M.listInput(M.parseListUrl('', man)), format: 'csv' };
  await assert.rejects(call(man.export.action, C.withExportColumns(input, cols)), (e) => C.isColumnsRejected(e), 'đo thật: lõi hôm nay từ chối khoá columns');
  const { result: r, allColumns } = await C.runExport(call, man.export.action, input, cols);
  assert.equal(allColumns, true);
  const head = r.content.replace(/^\uFEFF/, '').split(/\r?\n/)[0];
  const labels = head.split(',');
  for (const c of man.list.columns) assert.ok(labels.includes(c.label), `tệp vẫn có cột ${c.label}`);
  assert.ok(labels.includes(man.list.columns.at(-1).label), 'cột đang ẩn vẫn có trong tệp ⇒ đúng là "đủ cột"');
});
