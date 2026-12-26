// [2026-12-26 11:59 PM Johnny Chu - Chu Hoàng Anh] LANES 1009(1) — kiem-dau trên repo git tạm: giờ dấu so giờ commit (cùng phút đạt), thiếu giờ / tác giả / mã ⇒ lỗi khuôn,
//   dấu cũ trên dòng được sửa không xét lại, miễn có lý do, tệp chưa commit so đồng hồ, không có ref gốc ⇒ SKIP (không phải ĐẠT).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL = fileURLToPath(new URL('../../../tools/kiem-dau.mjs', import.meta.url));
const D = (ngay, gio) => `[${ngay} ${gio} Người Chỉ Đạo]`;
function repo() {
  const d = mkdtempSync(path.join(tmpdir(), 'kiem-dau-'));
  const g = (...a) => execFileSync('git', ['-C', d, ...a], { encoding: 'utf8' });
  g('init', '-q', '-b', 'main'); g('config', 'user.email', 't@t'); g('config', 'user.name', 't'); g('config', 'core.autocrlf', 'false');
  writeFileSync(path.join(d, 'a.ts'), 'x\n'); g('add', '-A'); g('commit', '-q', '-m', 'goc'); g('branch', 'goc');
  // commit lúc 10:05:40 +07:00
  const commit = (tep, txt, luc = '2026-12-26T10:05:40+07:00') => { writeFileSync(path.join(d, tep), txt); g('add', '-A'); execFileSync('git', ['-C', d, 'commit', '-q', '-m', tep], { env: { ...process.env, GIT_AUTHOR_DATE: luc, GIT_COMMITTER_DATE: luc } }); };
  const chay = (...a) => spawnSync(process.execPath, [TOOL, '--goc', d, '--base', 'goc', ...a], { encoding: 'utf8' });
  return { d, g, commit, chay };
}

test('DAU-2: dấu cùng phút với commit ⇒ đạt; muộn hơn một phút ⇒ lỗi có số phút lệch', () => {
  const r = repo();
  r.commit('b.ts', `// ${D('2026-12-26', '10:05 AM')} L-1 — đúng phút\n`);
  assert.equal(r.chay().status, 0);
  r.commit('c.ts', `// ${D('2026-12-26', '10:07 AM')} L-2 — ghi trước giờ\n`);
  const o = r.chay(); assert.equal(o.status, 1);
  assert.match(o.stdout, /DAU-2\.tuong-lai {2}c\.ts:1 .*muộn hơn giờ commit 2 phút/);
  assert.doesNotMatch(o.stdout, /b\.ts/);
});

test('DAU-1: thiếu giờ / giờ sai / thiếu tác giả / thiếu mã ⇒ lỗi khuôn; dữ liệu ["2026-12-01"] không phải dấu', () => {
  const r = repo();
  r.commit('d.md', [`<!-- [2026-12-26 Người Chỉ Đạo] L-3 -->`, `// [2026-12-26 13:05 PM Người Chỉ Đạo] L-4 — giờ 13 PM`, '// [2026-12-26 09:00 AM <Author>] L-5', `// ${D('2026-12-26', '09:00 AM')}`, 'const x = ["2026-12-01"];', `<!-- ${D('2026-12-26', '09:00 AM')} L-6 -->`, ''].join('\n'));
  const o = r.chay(); assert.equal(o.status, 1);
  const loi = o.stdout.split('\n').filter((l) => l.includes('DAU-1'));
  assert.equal(loi.length, 4, o.stdout);
  assert.match(o.stdout, /d\.md:1 .*thiếu giờ/); assert.match(o.stdout, /d\.md:2 .*thiếu giờ/); assert.match(o.stdout, /d\.md:3 .*thiếu tên người chỉ đạo/); assert.match(o.stdout, /d\.md:4 .*thiếu mã/);
});

test('dòng được sửa: dấu cũ (kể cả thiếu giờ) không xét lại, dấu mới trên cùng dòng vẫn xét; miễn có lý do', () => {
  const r = repo();
  r.commit('e.md', `| a | <!-- [2026-11-01 Người Cũ] L-7 --> | mở |\n`, '2026-11-01T10:00:00+07:00');
  r.g('branch', '-f', 'goc');
  r.commit('e.md', `| a | <!-- [2026-11-01 Người Cũ] L-7 --> | xong <!-- ${D('2026-12-26', '10:00 AM')} L-8 --> |\n`);
  assert.equal(r.chay().status, 0, 'dấu cũ thiếu giờ trên dòng sửa không bị bắt');
  r.commit('f.md', `ví dụ khuôn: [2099-01-01 01:00 AM Ai Đó] X-1 — tương lai <!-- kiem-dau: bỏ qua — ví dụ trong tài liệu -->\n`);
  assert.equal(r.chay().status, 0);
});

test('chưa commit (kể cả tệp chưa git add) so đồng hồ; không có ref gốc ⇒ SKIP, không phải ĐẠT', () => {
  const r = repo();
  writeFileSync(path.join(r.d, 'moi.ts'), `// ${D('2099-01-01', '01:00 AM')} L-9 — tương lai\n`);
  const o = r.chay(); assert.equal(o.status, 1); assert.match(o.stdout, /moi\.ts:1 \(chưa commit\) .*muộn hơn đồng hồ/);
  assert.equal(r.chay('--khong-chua-commit').status, 0);
  const s = spawnSync(process.execPath, [TOOL, '--goc', r.d, '--base', 'khong-co', '--khong-chua-commit'], { encoding: 'utf8' });
  assert.equal(s.status, 0); assert.match(s.stdout, /— SKIP$/m); assert.doesNotMatch(s.stdout, /ĐẠT/);
});
