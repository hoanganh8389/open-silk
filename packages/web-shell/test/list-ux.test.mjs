// [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — what the owner reported on the real screen: the primary button went pale on hover, export did nothing,
//   the empty-labelled "null" filter option looked broken. Browser proof: examples/personal-assets/test/browser-check.mjs (hover-visible, export-downloads).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { SCREEN_CSS } = await import('../dist/screen-css.js');
const { downloadExport } = await import('../dist/components.js');
const { shellT } = await import('../dist/i18n-core.js');

test('primary button keeps its colour on hover (generic hover excludes .bz-primary; primary hover = --primary-hover)', () => {
  assert.match(SCREEN_CSS, /\.bz-list button:not\(\.bz-primary\):hover/);
  assert.doesNotMatch(SCREEN_CSS, /\.bz-list button:hover/, 'a bare button:hover would out-rank .bz-primary again');
  assert.match(SCREEN_CSS, /\.bz-list \.bz-primary:hover:not\(:disabled\)[^{]*\{background:var\(--primary-hover/);
});

test('downloadExport: text formats as text, xlsx decoded from base64, file name from the core', () => {
  const made = []; const clicked = [];
  globalThis.document = { body: { appendChild() {} }, createElement: () => ({ click() { clicked.push(this.download); }, remove() {} }) };
  const realURL = globalThis.URL;
  globalThis.URL = Object.assign(function U() {}, { createObjectURL: (b) => { made.push(b); return 'blob:x'; }, revokeObjectURL() {} });
  try {
    downloadExport({ format: 'csv', filename: 'a.csv', contentType: 'text/csv', content: '﻿Tên\nMáy' });
    downloadExport({ format: 'xlsx', filename: 'a.xlsx', contentType: 'application/x', encoding: 'base64', content: Buffer.from('PK\u0003\u0004xyz', 'latin1').toString('base64') });
    downloadExport({ format: 'json', content: '' }); // nothing to save ⇒ no download
  } finally { delete globalThis.document; globalThis.URL = realURL; }
  assert.deepEqual(clicked, ['a.csv', 'a.xlsx']);
  assert.equal(made[0].type, 'text/csv');
  return made[1].arrayBuffer().then((buf) => assert.equal(Buffer.from(buf).subarray(0, 2).toString('latin1'), 'PK', 'xlsx bytes, not base64 text'));
});

test('the "empty / has a value" filter has a labelled first option', () => {
  assert.equal(shellT('filter.null_any'), 'tất cả');
});

// [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-4 — dòng tổng theo bộ lọc: lấy meta.sums của lõi, không cộng ở trình duyệt; lõi không cộng (sumOnlyWith) ⇒ "—" kèm lời nhắc
test('totals row: shows the core total for sum columns, "—" with a hint when the core did not add them', async () => {
  const { createElement: h } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { ListScreen } = await import('../dist/components.js');
  const meta = { key: 'x.y', entity: 'x.y', class: 'record', label: 'Mục', views: ['list'],
    list: { action: 'x.y.list', columns: [{ name: 'name', label: 'Tên', type: 'text' }, { name: 'amount', label: 'Tiền', type: 'money', sum: true }], search: [], filters: [], defaultSort: [], archived: false },
    form: { fields: [{ name: 'amount', kind: 'money', label: 'Tiền', scale: 0 }] }, detail: null, actions: [], bulk: [], import: null, export: null };
  const rows = [{ id: '1', name: 'a', amount: 1000 }, { id: '2', name: 'b', amount: 2500 }];
  const html = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch() {}, initial: { rows, sums: { amount: 123456789 } } }));
  assert.match(html, /<tfoot><tr class="bz-sum-row"><td[^>]*>Tổng theo bộ lọc<\/td><td[^>]*>123\.456\.789<\/td>/, 'the total of the whole filter, not of the visible rows (3 500)');
  const none = renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch() {}, initial: { rows } }));
  assert.match(none, /<tfoot>.*title="Lọc theo một giá trị để xem tổng[^"]*">—<\/span>/);
  const noSum = renderToStaticMarkup(h(ListScreen, { meta: { ...meta, list: { ...meta.list, columns: [meta.list.columns[0]] } }, call: async () => ({}), search: '', onSearch() {}, initial: { rows } }));
  assert.doesNotMatch(noSum, /<tfoot>/, 'no sum column ⇒ no totals row');
});
