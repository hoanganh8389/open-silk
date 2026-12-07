// [2026-12-03 08:06 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP M4 (gốc GD) — máy kiểm tools/kiem-css.mjs: gói thật đạt; CSS giả bắt màu cứng / màu dự phòng (L-24),
//   lớp không tiền tố (L-26), lớp trần ở hai hằng (L-99, L-133), trang dùng màn ui-kit mà thiếu UiKitStyles (L-124); không bắt nhầm lớp phụ trong phạm vi bz- và hằng con.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-css.mjs', import.meta.url));
const K = await import(new URL('../../../tools/kiem-css.mjs', import.meta.url).href);
const rules = (found) => found.map((f) => `${f.rule} ${f.what}`);

test('gói thật (packages/web-shell/dist + examples/web) đạt --check', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /mới 0 — ĐẠT/);
});

test('bắt: màu cứng và màu dự phòng (L-24), lớp không tiền tố (L-26), lớp trần ở hai hằng (L-99 / L-133), trang thiếu UiKitStyles (L-124)', () => {
  const found = K.scan({
    A_CSS: '.bz-a{color:#fff}.bz-b{color:var(--x, #000)}.bar{display:flex}.bz-mono{font-family:var(--font-mono)}',
    B_CSS: '@media (max-width:640px){.sheet .x{margin:0}}.bz-mono{font-size:var(--fs-xs)}',
    TOKENS_CSS: ':root{--x:#123456}',
  }, { 'examples/web/a.mjs': "import { SyncPeers } from '@bizcity/web-shell/sync-peers.js';" });
  const r = rules(found);
  assert.ok(r.some((x) => /^CSS-1\.mau \.bz-a \{ #fff \}/.test(x)), r.join('\n'));
  assert.ok(r.some((x) => /^CSS-1\.mau \.bz-b \{ #000 \}/.test(x)), 'màu dự phòng var(--x, #000)');
  assert.ok(r.includes('CSS-2.tien-to .bar') && r.includes('CSS-2.tien-to .sheet') && r.includes('CSS-2.tien-to .x'), 'kể cả trong @media');
  assert.ok(r.includes('CSS-3.tran-trung .bz-mono'));
  assert.ok(r.includes('CSS-4.thieu-ui-kit vẽ màn dựng bằng ui-kit'));
  assert.ok(!r.some((x) => /TOKENS_CSS/.test(x)) && !found.some((f) => f.where === 'TOKENS_CSS'), 'TOKENS_CSS là nguồn màu');
});

test('không bắt nhầm: lớp phụ trong bộ chọn có bz-, lớp đã vào phạm vi màn, hằng nằm trọn trong hằng khác, trang có UiKitStyles', () => {
  const PIN = '.bz-pin{display:flex}';
  const found = K.scan({
    MAIL_CSS: '.bz-mail-dir.in{color:var(--info)}.bz-mail-box em.w{background:var(--warning-soft)}.bz-mail .bz-mono{font-size:var(--fs-xs)}',
    PEER_CSS: '.bz-peers .bz-mono{font-size:var(--fs-xs)}',
    PIN_CSS: PIN, UI_KIT_CSS: `.bz-btn{height:36px}${PIN}`,
  }, { 'examples/web/b.mjs': "import { SyncPeers } from '@bizcity/web-shell/sync-peers.js'; import { UiKitStyles } from '@bizcity/web-shell/ui-kit.js';" });
  assert.deepEqual(rules(found), []);
});

test('CLI trên dist giả: phát hiện mới ⇒ thoát 1; đã ghi sổ nợ ⇒ không chặn', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'kiem-css-')); const dist = path.join(dir, 'dist'); mkdirSync(dist);
  writeFileSync(path.join(dist, 'x.js'), "export const X_CSS = '.vd{color:#f00}';\n");
  const no = path.join(dir, 'no.json'); writeFileSync(no, '{"debts":[]}');
  const args = [TOOL, '--dist', dist, '--vi-du', path.join(dir, 'khong-co'), '--no', no];
  const r = spawnSync(process.execPath, [...args, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 1); assert.match(r.stdout, /CSS-1\.mau ✗ MỚI X_CSS/); assert.match(r.stdout, /CSS-2\.tien-to ✗ MỚI X_CSS: \.vd/);
  assert.equal(spawnSync(process.execPath, [...args, '--ghi', '--cho-phep-tang'], { encoding: 'utf8' }).status, 0);
  assert.equal(spawnSync(process.execPath, [...args, '--check'], { encoding: 'utf8' }).status, 0, 'đã ghi sổ nợ');
});
