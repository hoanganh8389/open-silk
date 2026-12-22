// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 05:20 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — DocumentHeader và AttachmentPanel trên trình duyệt thật: cây trợ năng của đầu phiếu, màn hẹp không tràn ngang,
//   gắn tệp thật (DOM.setFileInputFiles), báo tệp quá lớn / sai loại / máy chủ từ chối theo từng tệp, gỡ tệp phải xác nhận, Esc không gỡ. Dữ liệu minh hoạ.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { chuanBi, VE } from './bo-thu.mjs';

const KICH_BAN = `${VE}
import { DocumentHeader, AttachmentPanel, DocumentKitStyles } from '/dist/document-kit.js';
import { DialogHost, DialogStyles } from '/dist/dialog-host.js';
import { UiKitStyles } from '/dist/ui-kit.js';
window.taiLen = []; window.goBo = [];
const items0 = [{ id: 't1', name: 'hoa-don-mau.pdf', size: 2048, canRemove: true }, { id: 't2', name: 'anh-kho.png', size: 5 * 1048576 }];
function App() {
  const [items, setItems] = React.useState(items0);
  const onUpload = (file, progress) => new Promise((ok, loi) => {
    window.taiLen.push(file.name); progress(50);
    setTimeout(() => (file.name.startsWith('loi') ? loi(new Error('Máy chủ từ chối tệp')) : (setItems((x) => [...x, { id: file.name, name: file.name, size: file.size }]), ok())), 120);
  });
  const onRemove = async (id) => { window.goBo.push(id); setItems((x) => x.filter((i) => i.id !== id)); };
  return h('div', { style: { padding: '12px' } }, h(UiKitStyles, {}), h(DialogStyles), h(DocumentKitStyles), h(DialogHost),
    h(DocumentHeader, { type: 'Phiếu nhập kho', code: 'PN-0007', statuses: [{ label: 'Chờ duyệt', tone: 'info' }, { label: 'Thiếu hoá đơn', tone: 'warning' }],
      facts: [{ label: 'Chi nhánh', value: 'Cửa hàng mẫu' }, { label: 'Ngày', value: '22/12/2026' }, { label: 'Người lập', value: 'Người dùng thử' }] },
      h('button', { id: 'sau-dau' }, 'In phiếu')),
    h(DocumentHeader, { type: 'Phiếu chi' }),
    h('section', { id: 'tep' }, h(AttachmentPanel, { items, onUpload, onRemove, maxBytes: 200 * 1024, accept: ['application/pdf', 'image/*'] })));
}
ve(h(App));`;

const mt = await chuanBi(import.meta.url, { phieu: KICH_BAN });

if (mt) {
  const thuMuc = mkdtempSync(path.join(tmpdir(), 'bz-tep-'));
  after(() => rmSync(thuMuc, { recursive: true, force: true }));
  const tep = (ten, byte) => { const f = path.join(thuMuc, ten); writeFileSync(f, Buffer.alloc(byte, 1)); return f; };

  test('đầu phiếu: loại + mã là tiêu đề, phiếu chưa có mã hiện "Chứng từ mới", trạng thái và thông tin đọc được; nút sau đầu phiếu tới được bằng Tab', async () => {
    const t = await mt.mo('phieu');
    const cay = await t.cayTroNang();
    const tieuDe = cay.filter((n) => n.role === 'heading').map((n) => n.name);
    assert.deepEqual(tieuDe, ['PN-0007', 'Chứng từ mới']);
    for (const chu of ['Chờ duyệt', 'Thiếu hoá đơn', 'Cửa hàng mẫu', '22/12/2026']) assert.ok(cay.some((n) => n.name === chu), `thiếu "${chu}" trong cây trợ năng`);
    await t.phim('Tab');
    assert.equal(await t.eval('document.activeElement.id'), 'sau-dau');
  });

  test('đầu phiếu ở màn hẹp 360px: không tràn ngang', async () => {
    const t = await mt.mo('phieu');
    await t.coManHinh(360, 740, true);
    const r = await t.eval('[...document.querySelectorAll(".bz-doc-head")].map((e) => e.scrollWidth - e.clientWidth)');
    assert.ok(r.every((d) => d <= 1), `tràn ngang: ${r}`);
    assert.ok(await t.eval('document.documentElement.scrollWidth <= innerWidth + 1'), 'trang tràn ngang');
  });

  test('đính kèm: tệp hợp lệ tải lên và vào danh sách; quá lớn, sai loại, máy chủ từ chối báo riêng từng tệp và không gọi tải lên cho tệp sai', async () => {
    const t = await mt.mo('phieu');
    await t.ganTep('#tep input[type=file]', [tep('bien-ban.pdf', 1024), tep('qua-lon.pdf', 300 * 1024), tep('cai-dat.exe', 100), tep('loi-mang.pdf', 512)]);
    await t.cho('[...document.querySelectorAll("#tep li")].some((li) => li.textContent.includes("bien-ban.pdf") && !li.querySelector("progress"))');
    await t.cho('document.querySelectorAll("#tep [role=alert]").length === 3');
    const bao = await t.eval('[...document.querySelectorAll("#tep [role=alert]")].map((e) => e.closest("li").firstChild.textContent + " | " + e.textContent)');
    assert.deepEqual(bao.sort(), ['cai-dat.exe | Loại tệp không được nhận', 'loi-mang.pdf | Máy chủ từ chối tệp', 'qua-lon.pdf | Tệp quá lớn (tối đa 200 KB)']);
    assert.deepEqual((await t.eval('taiLen')).sort(), ['bien-ban.pdf', 'loi-mang.pdf'], 'tệp sai loại / quá lớn không được gửi');
    await t.bam('#tep [role=alert] + button');
    assert.equal(await t.eval('document.querySelectorAll("#tep [role=alert]").length'), 2, 'đóng được từng báo lỗi');
  });

  test('gỡ tệp: chỉ tệp được phép gỡ có nút; Enter trên nút mở xác nhận; Esc không gỡ; đồng ý bằng nút mới gỡ', async () => {
    const t = await mt.mo('phieu');
    assert.equal(await t.eval('document.querySelectorAll("#tep button[aria-label^=\'Gỡ tệp\']").length'), 1);
    await t.eval('document.querySelector("#tep button[aria-label=\'Gỡ tệp: hoa-don-mau.pdf\']").focus()');
    await t.phim('Enter');
    await t.cho('document.querySelector("[role=alertdialog]")');
    await t.phim('Escape');
    assert.equal(await t.eval('document.querySelectorAll("[role=alertdialog]").length'), 1, 'Esc không đóng xác nhận gỡ (nguy hiểm)');
    assert.deepEqual(await t.eval('goBo'), []);
    await t.bam('[role=alertdialog] footer button:last-child');
    await t.cho('goBo.length === 1');
    assert.deepEqual(await t.eval('goBo'), ['t1']);
    await t.cho('!document.querySelector("#tep li a, #tep li span") || ![...document.querySelectorAll("#tep li")].some((li) => li.textContent.includes("hoa-don-mau.pdf"))');
    assert.deepEqual(mt.loiTrang, []);
  });
}
