// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:57 PM Võ Hoàng] VFER-024 (ADR-0025 D4) — so ảnh: bộ đếm điểm lệch tự kiểm (giống ⇒ 0, tô một ô ⇒ đúng số điểm) và ba ảnh mốc nhỏ (hộp xác nhận, đầu phiếu, đính kèm). Chỉ cảnh báo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chuanBi, VE } from './bo-thu.mjs';
import { demLech, dungLuongMoc, soVoiMoc, TRAN_CA_THU_MUC } from './so-anh.mjs';

const KICH_BAN = `${VE}
import { DocumentHeader, AttachmentPanel, DocumentKitStyles } from '/dist/document-kit.js';
import { DialogHost, DialogStyles, confirmDialog } from '/dist/dialog-host.js';
import { UiKitStyles } from '/dist/ui-kit.js';
window.confirmDialog = confirmDialog;
ve(h('div', { style: { padding: '16px', width: '560px' } }, h(UiKitStyles, {}), h(DialogStyles), h(DocumentKitStyles), h(DialogHost),
  h('div', { id: 'dau' }, h(DocumentHeader, { type: 'Phiếu nhập kho', code: 'PN-0007', statuses: [{ label: 'Chờ duyệt', tone: 'info' }], facts: [{ label: 'Chi nhánh', value: 'Cửa hàng mẫu' }, { label: 'Ngày', value: '22/12/2026' }] })),
  h('div', { id: 'tep', style: { marginTop: '16px' } }, h(AttachmentPanel, { items: [{ id: 't1', name: 'bien-ban-mau.pdf', size: 2048, canRemove: true }], onRemove: async () => {}, onUpload: async () => {} })),
  h('div', { id: 'o', style: { width: '40px', height: '40px', marginTop: '16px', background: '#fff' } })));`;

const mt = await chuanBi(import.meta.url, { anh: KICH_BAN }, { width: 800, height: 600 });

if (mt) {
  test('bộ đếm điểm lệch: ảnh với chính nó ⇒ 0; tô đỏ ô 10×10 ⇒ đúng 100 điểm', async () => {
    const t = await mt.mo('anh');
    const a = (await t.chup('#o')).toString('base64');
    assert.deepEqual(await demLech(t, a, a, 24), { lech: 0, tong: 1600 });
    await t.eval('(() => { const d = document.createElement("div"); d.style.cssText = "width:10px;height:10px;background:#f00"; document.getElementById("o").appendChild(d); })()');
    const b = (await t.chup('#o')).toString('base64');
    assert.deepEqual(await demLech(t, a, b, 24), { lech: 100, tong: 1600 });
  });

  test('ảnh mốc trong trần dung lượng (≤ 1 MB cả thư mục)', () => {
    assert.ok(dungLuongMoc() <= TRAN_CA_THU_MUC, `${dungLuongMoc()} byte`);
  });

  for (const [ten, sel, lam] of [
    ['dau-phieu', '#dau', null],
    ['dinh-kem', '#tep', null],
    ['hop-xac-nhan', '.bz-dialog', 'confirmDialog({ title: "Huỷ phiếu PN-0007?", body: "Phiếu đã duyệt sẽ ghi đảo.", danger: true, confirmLabel: "Huỷ phiếu", cancelLabel: "Không" })'],
  ]) {
    test(`so ảnh ${ten} với mốc (chỉ cảnh báo)`, async (t) => {
      const p = await mt.mo('anh');
      if (lam) { await p.eval(`void ${lam}`); await p.cho(`document.querySelector(${JSON.stringify(sel)})`); }
      await p.eval('document.activeElement && document.activeElement.blur()');
      const r = await soVoiMoc(p, ten, await p.chup(sel));
      t.diagnostic(`so ảnh ${ten}: ${r.trangThai}${r.tiLe !== undefined ? ` · lệch ${(r.tiLe * 100).toFixed(2)} %` : ''}`);
      assert.ok(['khop', 'canh-bao', 'chua-co-moc', 'da-ghi'].includes(r.trangThai));
    });
  }
}
