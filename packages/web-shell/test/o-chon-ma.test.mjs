// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 01:06 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5b — picker-kit: lọc không dấu + xếp mã khớp lên đầu, chốt (strict), Enter,
//   gõ nhiều mã, vị trí / bề rộng danh sách xổ, markup một mã / nhiều mã / thêm mới / tên thay mã, chữ theo ngôn ngữ, CSS chỉ token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const P = await import('../dist/picker-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const ITEMS = [{ code: '1111', name: 'Tiền Việt Nam' }, { code: '111', name: 'Tiền mặt' }, { code: '112', name: 'Tiền gửi ngân hàng', hint: 'TK tổng hợp' }, { code: 'KH-ĐÔNG', name: 'Công ty Đông Á' }];
const codes = (xs) => xs.map((x) => x.code);

test('lọc: mọi từ, không dấu, cả mã / tên / chú thích; mã đúng rồi mã bắt đầu bằng chữ gõ lên đầu; bấm lại ô đang có giá trị ⇒ đủ danh sách', () => {
  assert.deepEqual(codes(P.filterOptions(ITEMS, 'tien mat')), ['111']);
  assert.deepEqual(codes(P.filterOptions(ITEMS, '111')), ['111', '1111'], 'mã đúng trước mã bắt đầu bằng');
  assert.deepEqual(codes(P.filterOptions(ITEMS, 'dong a')), ['KH-ĐÔNG']);
  assert.deepEqual(codes(P.filterOptions(ITEMS, 'tong hop')), ['112'], 'tìm trong chú thích');
  assert.deepEqual(codes(P.filterOptions(ITEMS, '111', '111')), codes(ITEMS), 'chữ chưa đổi ⇒ đủ danh sách');
  assert.deepEqual(codes(P.filterOptions(ITEMS, '  ')), codes(ITEMS));
  assert.deepEqual(P.filterOptions(ITEMS, 'xyz'), []);
});

test('chốt chữ: strict giữ giá trị cũ khi mã lạ; nhiều mã tách phẩy / chấm phẩy / cách, bỏ trùng; Enter chọn dòng hay lấy chữ gõ', () => {
  const known = (c) => ['111', '112'].includes(c);
  assert.equal(P.commitText(' 111 ', { strict: true, known }), '111');
  assert.equal(P.commitText('999', { strict: true, known }), null);
  assert.equal(P.commitText('999', { known }), '999', 'không strict ⇒ người quen gõ tay vẫn được');
  assert.equal(P.commitText('', { strict: true, known }), '', 'xoá trắng luôn được');
  assert.equal(P.commitText('111; 112,111 1561', { multiple: true, known }), '111,112,1561');
  assert.deepEqual(P.splitCodes('1561;111 ,1561'), ['1561', '111']);
  const shown = [{ code: '1111', name: 'a' }, { code: '111', name: 'b' }];
  assert.equal(P.enterChoice('11', shown, 1, true, known), 1, 'chữ chưa khớp mã nào ⇒ lấy dòng đang chọn');
  assert.equal(P.enterChoice('111', shown, 0, true, known), 'commit', 'gõ đúng mã có trong gợi ý');
  assert.equal(P.enterChoice('112', shown, 0, true, known), 'commit', 'quét mã nhanh: gợi ý chưa kịp lọc (còn dòng cũ) nhưng mã có thật ⇒ lấy mã gõ, không lấy dòng đầu');
  assert.equal(P.enterChoice('11', shown, 0, false, known), 'commit', 'danh sách đóng ⇒ lấy chữ gõ');
  assert.deepEqual(P.typedCodes('1561;111', [], known), ['1561', '111']);
  assert.deepEqual(P.typedCodes('112', [], known), ['112']);
  assert.equal(P.typedCodes('tien', [], known), null, 'một chữ không phải mã ⇒ để Enter tích dòng đang chọn');
});

test('danh sách xổ: dưới ô, thiếu chỗ thì bật lên; không tràn mép; bề rộng bảng đủ cho cột cuối + thanh cuộn', () => {
  const view = { width: 1000, height: 800 };
  assert.deepEqual(P.dropPlace({ left: 100, top: 100, bottom: 130, width: 200 }, view, 380), { left: 100, width: 380, top: 132 });
  assert.deepEqual(P.dropPlace({ left: 100, top: 700, bottom: 730, width: 200 }, view, 380), { left: 100, width: 380, bottom: 102 });
  assert.deepEqual(P.dropPlace({ left: 900, top: 100, bottom: 130, width: 200 }, view, 380), { left: 612, width: 380, top: 132 }, 'sát mép phải ⇒ dịch trái');
  assert.equal(P.dropPlace({ left: 0, top: 0, bottom: 30, width: 50 }, { width: 300, height: 800 }, 380).width, 284, 'màn hẹp ⇒ vừa cửa sổ');
  assert.equal(P.dropTableWidth([{ width: 80 }, { width: 60 }], 240), 110 + 240 + 140 + 3 * 8 + 16 + 2 + 18);
});

test('ô một mã: combobox, chú thích mã — tên, nút + thêm mới; nameFirst hiện tên khi không gõ; khoá thì không nút', () => {
  const nameOf = (c) => ITEMS.find((x) => x.code === c)?.name;
  assert.equal(html(h(P.CodePicker, { value: '111', onChange: noop, options: ITEMS, nameOf, onAdd: noop, placeholder: 'Tài khoản' })),
    '<span class="bz-pick bz-pick-has-add" title="111 — Tiền mặt"><input class="bz-pick-input" placeholder="Tài khoản" type="search" autoComplete="off" data-lpignore="true" data-form-type="other" spellcheck="false" role="combobox" aria-expanded="false" aria-autocomplete="list" value="111"/><button type="button" tabindex="-1" class="bz-pick-add" title="Thêm mới (F9)" aria-label="Thêm mới">+</button></span>');
  assert.match(html(h(P.CodePicker, { value: '111', onChange: noop, options: ITEMS, nameOf, nameFirst: true })), /value="Tiền mặt"/);
  assert.match(html(h(P.CodePicker, { value: '111', onChange: noop, options: ITEMS, nameOf, hideName: true })), /^<span class="bz-pick"><input/);
  assert.ok(!/bz-pick-add/.test(html(h(P.CodePicker, { value: '', onChange: noop, options: ITEMS, nameOf, onAdd: noop, disabled: true }))));
});

test('ô nhiều mã: mỗi mã một thẻ có ×, "Bỏ hết" khi ≥ 2, chú thích liệt kê mã — tên, gợi ý chữ theo trạng thái', () => {
  const nameOf = (c) => ITEMS.find((x) => x.code === c)?.name;
  const out = html(h(P.CodePicker, { value: '111,112', multiple: true, onChange: noop, options: ITEMS, nameOf }));
  assert.match(out, /^<span class="bz-pick bz-pick-multi" title="111 — Tiền mặt\n112 — Tiền gửi ngân hàng"><span class="bz-pick-tags">/);
  assert.match(out, /<span class="bz-badge bz-badge-info bz-pick-tag" title="Tiền mặt">111<button type="button" title="Bỏ 111" aria-label="Bỏ 111">×<\/button><\/span>/);
  assert.match(out, />Bỏ hết<\/button><\/span><input class="bz-pick-input" placeholder="Gõ để tìm, chọn để thêm \/ bỏ…"/);
  assert.match(html(h(P.CodePicker, { value: '', multiple: true, onChange: noop, options: ITEMS, nameOf })), /placeholder="Gõ mã hoặc tên để chọn \(chọn được nhiều\)"/);
  assert.ok(!/Bỏ hết/.test(html(h(P.CodePicker, { value: '111', multiple: true, onChange: noop, options: ITEMS, nameOf }))));
});

test('ListPicker: chỉ nhận mã trong danh sách (mặc định), tên lấy từ danh sách; chữ tiếng Anh; CSS chỉ token; ScreenStyles kèm', async () => {
  assert.equal(html(h(P.ListPicker, { value: 'KH-ĐÔNG', onChange: noop, items: ITEMS })), html(h(P.CodePicker, { value: 'KH-ĐÔNG', onChange: noop, options: ITEMS, nameOf: () => 'Công ty Đông Á', strict: true })));
  assert.match(html(h(W.I18nProvider, { locale: 'en' }, h(P.CodePicker, { value: '', onChange: noop, options: [], nameOf: () => undefined, onAdd: noop }), h(P.CodePicker, { value: '', multiple: true, onChange: noop, options: [], nameOf: () => undefined }))),
    /title="Add new \(F9\)".*placeholder="Type a code or name to choose \(several allowed\)"/);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|url\(/.test(P.PICKER_KIT_CSS));
  const ui = await import('../dist/ui-kit.js');
  const used = new Set([...P.PICKER_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((x) => !ui.TOKEN_NAMES.includes(x)), [], 'token chưa khai');
  assert.match(html(h(P.PickerKitStyles)), /^<style data-bz="picker-kit">/);
  const { ScreenStyles } = await import('../dist/screen-css.js');
  assert.match(html(h(ScreenStyles)), /<style data-bz="picker-kit">/);
});
