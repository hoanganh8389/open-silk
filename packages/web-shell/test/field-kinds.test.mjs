// [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — sổ kiểu trường: số / tiền là chuỗi thập phân (không Number), cùng luật checkDecimal của lõi, thêm kiểu không sửa renderer
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const K = await import('../dist/field-kinds.js');
const W = await import('../dist/index.js');
const { checkDecimal } = await import('../../contracts/dist/decimal.js');

test('hiện số / tiền bằng thao tác chuỗi: không mất chính xác như Number()', () => {
  assert.equal(K.fmtDecimal('1234567.5'), '1.234.567,5');
  assert.equal(K.fmtDecimal('-1000'), '-1.000');
  assert.equal(K.fmtDecimal('0.10', 2), '0,10');
  assert.equal(K.fmtDecimal('12', 2), '12,00');
  assert.equal(K.fmtDecimal(390000), '390.000');
  // 9007199254740993 vượt số nguyên an toàn: Number() hiện ...992, chuỗi giữ đúng
  assert.equal(K.fmtDecimal('9007199254740993'), '9.007.199.254.740.993');
  assert.notEqual(Number('9007199254740993').toLocaleString('vi-VN'), '9.007.199.254.740.993');
  assert.equal(K.fmtDecimal('123456789.123456789'), '123.456.789,123456789');
  assert.equal(K.fmtDecimal('abc'), 'abc', 'giá trị lạ hiện nguyên, không thành NaN');
});

test('kiểm số / tiền cùng luật checkDecimal của lõi (đúng ⇔ đúng, sai ⇔ sai)', () => {
  const cases = ['12', '12.5', '-3', '0.001', '1e3', '0x10', 'Infinity', '1,5', '1.2.3', ' 7 ', '1234567890123456', '123456789012345'];
  for (const v of cases) {
    const ours = K.checkDecimalField(v, { label: 'Giá', kind: 'money' }) === null;
    assert.equal(ours, checkDecimal(v).ok, `"${v}"`);
  }
  for (const [v, scale] of [['1.5', 0], ['1.25', 1], ['1.2', 2], ['1.000', 0]]) {
    assert.equal(K.checkDecimalField(v, { label: 'Giá', kind: 'money', scale }) === null, checkDecimal(v, { scale }).ok, `"${v}" scale ${scale}`);
  }
  assert.match(K.checkDecimalField('1.000', { label: 'Giá', kind: 'money', scale: 0 }), /bỏ các dấu chấm/, 'gợi ý dấu ngăn nghìn như lõi');
});

test('min / max so bằng số nguyên lớn, kể cả số âm và số lẻ', () => {
  assert.equal(K.compareDecimal('-0.5', '0'), -1);
  assert.equal(K.compareDecimal('-1.5', '-1.25'), -1);
  assert.equal(K.compareDecimal('10.0', '10'), 0);
  assert.equal(K.compareDecimal('9007199254740993', '9007199254740992'), 1);
  const f = { label: 'Chiết khấu', kind: 'number', min: 0, max: 100 };
  assert.equal(K.checkDecimalField('100', f), null);
  assert.match(K.checkDecimalField('100.01', f), /lớn nhất là 100/);
  assert.match(K.checkDecimalField('-0.01', f), /nhỏ nhất là 0/);
});

test('validateForm và renderer đi qua sổ; ô số là ô chữ thập phân, gửi chuỗi', () => {
  const fields = [{ name: 'gia', kind: 'money', label: 'Giá', required: true, scale: 0 }, { name: 'sl', kind: 'number', label: 'Số lượng', required: false, min: 1 }];
  assert.deepEqual(Object.keys(W.validateForm(fields, { gia: '390000', sl: '2' })), []);
  assert.deepEqual(Object.keys(W.validateForm(fields, { gia: '390000.5', sl: '0' })).sort(), ['gia', 'sl']);
  const meta = { key: 'hang', entity: 'x', class: 'x', label: 'Hàng', views: ['form', 'detail'], list: null, form: { fields }, detail: { action: 'x.get', activities: false }, actions: [{ id: 'x.update', verb: 'update', label: 'Sửa' }], bulk: [], import: null, export: null };
  const form = renderToStaticMarkup(h(W.FormSheet, { meta, call: async () => ({}), mode: 'edit', id: '1', initialValues: { gia: '9007199254740993' } }));
  assert.match(form, /id="bz-f-gia" type="text" inputMode="decimal"[^>]*value="9007199254740993"/);
  const det = renderToStaticMarkup(h(W.DetailScreen, { meta, call: async () => ({}), id: '1', initial: { id: '1', gia: '9007199254740993', sl: '2' } }));
  assert.ok(det.includes('<dd>9.007.199.254.740.993</dd>'));
});

test('thêm kiểu mới không sửa renderer; không ghi đè kiểu của lõi; kiểu lạ hiện như chữ', () => {
  assert.deepEqual(K.knownFieldKinds().sort(), ['bool', 'code', 'date', 'datetime', 'enum', 'money', 'number', 'ref', 'status', 'text']); // [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1 / V2-3 — thêm datetime, status
  assert.throws(() => K.registerFieldKind('money', { display: () => 'x', input: 'text' }), /không ghi đè/);
  assert.throws(() => K.registerFieldKind('Sai Ten', { display: () => 'x', input: 'text' }), /sai khuôn/);
  K.registerFieldKind('thu-mau', { display: (v) => `#${v}`, input: 'text' });
  assert.equal(K.fieldKind('thu-mau').display('ff0000'), '#ff0000');
  assert.equal(K.fieldKind('chua-co').display(42), '42');
});
