// [2026-12-03 08:08 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M3 — trả nợ "đã sửa mà chưa có test" của nhóm giao diện / app mẫu (L-07, L-22, L-23, L-25).
//   Mỗi ca giữ đúng chỗ đã sửa: quay lại mã cũ thì ca đỏ. Lỗi trình bày vẫn cần ảnh mã thật; các ca này chặn phần đo được bằng CSS / môi trường.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

const { INSPECTOR_CSS } = await import('../dist/inspector-css.js');
const { DASHBOARD_CSS } = await import('../dist/dashboard-css.js');
const rules = (css, sel) => [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1].split(',').map((s) => s.trim()).includes(sel)).map((m) => m[2]).join(';');

test('L-07: app mẫu không đặt DATA_DIR ⇒ tệp lõi ghi ra thư mục tạm, không vào cây git', () => {
  const env = { ...process.env }; delete env.DATA_DIR;
  const app = new URL('../../../examples/app.mjs', import.meta.url).href;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', `await import(${JSON.stringify(app)}); console.log('DATA_DIR=' + process.env.DATA_DIR); process.exit(0);`], { encoding: 'utf8', env, timeout: 60000 });
  assert.equal(r.status, 0, r.stderr);
  const dir = /DATA_DIR=(.*)/.exec(r.stdout)?.[1]?.trim() ?? '';
  assert.ok(path.resolve(dir).startsWith(path.resolve(tmpdir())), `DATA_DIR=${dir}`);
  assert.ok(!path.resolve(dir).startsWith(path.resolve(new URL('../../..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'))), 'không nằm trong repo');
});

test('L-22: lưới Bàn soi không có hàng cao 0 cho phần tử ẩn (phần tử display:none không chiếm hàng ⇒ lệch một hàng)', () => {
  const rows = [...INSPECTOR_CSS.matchAll(/grid-template-rows:\s*([^;}]+)/g)].map((m) => m[1].trim());
  assert.ok(rows.length > 0);
  for (const r of rows) assert.ok(!/(^|\s)0(px)?(\s|$)/.test(r), `grid-template-rows: ${r}`);
});

test('L-23: lưới Bàn soi co theo màn hẹp — cột minmax(0,1fr) và con có min-width:0 (không tràn ngang trên điện thoại)', () => {
  assert.match(INSPECTOR_CSS, /grid-template-columns:minmax\(0,1fr\)/);
  assert.match(INSPECTOR_CSS, /min-width:0/);
  assert.ok(!/grid-template-columns:\s*1fr\b/.test(INSPECTOR_CSS), 'cột 1fr trần giãn theo nội dung');
});

test('L-25: cột biểu đồ và nhãn ở hai vùng riêng; nhãn không tràn khỏi thẻ', () => {
  assert.match(rules(DASHBOARD_CSS, '.bz-bar'), /flex-direction:column/);
  assert.match(rules(DASHBOARD_CSS, '.bz-bar'), /min-width:0/);
  assert.match(rules(DASHBOARD_CSS, '.bz-bar-fill'), /flex:1/, 'cột chiếm vùng riêng, co giãn');
  assert.match(rules(DASHBOARD_CSS, '.bz-bar small'), /overflow:hidden.*text-overflow:ellipsis|text-overflow:ellipsis.*overflow:hidden/, 'nhãn cắt bằng dấu …');
});
