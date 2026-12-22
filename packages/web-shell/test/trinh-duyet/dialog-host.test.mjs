// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:38 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — DialogHost bằng phím và chuột thật: tiêu điểm, bẫy Tab, Esc, Enter, nền, hộp lồng trên Modal, cây trợ năng.
// [2026-12-22 05:17 PM Võ Hoàng] VFER-024 — 2 ca theo bản sửa: hộp thường mở với tiêu điểm ở nút đồng ý (Enter đồng ý ngay), hộp nguy hiểm ở nút Huỷ (Enter = huỷ, an toàn) (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chuanBi, VE } from './bo-thu.mjs';

const KICH_BAN = `${VE}
import { DialogHost, DialogStyles, confirmDialog, promptDialog } from '/dist/dialog-host.js';
import { Modal } from '/dist/form-kit.js';
import { UiKitStyles } from '/dist/ui-kit.js';
window.kq = {};
window.hoi = (ten, p) => { window.kq[ten] = 'chờ'; p.then((v) => { window.kq[ten] = v; }); };
window.confirmDialog = confirmDialog; window.promptDialog = promptDialog;
function App() {
  const [modal, setModal] = React.useState(false);
  window.moModal = () => setModal(true);
  window.modalDong = 0;
  return h('div', null, h(UiKitStyles, {}), h(DialogStyles), h(DialogHost),
    h('button', { id: 'mo' }, 'Mở hộp'),
    modal && h(Modal, { title: 'Phiếu', onClose: () => { window.modalDong++; setModal(false); } }, h('input', { id: 'o-modal', 'aria-label': 'Ô trong phiếu' })));
}
ve(h(App));`;

const mt = await chuanBi(import.meta.url, { hop: KICH_BAN });

if (mt) {
  const dangMo = (t) => t.eval('document.querySelectorAll(".bz-dlg-layer").length');
  const tieuDiem = (t) => t.eval('(() => { const a = document.activeElement; if (!a) return null; if (a.hasAttribute("data-dialog-title")) return "tieu-de"; return a.id || a.textContent.trim() || a.tagName; })()');

  test('xác nhận nguy hiểm: tiêu điểm ở nút Huỷ, Esc thật không đóng, Tab bị giữ trong hộp, Huỷ trả false và trả tiêu điểm về nút mở', async () => {
    const t = await mt.mo('hop');
    await t.bam('#mo');
    await t.eval('hoi("a", confirmDialog({ title: "Huỷ phiếu PX-1?", danger: true, confirmLabel: "Huỷ phiếu", cancelLabel: "Không" }))');
    await t.cho('document.querySelector("[role=alertdialog]")');
    assert.equal(await tieuDiem(t), 'Không', 'hộp nguy hiểm mở với tiêu điểm ở nút ít hại nhất (WAI-ARIA alertdialog)');
    await t.phim('Escape');
    assert.equal(await dangMo(t), 1, 'Esc không được đóng xác nhận nguy hiểm');
    assert.equal(await t.eval('kq.a'), 'chờ');
    const thuTu = [];
    for (let i = 0; i < 3; i++) { await t.phim('Tab'); thuTu.push(await tieuDiem(t)); }
    assert.deepEqual(thuTu, ['Huỷ phiếu', 'Không', 'Huỷ phiếu'], 'Tab chỉ đi vòng trong hộp');
    await t.phim('Tab', { shift: true });
    assert.equal(await tieuDiem(t), 'Không', 'Shift+Tab đi ngược');
    await t.phim('Enter');
    await t.cho('kq.a !== "chờ"');
    assert.equal(await t.eval('kq.a'), false);
    assert.equal(await tieuDiem(t), 'mo', 'tiêu điểm về nút đã mở hộp');
  });

  // phát hiện khi chạy phím thật (22/12): hộp mở với tiêu điểm ở tiêu đề (h3), Enter trên tiêu đề không gửi form ⇒ phải Tab tới nút rồi mới Enter. Đã sửa: tiêu điểm đầu ở nút đồng ý.
  test('xác nhận thường: Enter ngay khi hộp vừa mở thì đồng ý', async () => {
    const t = await mt.mo('hop');
    await t.eval('hoi("x", confirmDialog({ title: "Lưu bản nháp?", confirmLabel: "Lưu" }))');
    await t.cho('document.querySelector("[role=alertdialog]")');
    assert.equal(await tieuDiem(t), 'Lưu', 'tiêu điểm đầu ở nút đồng ý');
    await t.phim('Enter');
    await t.cho('kq.x !== "chờ"', 1000);
    assert.equal(await t.eval('kq.x'), true);
  });

  test('xác nhận thường: Tab vòng về nút đồng ý rồi Enter thì đồng ý; bấm nền đóng và trả false', async () => {
    const t = await mt.mo('hop');
    await t.eval('hoi("b", confirmDialog({ title: "Lưu bản nháp?" }))');
    await t.cho('document.querySelector("[role=alertdialog]")');
    await t.phim('Tab'); await t.phim('Tab');
    await t.phim('Enter');
    await t.cho('kq.b !== "chờ"');
    assert.equal(await t.eval('kq.b'), true);
    await t.eval('hoi("c", confirmDialog({ title: "Đổi kho?" }))');
    await t.cho('document.querySelector("[role=alertdialog]")');
    await t.gui('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 5, button: 'left', buttons: 1, clickCount: 1 });
    await t.gui('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', buttons: 0, clickCount: 1 });
    await t.cho('kq.c !== "chờ"');
    assert.equal(await t.eval('kq.c'), false);
  });

  test('ô hỏi bắt buộc: con trỏ vào ô, Enter khi trống không gửi, gõ chữ thật rồi Enter trả chữ đã cắt khoảng trắng', async () => {
    const t = await mt.mo('hop');
    await t.eval('hoi("d", promptDialog({ title: "Lý do", label: "Lý do huỷ", required: true }))');
    await t.cho('document.activeElement && document.activeElement.tagName === "INPUT"');
    await t.phim('Enter');
    assert.equal(await t.eval('kq.d'), 'chờ', 'thiếu chữ thì không gửi');
    await t.go('  khách đổi ý ');
    await t.phim('Enter');
    await t.cho('kq.d !== "chờ"');
    assert.equal(await t.eval('kq.d'), 'khách đổi ý');
  });

  test('ô hỏi nguy hiểm: đã gõ chữ thì Enter và Esc đều không xác nhận, chỉ nút mới xác nhận (L1-15)', async () => {
    const t = await mt.mo('hop');
    await t.eval('hoi("e", promptDialog({ title: "Xoá vĩnh viễn?", label: "Gõ XOA", danger: true, confirmLabel: "Xoá" }))');
    await t.cho('document.activeElement && document.activeElement.tagName === "INPUT"');
    await t.go('XOA');
    await t.phim('Enter');
    await t.phim('Escape');
    assert.equal(await t.eval('kq.e'), 'chờ');
    assert.equal(await dangMo(t), 1);
    await t.bam('.bz-dlg-layer .bz-btn-danger, .bz-dlg-layer footer button:last-child');
    await t.cho('kq.e !== "chờ"');
    assert.equal(await t.eval('kq.e'), 'XOA');
  });

  test('hộp hỏi mở trên Modal: Esc chỉ đóng hộp trên cùng, Modal phía sau còn nguyên và lấy lại tiêu điểm', async () => {
    const t = await mt.mo('hop');
    await t.eval('moModal()');
    await t.cho('document.querySelector("#o-modal")');
    await t.bam('#o-modal');
    await t.eval('hoi("f", promptDialog({ title: "Ghi chú", label: "Ghi chú" }))');
    await t.cho('document.activeElement && document.activeElement.closest(".bz-dlg-layer")');
    await t.phim('Escape');
    await t.cho('kq.f !== "chờ"');
    assert.equal(await t.eval('kq.f'), null);
    assert.equal(await t.eval('modalDong'), 0, 'Modal không bị đóng theo');
    assert.equal(await tieuDiem(t), 'o-modal');
  });

  test('cây trợ năng: hộp xác nhận là alertdialog có tên = tiêu đề, hai nút có tên', async () => {
    const t = await mt.mo('hop');
    await t.eval('hoi("g", confirmDialog({ title: "Duyệt phiếu PN-7?", confirmLabel: "Duyệt", cancelLabel: "Để sau" }))');
    await t.cho('document.querySelector("[role=alertdialog]")');
    const cay = await t.cayTroNang();
    assert.ok(cay.some((n) => n.role === 'alertdialog' && n.name === 'Duyệt phiếu PN-7?'), JSON.stringify(cay.filter((n) => /dialog/.test(n.role))));
    for (const ten of ['Duyệt', 'Để sau']) assert.ok(cay.some((n) => n.role === 'button' && n.name === ten), `thiếu nút ${ten}`);
    assert.deepEqual(mt.loiTrang, []);
  });
}
