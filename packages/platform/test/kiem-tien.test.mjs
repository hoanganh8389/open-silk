// [2026-11-29 11:17 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-8 — máy kiểm tĩnh tools/kiem-tien.mjs chạy thật trên repo giả: bắt làm tròn tiền bằng Math.* / toFixed,
// hàm chia tiền tự viết, parseFloat trên tiền, ép tiền sang số thực trong SQL; KHÔNG bắt chỗ đúng (roundMoney, allocate từ module-sdk, chữ "TICKET", chú thích,
// dòng có lý do bỏ qua); mỗi dòng báo đủ để sửa: mã luật · tệp:dòng · dòng mã · cách sửa; --check có vi phạm ⇒ thoát 1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-tien.mjs', import.meta.url));
const run = (dir, ...a) => spawnSync(process.execPath, [TOOL, '--goc', dir, '--duoi', 'src', ...a], { encoding: 'utf8' });

function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'kiem-tien-'));
  for (const [f, body] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), body); }
  return dir;
}

test('bắt đủ bốn loại sai, báo tệp:dòng + mã luật + cách sửa; --check ⇒ thoát 1', () => {
  const dir = repo({
    'src/don.ts': [
      'export function tinh(price: number, qty: number) {',
      '  const amount = Math.round(price * qty * 100) / 100;',
      '  const total = (amount * 1.1).toFixed(2);',
      '  const dongia = parseFloat(input.price);',
      '  return { amount, total, dongia };',
      '}',
      'export function chiaTien(total: number, n: number) { return []; }',
      "const q = sql`SELECT sum(total)::float8 AS total FROM don`;",
    ].join('\n'),
  });
  try {
    const r = run(dir, '--check');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.split('\n').filter((l) => l.includes(' ✗ '));
    assert.deepEqual(lines.map((l) => `${l.split(' ')[0]} ${l.split(' ')[2]}`), [
      'SC-STD-5.round src/don.ts:2', 'SC-STD-5.round src/don.ts:3', 'R-MONEY-8.parse src/don.ts:4', 'SC-STD-5.splitter src/don.ts:7', 'R-MONEY-8.sql-float src/don.ts:8',
    ]);
    assert.ok(lines.every((l) => / — .+ \(docs\/R-MONEY\.md\)$/.test(l)), 'mỗi dòng có cách sửa + trỏ luật');
    assert.match(lines[0], /dùng roundMoney/);
    assert.match(lines[3], /"chiaTien".+allocate/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('không báo nhầm: roundMoney / allocate dùng chung, chữ TICKET, chú thích, dòng bỏ qua có lý do, tệp test', () => {
  const dir = repo({
    'src/dung.ts': [
      "import { allocate, roundMoney } from '@bizcity/module-sdk';",
      'export const amount = roundMoney(price * qty);',
      'export function chiaPhi(total: number) { return allocate(total, [1, 1]); }',
      'const exp = Math.floor(Date.now() / 1000) + APP_TICKET_TTL_SECONDS;',
      '// Math.round(amount) — chú thích, không phải mã',
      '/* parseFloat(price) trong khối chú thích */',
      'const pct = Math.round(amount / total * 100); // kiem-tien: bỏ qua — phần trăm hiển thị, không phải tiền',
    ].join('\n'),
    'src/__tests__/x.test.ts': 'const amount = Math.round(1.5);',
  });
  try {
    const r = run(dir, '--check');
    assert.equal(r.status, 0, r.stdout);
    assert.match(r.stdout, /0 vi phạm/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('lõi: không có vi phạm mới so với sổ nợ (docs/scoreboard/tien.json)', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /miễn: packages\/contracts\/src\/money\.ts — thư viện tiền/);
});

// [2026-12-10 08:50 PM Johnny Chu - Chu Hoàng Anh] L-135 (DK-080 D11) — Number(<tiền>) và +<tiền> (đúng dạng lỗi L-20) bị bắt; cộng hai ngôi, Number() trên trường không phải tiền, dòng bỏ qua có lý do thì không.
test('L-135: bắt Number(<tiền>) / +<tiền>, không bắt cộng hai ngôi hay Number() trên trường khác', () => {
  const dir = repo({
    'src/sai.ts': [
      'export const a = Number(row.so_tien).toLocaleString();',
      'export const b = +row.amount;',
      'export const c = { total: Number(r.total) };',
    ].join('\n'),
    'src/dung.ts': [
      'export const v = Number(r.version);',
      'export const s = price + amount;',
      'export const n = Number(meta.total); // kiem-tien: bỏ qua — số bản ghi, không phải tiền',
      'let i = 0; i += 1;',
    ].join('\n'),
  });
  try {
    const r = run(dir, '--check');
    assert.equal(r.status, 1, r.stdout + r.stderr);
    const lines = r.stdout.split('\n').filter((l) => l.includes(' ✗ '));
    assert.deepEqual(lines.map((l) => `${l.split(' ')[0]} ${l.split(' ')[2]}`), [
      'R-MONEY-8.number src/sai.ts:1', 'R-MONEY-8.number src/sai.ts:2', 'R-MONEY-8.number src/sai.ts:3',
    ]);
    assert.match(lines[0], /decimalFromDb/);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
