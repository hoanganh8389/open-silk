// [2026-12-04 12:07 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST — mỗi tệp test dùng tên CSDL thử RIÊNG. Hai tệp cùng tên ⇒ chạy song song (node --test mặc định
//   chạy song song nhiều tệp) thì csdlMoi / csdlTrong của tệp sau DROP DATABASE … WITH (FORCE) đúng CSDL tệp trước đang dùng ⇒ tệp kia hỏng lúc nạp
//   "test failed" không có dòng lỗi (gặp: search.test.mjs + document-search.test.mjs cùng 'oc_t_search'). Quét mọi packages/*/test/*.mjs, không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const PKGS = fileURLToPath(new URL('../../', import.meta.url));

/** Tên CSDL khai cố định trong csdlMoi('…') / csdlTrong('…') của mọi tệp test. */
export function testDbNames(root = PKGS) {
  const seen = new Map();
  for (const pkg of readdirSync(root, { withFileTypes: true })) {
    if (!pkg.isDirectory()) continue;
    const dir = join(root, pkg.name, 'test');
    let files = [];
    try { files = readdirSync(dir).filter((f) => f.endsWith('.mjs')); } catch { continue; } // nuot-loi: gói không có thư mục test
    for (const f of files) {
      for (const m of readFileSync(join(dir, f), 'utf8').matchAll(/csdl(?:Moi|Trong)\(\s*['"]([a-z0-9_]+)['"]/g)) {
        const where = `${pkg.name}/test/${f}`;
        seen.set(m[1], [...(seen.get(m[1]) ?? []), where]);
      }
    }
  }
  return seen;
}

test('mỗi tên CSDL thử chỉ một tệp dùng (tránh tệp này xoá CSDL tệp kia đang chạy)', () => {
  // [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — quét cả app mẫu (examples/*/test) và khuôn (templates/*/test): pnpm test chạy chúng cùng lượt
  const names = testDbNames();
  for (const extra of ['../../../examples/', '../../../templates/']) {
    for (const [n, files] of testDbNames(fileURLToPath(new URL(extra, import.meta.url)))) names.set(n, [...(names.get(n) ?? []), ...files]);
  }
  assert.ok(names.size > 20, `đọc được ${names.size} tên — quá ít, bộ quét hỏng?`);
  const dup = [...names].filter(([, files]) => new Set(files).size > 1).map(([n, files]) => `${n}: ${[...new Set(files)].join(', ')}`);
  assert.deepEqual(dup, [], `tên CSDL dùng chung giữa nhiều tệp — đổi tên cho riêng:\n${dup.join('\n')}`);
});
