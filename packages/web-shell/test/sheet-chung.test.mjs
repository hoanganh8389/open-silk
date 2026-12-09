// [2026-12-09 09:33 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a — một hành vi cho mọi sheet (ui-kit Sheet + SheetFrame của web-shell):
//   Esc · khoá cuộn · con trỏ vào ô đầu ở ui-kit (useSheetBehavior); SheetFrame không còn mã riêng; markup giữ nguyên.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const U = await import('../dist/ui-kit.js');
const { SheetFrame } = await import('../dist/components.js');

test('khoá cuộn: đặt hidden, mở lại đúng giá trị cũ; hai sheet lồng nhau mở / đóng theo thứ tự; không có body ⇒ không làm gì', () => {
  const body = { style: { overflow: 'auto' } };
  const a = U.lockScroll(body);
  assert.equal(body.style.overflow, 'hidden');
  const b = U.lockScroll(body);
  b(); assert.equal(body.style.overflow, 'hidden', 'đóng sheet trong ⇒ vẫn khoá');
  a(); assert.equal(body.style.overflow, 'auto', 'đóng sheet ngoài ⇒ về giá trị cũ');
  assert.doesNotThrow(() => U.lockScroll(null)());
});

test('con trỏ vào ô nhập đầu: bỏ ô ẩn / ô khoá; không có ô / không có gốc ⇒ false', () => {
  assert.equal(U.FIRST_FIELD, 'input:not([type=hidden]):not([disabled]), select:not([disabled]), textarea:not([disabled])');
  const asked = []; let focused = 0;
  const root = { querySelector: (s) => { asked.push(s); return { focus: () => { focused++; } }; } };
  assert.equal(U.focusFirstField(root), true);
  assert.deepEqual([asked, focused], [[U.FIRST_FIELD], 1]);
  assert.equal(U.focusFirstField({ querySelector: () => null }), false);
  assert.equal(U.focusFirstField(null), false);
});

test('một mã: SheetFrame dùng useSheetBehavior của ui-kit, không còn tự khoá cuộn / nghe phím; markup hai khung giữ nguyên', () => {
  const src = readFileSync(new URL('../src/components.tsx', import.meta.url), 'utf8');
  const frame = src.slice(src.indexOf('export function SheetFrame'), src.indexOf('\n}\n', src.indexOf('export function SheetFrame')));
  assert.match(frame, /useSheetBehavior\(true, onClose, \{ busy, root: ref \}\)/);
  assert.ok(!/body\.style\.overflow|addEventListener\('keydown'|querySelector/.test(frame), 'không còn mã hành vi riêng');
  assert.equal(renderToStaticMarkup(h(SheetFrame, { onClose: () => {} }, h('aside', { className: 'bz-sheet' }))), '<div class="bz-sheet-overlay"><aside class="bz-sheet"></aside></div>');
  const sheet = renderToStaticMarkup(h(U.Sheet, { open: true, title: 'Mời người dùng', onClose: () => {} }, h('input', { name: 'email' })));
  assert.match(sheet, /^<div class="bz-overlay"><section class="bz-panel" role="dialog" aria-modal="true" aria-label="Mời người dùng"><header><h3>Mời người dùng<\/h3>/);
  assert.equal(renderToStaticMarkup(h(U.Sheet, { open: false, title: 'x', onClose: () => {} })), '', 'đóng ⇒ không vẽ');
});
