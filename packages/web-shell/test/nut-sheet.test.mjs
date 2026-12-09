// [2026-12-09 09:47 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b — nút đầu / chân sheet của view framework là ui-kit Btn (lọc, thêm / sửa, Thông tin thêm);
//   giữ lớp bz-primary + CSS .bz-sheet button ⇒ màn trông như cũ khi không nạp UiKitStyles (L-99).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const { FormSheet, FilterSheet } = await import('../dist/components.js');
const { SCREEN_CSS } = await import('../dist/screen-css.js');

const base = { key: 'm', entity: 'e', class: 'record', label: 'Nhóm khách', views: ['list', 'form'], list: null, detail: null, bulk: [], import: null, export: null,
  form: { fields: [{ name: 'ten', label: 'Tên', type: 'text', required: true }] } };
const withCreate = { ...base, actions: [{ id: 'e.create', verb: 'create', label: 'Thêm nhóm khách' }] };
const footer = (html) => html.slice(html.indexOf('<footer>'), html.indexOf('</footer>') + 9);

test('sheet thêm: Huỷ + nút chính là Btn (bz-btn · bz-btn-primary · bz-primary); thiếu quyền ⇒ nút chính khoá', () => {
  assert.equal(footer(renderToStaticMarkup(h(FormSheet, { meta: withCreate, call: async () => ({}), mode: 'create' }))),
    '<footer><button type="button" class="bz-btn">Huỷ</button><button type="button" class="bz-btn bz-btn-primary bz-primary">Thêm nhóm khách</button></footer>');
  assert.match(footer(renderToStaticMarkup(h(FormSheet, { meta: { ...base, actions: [] }, call: async () => ({}), mode: 'create' }))),
    /<button type="button" disabled="" class="bz-btn bz-btn-primary bz-primary">/, 'không có action create ⇒ khoá');
});

test('một kiểu nút: sheet lọc + sheet thêm / sửa + Thông tin thêm không còn <button> thô ở chân / đầu', () => {
  const src = readFileSync(new URL('../src/components.tsx', import.meta.url), 'utf8');
  const raw = src.split('\n').filter((l) => /^\s*<footer>/.test(l) && /<button /.test(l));
  assert.deepEqual(raw, [], 'chân sheet dùng Btn');
  assert.equal((readFileSync(new URL('../src/import-sheet.tsx', import.meta.url), 'utf8').match(/<button/g) || []).length, 0, 'sheet Nhập: mọi nút chân là Btn');
  assert.ok(!/className="bz-flt-pin"[^>]*>\{t\(pinned/.test(src.replace(/<Btn size="sm" className="bz-flt-pin"/, '')), 'nút ghim là Btn');
  const st = { q: '', filters: [], sort: [], cursor: '' };
  const meta = { ...base, list: { action: 'e.list', columns: [], search: [], defaultSort: [], archived: false, filters: [{ name: 'ten', label: 'Tên', type: 'text', ops: ['like'] }] } };
  const f = renderToStaticMarkup(h(FilterSheet, { meta, st, onApply: () => {}, onClose: () => {} }));
  assert.equal((f.match(/<button /g) || []).length, (f.match(/<button type="button"[^>]*class="bz-btn/g) || []).length, 'mọi nút của sheet lọc là Btn');
});

test('L-99: không nạp UiKitStyles thì nút trong sheet vẫn có kiểu của màn (.bz-sheet button · .bz-sheet .bz-primary)', () => {
  assert.match(SCREEN_CSS, /,\.bz-sheet button,[^{]*\{font:inherit;height:36px/);
  assert.match(SCREEN_CSS, /,\.bz-sheet \.bz-primary\{background:var\(--primary\)/);
});
