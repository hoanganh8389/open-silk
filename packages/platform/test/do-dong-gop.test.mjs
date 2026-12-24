// [2026-12-22 09:05 PM Johnny Chu - Chu Hoàng Anh] DONG-GOP — tools/do-dong-gop.mjs: góp / kế thừa / chặn lỗi cũ chấm theo diff của PR;
//   test tự dựng dòng sổ giả không thành "kế thừa"; repo khác dùng sổ lõi chỉ nhận mã ghi rõ `open-silk L-xx` và chốt chặn `<repo>:<đường>`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const D = await import(new URL('../../../tools/do-dong-gop.mjs', import.meta.url).href);
const HEAD = '## A. Lõi\n\n| Mã | Loại | Triệu chứng | Nguyên nhân | Đã làm | Cách phòng | Trạng thái |\n|---|---|---|---|---|---|---|\n';
const row = (id, phong = '—', tt = 'mở') => `| ${id} | HD · P0 | thấy lỗi | vì thế | sửa | ${phong} | ${tt} |\n`;
const so = (...rows) => D.docSo(HEAD + rows.join(''));
const tep = (p, ...them) => ({ path: p, them });

test('góp: dòng L-xx mới vào sổ; kế thừa: mã ĐÃ CÓ được nhắc trong mã; chặn: test là chốt chặn của lỗi cũ', () => {
  const truoc = so(row('L-1', 'packages/a/test/cu.test.mjs'));
  const sau = so(row('L-1', 'packages/a/test/cu.test.mjs'), row('L-2', 'packages/a/test/moi.test.mjs'));
  const r = D.cham([
    tep('docs/LOI-DA-GAP.md', '| L-2 | HD · P2 | … |'),
    tep('packages/a/src/x.ts', '// giữ cách sửa của L-1 (không lặp lỗi cũ)', 'const y = 1; // L-2 vừa thêm, không phải kế thừa'),
    tep('packages/a/test/cu.test.mjs', "test('vẫn chặn', () => {});"),
    tep('packages/a/test/moi.test.mjs', "test('mới', () => {});"),
  ], truoc, sau);
  assert.deepEqual(r, { gop: ['L-2'], keThua: ['L-1'], chan: ['L-1'], dongGop: true });
});

test('không có bằng chứng ⇒ không phải đóng góp; CHANGELOG / CLAIMS / tệp sinh ở docs/trust không tính kế thừa', () => {
  const s = so(row('L-1'));
  const r = D.cham([tep('CHANGELOG.md', '- sửa L-1'), tep('docs/phases/CLAIMS.md', '| L-1 |'), tep('docs/trust/silk.json', '"L-1"'), tep('src/z.ts', 'const a = "PL-1"; // AL-1x')], s, s);
  assert.deepEqual(r, { gop: [], keThua: [], chan: [], dongGop: false });
});

test('test tự dựng dòng sổ giả: ô bảng và mảng kiểm không thành kế thừa; chú thích / tên test thì có', () => {
  const s = so(row('L-1'), row('L-3'));
  const r = D.cham([tep('packages/a/test/may-kiem.test.mjs',
    "const r = `| L-1 | HD · P2 | thấy lỗi |`;", "assert.deepEqual(m.ids, ['L-1']);", '// tái hiện L-3', "test('L-3 không quay lại', () => {});")], s, s);
  assert.deepEqual(r.keThua, ['L-3']);
});

test('repo khác dùng sổ lõi: chỉ nhận `open-silk L-xx` và chốt chặn `<repo>:<đường>`; tên tệp trần là của lõi', () => {
  const s = so(row('L-1', 'open-ketoan:apps/api/test/a.test.ts'), row('L-2', 'b.test.ts'));
  const r = D.cham([
    tep('apps/api/src/x.ts', '// L-2 của nơi khác', '// theo open-silk L-1'),
    tep('apps/api/test/a.test.ts', "it('x', () => {});"),
    tep('apps/api/test/b.test.ts', "it('y', () => {});"),
  ], s, s, 'open-ketoan', true);
  assert.deepEqual(r, { gop: [], keThua: ['L-1'], chan: ['L-1'], dongGop: true });
});

test('docDiff chỉ lấy dòng thêm, bỏ tệp bị xoá', () => {
  const t = D.docDiff('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-cũ\n+mới\ndiff --git a/y b/y\n--- a/y\n+++ /dev/null\n@@ -1 +0,0 @@\n-mất\n');
  assert.deepEqual(t, [{ path: 'x', them: ['mới'] }]);
});

test('doRepo trên repo git thật: mỗi PR gộp một dòng, sổ trước PR lấy từ commit cha', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'dong-gop-'));
  const g = (...a) => execFileSync('git', ['-C', dir, '-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { encoding: 'utf8' });
  const w = (p, s) => { mkdirSync(path.dirname(path.join(dir, p)), { recursive: true }); writeFileSync(path.join(dir, p), s); };
  g('init', '-q', '-b', 'main');
  w('docs/LOI-DA-GAP.md', HEAD + row('L-1', 'packages/a/test/cu.test.mjs')); w('README.md', 'x\n'); g('add', '-A'); g('commit', '-qm', 'đầu');
  const pr = (n, nhanh, files) => { g('checkout', '-qb', nhanh); for (const [p, s] of files) w(p, s); g('add', '-A'); g('commit', '-qm', nhanh); g('checkout', '-q', 'main'); g('merge', '-q', '--no-ff', nhanh, '-m', `Merge pull request #${n} from o/${nhanh}`); };
  pr(1, 'gop', [['docs/LOI-DA-GAP.md', HEAD + row('L-1', 'packages/a/test/cu.test.mjs') + row('L-2')]]);
  pr(2, 'sua', [['packages/a/test/cu.test.mjs', "// L-2 vẫn được nhớ\ntest('x', () => {});\n"]]);
  pr(3, 'khac', [['README.md', 'y\n']]);
  const r = D.doRepo({ repo: dir, ref: 'main' });
  assert.deepEqual(r.pr.map((x) => [x.pr, x.gop, x.keThua, x.chan]), [[3, [], [], []], [2, [], ['L-2'], ['L-1']], [1, ['L-2'], [], []]]);
  assert.deepEqual(D.tomTat(r), { pr: 3, dongGop: 2, tyLe: 66.7, gop: 1, keThua: 1, chan: 1, baiHocMoi: 1, baiHocKeThua: 1, loiCuDuocChan: 1 });
});
