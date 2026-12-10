// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-10 06:27 PM Johnny Chu - Chu Hoàng Anh] S046-9 #597 — KpiStrip: vẽ thẻ, mức, đang tải, liên kết / bấm / khoá, giờ tính số, thu gọn nhớ theo máy, CSS chỉ token
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const K = await import('../dist/kpi-strip.js');
const S = await import('../dist/screen-css.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const strip = (props) => html(h(K.KpiStrip, props));
const VN = { locale: 'vi-VN', timeZone: 'Asia/Ho_Chi_Minh' };

test('số: null / undefined ⇒ "…", số thường không lẻ, tiền theo định dạng tiền (0 vẫn hiện)', () => {
  assert.equal(K.kpiValueText({ value: null }), '…');
  assert.equal(K.kpiValueText({ value: undefined }), '…');
  assert.equal(K.kpiValueText({ value: 1234567.8 }, VN), '1.234.568');
  assert.equal(K.kpiValueText({ value: 0, money: true }, VN), '0');
  assert.equal(K.kpiValueText({ value: 2500000, money: true }, VN), '2.500.000');
});

test('giờ tính số: giờ:phút theo múi giờ; trống / sai ⇒ không hiện', () => {
  assert.equal(K.kpiTimeText('2026-12-10T11:05:00Z', VN), '18:05');
  assert.equal(K.kpiTimeText(null), null);
  assert.equal(K.kpiTimeText('không phải ngày'), null);
});

test('thẻ: mức tô viền, bad khác 0 tô đỏ số, href ⇒ liên kết, onClick ⇒ nút, không có gì ⇒ nút khoá', () => {
  const out = strip({ items: [
    { key: 'qh', label: 'Nợ quá hạn', value: 3, tone: 'bad', href: '/cong-no?qua-han=1', hint: 'Mở danh sách quá hạn' },
    { key: 'tong', label: 'Tổng nợ', value: 1500000, money: true, onClick: () => {}, sub: '12 khách' },
    { key: 'het', label: 'Hết hàng', value: 0, tone: 'bad' },
    { key: 'tai', label: 'Đang tải', value: null, tone: 'info', icon: '★' },
  ], format: VN });
  assert.match(out, /^<div class="bz-kpi">/);
  assert.match(out, /<a class="bz-kpi-card bz-kpi-bad" href="\/cong-no\?qua-han=1" title="Mở danh sách quá hạn"><span class="bz-kpi-tx"><small>Nợ quá hạn<\/small><b class="bz-kpi-bad">3<\/b><\/span><\/a>/);
  assert.match(out, /<button type="button" class="bz-kpi-card bz-kpi-ok"><span class="bz-kpi-tx"><small>Tổng nợ<\/small><b>1.500.000<\/b><em>12 khách<\/em><\/span><\/button>/);
  assert.match(out, /<button type="button" class="bz-kpi-card bz-kpi-bad" disabled=""><span class="bz-kpi-tx"><small>Hết hàng<\/small><b>0<\/b>/, 'số 0 của mức bad không tô đỏ');
  assert.match(out, /<span class="bz-kpi-ic bz-kpi-info" aria-hidden="true">★<\/span><span class="bz-kpi-tx"><small>Đang tải<\/small><b>…<\/b>/);
});

test('giờ tính số hiện ở mỗi thẻ; nút thu gọn có nhãn', () => {
  const out = strip({ items: [{ key: 'a', label: 'A', value: 1 }, { key: 'b', label: 'B', value: 2 }], at: '2026-12-10T11:05:00Z', format: VN });
  assert.equal((out.match(/<span class="bz-kpi-time" title="Số liệu tính đến"><span aria-hidden="true">◷<\/span> 18:05<\/span>/g) ?? []).length, 2);
  assert.match(out, /<button type="button" class="bz-kpi-toggle" aria-expanded="true" title="Thu gọn thẻ chỉ số" aria-label="Thu gọn thẻ chỉ số">/);
});

test('thu gọn nhớ theo máy, theo khoá app truyền (giữ lựa chọn cũ của open-ketoan)', () => {
  const mem = new Map();
  globalThis.window = { localStorage: { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) } };
  try {
    mem.set('ketoan.kpi.gon', '1');
    const out = strip({ items: [{ key: 'a', label: 'A', value: 1 }], storageKey: 'ketoan.kpi.gon' });
    assert.match(out, /^<div class="bz-kpi bz-kpi-collapsed"><button type="button" class="bz-kpi-toggle" aria-expanded="false" title="Hiện thẻ chỉ số"/);
    assert.doesNotMatch(out, /bz-kpi-card/);
    assert.doesNotMatch(strip({ items: [{ key: 'a', label: 'A', value: 1 }] }), /bz-kpi-collapsed/, 'khoá mặc định khác khoá của app');
  } finally { delete globalThis.window; }
});

test('CSS: chỉ token (không mã màu), ScreenStyles gắn kèm', () => {
  assert.doesNotMatch(K.KPI_STRIP_CSS, /#[0-9a-f]{3,8}\b|rgb\(/i);
  assert.match(html(h(S.ScreenStyles)), /<style data-bz="kpi-strip">/);
});
