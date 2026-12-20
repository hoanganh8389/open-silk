// [2026-12-20 09:28 PM Johnny Chu - Chu Hoàng Anh] FL-XR — bài học dẫn test ở repo khác (`repo:đường/dẫn`), biên nhận đọc từ Evidence Ledger thật (bizcity_verification_run@1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const T = await import(new URL('../../../tools/kiem-loi-da-gap.mjs', import.meta.url).href);
const E = await import(new URL('../dist/evidence/index.js', import.meta.url).href);
const HEAD = '## A. Lõi\n\n| Mã | Loại | Triệu chứng | Nguyên nhân | Đã làm | Cách phòng | Trạng thái |\n|---|---|---|---|---|---|---|\n';
const row = (ref) => `| L-01 | HD · P2 | thấy lỗi | vì thế | sửa | ${ref} | đã sửa |\n`;
const FILE = 'apps/api/test/pay.test.mjs';
const REF = `open-ketoan:${FILE}`;
const body = (ok, skip = false) => `import { test } from 'node:test';\nimport assert from 'node:assert/strict';\ntest('trả đúng', { skip: ${skip} }, () => assert.equal(1, ${ok ? 1 : 2}));\n`;
const git = (dir, ...a) => { const r = spawnSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...a], { cwd: dir, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };

function repo() {
  const dir = mkdtempSync(path.join(tmpdir(), 'fl-xr-'));
  mkdirSync(path.join(dir, 'apps/api/test'), { recursive: true });
  writeFileSync(path.join(dir, '.gitignore'), '.bizcity/\n');
  git(dir, 'init', '-q');
  const commit = (content) => { writeFileSync(path.join(dir, FILE), content); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'c', '--allow-empty'); };
  const record = (name = 'open-ketoan') => E.recordCommand({
    argv: [process.execPath, '--test', '--test-reporter=junit', '--test-reporter-destination=.bizcity/junit.xml', FILE],
    root: path.join(dir, '.bizcity/evidence'), cwd: dir, repo: name, toolVersion: '0.0.0-test', kind: 'test', scope: { mode: 'partial', name: 'pay' }, reportFile: path.join(dir, '.bizcity/junit.xml'),
  });
  mkdirSync(path.join(dir, '.bizcity'), { recursive: true });
  return { dir, commit, record };
}
const inspect = async (dir, ref = REF, opts = {}) => {
  const resolve = T.resolverFor(new Map(), opts.noRepo ? {} : { 'open-ketoan': T.indexTests(dir) });
  const rows = T.parse(HEAD + row(ref));
  const receipts = opts.noRepo ? [] : await T.receiptsFromLedger(path.join(dir, '.bizcity/evidence'), T.knowledge(rows, { resolve }), 'open-ketoan', dir);
  return T.knowledge(rows, { resolve, receipts })[0];
};

test('FL-XR: lượt PASS sạch ở repo khai rõ ⇒ verified; lượt FAIL mới hơn ⇒ không che được', async () => {
  const r = repo(); r.commit(body(true)); await r.record();
  assert.equal((await inspect(r.dir)).learningState, 'verified');
  r.commit(body(false)); await r.record();
  const red = await inspect(r.dir);
  assert.equal(red.learningState, 'candidate');
  assert.match(red.learningNote, /FAIL/);
});

test('FL-XR: ca bị bỏ qua, tệp đổi sau lượt đo, cây bẩn, lượt của repo khác ⇒ không verified', async () => {
  const skipped = repo(); skipped.commit(body(true, true)); await skipped.record();
  assert.equal((await inspect(skipped.dir)).learningState, 'candidate');

  const changed = repo(); changed.commit(body(true)); await changed.record(); changed.commit(body(true) + '// đổi\n');
  assert.equal((await inspect(changed.dir)).learningState, 'candidate');

  const dirty = repo(); dirty.commit(body(true)); writeFileSync(path.join(dirty.dir, 'x.txt'), 'x'); await dirty.record();
  assert.equal((await inspect(dirty.dir)).learningState, 'candidate');

  const other = repo(); other.commit(body(true)); await other.record('open-cake');
  assert.equal((await inspect(other.dir)).learningState, 'candidate');
});

test('FL-XR: đổi tên, xoá, thoát khỏi repo, chỉ đúng đuôi, repo chưa khai ⇒ không tìm theo tên ở nơi khác', async () => {
  const r = repo(); r.commit(body(true)); await r.record();
  const status = async (ref, opts) => (await inspect(r.dir, ref, opts)).testRefs[0].status;
  assert.equal(await status(REF), 'found');
  assert.equal(await status('open-ketoan:test/pay.test.mjs'), 'missing'); // đường dẫn tương đối phải chính xác
  assert.equal(await status('open-ketoan:pay.test.mjs'), 'missing');
  assert.equal(await status(`open-ketoan:../x/${FILE}`), 'rejected');
  assert.equal(await status(REF, { noRepo: true }), 'inaccessible');
  renameSync(path.join(r.dir, FILE), path.join(r.dir, 'apps/api/test/pay2.test.mjs'));
  assert.equal(await status(REF), 'missing');
  rmSync(path.join(r.dir, 'apps/api/test/pay2.test.mjs'));
  assert.equal((await inspect(r.dir)).learningState, 'candidate');
});

test('FL-XR: biên nhận cũ PASS không che biên nhận mới FAIL, kể cả khi thứ tự trong mảng đảo', () => {
  const resolve = T.resolverFor(new Map([['a.test.mjs', ['a.test.mjs']]]));
  const rows = T.parse(HEAD + row('a.test.mjs'));
  const base = { failureId: 'open-silk:L-01', path: 'a.test.mjs', commit: 'c'.repeat(40), runId: 'r', dirty: false, stale: false };
  const state = (receipts) => T.knowledge(rows, { resolve, receipts })[0].learningState;
  const pass = { ...base, result: 'PASS', at: '2026-12-01T00:00:00Z' };
  const fail = { ...base, result: 'FAIL', at: '2026-12-02T00:00:00Z' };
  assert.equal(state([pass]), 'verified');
  assert.equal(state([pass, fail]), 'candidate');
  assert.equal(state([fail, pass]), 'candidate');
  assert.equal(state([{ ...fail, at: '2026-11-30T00:00:00Z' }, pass]), 'verified');
  assert.equal(state([{ ...fail, at: undefined }, pass]), 'candidate'); // không rõ thứ tự ⇒ không nhận PASS
});
