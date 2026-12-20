// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 09:15 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 — `bizcity phase scoreboard`: chạy THẬT qua CLI trên cây giả; sổ bằng chứng do bizcity-test thật ghi
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSteps } from '../src/phase-board.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const RUNNER = path.join(HERE, '..', '..', 'testing', 'bin', 'bizcity-test.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'phase-board-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const CASES = [
  { id: 'T1', ten: 'đúng', nhom: 'nen', viec: 'S999-1', test: { file: 'test/a.test.ts', ten: 'ca một' } },
  { id: 'T2', ten: 'lỗ | có gạch', nhom: 'an-toan', test: { file: 'test/a.test.ts', ten: 'ca lỗ', it_fails: true } },
  { id: 'T3', ten: 'chưa có test', nhom: 'nghiep-vu' },
];
const CHECKLIST = ['| Mã | Việc | Trạng thái | Bằng chứng |', '|---|---|---|---|', '| S999-1 | Bước một | ☑ <!-- x ☐ --> | #1 |', '| S999-2 | Bước hai | ◐ còn ☑ một nửa | #2 |', '| S999-3 | Bước ba | ☐ | |', '| S999-4 | Bước hoãn | ⏸ | |', ''].join('\n');
function tree({ checklist = CHECKLIST, name = 'CHECKLIST.md', ca = CASES, extra = {} } = {}) {
  const root = path.join(TMP, `t${++seq}`); const dir = path.join(root, 'docs', 'phases', 'PHASE-999-THU');
  mkdirSync(dir, { recursive: true });
  writeFileSync(path.join(dir, name), checklist);
  writeFileSync(path.join(dir, 'scoreboard.json'), JSON.stringify({ contract: 'bizcity_phase_scoreboard@1', phase: 'PHASE-999', ca, ...extra }));
  return { root, dir };
}
const env = () => { const e = { ...process.env }; delete e.NODE_TEST_CONTEXT; return e; };
const run = (root, ...a) => { const r = spawnSync(process.execPath, [CLI, 'phase', 'scoreboard', 'PHASE-999', '--dir', root, ...a], { encoding: 'utf8', env: env() }); return { code: r.status, out: r.stdout, err: r.stderr }; };
const board = (dir, f = 'SCOREBOARD.md') => readFileSync(path.join(dir, f), 'utf8');
const history = (dir) => readFileSync(path.join(dir, 'scoreboard-lich-su.jsonl'), 'utf8').trim().split('\n').map((l) => JSON.parse(l));
const vitest = (root, tests, hour = 3, file = '/x/apps/api/test/a.test.ts') => {
  const p = path.join(root, `r${++seq}.json`);
  writeFileSync(p, JSON.stringify({ startTime: Date.UTC(2026, 11, 19, hour), testResults: [{ name: file, assertionResults: tests.map(([fullName, status]) => ({ fullName, status })) }] }));
  return p;
};

test('lát: ký hiệu ĐẦU TIÊN của cột trạng thái; hai bộ ký hiệu; bảng không trạng thái và dòng nhóm bị bỏ qua', () => {
  assert.deepEqual(readSteps(CHECKLIST).map((b) => [b.id, b.s]), [['S999-1', 1], ['S999-2', 0.5], ['S999-3', 0], ['S999-4', null]]);
  assert.deepEqual(readSteps('| S1-1 | a | ✅ 2026 |\n| S1-2 | b | 🟡 |\n| S1-3 | c | ⛔ |').map((b) => b.s), [1, 0.5, 0]);
  assert.deepEqual(readSteps('| Item | Slice | Status | PR |\n|---|---|---|---|\n| **A** | nhóm | | |\n| UIU-00 | A | ☑ | ☐ chờ |\n\n| ID | Ghi chú |\n|---|---|\n| X-1 | không phải lát |').map((b) => [b.id, b.s]), [['UIU-00', 1]]);
  assert.equal(readSteps('| ID | Trạng thái |\n|---|---|\n| S1-1 | quên ghi |')[0].s, 0, 'cột trạng thái trống ký hiệu ⇒ chưa xong, không bỏ khỏi mẫu số');
});

test('chưa có kết quả: mọi ca CHƯA CHẠY tính 0; --check trước --write ⇒ thoát 1', () => {
  const { root, dir } = tree();
  assert.equal(run(root, '--check').code, 1);
  assert.equal(existsSync(path.join(dir, 'SCOREBOARD.md')), false, '--check không ghi');
  const r = run(root, '--write');
  assert.equal(r.code, 0, r.err);
  assert.match(board(dir), /\*\*20 \/ 100\*\*/); // (1 + 0,5 + 0) / 3 × 40
  assert.match(board(dir), /0 đạt · 0 đỏ · 3 chưa chạy \/ 3/);
  assert.equal(run(root, '--check').code, 0);
});

test('báo cáo Vitest: xanh ⇒ ĐẠT, it.fails xanh ⇒ ĐỎ, skip không phải kết quả; kết quả cũ được giữ; ca nền đỏ là hồi quy', () => {
  const { root, dir } = tree();
  assert.equal(run(root, '--report', vitest(root, [['KHO > ca một', 'passed'], ['KHO > ca lỗ', 'passed']]), '--write').code, 0);
  assert.match(board(dir), /\| T1 \| đúng \| nen \| S999-1 \| ĐẠT \|/);
  assert.match(board(dir), /\| T2 \| lỗ \\\| có gạch .*\*\*ĐỎ\*\*.*lỗ còn/);
  assert.match(board(dir), /\*\*40 \/ 100\*\*/);
  run(root, '--report', vitest(root, [['ca một', 'skipped']], 4), '--write');
  assert.match(board(dir), /\| T1 .* ĐẠT \|/, 'skip không đè kết quả thật');
  run(root, '--report', vitest(root, [['ca một', 'failed']], 5), '--write');
  assert.match(board(dir), /Ca nền hồi quy \| \*\*CÓ: T1\*\*/);
  run(root, '--report', vitest(root, [['ca một', 'passed']], 6, '/x/test/other-a.test.ts'), '--write');
  assert.match(board(dir), /\| T1 .*\*\*ĐỎ\*\*/, 'tệp khác có đuôi tên giống không được tính');
});

test('--check bắt checklist đổi và bảng sửa tay; lịch sử chỉ thêm khi số đổi', () => {
  const { root, dir } = tree();
  run(root, '--write'); run(root, '--write');
  assert.equal(history(dir).length, 1);
  const cl = path.join(dir, 'CHECKLIST.md');
  writeFileSync(cl, CHECKLIST.replace('| ☐ |', '| ☑ |'));
  const stale = run(root, '--check');
  assert.equal(stale.code, 1); assert.match(stale.err, /PHASE_BOARD_STALE[\s\S]*--write/);
  run(root, '--write');
  assert.equal(history(dir).length, 2);
  writeFileSync(path.join(dir, 'SCOREBOARD.md'), board(dir).replace('CHƯA CHẠY |', 'ĐẠT |'));
  assert.equal(run(root, '--check').code, 1);
});

test('hoàn tất chỉ khi mọi lát xong và mọi ca ĐẠT; làm tròn không bao giờ ra 100 khi chưa xong; tên tệp của open-ketoan', () => {
  const done = tree({ name: '40-MASTER-CHECKLIST.md', checklist: '| S999-1 | một | có | ✅ |\n| S999-2 | hoãn | — | ⏸ |\n', ca: [CASES[0]] });
  run(done.root, '--report', vitest(done.root, [['ca một', 'passed']]), '--write');
  assert.match(board(done.dir, '50-SCOREBOARD.md'), /\*\*100 \/ 100\*\* · hoàn tất/);
  const near = tree({ checklist: `${Array.from({ length: 120 }, (_, i) => `| S999-${i} | x | ${i ? '☑' : '◐'} |`).join('\n')}\n`, ca: [CASES[0]] });
  run(near.root, '--report', vitest(near.root, [['ca một', 'passed']]), '--write');
  assert.match(board(near.dir), /\*\*99 \/ 100\*\* \|/);
  assert.doesNotMatch(board(near.dir), /hoàn tất/);
});

test('bằng chứng không phải test cần { tep, luc } và tệp có thật; xoá tệp ⇒ về CHƯA CHẠY; scoreboard.json giữ kết quả bị từ chối', () => {
  const { root, dir } = tree({ ca: [{ id: 'E1', ten: 'đo tay', bang_chung: { tep: 'evidence/e1.md', luc: '2026-12-19 07:00 PM' } }] });
  mkdirSync(path.join(root, 'evidence')); writeFileSync(path.join(root, 'evidence', 'e1.md'), 'x');
  run(root, '--write'); assert.match(board(dir), /\| E1 \|.*ĐẠT \| evidence\/e1\.md/);
  rmSync(path.join(root, 'evidence', 'e1.md'));
  run(root, '--write'); assert.match(board(dir), /\| E1 \|.*CHƯA CHẠY/);
  for (const bad of [{ id: 'E2', ten: 'x', bang_chung: 'evidence/x.md' }, { id: 'E3', ten: 'x', ket_qua: 'DAT' }, { id: 'E4' }]) {
    const r = run(tree({ ca: [bad] }).root, '--write');
    assert.equal(r.code, 1); assert.match(r.err, /PHASE_BOARD_INPUT/);
  }
  assert.match(run(tree({ ca: [CASES[0], CASES[0]] }).root).err, /trùng ca T1/);
});

test('phương án: tổng có trọng số và kịch bản đổi trọng số', () => {
  const { root, dir } = tree({ extra: { phuong_an: { chon: 'B', tieu_chi: [{ ten: 'An toàn', ts: 50, A: 4, B: 5 }, { ten: 'Đơn giản', ts: 50, A: 5, B: 3 }], kich_ban: [{ ten: 'Cửa hàng nhỏ', doi_trong_so: { 'An toàn': 20, 'Đơn giản': 80 } }] } } });
  run(root, '--write');
  assert.match(board(dir), /\| Trọng số gốc \| \*\*4,50\*\* \| 4,00 \|/);
  assert.match(board(dir), /\| Cửa hàng nhỏ \| \*\*4,80\*\* \| 3,40 \|/);
});

// ── sổ bằng chứng: lượt bizcity-test thật trên repo git mẫu
function project() {
  const ca = [
    { id: 'L1', ten: 'cả tệp', test: { file: 'test/a.test.mjs' } },
    { id: 'L2', ten: 'một ca trong tệp đỏ', test: { file: 'test/b.test.mjs', ten: 'ca xanh' } },
    { id: 'L3', ten: 'ca đỏ', test: { file: 'test/b.test.mjs', ten: 'ca đỏ' } },
    { id: 'L4', ten: 'ca bỏ qua', test: { file: 'test/b.test.mjs', ten: 'ca bỏ' } },
    { id: 'L5', ten: 'tên không có', test: { file: 'test/a.test.mjs', ten: 'không hề có' } },
  ];
  const t = tree({ ca });
  mkdirSync(path.join(t.root, 'test'));
  writeFileSync(path.join(t.root, 'test', 'a.test.mjs'), "import { test } from 'node:test';\ntest('a', () => {});\n");
  writeFileSync(path.join(t.root, 'test', 'b.test.mjs'), "import { test } from 'node:test';\ntest('ca xanh', () => {});\ntest('ca đỏ', () => { throw new Error('x'); });\ntest('ca bỏ', { skip: 'lý do' }, () => {});\n");
  writeFileSync(path.join(t.root, 'bizcity.test.json'), JSON.stringify({ repo: 'fixture', runner: 'node-test', suffix: ['.test.mjs'], allowSkips: [{ file: 'test/b.test.mjs', max: 1, reason: 'mẫu' }] }));
  writeFileSync(path.join(t.root, 'package-lock.json'), '{}');
  for (const a of [['init', '-q'], ['add', '.'], ['-c', 'user.name=t', '-c', 'user.email=t@test.invalid', 'commit', '-qm', 'x']]) assert.equal(spawnSync('git', ['-C', t.root, ...a]).status, 0);
  return { ...t, ledger: path.join(TMP, `ledger${seq}`) };
}
const tested = (p) => { const r = spawnSync(process.execPath, [RUNNER, 'run', '--config', path.join(p.root, 'bizcity.test.json'), '--root', p.ledger], { encoding: 'utf8', env: env() }); return /run_id (\S+)/.exec(r.stdout)[1]; };
/** CLI tìm @bizcity/testing từ repo của phase: cây giả mượn bản của repo này. */
const withLib = (p) => { mkdirSync(path.join(p.root, 'node_modules', '@bizcity', 'testing'), { recursive: true }); const real = path.join(HERE, '..', '..', 'testing'); writeFileSync(path.join(p.root, 'node_modules', '@bizcity', 'testing', 'package.json'), JSON.stringify({ name: '@bizcity/testing', type: 'module', exports: { './evidence': { types: './e.d.ts', import: './e.js' } } })); writeFileSync(path.join(p.root, 'node_modules', '@bizcity', 'testing', 'e.js'), `export * from ${JSON.stringify(`file:///${path.join(real, 'dist', 'evidence', 'index.js').replaceAll('\\', '/')}`)};\n`); };

test('Evidence Ledger: kết quả theo tệp và theo tên ca; ca bỏ qua / không thấy tên ⇒ CHƯA CHẠY; bằng chứng có run_id @ commit', () => {
  const p = project(); const id = tested(p); withLib(p);
  const r = run(p.root, '--evidence', p.ledger, '--write');
  assert.equal(r.code, 0, r.err);
  const kq = Object.fromEntries(Object.entries(history(p.dir)[0].ket_qua).map(([k, v]) => [k, v.kq]));
  assert.deepEqual(kq, { L1: 'DAT', L2: 'DAT', L3: 'DO', L4: 'CHUA', L5: 'CHUA' });
  assert.match(board(p.dir), new RegExp(`\\| L1 .*${id} @ [0-9a-f]{8}: 1 test`));
});

test('Evidence Ledger: lượt ở cây bẩn hoặc bằng chứng bị sửa không được dùng, và được nêu lý do', () => {
  const p = project(); writeFileSync(path.join(p.root, 'bẩn.txt'), 'x');
  tested(p); rmSync(path.join(p.root, 'bẩn.txt')); const good = tested(p); withLib(p);
  const kid = readdirSync(path.join(p.ledger, 'runs')).find((d) => d !== good && JSON.parse(readFileSync(path.join(p.ledger, 'runs', d, 'manifest.json'), 'utf8')).relations?.parent_run_id === good);
  appendFileSync(path.join(p.ledger, 'runs', kid, 'artifacts', 'output.log'), '\n✔ ca bỏ (1ms)\n');
  const r = run(p.root, '--evidence', p.ledger);
  assert.equal(r.code, 0, r.err);
  assert.match(r.out, /not used .*not a clean commit/);
  assert.match(r.out, new RegExp(`not used ${good}: .*verify`));
  assert.match(r.out, /cases 0 pass, 0 red, 5 not run/);
});

test('sai cách dùng ⇒ thoát 2; phase không có / thiếu scoreboard.json nói cách sửa; --cohort vẫn là bảng PHASE-009', () => {
  const { root, dir } = tree();
  assert.equal(run(root, '--check', '--write').code, 2);
  assert.equal(run(root, '--report', 'a', '--evidence', 'b').code, 2);
  rmSync(path.join(dir, 'scoreboard.json'));
  assert.match(run(root).err, /scoreboard\.json does not exist[\s\S]*SCOREBOARD-PHASE/);
  const cli = (...a) => spawnSync(process.execPath, [CLI, 'phase', 'scoreboard', ...a, '--dir', root], { encoding: 'utf8', env: env() });
  assert.equal(cli('PHASE-123').status, 2);
  assert.equal(cli('abc').status, 2);
  assert.match(cli('PHASE-009', '--cohort', 'x.json').stderr, /--cohort and --evidence/);
});

// [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — luật SCOREBOARD-PHASE.md §4: bảng đã commit không được cũ hơn checklist / lịch sử
test('repo này: mọi phase có scoreboard.json đều có bảng khớp dữ liệu (--check)', () => {
  const repo = path.join(HERE, '..', '..', '..'); const all = path.join(repo, 'docs', 'phases');
  const phases = readdirSync(all).filter((d) => existsSync(path.join(all, d, 'scoreboard.json'))).map((d) => d.slice(0, 9));
  assert.ok(phases.includes('PHASE-007'), 'phép thử không rỗng');
  for (const p of phases) {
    const r = spawnSync(process.execPath, [CLI, 'phase', 'scoreboard', p, '--check', '--dir', repo], { encoding: 'utf8', env: env() });
    assert.equal(r.status, 0, r.stderr);
  }
});
