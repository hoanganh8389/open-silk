// [2026-12-07 07:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-10 — chụp / so bề mặt API (tools/api-surface.mjs) NHẬN RA thay đổi phá vỡ, không báo nhầm phần thêm.
//   Phần 1: gói giả (.d.ts dựng tay, `exports` có "./*") — từng loại đổi một lần so với bản gốc.
//   Phần 2: lõi thật — bản chụp đã ghi (docs/scoreboard/api-surface.json) khớp dist hiện tại; app thật import đường con nào thì bản chụp có đường con đó.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/api-surface.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const T = await import(new URL('../../../tools/api-surface.mjs', import.meta.url).href);

const BASE = {
  'core/a.d.ts': `export interface Opts { name: string; size?: number }
export interface Tools { dump(conn: string, file: string): void }
export declare function make(o: Opts): string;
export declare const LIMIT: number;
export declare class Box { constructor(v: string); get(): string; static of(v: string): Box }
export type Mode = 'a' | 'b';
export declare const cfg: { url: string; retries?: number };`,
  'core/b.d.ts': `export declare function only(): void;`,
};
function pkg(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'api-surface-'));
  const dir = path.join(root, 'packages', 'p');
  mkdirSync(path.join(dir, 'dist', 'core'), { recursive: true });
  writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: '@bizcity/p', exports: { './*': { types: './dist/*.d.ts', default: './dist/*.js' } } }));
  for (const [f, s] of Object.entries(files)) writeFileSync(path.join(dir, 'dist', f), s);
  return root;
}
const SPECS = ['@bizcity/p/core/a', '@bizcity/p/core/b'];
const snap = (files) => T.describeFiles(pkg(files), SPECS);
const before = snap(BASE);
const change = (file, from, to) => {
  const f = { ...BASE };
  if (to === null) delete f[file]; else { assert.ok(f[file].includes(from), from); f[file] = f[file].replace(from, to); }
  return T.diffSurface(before, snap(f));
};

test('AT-10 gói giả: mỗi thay đổi phá vỡ bị bắt, nêu đúng chỗ', () => {
  const cases = [
    ['bỏ export', 'core/a.d.ts', 'export declare const LIMIT: number;\n', '', /core\/a › LIMIT: export không còn/],
    ['thêm tham số bắt buộc', 'core/a.d.ts', 'make(o: Opts): string', 'make(o: Opts, strict: boolean): string', /core\/a › make: thêm tham số thứ 2 \(bắt buộc\)/],
    ['đổi kiểu tham số', 'core/a.d.ts', 'make(o: Opts): string', 'make(o: string): string', /core\/a › make: đổi kiểu tham số thứ 1/],
    ['bỏ tham số', 'core/a.d.ts', 'make(o: Opts): string', 'make(): string', /core\/a › make: bỏ tham số thứ 1/],
    ['đổi kiểu trả về', 'core/a.d.ts', 'make(o: Opts): string', 'make(o: Opts): number', /core\/a › make: đổi chữ ký/],
    ['bỏ thành viên interface', 'core/a.d.ts', ' size?: number', '', /core\/a › Opts\.size: thành viên không còn/],
    ['đổi kiểu thành viên', 'core/a.d.ts', 'name: string;', 'name: number;', /core\/a › Opts\.name: đổi kiểu/],
    ['tuỳ chọn → bắt buộc', 'core/a.d.ts', 'size?: number', 'size: number', /core\/a › Opts\.size: tuỳ chọn → bắt buộc/],
    ['thêm thành viên bắt buộc vào kiểu app dựng', 'core/a.d.ts', 'size?: number }', 'size?: number; owner: string }', /core\/a › Opts\.owner: thành viên mới \(bắt buộc\)/],
    ['bỏ phương thức lớp', 'core/a.d.ts', ' get(): string;', '', /core\/a › Box\.get: thành viên không còn/],
    ['đổi union', 'core/a.d.ts', "'a' | 'b'", "'a'", /core\/a › Mode: đổi chữ ký/],
    ['đổi loại (hằng → hàm)', 'core/a.d.ts', 'export declare const LIMIT: number;', 'export declare function LIMIT(): number;', /core\/a › LIMIT: đổi loại const → function/],
    ['bỏ đường con', 'core/b.d.ts', null, null, /core\/b: đường con không còn/],
    // [2026-12-10 08:52 PM Johnny Chu - Chu Hoàng Anh] L-183 (DK-080 D11) — phương thức: tham số bị bắt như hàm rời
    ['phương thức thêm tham số bắt buộc', 'core/a.d.ts', 'dump(conn: string, file: string): void', 'dump(conn: string, file: string, mode: string): void', /core\/a › Tools\.dump: thêm tham số thứ 3 \(bắt buộc\)/],
    ['phương thức đổi kiểu tham số', 'core/a.d.ts', 'dump(conn: string, file: string): void', 'dump(conn: number, file: string): void', /core\/a › Tools\.dump: đổi kiểu tham số thứ 1/],
    ['phương thức đổi kiểu trả về', 'core/a.d.ts', 'dump(conn: string, file: string): void', 'dump(conn: string, file: string): string', /core\/a › Tools\.dump: đổi chữ ký/],
  ];
  for (const [what, file, from, to, re] of cases) {
    const d = change(file, from, to);
    assert.ok(d.breaking.some((b) => re.test(b)), `${what}: ${JSON.stringify(d)}`);
  }
});

test('AT-10 gói giả: thêm không phải phá vỡ (export mới, thành viên tuỳ chọn mới, bắt buộc → tuỳ chọn, thuộc tính mới của hằng)', () => {
  for (const [file, from, to] of [
    ['core/a.d.ts', 'export type Mode', 'export declare const NEW_ONE: string;\nexport type Mode'],
    ['core/a.d.ts', 'size?: number }', 'size?: number; note?: string }'],
    ['core/a.d.ts', 'name: string;', 'name?: string;'],
    ['core/a.d.ts', 'retries?: number }', 'retries?: number; mode: string }'],
    ['core/a.d.ts', 'make(o: Opts): string', 'make(o: Opts, opts?: { strict?: boolean }): string'], // như providePort thêm { replaces } (AT-08)
    ['core/a.d.ts', 'dump(conn: string, file: string): void', 'dump(conn: string, file: string, opts?: { at?: string }): void'], // [2026-12-10 08:52 PM Johnny Chu - Chu Hoàng Anh] L-183 (DK-080 D11) — PgTools.dump(conn, file, opts?) không còn bị báo "đổi kiểu"
  ]) {
    const d = change(file, from, to);
    assert.deepEqual(d.breaking, [], `${to}: ${JSON.stringify(d)}`);
    assert.ok(d.added.length >= 0);
  }
  assert.deepEqual(T.diffSurface(before, snap(BASE)), { breaking: [], added: [] }, 'cùng mã ⇒ cùng bản chụp (tất định)');
});

test('AT-10 lõi thật: bản chụp đã ghi khớp dist; mọi đường con app import đều có; --check thoát 0', { timeout: 300_000 }, () => {
  const s = JSON.parse(readFileSync(path.join(ROOT, 'docs/scoreboard/api-surface.json'), 'utf8'));
  assert.equal(s.schema, 'bizcity_api_surface@1');
  assert.deepEqual(s.missing, [], 'đường con app import mà lõi không có');
  for (const [name, c] of Object.entries(s.consumers)) for (const p of c.paths) assert.ok(p in s.surface, `${name} import ${p} nhưng bản chụp không có`);
  for (const p of T.ALWAYS) assert.ok(p in s.surface, `bề mặt Runner / SDK thiếu ${p}`);
  const r = spawnSync(process.execPath, [TOOL, '--check', '--json'], { cwd: ROOT, encoding: 'utf8', timeout: 280_000 });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).breaking, []);
});
