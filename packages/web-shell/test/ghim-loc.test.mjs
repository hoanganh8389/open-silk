// [2026-12-09 08:34 PM Johnny Chu - Chu Hoàng Anh] S003-15d — "📌 Ghim bên trái" cho ngăn "Tất cả bộ lọc" (mockup f16): nhớ theo máy, vẽ ngăn ghim cạnh danh sách,
//   sheet thường có nút ghim, điện thoại không ghim.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const G = await import('../dist/filter-pin-model.js');
const { FilterSheet, ListScreen } = await import('../dist/components.js');
const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
const strip = (s) => s.replace(/<!-- -->/g, '');

const kho = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('nhớ ghim theo máy: ghi / đọc "1" · "0"; kho trống / bị chặn / không có ⇒ chưa ghim, không lỗi', () => {
  const k = kho();
  assert.equal(G.readFilterPinned(k), false);
  G.saveFilterPinned(true, k);
  assert.equal(k.m.get(G.FILTER_PIN_KEY), '1');
  assert.equal(G.readFilterPinned(k), true);
  G.saveFilterPinned(false, k);
  assert.equal(k.m.get(G.FILTER_PIN_KEY), '0');
  assert.equal(G.readFilterPinned(k), false);
  const chan = { getItem: () => { throw new Error('SecurityError'); }, setItem: () => { throw new Error('QuotaExceeded'); } };
  assert.equal(G.readFilterPinned(chan), false);
  assert.doesNotThrow(() => G.saveFilterPinned(true, chan));
  assert.equal(G.readFilterPinned(null), false);
  assert.equal(G.FILTER_PIN_KEY, 'bizcity.filters.pinned');
});

test('ghim được chỉ khi màn rộng hơn 640 px; không có matchMedia (máy chủ) ⇒ không', () => {
  const asked = [];
  const mm = (w) => (q) => { asked.push(q); return { matches: w > 640 }; };
  assert.equal(G.canPin(mm(1280)), true);
  assert.equal(G.canPin(mm(640)), false);
  assert.equal(asked[0], '(min-width: 641px)');
  assert.equal(G.canPin(undefined), false);
});

const meta = { key: 'm', entity: 'e', class: 'record', label: 'Tài sản', views: ['list'],
  list: { action: 'e.list', columns: [{ name: 'loai', label: 'Loại', type: 'enum' }], search: [], defaultSort: [], archived: false, filters: [
    { name: 'loai', label: 'Loại', type: 'enum', ops: ['in'], values: ['may-tinh', 'xe'], valueLabels: { 'may-tinh': 'Máy tính', xe: 'Xe' } },
  ] }, form: null, detail: null, actions: [], bulk: [], import: null, export: null };
const list = (p) => strip(renderToStaticMarkup(h(ListScreen, { meta, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] }, ...p })));

test('danh sách đã ghim: ngăn bộ lọc đứng đầu, không phải hộp thoại, không có Esc / Huỷ, nút "Bỏ ghim"; nháp theo URL', () => {
  const html = list({ initialPinned: true, search: '?f.loai.in=xe' });
  assert.match(html, /^<section class="bz-list bz-has-pin" aria-label="Tài sản"><aside class="bz-sheet bz-flt bz-flt-pinned" role="region" aria-label="Tất cả bộ lọc">/);
  const pane = html.slice(0, html.indexOf('</aside>'));
  assert.ok(!/aria-modal|bz-sheet-overlay|bz-hint/.test(pane), 'không lớp phủ, không câu Esc');
  assert.match(pane, /<button type="button" data-act="unpin" aria-pressed="true" class="bz-btn bz-btn-sm bz-flt-pin">Bỏ ghim<\/button>/);
  assert.match(pane, /<footer><button type="button" class="bz-btn">Bỏ hết lọc<\/button><button type="button" class="bz-btn bz-btn-primary bz-primary">Áp dụng<\/button><\/footer>/, 'không có Huỷ');
  assert.match(pane, /<input type="checkbox"\/>Máy tính<\/label><label><input type="checkbox" checked=""\/>Xe/, 'nháp theo bộ lọc trên URL');
});

test('chưa ghim / máy chủ không biết kho / màn không có bộ lọc ⇒ không có ngăn ghim', () => {
  assert.match(list({}), /^<section class="bz-list" aria-label="Tài sản"><header/);
  assert.ok(!/bz-flt-pinned/.test(list({ initialPinned: false })));
  const khong = strip(renderToStaticMarkup(h(ListScreen, { meta: { ...meta, list: { ...meta.list, filters: [] } }, call: async () => ({}), search: '', onSearch: () => {}, initial: { rows: [] }, initialPinned: true })));
  assert.match(khong, /^<section class="bz-list" aria-label="Tài sản"><header/);
});

test('sheet thường: có onPin ⇒ nút "📌 Ghim bên trái" sau câu Esc; không onPin ⇒ không nút; vẫn là hộp thoại', () => {
  const st = { q: '', filters: [], sort: [], cursor: '' };
  const html = strip(renderToStaticMarkup(h(FilterSheet, { meta, st, onApply: () => {}, onClose: () => {}, onPin: () => {} })));
  assert.match(html, /role="dialog" aria-modal="true" aria-label="Tất cả bộ lọc"><header><h2>Tất cả bộ lọc<\/h2><span class="bz-hint">[^<]+<\/span><button type="button" data-act="pin" aria-pressed="false" class="bz-btn bz-btn-sm bz-flt-pin">📌 Ghim bên trái<\/button><\/header>/);
  assert.match(html, /<button type="button" class="bz-btn">Huỷ<\/button>/);
  assert.ok(!/bz-flt-pin/.test(strip(renderToStaticMarkup(h(FilterSheet, { meta, st, onApply: () => {}, onClose: () => {} })))));
});

test('chữ ghim có ở vi và en', () => {
  for (const lang of ['vi', 'en']) for (const k of ['filter.pin', 'filter.unpin']) assert.ok(SHELL_MESSAGES[lang][k], `${lang} ${k}`);
  assert.equal(SHELL_MESSAGES.en['filter.pin'], '📌 Pin to the left');
});
