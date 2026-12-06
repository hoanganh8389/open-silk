// [2026-12-06 08:25 PM Johnny Chu - Chu Hoàng Anh] S005-BX-1 / CLL-05a — công cụ dò ứng viên lõi (tools/ung-vien-loi.mjs) bắt đúng và không báo nhầm:
//   tách token không vỡ vì chuỗi / regex / template có ngoặc; đổi tên biến, chú thích, chuỗi vẫn cùng băm; đổi cấu trúc thì khác;
//   trùng giữa ≥ 2 app, trùng lõi, tệp đánh dấu, bảng trùng tên bảng lõi; bỏ test / node_modules / hàm dưới ngưỡng; báo cáo tất định;
//   bản chép app không có ⇒ thoát 1; bảng đã ghi trong docs/scoreboard khớp tệp JSON (--check).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/ung-vien-loi.mjs', import.meta.url));
const ROOT = fileURLToPath(new URL('../../../', import.meta.url));
const U = await import(new URL('../../../tools/ung-vien-loi.mjs', import.meta.url).href);

const body = (name, v) => `export function ${name}(${v}, opts) {
  const out = [];
  for (const row of ${v}) {
    if (!row || row.skip) continue;
    const key = String(row.id ?? '').trim().toLowerCase();
    if (out.some((x) => x.key === key)) { out.push({ key, dup: true, n: row.n * 2 }); continue; }
    out.push({ key, dup: false, n: (row.n ?? 0) + (opts?.base ?? 1) });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}
`;
const coreFn = `export function pickPage(list, page, size) {
  const n = Math.max(1, Number(size) || 20);
  const p = Math.max(1, Number(page) || 1);
  const total = list.length;
  const items = list.slice((p - 1) * n, p * n);
  const pages = Math.ceil(total / n);
  return { items, page: p, size: n, total, pages, hasNext: p < pages, hasPrev: p > 1 };
}
`;
function repo(files) {
  const dir = mkdtempSync(path.join(tmpdir(), 'uvl-'));
  for (const [f, s] of Object.entries(files)) { mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); writeFileSync(path.join(dir, f), s); }
  return dir;
}
const short = `export function tiny(a) {\n  return a + 1;\n}\n`;

test('tách token: chuỗi, template, regex, chú thích có ngoặc không làm lệch khối', () => {
  const src = `function f(a) {\n  const s = "}{"; const t = \`\${a} } \${ {x:1}.x }\`; const r = /[}{]+\\/}/g; // }\n  /* { */ return s + t + r;\n}\nconst x = 1;`;
  const tk = U.tokenize(src); const us = U.units(tk);
  assert.equal(us.length, 1); assert.equal(us[0].line, 1); assert.equal(us[0].endLine, 4);
});

test('nhận thân hàm: function có kiểu trả về TS, arrow, method, getter; bỏ if / for; không đếm hàm lồng', () => {
  const src = `export async function f(a: number): Promise<Map<string, number>> {\n  const g = (y) => { return y };\n  return a\n}\nconst h = (x) => { return x }\nclass C { m(y) { return y } get z() { return 1 } }\nfor (const q of w) { q() }\nif (ok) { run() }\nk(v => { v })`;
  const tk = U.tokenize(src);
  assert.deepEqual(U.units(tk).map((u) => u.line), [1, 5, 6, 6, 9]);
});

test('chuẩn hoá: đổi tên biến / chú thích / chuỗi ⇒ cùng băm; đổi cấu trúc ⇒ khác', () => {
  const n = (s) => U.normalize(U.tokenize(s));
  assert.equal(n(`function a(x) { return x + 'p' } // c`), n(`function b(yy) { /* khác */ return yy + "q" }`));
  assert.notEqual(n(`function a(x) { return x + 1 }`), n(`function a(x) { return x - 1 }`));
  assert.notEqual(n(`function a(x, y) { return x + y }`), n(`function a(x, y) { return x + x }`));
  assert.notEqual(n(`function a(x) { return x.query() }`), n(`function a(x) { return x.exec() }`), 'tên phương thức giữ nguyên');
});

test('dò ứng viên trên app giả: trùng giữa app, trùng lõi, đánh dấu, bảng; bỏ test / node_modules / dưới ngưỡng', () => {
  const core = repo({
    'bizcity.app.json': '{"id":"open-core"}',
    'packages/p/src/page.ts': coreFn,
    'packages/p/db/migrations/0001_core.sql': 'CREATE TABLE IF NOT EXISTS notifications (id int);\ncreate table public.entity_meta (id int);',
  });
  const a1 = repo({
    'bizcity.app.json': '{"id":"app-one"}',
    'src/a.ts': `// bản của app một\n${body('groupRows', 'rows')}`,
    'src/paging.ts': coreFn.replace('pickPage', 'myPage').replace(/list/g, 'arr'),
    'src/tiny.ts': short,
    'test/a.test.ts': body('groupRows', 'rows'),
    'migrations/0001.sql': 'create table ab_notifications (id int);\ncreate table orders (id int);',
  });
  const a2 = repo({
    'package.json': '{"name":"app-two"}',
    'apps/api/src/x.ts': `/* khác chú thích */\n${body('gom', 'dong').replace("'')", '"x")')}`,
    'src/core-candidate/csv.ts': `// @bizcity-core-candidate TP-07 đọc CSV\n${short}`,
    'src/tiny.ts': short,
    'node_modules/z/index.js': body('groupRows', 'rows'),
  });
  const a3 = repo({ 'package.json': '{"name":"app-three"}', 'src/only.ts': body('solo', 'items').replace('localeCompare', 'compare') });
  const coreRec = U.scanRepo(core, { roots: ['packages'] });
  assert.equal(coreRec.id, 'open-silk', 'id open-core quy về open-silk');
  const recs = [U.scanRepo(a1), U.scanRepo(a2), U.scanRepo(a3)];
  const r = U.buildReport(coreRec, recs);
  const dup = r.candidates.filter((c) => c.kind === 'duplicate');
  assert.equal(dup.length, 1, 'đúng một hàm trùng giữa app (app-three khác cấu trúc, hàm nhỏ dưới ngưỡng, test / node_modules bị bỏ)');
  assert.deepEqual(dup[0].apps, ['app-one', 'app-two']);
  assert.equal(dup[0].score, 2 * dup[0].lines);
  assert.ok(dup[0].occurrences.every((o) => !/test|node_modules/.test(o.file)));
  const cd = r.candidates.filter((c) => c.kind === 'core-duplicate');
  assert.equal(cd.length, 1); assert.deepEqual(cd[0].apps, ['app-one']);
  assert.ok(cd[0].occurrences.some((o) => o.repo === 'open-silk' && o.file === 'packages/p/src/page.ts'));
  const mk = r.candidates.filter((c) => c.kind === 'marked');
  assert.equal(mk.length, 1); assert.equal(mk[0].note, 'TP-07 đọc CSV'); assert.deepEqual(mk[0].apps, ['app-two']);
  assert.deepEqual(r.tables, [{ core_table: 'notifications', apps: [{ repo: 'app-one', table: 'ab_notifications', file: 'migrations/0001.sql' }] }]);
  assert.equal(r.totals.candidates, 3);
  assert.ok(!JSON.stringify(r).includes(tmpdir().split(path.sep).join('/')), 'không lộ đường dẫn tuyệt đối');
  // tất định: đổi thứ tự app ⇒ cùng digest; Markdown sinh lại được
  assert.equal(U.buildReport(coreRec, [...recs].reverse()).digest, r.digest);
  const md = U.reportMarkdown(r);
  assert.match(md, /Ứng viên ≠ quyết định/); assert.match(md, /app-one, app-two/);
});

test('dòng lệnh: bản chép app không có ⇒ thoát 1 và nêu tên; thiếu --apps ⇒ thoát 2', () => {
  const a = repo({ 'package.json': '{"name":"x"}', 'src/a.ts': short });
  const r = spawnSync(process.execPath, [TOOL, '--apps', `${a},${path.join(a, 'khong-co')}`], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 1, r.stdout + r.stderr); assert.match(r.stdout, /KHÔNG có bản chép: khong-co/);
  assert.equal(spawnSync(process.execPath, [TOOL], { cwd: ROOT, encoding: 'utf8' }).status, 2);
});

test('bảng đã ghi (docs/scoreboard/UNG-VIEN-LOI.md) khớp ung-vien-loi.json — --check', () => {
  const r = spawnSync(process.execPath, [TOOL, '--check'], { cwd: ROOT, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});
