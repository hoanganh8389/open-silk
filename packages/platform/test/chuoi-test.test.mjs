// [2026-12-06 09:40 AM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST (LOI-DA-GAP L-171) — chuỗi `pnpm test` ở package.json gốc phải chạy được trên MỌI máy:
//   (1) không bước nào dùng /dev/null: pnpm trên Windows chạy script bằng cmd.exe ⇒ "The system cannot find the path specified." (gặp 2026-12-06, bước kiem-uif);
//   (2) bước nào NẠP mã từ dist (`import(…/dist/…)`) phải đứng SAU `pnpm run build`: CI chỉ `pnpm install` rồi `pnpm test` ⇒ clone sạch chưa có dist ⇒ bước đó thoát 2.
//   Hàm kiểm là hàm thuần (có ca âm bên dưới); ca cuối kiểm chuỗi THẬT của repo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../..');

/** Lỗi của một chuỗi bước test. `readTool(tên)` trả mã nguồn công cụ, hoặc null nếu không có. */
export function testChainProblems(steps, readTool) {
  const out = [];
  const build = steps.indexOf('pnpm run build');
  steps.forEach((s, i) => {
    if (s.includes('/dev/null')) out.push(`bước ${i} dùng /dev/null (cmd.exe trên Windows không có): ${s}`);
    const m = /^node tools\/([\w.-]+\.mjs)\b/.exec(s);
    if (!m) return;
    const src = readTool(m[1]);
    if (src && src.split('\n').some((l) => /import\(/.test(l) && /\/dist\//.test(l)) && (build < 0 || i < build)) {
      out.push(`bước ${i} (${m[1]}) nạp mã từ dist nhưng chạy TRƯỚC \`pnpm run build\` — clone sạch / CI sẽ thoát lỗi`);
    }
  });
  return out;
}

const fake = { 'doc-dist.mjs': "const x = await import(dist('packages/platform/dist/core/a.js'));", 'bo-qua-dist.mjs': "if (n === 'dist') continue;" };
const readFake = (n) => fake[n] ?? null;

test('ca âm: /dev/null bị bắt; công cụ nạp dist đứng trước build bị bắt; công cụ chỉ BỎ QUA thư mục dist thì không', () => {
  assert.deepEqual(testChainProblems(['node tools/bo-qua-dist.mjs --check', 'pnpm run build', 'node tools/doc-dist.mjs'], readFake), []);
  const a = testChainProblems(['node tools/doc-dist.mjs --json >/dev/null', 'pnpm run build'], readFake);
  assert.equal(a.length, 2, a.join('\n'));
  assert.match(a[0], /\/dev\/null/);
  assert.match(a[1], /doc-dist\.mjs\) nạp mã từ dist nhưng chạy TRƯỚC/);
  assert.equal(testChainProblems(['node tools/doc-dist.mjs'], readFake).length, 1, 'không có bước build ⇒ cũng là lỗi');
});

test('chuỗi `pnpm test` THẬT của repo: không /dev/null; mọi công cụ nạp dist chạy sau build', () => {
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016 D5) — `pnpm test` = dựng @bizcity/testing/evidence rồi bọc ghi bằng chứng quanh chuỗi cũ (`test:chuoi`).
  //   Bọc nạp dist/evidence (qua bin) ⇒ bước build:evidence phải đứng ngay trước; chuỗi cũ vẫn kiểm bằng đúng luật trên.
  const outer = pkg.scripts.test.split(' && ').map((s) => s.trim());
  assert.equal(outer.length, 2, pkg.scripts.test);
  assert.equal(outer[0], 'pnpm --filter @bizcity/testing run build:evidence');
  assert.match(outer[1], /^node tools\/ghi-bang-chung\.mjs --kind test .*-- pnpm run test:chuoi$/);
  const steps = pkg.scripts['test:chuoi'].split(' && ').map((s) => s.trim());
  const readTool = (n) => { const p = path.join(ROOT, 'tools', n); return existsSync(p) ? readFileSync(p, 'utf8') : null; };
  assert.deepEqual(testChainProblems(steps, readTool), []);
});
