// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — chuyển chup/thu-vfer.mjs sang thao tác THẬT: cùng kịch bản (VFER-001…008: tiêu điểm, phím, hộp lồng nhau, sửa dòng, chọn phạm vi, xem nhanh, thẻ chứng từ),
//   nhưng bấm / phím / gõ đi qua CDP (Input.*) thay cho dispatchEvent; mỗi kiểm là một ca node:test để Sổ bằng chứng đếm được.
// [2026-12-22 05:21 PM Võ Hoàng] VFER-024 — hộp nguy hiểm mở với tiêu điểm ở nút Huỷ (sửa tiêu điểm đầu của hộp xác nhận) (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chuanBi, CAU_NOI } from './bo-thu.mjs';

const KICH_BAN = `${CAU_NOI}
import { DialogHost, DialogStyles, confirmDialog, promptDialog } from '/dist/dialog-host.js';
import { RowActionMenu } from '/dist/list-actions.js';
import { LineGrid } from '/dist/line-grid.js';
import { ScopeSelector } from '/dist/scope-selector.js';
import { QuickView, SplitPane } from '/dist/quick-view.js';
import { DocumentTabs, ValidationSummary } from '/dist/document-kit.js';
import { Modal } from '/dist/form-kit.js';
const h = React.createElement;
const log = []; const out = [];
const ok = (name, cond, got) => out.push({ name, kq: cond ? 'PASS' : 'FAIL', got: String(JSON.stringify(got)).slice(0, 120) });
const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)];
const NODES = [
  { id: 'r', code: 'VPT', name: 'Văn phòng', parentId: null, kind: 'branch', active: true },
  { id: 'a', code: 'HN', name: 'Hà Nội', parentId: 'r', kind: 'branch', active: true },
  { id: 'b', code: 'HCM', name: 'Sài Gòn', parentId: 'r', kind: 'branch', active: true },
];
const adapter = { loadTree: async () => NODES, loadWarehouses: async () => [{ id: 'k1', code: 'K1', name: 'Kho 1', parentId: 'a', kind: 'warehouse', active: true }] };
let lines = [{ k: '1', name: 'Đường', qty: 1 }]; let applied = null; let closedModal = 0; let seq = 1; let setId;
function App() {
  const [ls, setLs] = React.useState(lines); lines = ls;
  const [id, setActive] = React.useState(null); setId = setActive;
  const [modal, setModal] = React.useState(false);
  const [tab, setTab] = React.useState('a');
  return h('div', null, h(DialogStyles), h(DialogHost),
    h('button', { id: 'trigger' }, 'mở'),
    h('button', { id: 'open-modal', onClick: () => setModal(true) }, 'modal'),
    modal && h(Modal, { title: 'Phiếu', onClose: () => { closedModal++; setModal(false); } }, h('input', { id: 'in-modal' })),
    h(RowActionMenu, { row: 'PM1', actions: [{ id: 'view', label: 'Xem', run: (r) => log.push('view ' + r) }, { id: 'edit', label: 'Sửa', disabledWhen: () => true, run() {} }, { id: 'del', label: 'Huỷ', variant: 'danger', run: (r) => log.push('del ' + r) }] }),
    h('div', { id: 'grid' }, h(LineGrid, { lines: ls, onChange: setLs, rowKey: (l) => l.k, newLine: () => ({ k: String(++seq), name: '', qty: 0 }), columns: [{ key: 'name', header: 'Hàng', type: 'text' }, { key: 'qty', header: 'SL', type: 'qty' }] })),
    h(ScopeSelector, { adapter, value: { branchIds: [], warehouseIds: [], includeInactive: false }, onChange: (v) => { applied = v; } }),
    h('div', { style: { height: '300px' } }, h(SplitPane, { storageKey: 'thu', initial: 60 }, [h('div', { key: 1 }, 'trên'), h(QuickView, { key: 2, id, load: async (x) => { await wait(x === 'A' ? 250 : 20); return 'phiếu ' + x; }, render: (d) => h('p', { id: 'qv' }, d), debounce: 0 })])),
    h(ValidationSummary, { errors: { vat: 'sai' }, onShowTab: setTab }),
    h(DocumentTabs, { value: tab, onChange: setTab, tabs: [{ id: 'a', label: 'Hàng', content: h('input', { id: 'keep' }) }, { id: 'b', label: 'Thuế', content: h('input', { name: 'vat' }) }] }));
}
localStorage.clear();
ReactDOM.createRoot(document.getElementById('app')).render(h(App));
try {
  await wait(200);
  $('#trigger').focus();
  let answer; confirmDialog({ title: 'Huỷ phiếu?', danger: true }).then((v) => { answer = v; }); await wait();
  ok('hộp nguy hiểm nhận tiêu điểm ở nút Huỷ', document.activeElement === $$('[role="alertdialog"] button')[0], document.activeElement.textContent);
  await key('Escape');
  ok('Esc không đóng xác nhận nguy hiểm', !!$('[role="alertdialog"]') && answer === undefined, answer);
  await click($$('[role="alertdialog"] button')[0]);
  ok('Huỷ ⇒ false, tiêu điểm trả về nút đã mở', answer === false && document.activeElement.id === 'trigger', [answer, document.activeElement.id]);
  await click($('#open-modal')); $('#in-modal').focus();
  let text; promptDialog({ title: 'Lý do', label: 'Lý do', required: true }).then((v) => { text = v; }); await wait();
  ok('prompt đưa con trỏ vào ô nhập', document.activeElement.closest('.bz-dlg-layer') !== null && document.activeElement.tagName === 'INPUT', document.activeElement.tagName);
  await key('Escape');
  ok('Esc đóng hộp trên, Modal phía sau còn nguyên', text === null && closedModal === 0 && !!$('.bz-modal'), [text, closedModal]);
  await click($('.bz-modal-x'));

  await click($('.bz-rowmenu-btn'));
  ok('menu dòng: tiêu điểm mục đầu', document.activeElement.textContent === 'Xem', document.activeElement.textContent);
  await key('ArrowDown');
  ok('mũi tên xuống bỏ qua mục khoá', document.activeElement.textContent === 'Huỷ', document.activeElement.textContent);
  await click(document.activeElement);
  ok('mục danger hỏi trước khi chạy', !!$('[role="alertdialog"]') && log.length === 0, log);
  await click($$('[role="alertdialog"] button')[1]);
  ok('đồng ý ⇒ chạy đúng một lần', log.join() === 'del PM1', log);

  const name = $('#grid input[aria-label="Hàng dòng 1"]'); name.focus();
  await type(name, 'Đường cát'); await key('Escape');
  ok('lưới: Esc trả ô về giá trị cũ', lines[0].name === 'Đường' && name.value === 'Đường', [lines[0].name, name.value]);
  const qty = $('#grid input[aria-label="SL dòng 1"]'); qty.focus();
  await type(qty, '7'); await key('Escape'); await wait();
  ok('lưới: Esc trả cả ô số', lines[0].qty === 1 && qty.value.trim() === '1', [lines[0].qty, qty.value]);
  name.focus(); await key('Tab');
  ok('lưới: Tab sang ô số', document.activeElement === qty, document.activeElement.getAttribute('aria-label'));
  await key('Tab'); await wait(150);
  ok('lưới: Tab ở ô cuối thêm dòng và vào ô đầu dòng mới', lines.length === 2 && document.activeElement.getAttribute('aria-label') === 'Hàng dòng 2', [lines.length, document.activeElement.getAttribute('aria-label')]);
  await click($('#grid button[aria-label="Xoá dòng 1"]'));
  ok('lưới: xoá dòng 1 giữ dòng còn lại', lines.length === 1 && lines[0].k === '2', lines);

  const trigger = $('.bz-scope-sel > button'); trigger.focus(); await click(trigger); await wait(150);
  const item = (code) => $$('[role="treeitem"]').find((r) => r.querySelector('code').textContent === code);
  await click(item('HN'));
  ok('phạm vi: chọn một con ⇒ cha mixed', item('VPT').getAttribute('aria-checked') === 'mixed', item('VPT').getAttribute('aria-checked'));
  item('HN').focus(); await key('Escape');
  ok('phạm vi: Esc bỏ nháp, không áp dụng, tiêu điểm về nút', applied === null && !$('[role="tree"]') && document.activeElement === trigger, applied);
  await click(trigger); await wait(150);
  item('VPT').focus(); await key(' '); await click($('[data-act="apply"]'));
  ok('phạm vi: phím cách ở gốc ⇒ áp dụng đủ 3 chi nhánh', applied && applied.branchIds.length === 3, applied);

  setId('A'); await wait(30); setId('B'); await wait(400);
  ok('xem nhanh: đổi dòng nhanh không hiện dữ liệu dòng cũ', $('#qv')?.textContent === 'phiếu B', $('#qv')?.textContent);
  const sep = $('[role="separator"]'); sep.focus(); await key('ArrowDown');
  ok('khung chia: phím đổi cỡ và nhớ theo máy', sep.getAttribute('aria-valuenow') === '64' && localStorage.getItem('bizcity.split.thu') === '64', sep.getAttribute('aria-valuenow'));

  $('#keep').value = 'giữ';
  await click($('[data-jump="vat"]')); await wait(100);
  ok('tóm tắt lỗi mở đúng thẻ và đưa con trỏ vào ô', document.activeElement.getAttribute('name') === 'vat', document.activeElement.outerHTML);
  ok('đổi thẻ không mất dữ liệu', $('#keep').value === 'giữ', $('#keep').value);
} catch (e) { out.push({ name: 'lỗi kịch bản', kq: 'FAIL', got: String(e && e.stack || e).slice(0, 300) }); }
window.__kq = out;
`;

const mt = await chuanBi(import.meta.url, { vfer: KICH_BAN });

if (mt) {
  const kq = await mt.chayKichBan('vfer');
  for (const k of kq) test(k.name, () => assert.equal(k.kq, 'PASS', `nhận: ${k.got}`));
  test('trang không có lỗi JavaScript', () => assert.deepEqual(mt.loiTrang, []));
}
