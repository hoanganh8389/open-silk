// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 10:16 PM Võ Hoàng] PHASE-008 SUC-04 — Modal: dirty / trackDirty / askOnClose, móc thân / chân, buttonClass, lớp thêm, titleWrap, isTopDialog; promptDialog minLength / danger (VFER-026/027/028) (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const F = await import('../dist/form-kit.js');
const D = await import('../dist/dialog-host.js');
const html = (el) => renderToStaticMarkup(el).replace(/<!-- -->/g, '');
const noop = () => {};
const Btn = (label) => h('button', { type: 'button', className: 'btn btn-primary' }, label);

// Phần tử giả: `closest(sel)` khớp theo danh sách bộ chọn đơn của phần tử, hộp chứa nó trả cho bộ chọn role="dialog".
const el = (matches, box = null) => ({
  closest(sel) {
    if (sel.includes('[role="dialog"]')) return box;
    return sel.split(',').map((x) => x.trim()).some((x) => matches.includes(x)) ? this : null;
  },
});

test('modalCloseAction: hộp sạch đóng bằng Esc / nền / nút; đang sửa thì Esc / nền giữ hộp (block)', () => {
  for (const via of ['escape', 'backdrop', 'button']) assert.equal(F.modalCloseAction(false, via), 'close', via);
  assert.equal(F.modalCloseAction(true, 'escape'), 'block');
  assert.equal(F.modalCloseAction(true, 'backdrop'), 'block');
});

test('modalCloseAction: ✕ / Thoát khi đang sửa — đóng ngay như cũ, hỏi "Bỏ thay đổi?" chỉ khi askOnClose', () => {
  assert.equal(F.modalCloseAction(true, 'button'), 'close');
  assert.equal(F.modalCloseAction(true, 'button', { askOnClose: true }), 'ask');
  assert.equal(F.modalCloseAction(false, 'button', { askOnClose: true }), 'close');
});

test('isDialogEdit: ô nhập của chính hộp tính là đang sửa; ô tìm, hàng lọc, ô chọn nhanh, [data-no-dirty], hộp con thì không', () => {
  const box = { id: 'hop' }; const child = { id: 'hop-con' };
  assert.equal(F.isDialogEdit(el(['input'], box), box), true);
  assert.equal(F.isDialogEdit(el(['textarea'], box), box), true);
  assert.equal(F.isDialogEdit(el(['input', '[type="search"]'], box), box), false);
  assert.equal(F.isDialogEdit(el(['input', '[role="searchbox"]'], box), box), false);
  assert.equal(F.isDialogEdit(el(['input', '.bz-grid-filter'], box), box), false);
  assert.equal(F.isDialogEdit(el(['input', '.bz-grid-picker'], box), box), false);
  assert.equal(F.isDialogEdit(el(['input', '[data-no-dirty]'], box), box), false);
  assert.equal(F.isDialogEdit(el(['input'], child), box), false, 'gõ trong hộp con không làm hộp cha thành đang sửa');
  assert.equal(F.isDialogEdit(el(['button'], box), box), false, 'bấm nút không phải sửa dữ liệu');
  assert.equal(F.isDialogEdit(null, box), false);
});

test('isTopDialog: chỉ lớp nền cuối cùng (hộp lõi không thu nhỏ, hoặc phần tử app mang data-bz-dialog khác "min") nhận Esc', () => {
  const core = { n: 'core' }; const app = { n: 'app-sheet' };
  const doc = (list) => ({ querySelectorAll: (sel) => { assert.equal(sel, '.bz-modal-mask:not(.bz-modal-min), [data-bz-dialog]:not([data-bz-dialog="min"])'); return list; } });
  assert.equal(F.DIALOG_ATTR, 'data-bz-dialog');
  assert.equal(F.isTopDialog(app, doc([core, app])), true);
  assert.equal(F.isTopDialog(core, doc([core, app])), false, 'ngăn của app mở trên hộp lõi ⇒ hộp lõi không đóng theo Esc');
  assert.equal(F.isTopDialog(core, doc([])), false);
  assert.equal(F.isTopDialog(null, doc([core])), false);
});

test('Modal: className / maskClassName thêm vào lớp lõi và còn nguyên khi đang xem / thu nhỏ; không truyền ⇒ markup như cũ', () => {
  assert.match(html(h(F.Modal, { title: 'x', onClose: noop })), /<div class="bz-modal-mask"><div class="bz-modal" role="dialog"/);
  const out = html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true, minimized: true, className: 'modal', maskClassName: 'modal-mask' }));
  assert.match(out, /<div class="bz-modal-mask bz-modal-min modal-mask">/);
  assert.match(out, /class="bz-modal bz-modal-locked modal"/);
});

test('Modal: bodyProps / footProps tới thân và chân hộp, lớp ghép với lớp lõi; không truyền ⇒ như cũ', () => {
  const out = html(h(F.Modal, { title: 'x', onClose: noop, bodyProps: { className: 'modal-body', 'data-kiem': 'loi' }, footProps: { className: 'modal-foot', id: 'chan' }, footer: Btn('Ghi') }));
  assert.match(out, /<div class="bz-modal-body modal-body" data-kiem="loi">/);
  assert.match(out, /<div class="bz-modal-foot modal-foot" id="chan">/);
  assert.match(html(h(F.Modal, { title: 'x', onClose: noop })), /<div class="bz-modal-body"><\/div><div class="bz-modal-foot"><\/div>/);
});

test('Modal: buttonClass cho nút dựng sẵn (Sửa, Thoát, Ghi và thoát); mặc định bz-btn', () => {
  const bc = { primary: 'btn btn-primary', secondary: 'btn' };
  const xem = html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true, buttonClass: bc }));
  assert.match(xem, /<button type="button" class="btn btn-primary"[^>]*>Sửa<\/button><button type="button" class="btn">Thoát<\/button>/);
  F.openNextInEdit();
  const sua = html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true, viewAgain: [0, noop], buttonClass: bc, footer: Btn('Ghi') }));
  assert.match(sua, /class="btn btn-primary bz-save-close"/);
  const md = html(h(F.Modal, { title: 'x', onClose: noop, viewFirst: true }));
  assert.match(md, /class="bz-btn bz-btn-primary"[^>]*>Sửa<\/button><button type="button" class="bz-btn">Thoát/);
});

test('Modal: titleWrap ⇒ tiêu đề xuống dòng (lớp bz-modal-title-wrap có CSS); mặc định vẫn cắt một dòng', () => {
  assert.match(html(h(F.Modal, { title: 'Tiêu đề dài', onClose: noop, titleWrap: true })), /class="bz-modal-title bz-modal-title-wrap">Tiêu đề dài/);
  assert.match(html(h(F.Modal, { title: 'x', onClose: noop })), /class="bz-modal-title">x/);
  assert.match(F.FORM_KIT_CSS, /\.bz-modal-title-wrap\{white-space:normal/);
});

test('Modal: lời nhắc đang sửa và câu hỏi bỏ thay đổi có đủ chữ vi / en', async () => {
  const { SHELL_MESSAGES } = await import('../dist/shell-messages.js');
  for (const k of ['modal.dirty_hint', 'dlg.min_length', 'dlg.discard_title', 'dlg.discard']) {
    assert.ok(SHELL_MESSAGES.vi[k] && SHELL_MESSAGES.en[k], k);
  }
  assert.match(SHELL_MESSAGES.vi['dlg.min_length'], /\{min\}.*\{n\}/);
});

const prompt = (o) => ({ id: 1, done: noop, kind: 'prompt', title: 'Bỏ duyệt', label: 'Lý do', ...o });

test('promptShortBy: đếm sau khi bỏ khoảng trắng hai đầu; required = ít nhất 1; không ràng buộc ⇒ 0', () => {
  assert.equal(D.promptShortBy({ minLength: 10 }, ''), 10);
  assert.equal(D.promptShortBy({ minLength: 10 }, '   abc   '), 7);
  assert.equal(D.promptShortBy({ minLength: 10 }, '  0123456789 '), 0);
  assert.equal(D.promptShortBy({ required: true }, '  '), 1);
  assert.equal(D.promptShortBy({}, ''), 0);
  assert.equal(D.promptShortBy({ required: true, minLength: 3 }, 'ab'), 1);
});

test('promptDialog minLength: chưa đủ ký tự ⇒ nút xác nhận khoá (Enter không gửi được), dòng nhắc còn thiếu mấy ký tự, ô có dấu *', () => {
  const out = html(h(D.DialogView, { req: prompt({ minLength: 10, initial: 'abc' }), top: true }));
  assert.match(out, /<button[^>]*type="submit"[^>]*disabled=""/);
  assert.match(out, /class="bz-dlg-hint" role="status">Cần ít nhất 10 ký tự — còn thiếu 7</);
  assert.match(out, /Lý do<span aria-hidden="true"> \*<\/span>/);
  assert.match(out, /minLength="10"/);
});

test('promptDialog minLength: đủ ký tự ⇒ nút mở, không còn dòng nhắc; không minLength ⇒ như cũ', () => {
  const du = html(h(D.DialogView, { req: prompt({ minLength: 5, initial: 'đủ năm chữ' }), top: true }));
  assert.doesNotMatch(du, /disabled=""|bz-dlg-hint/);
  const cu = html(h(D.DialogView, { req: prompt({}), top: true }));
  assert.doesNotMatch(cu, /disabled=""|bz-dlg-hint|minLength|aria-hidden="true"> \*/);
});

test('promptDialog danger: nút xác nhận màu nguy hiểm và không phải nút submit ⇒ Enter không xác nhận nhầm', () => {
  const out = html(h(D.DialogView, { req: prompt({ danger: true, initial: 'lý do đủ dài' }), top: true }));
  assert.match(out, /<button[^>]*class="[^"]*danger[^"]*"[^>]*type="button"|<button[^>]*type="button"[^>]*class="[^"]*danger/);
  assert.doesNotMatch(out, /type="submit"/);
});

// [2026-12-22 02:47 PM Johnny Chu - Chu Hoàng Anh] L1-15 — gửi form (Enter) không xác nhận hộp nguy hiểm; hộp thường vẫn xác nhận bằng Enter như cũ
test('L1-15 promptDialog / confirmDialog danger: gửi form (Enter) không xác nhận; không danger ⇒ Enter vẫn xác nhận', () => {
  assert.equal(D.submitConfirms({ kind: 'prompt', danger: true }), false);
  assert.equal(D.submitConfirms({ kind: 'confirm', danger: true }), false);
  assert.equal(D.submitConfirms({ kind: 'prompt' }), true);
  assert.equal(D.submitConfirms({ kind: 'confirm', danger: false }), true);
  assert.equal(D.submitConfirms({ kind: 'alert' }), true);
});

// [2026-12-22 05:21 PM Võ Hoàng] VFER-024 — tiêu điểm đầu của hộp không có ô nhập: nút đánh dấu `data-dialog-autofocus` (đóng góp)
test('VFER-024 tiêu điểm đầu: hộp thường ở nút đồng ý (Enter đồng ý ngay), hộp nguy hiểm ở nút Huỷ, hộp báo ở nút Đóng — chỉ một nút được đánh dấu', () => {
  const nut = (req) => [...html(h(D.DialogView, { req, top: true })).matchAll(/<button[^>]*>[^<]*<\/button>/g)].map((m) => m[0]);
  const dau = (req) => nut(req).filter((b) => /data-dialog-autofocus/.test(b)).map((b) => b.replace(/<[^>]+>/g, ''));
  assert.deepEqual(dau({ id: 91, kind: 'confirm', title: 'Lưu?', confirmLabel: 'Lưu', cancelLabel: 'Thôi' }), ['Lưu']);
  assert.deepEqual(dau({ id: 92, kind: 'confirm', title: 'Huỷ phiếu?', danger: true, confirmLabel: 'Huỷ phiếu', cancelLabel: 'Không' }), ['Không']);
  assert.deepEqual(dau({ id: 93, kind: 'alert', title: 'Xong', closeLabel: 'Đóng' }), ['Đóng']);
});
