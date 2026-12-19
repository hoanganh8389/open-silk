// [2026-12-14 08:27 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-4 — bất biến I18N-INV ở màn hình (bizcity_i18n@1 §6): cùng dữ liệu, đổi vi ⇄ en thì chỉ chữ đổi;
//   mã, số chứng từ, số tiền, tên người nhập giữ nguyên. Ô nhập số kiểu Anh: VFER-013.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const W = await import('../dist/index.js');
const F = await import('../dist/format.js');
const K = await import('../dist/form-kit.js');
const text = (s) => s.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, '|').replace(/\|+/g, '|');

const meta = {
  key: 'thu.phieu', entity: 'thu.phieu', class: 'transaction', label: 'Phiếu', views: ['list'],
  list: { action: 'thu.phieu.list', columns: [{ name: 'doc_no', label: 'Số phiếu', type: 'code' }, { name: 'customer', label: 'Khách', type: 'text' }, { name: 'total', label: 'Tiền', type: 'money' }],
    search: ['doc_no'], filters: [], defaultSort: [], archived: false },
  form: null, detail: null, actions: [], bulk: [], import: null, export: null,
};
const rows = [{ id: '1', doc_no: 'BH00012', customer: 'Chị Thu — Lưu kho', total: '1234567' }, { id: '2', doc_no: 'BH00013', customer: 'Save Co.', total: '-2500000' }];
const screen = (locale) => {
  const calls = [];
  const el = h(W.I18nProvider, { locale }, h(W.ListScreen, { meta, call: async (id, input) => { calls.push([id, input]); return { data: [] }; }, search: '', onSearch() {}, initial: { rows } }));
  return { html: renderToStaticMarkup(el), calls };
};
const digits = (s) => s.replace(/[^\d-]/g, '');

test('I18N-INV-1, 2: danh sách vi và en có cùng mã, cùng chữ người nhập, cùng chữ số tiền', () => {
  const vi = text(screen('vi').html), en = text(screen('en').html);
  assert.notEqual(vi, en, 'chữ của khung phải đổi theo ngôn ngữ');
  for (const s of ['BH00012', 'BH00013', 'Chị Thu — Lưu kho', 'Save Co.']) for (const x of [vi, en]) assert.ok(x.includes(s), `mất "${s}"`);
  for (const n of ['1234567', '2500000']) for (const x of [vi, en]) assert.ok(x.split('|').some((p) => digits(p).replace('-', '') === n), `mất số ${n}`);
});

test('I18N-INV-2: định dạng tiền / giá / số lượng ở vi-VN và en-US có cùng chữ số', () => {
  for (const v of [0, 1, 999, 1000, 1234567, -2500000, 506018.52]) for (const f of ['money', 'price', 'qty']) assert.equal(digits(F[f](v, { locale: 'en-US' })), digits(F[f](v)), `${f} ${v}`);
});

const NUMS = [1, 12.5, 999, 1000, 1234, 1234.5, 506018.52, 1234567, 12345678.25];
test('I18N-INV-3: ô nhập số kiểu Việt đọc lại đúng số đã hiện', () => {
  for (const v of NUMS) assert.equal(K.numTyped(K.numText(v)).value, v, K.numText(v));
});

// [2026-12-19 12:30 AM Võ Hoàng] PHASE-008 VFER-017 — Q-I18N-3 đã chốt: số theo ngôn ngữ ⇒ giao diện tiếng Anh không truyền format hiện kiểu Anh, không provider vẫn kiểu Việt (đóng góp)
test('I18N-INV-3: giao diện tiếng Anh mà không truyền format ⇒ ô số hiện kiểu Anh (VFER-017); không provider ⇒ kiểu Việt', () => {
  const html = renderToStaticMarkup(h(W.I18nProvider, { locale: 'en' }, h(K.NumInput, { value: 1234.5, onChange() {} })));
  assert.match(html, /value="1,234\.5"/);
  assert.match(renderToStaticMarkup(h(K.NumInput, { value: 1234.5, onChange() {} })), /value="1\.234,5"/);
});

// [2026-12-14 11:07 PM Johnny Chu - Chu Hoàng Anh] VFER-013 — đọc số theo locale; trước khi sửa "1,234.5" ra 1.2345
const EN = { locale: 'en-US' };
test('VFER-013: ô nhập số kiểu Anh đọc lại đúng số đã hiện, kể cả số âm', () => {
  for (const v of [...NUMS, -1234.5, 0.125, 1.234]) assert.equal(K.numTyped(K.numText(v, 4, true, EN), 4, true, EN).value, v, K.numText(v, 4, true, EN));
});
test('VFER-013: đọc số kiểu Anh — gõ tay, dán, trống, làm tròn', () => {
  for (const [s, n] of [['1,234', 1234], ['1,234.5', 1234.5], ['1,234,567', 1234567], ['1234.5', 1234.5], ['1234', 1234], ['12.', 12], ['', null], ['-', null]]) assert.equal(F.parseNum(s, 4, EN), n, s);
  assert.equal(F.parseNum('1.23456', 2, EN), 1.23);
});
test('VFER-013: không truyền format, hoặc vi-VN / de-DE ⇒ vẫn đọc kiểu Việt', () => {
  for (const o of [undefined, {}, { locale: 'vi-VN' }, { locale: 'de-DE' }]) for (const [s, n] of [['1.234', 1234], ['1.234,5', 1234.5], ['1,234', 1.234], ['506018.52', 506018.52]]) assert.equal(F.parseNum(s, 4, o), n, s);
});
test('VFER-013: gõ vào NumInput ra đúng số theo format của ô', () => {
  const type = (text, format) => {
    let got; let el;
    const Probe = () => { el = K.NumInput({ value: 0, onChange: (v) => { got = v; }, format }); return el; };
    renderToStaticMarkup(h(Probe));
    el.props.onChange({ target: { value: text } });
    return got;
  };
  assert.equal(type('1,234.5', EN), 1234.5);
  assert.equal(type('1.234,5'), 1234.5);
});
