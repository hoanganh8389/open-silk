// [2026-12-06 08:25 PM Johnny Chu - Chu Hoàng Anh] S005-BX-2 (phần tra) / CLL-05a — tra lõi (tools/tim-loi.mjs): chỉ mục action / export / đầu mục CHANGELOG,
//   đường import đúng, mô tả bỏ dấu R-SIG, tìm bỏ dấu + tách camelCase, mọi từ phải có, từ tiếng Việt khớp mã tiếng Anh, CHANGELOG xếp sau mã;
//   trên lõi thật "registry" ra action core.meta.registry đầu tiên.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/tim-loi.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const T = await import(new URL('../../../tools/tim-loi.mjs', import.meta.url).href);

function core() {
  const dir = mkdtempSync(path.join(tmpdir(), 'tim-loi-'));
  const w = (f, s) => { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); };
  w('packages/plat/package.json', '{"name":"@bizcity/plat"}');
  w('packages/plat/src/core/importer.ts', [
    '// [2026-01-01 10:00 AM Johnny Chu - Chu Hoàng Anh] X-1 — dấu',
    '// Chạy thử một tệp nhập trước khi ghi.',
    'export async function dryRunImport(rows: unknown[]) { return rows; }',
    '/** Hàng đợi việc nhập nền. */',
    'export const importQueue = [];',
    'export interface ImportJob { id: string }',
    'export const importAction = defineAction({',
    "  id: 'core.import.start', title: 'Bắt đầu nhập', permission: 'x',",
    '});',
  ].join('\n'));
  w('packages/plat/src/index.ts', 'export function registerWidget() {}\n');
  w('packages/plat/src/core/importer.test.ts', 'export function shouldNotIndex() {}\n');
  w('CHANGELOG.md', '# Nhật ký\n\n### Added (import preview — chạy thử nhập)\n');
  return dir;
}

test('fold: bỏ dấu, tách camelCase', () => {
  assert.equal(T.fold('registerAgentScope'), 'register agent scope');
  assert.equal(T.fold('Đồng bộ: Nhập_tệp'), 'dong bo nhap tep');
});

test('chỉ mục: action có tiêu đề, export có đường import + mô tả không phải dấu R-SIG, register*, CHANGELOG; bỏ tệp test', () => {
  const idx = T.buildIndex(core());
  const by = (n) => idx.find((i) => i.name === n);
  assert.equal(by('core.import.start').kind, 'action'); assert.equal(by('core.import.start').title, 'Bắt đầu nhập');
  assert.equal(by('dryRunImport').doc, 'Chạy thử một tệp nhập trước khi ghi.');
  assert.equal(by('dryRunImport').import, "import { dryRunImport } from '@bizcity/plat/core/importer'");
  assert.equal(by('importQueue').doc, 'Hàng đợi việc nhập nền.');
  assert.equal(by('ImportJob').import, "import { type ImportJob } from '@bizcity/plat/core/importer'");
  assert.equal(by('registerWidget').kind, 'register'); assert.equal(by('registerWidget').import, "import { registerWidget } from '@bizcity/plat'");
  assert.ok(idx.some((i) => i.kind === 'changelog' && /import preview/.test(i.name)));
  assert.equal(by('shouldNotIndex'), undefined);
});

test('tìm: mọi từ phải có; từ tiếng Việt khớp mã tiếng Anh; CHANGELOG xếp sau mã; không thấy ⇒ 0', () => {
  const idx = T.buildIndex(core());
  const names = (q) => T.search(idx, q).items.map((i) => i.name);
  assert.deepEqual(names('dry run'), ['dryRunImport']);
  assert.deepEqual(names('import queue'), ['importQueue']);
  const vi = names('nhập');
  assert.ok(vi.includes('dryRunImport') && vi.includes('core.import.start'), 'nhập ⇒ import');
  assert.equal(T.search(idx, 'nhap').items.at(-1).kind, 'changelog', 'CHANGELOG không lấn mã');
  assert.deepEqual(T.expand('danh sách nhập'), [['danh sach', 'list'], ['nhap', 'import']]);
  assert.equal(T.search(idx, 'xyz khong co').total, 0);
});

test('lõi thật: "registry" ra action core.meta.registry đầu tiên; --json đọc được', () => {
  const r = spawnSync(process.execPath, [TOOL, 'registry', '--json', '--limit', '3'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const j = JSON.parse(r.stdout);
  assert.equal(j.items[0].name, 'core.meta.registry'); assert.equal(j.items[0].kind, 'action');
  assert.ok(j.total >= 3);
});
