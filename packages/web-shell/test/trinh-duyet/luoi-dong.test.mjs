// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 03:42 PM Võ Hoàng] VFER-024 (ADR-0025 D1) — chuyển chup/thu-luoi-dong.mjs sang thao tác THẬT: cùng kịch bản (VFER-009…012: phím đi dòng, ô tìm giữ tiêu điểm, cây, mở chi tiết, gộp ô),
//   nhưng bấm / phím / gõ đi qua CDP (Input.*) thay cho dispatchEvent; mỗi kiểm là một ca node:test để Sổ bằng chứng đếm được.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chuanBi, CAU_NOI } from './bo-thu.mjs';

const KICH_BAN = `${CAU_NOI}
import { DataGrid, DataGridStyles } from '/dist/data-grid.js';
const h = React.createElement;
const log = []; const out = [];
const ok = (name, cond, got) => out.push({ name, kq: cond ? 'PASS' : 'FAIL', got: String(JSON.stringify(got)).slice(0, 120) });
const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)];
const activeRow = (root) => $(root + ' tr.bz-active td')?.textContent.replace(/[▸▾]/g, '') ?? null;
const PICK = Array.from({ length: 60 }, (_, i) => ({ id: 'm' + (i + 1), ten: 'Hàng ' + (i + 1) }));
const TREE = [{ id: 'a', p: null }, { id: 'a1', p: 'a' }, { id: 'a11', p: 'a1' }, { id: 'b', p: null }];
const rows = () => $$('#tree tbody tr.bz-grid-row td:first-child').map((t) => t.textContent.replace(/[▸▾]/g, ''));
let setPick;
function App() {
  const nav = React.useRef(null);
  const [pick, sp] = React.useState(PICK); setPick = sp;
  return h('div', null, h(DataGridStyles),
    h('input', { id: 'q', onKeyDown: (e) => nav.current?.(e) }),
    h('div', { id: 'pick' }, h(DataGrid, { rows: pick, columns: [{ key: 'ten', header: 'Tên' }], rowKey: (r) => r.id, maxHeight: '200px', navRef: nav, onRowActivate: (r) => log.push(r.id) })),
    h('div', { id: 'tree' }, h(DataGrid, { rows: TREE, columns: [{ key: 'id', header: 'Mã' }], rowKey: (r) => r.id, tree: { parentKey: (r) => r.p } })),
    h('div', { id: 'detail' }, h(DataGrid, { rows: [{ k: '1', n: 'một' }], columns: [{ key: 'n', header: 'Tên' }], rowKey: (r) => r.k, onRowClick: () => log.push('row'), renderDetail: () => 'vì sao' })),
    h('div', { id: 'merge' }, h(DataGrid, { rows: [{ ct: 'P1', ch: 'x' }, { ct: 'P1', ch: 'y' }], columns: [{ key: 'ct', header: 'CT', mergeSame: true }, { key: 'ch', header: 'CH' }], rowKey: (r) => r.ch })));
}
localStorage.clear();
ReactDOM.createRoot(document.getElementById('app')).render(h(App));
try {
  await wait(200);
  $('#q').focus();
  await key('ArrowDown'); await key('ArrowDown');
  ok('ô tìm giữ tiêu điểm, mũi tên đi dòng', document.activeElement.id === 'q' && activeRow('#pick') === 'Hàng 2', [document.activeElement.id, activeRow('#pick')]);
  const home = await key('Home');
  ok('ô tìm giữ phím Home cho con trỏ chữ', !home.defaultPrevented && activeRow('#pick') === 'Hàng 2', activeRow('#pick'));
  await key('Enter');
  ok('Enter chọn dòng đang đứng', log.join() === 'm2', log);
  for (let i = 0; i < 4; i++) await key('PageDown');
  const wrap = $('#pick .bz-grid-wrap'); const row = $('#pick tr.bz-active').getBoundingClientRect(); const box = wrap.getBoundingClientRect();
  ok('dòng đang chọn được cuộn vào khung', wrap.scrollTop > 0 && row.top >= box.top && row.bottom <= box.bottom + 1, [wrap.scrollTop, Math.round(row.top - box.top), Math.round(box.bottom - row.bottom)]);
  setPick(PICK.slice(0, 3)); await wait(120);
  ok('dòng đang đứng bị lọc mất ⇒ bỏ chọn', activeRow('#pick') === null, activeRow('#pick'));
  setPick(PICK); await wait(120);
  ok('dòng quay lại không tự nhảy về', activeRow('#pick') === null, activeRow('#pick'));

  const table = $('#tree table'); table.focus();
  await key('ArrowDown'); await key('ArrowRight');
  ok('cây: → mở nút', rows().join() === 'a,a1,b', rows());
  await key('ArrowRight'); await key('ArrowRight'); await key('ArrowRight');
  ok('cây: → vào con, mở tiếp, xuống cháu', rows().join() === 'a,a1,a11,b' && activeRow('#tree') === 'a11', [rows(), activeRow('#tree')]);
  ok('cây: tiêu điểm giữ ở bảng, aria-activedescendant trỏ dòng đang đứng', document.activeElement === table && $('#tree tr.bz-active').id === table.getAttribute('aria-activedescendant'), table.getAttribute('aria-activedescendant'));
  await key('ArrowLeft'); await key('ArrowLeft');
  ok('cây: ← về cha rồi đóng', rows().join() === 'a,a1,b' && activeRow('#tree') === 'a1', [rows(), activeRow('#tree')]);

  log.length = 0;
  const tg = $('#detail .bz-grid-toggle'); tg.focus(); await click(tg);
  ok('chi tiết: mở, không kích hoạt bấm dòng, tiêu điểm ở lại nút', $('#detail .bz-grid-detail')?.textContent === 'vì sao' && log.length === 0 && document.activeElement === $('#detail .bz-grid-toggle'), [log, document.activeElement.className]);

  const cells = $$('#merge td[data-col="ct"]');
  ok('gộp ô: một ô cao hai dòng, ô bị che không chiếm chỗ', cells[0].rowSpan === 2 && getComputedStyle(cells[1]).display === 'none' && cells[0].getBoundingClientRect().height > 1.5 * $('#merge td[data-col="ch"]').getBoundingClientRect().height, [cells[0].rowSpan, getComputedStyle(cells[1]).display]);
} catch (e) { out.push({ name: 'lỗi kịch bản', kq: 'FAIL', got: String(e && e.stack || e).slice(0, 300) }); }
window.__kq = out;
`;

const mt = await chuanBi(import.meta.url, { luoi: KICH_BAN });

if (mt) {
  const kq = await mt.chayKichBan('luoi');
  for (const k of kq) test(k.name, () => assert.equal(k.kq, 'PASS', `nhận: ${k.got}`));
  test('trang không có lỗi JavaScript', () => assert.deepEqual(mt.loiTrang, []));
}
