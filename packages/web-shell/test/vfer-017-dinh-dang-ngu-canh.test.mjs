// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — định dạng lấy ngôn ngữ / múi giờ từ ngữ cảnh: vi không đổi, en đổi số, ngày luôn dd/MM/yyyy (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const I = await import('../dist/i18n.js');
const F = await import('../dist/format.js');
const G = await import('../dist/data-grid.js');
const FT = await import('../dist/grid-footer.js');
const DK = await import('../dist/document-kit.js');
const FK = await import('../dist/form-kit.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const trong = (props, el) => html(h(I.I18nProvider, props, el));

test('intlLocale: vi ⇒ vi-VN, en ⇒ en-US, thẻ đủ giữ nguyên, lạ ⇒ vi-VN', () => {
  assert.equal(F.intlLocale('vi'), 'vi-VN');
  assert.equal(F.intlLocale('en'), 'en-US');
  assert.equal(F.intlLocale('en-GB'), 'en-GB');
  assert.equal(F.intlLocale(undefined), 'vi-VN');
  assert.equal(F.intlLocale('xx yy'), 'vi-VN');
});

test('useFormat: không provider ⇒ {} (màn cũ giữ vi-VN); provider en ⇒ en-US; FormatProvider cho múi giờ; prop riêng đè ngữ cảnh', () => {
  let got;
  const Xem = ({ own }) => { got = I.useFormat(own); return null; };
  html(h(Xem));
  assert.deepEqual(got, {});
  trong({ locale: 'en' }, h(I.FormatProvider, { timeZone: 'UTC' }, h(Xem)));
  assert.deepEqual(got, { locale: 'en-US', timeZone: 'UTC' });
  trong({ locale: 'en' }, h(Xem, { own: { locale: 'vi-VN' } }));
  assert.deepEqual(got, { locale: 'vi-VN' });
  trong({ locale: 'vi' }, h(Xem));
  assert.deepEqual(got, { locale: 'vi-VN' });
  html(h(I.FormatProvider, { timeZone: 'UTC' }, h(Xem)));
  assert.deepEqual(got, { timeZone: 'UTC' });
});

test('Money: vi như cũ, en theo kiểu Anh', () => {
  const m = h(FT.Money, { value: 1234567 });
  assert.match(html(m), />1\.234\.567</);
  assert.match(trong({ locale: 'vi' }, m), />1\.234\.567</);
  assert.match(trong({ locale: 'en' }, m), />1,234,567</);
});

test('DocumentSummary và NumInput theo ngôn ngữ ngữ cảnh', () => {
  const sum = h(DK.DocumentSummary, { lines: [{ key: 'tong', label: 'Tổng', value: 1234567 }] });
  assert.match(trong({ locale: 'en' }, sum), /1,234,567/);
  assert.match(html(sum), /1\.234\.567/);
  const inp = h(FK.NumInput, { value: 1234567.5, onChange: () => {} });
  assert.match(trong({ locale: 'en' }, inp), /value="1,234,567\.5"/);
  assert.match(html(inp), /value="1\.234\.567,5"/);
});

test('DataGrid: ô tiền theo ngôn ngữ, ô ngày luôn dd/MM/yyyy ở cả hai ngôn ngữ', () => {
  const COLS = [{ key: 'ngay', header: 'Ngày', type: 'date' }, { key: 'tien', header: 'Số tiền', type: 'money', sum: true }];
  const grid = h(G.DataGrid, { rowKey: (r) => r.ngay, rows: [{ ngay: '2026-12-18', tien: 1234567 }], columns: COLS });
  const en = trong({ locale: 'en' }, grid);
  const vi = html(grid);
  assert.match(en, /1,234,567/);
  assert.match(vi, /1\.234\.567/);
  assert.match(en, /18\/12\/2026/);
  assert.match(vi, /18\/12\/2026/);
});
