// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:49 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 4 — form-kit: Modal (xem trước rồi Sửa, phím, khoá khi xem, Ghi và thoát, khung chứng từ,
//   chỗ cắm hướng dẫn / thu nhỏ / báo lỗi), Field (cùng lớp ô của FormScreen), NumInput (giữ chữ đang gõ, ▲▼), dấu ? / !, chữ theo ngôn ngữ, CSS chỉ token.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const F = await import('../dist/form-kit.js');
const W = await import('../dist/index.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const foot = h(Fragment, null, h('button', { className: 'bz-btn bz-btn-primary' }, 'Ghi'), h('button', { 'data-view-ok': true, className: 'bz-btn' }, 'In'), h('button', { className: 'bz-btn' }, 'Xoá dòng'));

test('Modal mở bản ghi đã có (viewFirst): chế độ xem — nhãn "Chế độ xem", chân chỉ còn viewActions + nút data-view-ok + Sửa / Thoát', () => {
  const out = html(h(F.Modal, { title: 'Phiếu thu PT0012', onClose: noop, viewFirst: true, footer: foot, viewActions: h('button', { className: 'bz-btn' }, 'Xoá') }, h('input', { name: 'x' })));
  assert.match(out, /<div class="bz-modal-mask"><div class="bz-modal bz-modal-locked" role="dialog" aria-modal="true" aria-label="Phiếu thu PT0012">/);
  assert.match(out, /<span class="bz-badge bz-badge-info bz-modal-viewing">Chế độ xem<\/span>/);
  const f = out.slice(out.indexOf('bz-modal-foot'));
  assert.match(f, />Xoá<\/button><button data-view-ok="true" class="bz-btn">In<\/button><button type="button" class="bz-btn bz-btn-primary" autofocus="" title="Phím tắt: Enter \/ F2">Sửa<\/button><button type="button" class="bz-btn">Thoát<\/button>/);
  assert.ok(!/>Ghi<|Xoá dòng/.test(f), 'nút sửa dữ liệu không hiện khi đang xem');
  assert.ok(!/bz-modal-help/.test(out), 'không cắm onHelp ⇒ không có nút Hướng dẫn');
});

test('openNextInEdit (nút Sửa trên thanh công cụ) ⇒ hộp viewFirst kế tiếp vào thẳng chế độ sửa, có "Ghi và thoát" khi có viewAgain; chỉ một lần, hết hạn 8 giây', () => {
  F.openNextInEdit();
  const out = html(h(F.Modal, { title: 'Phiếu thu', onClose: noop, viewFirst: true, viewAgain: [0, noop], footer: foot }));
  assert.ok(!/bz-modal-locked|Chế độ xem/.test(out));
  assert.match(out, /<button type="button" class="bz-btn bz-btn-primary bz-save-close" title="Ghi rồi đóng hộp thoại">Ghi và thoát<\/button><button class="bz-btn bz-btn-primary">Ghi<\/button>/);
  assert.match(html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true, footer: foot })), /bz-modal-locked/, 'ý định Sửa chỉ dùng một lần');
  F.openNextInEdit(Date.now() - 9000);
  assert.match(html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true, footer: foot })), /bz-modal-locked/, 'quá 8 giây ⇒ mở ở chế độ xem');
  assert.ok(!/bz-save-close/.test(html(h(F.Modal, { title: 'x', onClose: noop, footer: foot }))), 'thêm mới (không viewFirst) ⇒ không có Ghi và thoát');
});

test('cỡ hộp + khung chứng từ (tổng tiền lớn, dòng phím tắt) + chỗ cắm hướng dẫn / đầu / chân / thu nhỏ', () => {
  assert.match(html(h(F.Modal, { title: 'a', onClose: noop, wide: true })), /class="bz-modal bz-modal-wide"/);
  assert.match(html(h(F.Modal, { title: 'a', onClose: noop, small: true })), /class="bz-modal bz-modal-small"/);
  const v = html(h(F.Modal, { title: 'Bán hàng', onClose: noop, voucher: { total: 1250000 }, onHelp: noop, headExtra: h('button', null, '_'), footBanner: h('span', { className: 'kl' }, 'Thiếu khách hàng'), minimized: true }));
  assert.match(v, /class="bz-modal-mask bz-modal-min"/);
  assert.match(v, /class="bz-modal bz-modal-wide bz-modal-voucher"/);
  assert.match(v, /<span class="bz-modal-total" title="Tổng tiền thanh toán"><small>Tổng tiền thanh toán<\/small><b>1\.250\.000<\/b><\/span>/);
  assert.match(v, /<button type="button" class="bz-modal-help" data-view-ok="true" title="Hướng dẫn sử dụng của hộp thoại này">\? Hướng dẫn<\/button><button>_<\/button><button type="button" class="bz-modal-x"/);
  assert.match(v, /<div class="bz-modal-keys">Ctrl \+ S - Ghi · Esc - Thoát<\/div><div class="bz-modal-foot"><span class="kl">Thiếu khách hàng<\/span>/);
  assert.match(html(h(F.Modal, { title: 'a', onClose: noop, voucher: { total: 0, totalLabel: 'Tổng chi', keys: 'F9 - Thêm nhanh' } })), /<small>Tổng chi<\/small><b>0<\/b>.*F9 - Thêm nhanh/);
});

test('phím trong hộp: Esc đóng; đang sửa Ctrl/⌘+S = Ghi; đang xem F2 / Enter = Sửa (Enter ở nút / liên kết / ô nhiều dòng thì không)', () => {
  assert.equal(F.modalKey({ key: 'Escape' }, true), 'close');
  assert.equal(F.modalKey({ key: 's', ctrlKey: true }, false), 'save');
  assert.equal(F.modalKey({ key: 'S', metaKey: true }, false), 'save');
  assert.equal(F.modalKey({ key: 's', ctrlKey: true }, true), null, 'đang xem ⇒ Ctrl+S không ghi');
  assert.equal(F.modalKey({ key: 'F2' }, true), 'edit');
  assert.equal(F.modalKey({ key: 'Enter' }, true), 'edit');
  assert.equal(F.modalKey({ key: 'Enter', inButtonOrText: true }, true), null);
  assert.equal(F.modalKey({ key: 'Enter' }, false), null, 'đang sửa ⇒ Enter để nguyên cho ô nhập');
});

test('đang xem: chặn nhập liệu trong chính hộp; không chặn hộp con, phần tử được phép, chữ thường, Tab / Esc / chép / chọn chữ', () => {
  const at = { sameModal: true, viewOk: false, interactive: true };
  assert.equal(F.blockInView({ type: 'mousedown' }, at), true);
  assert.equal(F.blockInView({ type: 'paste' }, at), true);
  assert.equal(F.blockInView({ type: 'keydown', key: 'x' }, at), true);
  for (const k of [{ key: 'Tab' }, { key: 'Escape' }, { key: 'c', ctrlKey: true }, { key: 'a', metaKey: true }]) assert.equal(F.blockInView({ type: 'keydown', ...k }, at), false, JSON.stringify(k));
  assert.equal(F.blockInView({ type: 'click' }, { ...at, sameModal: false }), false, 'hộp con mở chồng');
  assert.equal(F.blockInView({ type: 'click' }, { ...at, viewOk: true }), false, 'thẻ / Hướng dẫn / liên kết / data-view-ok');
  assert.equal(F.blockInView({ type: 'click' }, { ...at, interactive: false }), false, 'bấm vào chữ thường');
});

test('modalHelpKey: đường dẫn màn + phần tiêu đề trước " — ", bỏ từ có chữ số; tiêu đề rỗng ⇒ mặc định', () => {
  assert.deepEqual(F.modalHelpKey('Phiếu thu PT0012 — Công ty A', '/thu-chi'), { key: 'modal:/thu-chi#Phiếu thu', label: 'Phiếu thu' });
  assert.deepEqual(F.modalHelpKey(h('b', null, 'Sửa mặt hàng ', h('i', null, 'MH01')), '/hang'), { key: 'modal:/hang#Sửa mặt hàng', label: 'Sửa mặt hàng' });
  assert.deepEqual(F.modalHelpKey('', '/x'), { key: 'modal:/x#hop-thoai', label: 'Hộp thoại' });
});

test('Field: cùng lớp ô của FormScreen; "(*)" / required ⇒ dấu sao; hint / tip ⇒ dấu ?; lỗi ⇒ bz-invalid + chữ đỏ; name ⇒ data-field', () => {
  const a = html(h(F.Field, { label: 'Tên khách (*)', hint: 'Tên in trên hoá đơn', error: 'Thiếu tên', name: 'name', htmlFor: 'f-name' }, h('input', { id: 'f-name' })));
  assert.equal(a, '<div class="bz-field bz-invalid" title="Tên in trên hoá đơn" data-field="name"><label for="f-name">Tên khách<span class="bz-req" aria-label="bắt buộc">*</span><span class="bz-mark bz-mark-help" role="img" title="Tên in trên hoá đơn" aria-label="Tên in trên hoá đơn">?</span></label><input id="f-name"/><p class="bz-field-error" role="alert">Thiếu tên</p></div>');
  assert.equal(html(h(F.Field, { label: 'Ghi chú', full: true }, 'x')), '<div class="bz-field bz-field-full"><label>Ghi chú</label>x</div>');
  assert.match(html(h(F.Field, { label: 'Mã', required: true }, 'x')), /<label>Mã<span class="bz-req"/);
  assert.match(html(h(F.WarnMark, { text: 'Sai mã số thuế' })), /^<span class="bz-mark bz-mark-warn" role="img" title="Sai mã số thuế" aria-label="Sai mã số thuế">!<\/span>$/);
});

test('NumInput: chữ hiện khi rời ô (0 để trống, làm tròn, dấu VN); gõ giữ nguyên chữ, bỏ dấu trừ; ▲▼ khi có step, không âm', () => {
  assert.equal(F.numText(506018.52), '506.018,52');
  assert.equal(F.numText(0), '');
  assert.equal(F.numText(0, 4, false), '0');
  assert.equal(F.numText(1.23456, 2), '1,23');
  assert.equal(F.numText(null), '');
  assert.deepEqual(F.numTyped('506.018,'), { text: '506.018,', value: 506018 }, 'đang gõ dấu phẩy: giữ chữ');
  assert.deepEqual(F.numTyped('-5'), { text: '5', value: 5 });
  assert.deepEqual(F.numTyped('-5', 4, true), { text: '-5', value: -5 });
  assert.deepEqual(F.numTyped(''), { text: '', value: null });
  assert.equal(F.numStep(0.5, -1), 0);
  assert.equal(F.numStep(0.5, -1, 4, true), -0.5);
  assert.equal(F.numStep(0.1, 0.2), 0.3, 'làm tròn số lẻ');
  const out = html(h(F.NumInput, { value: 1500, onChange: noop, step: 1, name: 'sl' }));
  assert.match(out, /^<span class="bz-num-step"><input name="sl" class="bz-num-input" inputMode="decimal" value="1\.500"\/>/);
  assert.match(out, /title="Tăng 1 \(Ctrl \+ ↑\)" aria-label="Tăng 1 \(Ctrl \+ ↑\)">▲<\/button>/);
  assert.equal(html(h(F.NumInput, { value: 0, onChange: noop, step: 1, disabled: true, className: 'w' })), '<input disabled="" class="bz-num-input w" inputMode="decimal" value=""/>', 'khoá ⇒ không nút');
});

test('chữ theo ngôn ngữ; Money dùng chung với bảng; CSS chỉ token, có bản in và điện thoại; ScreenStyles kèm form-kit', async () => {
  const en = html(h(W.I18nProvider, { locale: 'en' }, h(F.Modal, { title: 'Receipt', onClose: noop, viewFirst: true, onHelp: noop, voucher: { total: 5 } }),
    h(F.NumInput, { value: 1, onChange: noop, step: 2 }), h(F.Field, { label: 'Name (*)' }, 'x')));
  for (const w of ['View mode', '>Edit<', '>Exit<', 'Guide for this dialog', 'Total payable', 'Ctrl + S - Save', 'Increase by 2', 'aria-label="required"']) assert.ok(en.includes(w), `thiếu ${w}`);
  assert.equal(F.Money, (await import('../dist/data-grid.js')).Money);
  assert.ok(!/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(/.test(F.FORM_KIT_CSS), 'không mã màu cứng');
  const ui = await import('../dist/ui-kit.js');
  const used = new Set([...F.FORM_KIT_CSS.matchAll(/var\(--([a-z0-9-]+)\)/g)].map((m) => m[1]));
  assert.deepEqual([...used].filter((x) => !ui.TOKEN_NAMES.includes(x)), [], 'token chưa khai');
  assert.match(F.FORM_KIT_CSS, /@media print\{/);
  assert.match(F.FORM_KIT_CSS, /@media \(max-width:640px\)/);
  assert.match(html(h(F.FormKitStyles)), /^<style data-bz="form-kit">/);
  const { ScreenStyles } = await import('../dist/screen-css.js');
  assert.match(html(h(ScreenStyles)), /<style data-bz="form-kit">/);
});
