// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 12:26 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3b — thử TƯƠNG TÁC THẬT của DataGrid trong trình duyệt (Edge headless):
//   gõ ô lọc, lọc số, bỏ lọc, phễu lọc nhanh, bấm dòng, ẩn cột (nhớ vào localStorage). Không phải test của `pnpm test` (cần Edge); chỉ đọc, không ghi gì ngoài thư mục tạm.
//
//   pnpm --filter @bizcity/web-shell build && node packages/web-shell/test/chup/thu-bang-luoi.mjs
//   EDGE="C:/…/msedge.exe" node …   # Edge khác mặc định; không có Edge ⇒ SKIP (không phải PASS)
// Cách chạy: máy chủ HTTP tạm phát dist/ + React UMD (importmap: 'react' ⇒ window.React, 'react/jsx-runtime' ⇒ lớp mỏng trên createElement).
import { createServer } from 'node:http';
import { existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const pkg = path.resolve(here, '../..');
const edge = process.env.EDGE ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
if (!existsSync(edge)) { console.log('SKIP: không có Edge — chưa thử tương tác'); process.exit(0); }

const PAGE = `<!doctype html><meta charset="utf-8">
<script src="/umd/react.js"></script><script src="/umd/react-dom.js"></script>
<script type="importmap">{"imports":{"react":"/shim/react.js","react/jsx-runtime":"/shim/jsx.js"}}</script>
<div id="app"></div><pre id="kq"></pre>
<script type="module">
import { DataGrid, DataGridStyles } from '/dist/data-grid.js';
const h = React.createElement;
const ROWS = [
  { so: 'PT01', khach: 'Hoa Mai', tien: 1500000, ngay: '2026-12-01' },
  { so: 'PT02', khach: 'Hoà Bình', tien: 250000, ngay: '2026-12-02' },
  { so: 'PT03', khach: 'Đà Nẵng Xanh', tien: 40000, ngay: '2026-12-03' },
];
const COLS = [{ key: 'so', header: 'Số', type: 'code' }, { key: 'khach', header: 'Khách hàng' }, { key: 'tien', header: 'Số tiền', type: 'money', sum: true }, { key: 'ngay', header: 'Ngày', type: 'date' }];
const clicked = [];
localStorage.clear();
ReactDOM.createRoot(document.getElementById('app')).render(h(React.Fragment, null, h(DataGridStyles), h(DataGrid, { rows: ROWS, columns: COLS, rowKey: (r) => r.so, storageKey: 'thu', maxHeight: '400px', onRowClick: (r) => clicked.push(r.so) })));
const wait = (ms = 60) => new Promise((r) => setTimeout(r, ms));
const $ = (s) => document.querySelector(s); const $$ = (s) => [...document.querySelectorAll(s)];
const rows = () => $$('tbody tr.bz-grid-row').map((tr) => tr.querySelector('td').textContent);
const total = () => $('tfoot td.bz-num')?.textContent;
const type = async (label, v) => { const el = $('input[aria-label="Lọc: ' + label + '"]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, v); el.dispatchEvent(new Event('input', { bubbles: true })); await wait(); };
const click = async (el) => { el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true })); el.click(); await wait(); };
const out = [];
const ok = (name, cond, got) => out.push({ name, kq: cond ? 'PASS' : 'FAIL', got: JSON.stringify(got).slice(0, 120) });
try {
  await wait(150);
  ok('vẽ 3 dòng, tổng 1.790.000', rows().length === 3 && total() === '1.790.000', [rows(), total()]);
  await type('Khách hàng', 'hoa');
  ok('gõ "hoa" (không dấu) ⇒ Hoa Mai + Hoà Bình; đếm 2 / 3', rows().join() === 'PT01,PT02' && $('.bz-grid-count').textContent.startsWith('2 / 3'), [rows(), $('.bz-grid-count').textContent]);
  ok('dòng tổng cộng theo dòng đang hiện', total() === '1.750.000', total());
  await type('Số tiền', '>300000');
  ok('thêm lọc số ">300000" ⇒ PT01', rows().join() === 'PT01', rows());
  await click([...document.querySelectorAll('.bz-grid-tools button')].find((b) => b.textContent === 'Bỏ lọc, sắp xếp'));
  ok('Bỏ lọc ⇒ đủ 3 dòng, ô lọc trống', rows().length === 3 && $('input[aria-label="Lọc: Khách hàng"]').value === '', rows());
  await click($('button[aria-label="Lọc nhanh theo giá trị: Khách hàng"]'));
  const opts = $$('.bz-grid-picker .bz-grid-picker-list label');
  ok('phễu mở hộp lọc nhanh với 3 giá trị', opts.length === 3, opts.map((l) => l.textContent));
  for (const l of opts) if (l.textContent.includes('Hoa Mai')) await click(l.querySelector('input'));
  await click([...document.querySelectorAll('.bz-grid-picker button')].find((b) => b.textContent === 'Đồng ý'));
  ok('bỏ tích Hoa Mai + Đồng ý ⇒ còn 2 dòng, phễu sáng', rows().join() === 'PT02,PT03' && !!$('.bz-grid-funnel.bz-on') && !$('.bz-grid-picker'), rows());
  await click($$('tbody tr.bz-grid-row')[0]);
  ok('bấm dòng ⇒ onRowClick + tô dòng đang chọn', clicked.join() === 'PT02' && $$('tbody tr.bz-grid-row')[0].classList.contains('bz-selected'), clicked);
  await click([...document.querySelectorAll('.bz-grid-tools button')].find((b) => b.textContent === 'Cột'));
  const ngay = $$('.bz-grid-drop label').find((l) => l.textContent.includes('Ngày'));
  await click(ngay.querySelector('input'));
  ok('ẩn cột Ngày ⇒ tiêu đề mất, nhớ vào localStorage bizcity.grid.thu', !$$('thead th').some((th) => th.textContent.startsWith('Ngày')) && JSON.parse(localStorage.getItem('bizcity.grid.thu') || '{}').hidden?.includes('ngay'), localStorage.getItem('bizcity.grid.thu'));
} catch (e) { out.push({ name: 'lỗi kịch bản', kq: 'FAIL', got: String(e && e.message || e) }); }
document.getElementById('kq').textContent = 'KQ' + JSON.stringify(out) + 'KQ';
</script>`;

const files = {
  '/': ['text/html', () => PAGE],
  '/umd/react.js': ['text/javascript', () => readFileSync(path.join(pkg, 'node_modules/react/umd/react.development.js'))],
  '/umd/react-dom.js': ['text/javascript', () => readFileSync(path.join(pkg, 'node_modules/react-dom/umd/react-dom.development.js'))],
  '/shim/react.js': ['text/javascript', () => 'const R = window.React; export default R; export const { createElement, createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useCallback, Fragment, isValidElement } = R;'],
  '/shim/jsx.js': ['text/javascript', () => 'const R = window.React; export const Fragment = R.Fragment; export function jsx(t, p, k) { return R.createElement(t, k === undefined ? p : { ...p, key: k }); } export const jsxs = jsx;'],
};
const server = createServer((req, res) => {
  const u = req.url.split('?')[0];
  if (u.startsWith('/dist/')) {
    const f = path.join(pkg, u);
    if (!f.startsWith(path.join(pkg, 'dist')) || !existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(readFileSync(f));
  }
  const x = files[u];
  if (!x) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': `${x[0]}; charset=utf-8` }); res.end(x[1]());
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const port = server.address().port;
const tmp = mkdtempSync(path.join(tmpdir(), 'bang-luoi-'));
const dom = await new Promise((resolve) => {
  const p = spawn(edge, ['--headless=new', '--disable-gpu', '--no-first-run', `--user-data-dir=${tmp}`, '--virtual-time-budget=8000', '--dump-dom', `http://127.0.0.1:${port}/`]);
  let s = ''; p.stdout.on('data', (d) => { s += d; }); p.on('close', () => resolve(s));
});
server.close();
const m = /KQ(\[.*\])KQ/s.exec(dom);
if (!m) { console.log('FAIL: không đọc được kết quả từ trình duyệt'); if (process.env.DEBUG) console.log(dom.slice(0, 3000)); process.exit(1); }
const kq = JSON.parse(m[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>'));
console.table(kq);
const fail = kq.filter((x) => x.kq !== 'PASS').length;
console.log(fail ? `FAIL: ${fail}/${kq.length}` : `PASS: ${kq.length}/${kq.length} tương tác trong Edge headless`);
process.exitCode = fail ? 1 : 0;
