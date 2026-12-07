// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016) — bộ ghi lượt + sổ cục bộ, chạy THẬT: mỗi ca gọi CLI bizcity-evidence, CLI sinh tiến trình
//   node --test / node thật trên tệp test tạm, rồi đọc lại manifest, JUnit, chỉ mục trên đĩa. Mỗi ca một sổ tạm riêng (mkdtemp).
//   EL-AT-02 đạt · 03 không đạt (fail, huỷ / quá giờ, timeout bọc, lệnh hỏng, PASS giả L-165, không báo cáo, không ca) · 04 đủ / một phần · 05 chạy lại
//   · 06 song song + dựng lại chỉ mục · 07 sập / ghi hỏng / ghi-một-lần · 09 toàn vẹn / nhập · 10 riêng tư · 11 hạn giữ · 21 gọn nhẹ (đo chi phí ghi).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync, renameSync, cpSync } from 'node:fs';
import { homedir, hostname, tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LEAKS, addArtifact, beginRun, parseNodeJunit, parseRunnerSummaries, checkRun, commitRun, gc, importRun, latestRun, listRuns, newRunId, pinRun, readHistory, rebuildHistory, sha256Of, verifyRun,
} from '../dist/evidence/index.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..', '..');
const BIN = path.join(HERE, '..', 'bin', 'bizcity-evidence.mjs');
const TMP = mkdtempSync(path.join(tmpdir(), 'el-ghi-'));
after(() => rmSync(TMP, { recursive: true, force: true }));
let seq = 0;
const fresh = (tag) => { const d = path.join(TMP, `${tag}-${++seq}`); mkdirSync(d, { recursive: true }); return d; };
const fixture = (name, body) => { const d = fresh('fx'); const f = path.join(d, name); writeFileSync(f, body); return f; };

/** Gọi CLI thật. Trả { code, out, err, manifest (của lượt vừa ghi nếu có) }. */
function ev(dir, args, { cwd = REPO, env = {} } = {}) {
  const r = spawnSync(process.execPath, [BIN, ...args], { cwd, env: { ...process.env, BIZCITY_EVIDENCE_DIR: dir, ...env }, encoding: 'utf8', timeout: 180_000 });
  const id = /bằng chứng: (\d{8}T\d{9}Z-[0-9a-f]{16}) /.exec(r.stderr)?.[1];
  const mf = id ? path.join(dir, 'runs', id, 'manifest.json') : null;
  return { code: r.status, out: r.stdout, err: r.stderr, id, manifest: mf && existsSync(mf) ? JSON.parse(readFileSync(mf, 'utf8')) : null };
}
const run = (dir, cmd, opts = []) => ev(dir, ['run', ...opts, '--', ...cmd]);
const nodeTest = (file) => [process.execPath, '--test', file];

const PASS_TESTS = `import { test, describe } from 'node:test';
test('một', () => {}); test('hai', () => {});
test('bỏ qua', { skip: 'có lý do' }, () => {}); test('chưa làm', { todo: true }, () => {});
describe('nhóm', () => { test('ba', () => {}); });
`;

test('EL-AT-02 lượt đạt: node --test thật ⇒ PASS, số ca / thời gian / mã thoát khớp JUnit đã lưu, manifest qua bộ kiểm, chỉ mục khớp băm', () => {
  const dir = fresh('ev');
  const file = fixture('pass.test.mjs', PASS_TESTS);
  // ① chỉ reporter mặc định (khối tổng kết trên stdout) — đúng như lệnh chính thức chạy
  const plain = run(dir, nodeTest(file));
  assert.equal(plain.code, 0, plain.err); assert.equal(plain.manifest.status, 'PASS');
  assert.deepEqual(plain.manifest.counts, { level: 'case', total: 5, passed: 3, failed: 0, skipped: 1, todo: 1, cancelled: 0 });
  // ② lệnh tự ghi JUnit (--report-file): số ca từ JUnit, đối chiếu khối tổng kết, JUnit lưu làm artifact
  const junit = path.join(fresh('rp'), 'junit.xml');
  const r = run(dir, [process.execPath, '--test', '--test-reporter=spec', '--test-reporter-destination=stdout', '--test-reporter=junit', `--test-reporter-destination=${junit}`, file], ['--report-file', junit]);
  assert.equal(r.code, 0, r.err);
  const m = r.manifest;
  assert.equal(m.status, 'PASS'); assert.equal(m.exit_code, 0); assert.equal(m.runner, 'node:test');
  assert.deepEqual(m.counts, { level: 'case', total: 5, passed: 3, failed: 0, skipped: 1, todo: 1, cancelled: 0 });
  assert.match(m.source.commit, /^[0-9a-f]{40}$/);
  assert.ok(m.duration_ms > 0 && Date.parse(m.finished_at) >= Date.parse(m.started_at));
  assert.deepEqual(checkRun(m), []);
  // đếm độc lập trên JUnit đã lưu (không dùng parser của bộ ghi)
  const xml = readFileSync(path.join(dir, 'runs', r.id, 'artifacts', 'junit.xml'), 'utf8');
  assert.equal((xml.match(/<testcase /g) ?? []).length, 5);
  assert.equal((xml.match(/<skipped type="skipped"/g) ?? []).length, 1);
  assert.equal((xml.match(/<skipped type="todo"/g) ?? []).length, 1);
  assert.equal((xml.match(/<failure /g) ?? []).length, 0);
  const art = m.artifacts.find((a) => a.path === 'artifacts/junit.xml');
  assert.equal(art.sha256, sha256Of(readFileSync(path.join(dir, 'runs', r.id, art.path))));
  assert.ok(!existsSync(path.join(dir, 'runs', r.id, 'running.json')), 'running.json phải được gỡ khi chốt');
  const h = readHistory(dir).entries;
  assert.equal(h.length, 2); assert.equal(h[1].manifest_sha256, sha256Of(readFileSync(path.join(dir, 'runs', r.id, 'manifest.json'))));
  assert.equal(ev(dir, ['verify', '--all']).code, 0);
});

test('EL-AT-02 bộ đọc báo cáo: khối tổng kết spec / tap, nhiều runner cộng lại; khối cụt hoặc tổng sai ⇒ không đọc được', () => {
  const block = (p, f, s, c, td, n = p + f + s + c + td, mark = 'ℹ') => [`${mark} tests ${n}`, `${mark} suites 0`, `${mark} pass ${p}`, `${mark} fail ${f}`, `${mark} cancelled ${c}`, `${mark} skipped ${s}`, `${mark} todo ${td}`, `${mark} duration_ms 12.5`].join('\n');
  assert.deepEqual(parseRunnerSummaries(`x\n${block(3, 0, 1, 0, 1)}\n`), { found: 1, counts: { level: 'case', total: 5, passed: 3, failed: 0, skipped: 1, todo: 1, cancelled: 0 } });
  assert.deepEqual(parseRunnerSummaries(`${block(2, 1, 0, 0, 0, undefined, '#')}\n...\n${block(4, 0, 0, 1, 0)}`).counts, { level: 'case', total: 8, passed: 6, failed: 1, skipped: 0, todo: 0, cancelled: 1 });
  assert.deepEqual(parseRunnerSummaries('không có gì'), { found: 0, counts: null });
  assert.equal(parseRunnerSummaries(block(3, 0, 0, 0, 0, 9)).counts, null, 'tổng sai');
  assert.equal(parseRunnerSummaries('ℹ tests 3\nℹ pass 3\n').counts, null, 'khối cụt');
  assert.equal(parseNodeJunit('<testsuites>\n<!-- tests 2 -->\n<!-- pass 2 -->\n<!-- fail 0 -->\n<!-- cancelled 0 -->\n<!-- skipped 1 -->\n<!-- todo 0 -->\n</testsuites>'), null, 'JUnit tổng sai');
});

test('EL-AT-02 hồi quy: công cụ con tự gọi node --test --test-reporter=tap vẫn chạy; tên test chứa "KẾT LUẬN: KHÔNG ĐẠT" không bị coi là công cụ tự báo', () => {
  const dir = fresh('ev');
  // như kiem-uif / trust-scoreboard: tự gọi node --test với reporter riêng, đọc TAP của mình (nếu bọc tiêm reporter qua NODE_OPTIONS, node sập ở đây)
  const inner = fixture('con.test.mjs', `import { test } from 'node:test'; test('con', () => {});`);
  const tool = fixture('cong-cu-con.mjs', `import { spawnSync } from 'node:child_process';
const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', ${JSON.stringify(inner)}], { encoding: 'utf8' });
if (r.status !== 0 || !/^# pass 1$/m.test(r.stdout)) { console.error(r.stderr || r.stdout); process.exit(3); }
console.log('cong-cu-con: 1 qua — ĐẠT');`);
  const named = fixture('ten.test.mjs', `import { test } from 'node:test'; test('thoát 1 và in KẾT LUẬN: KHÔNG ĐẠT khi thiếu thẻ', () => {});`);
  const r = run(dir, [process.execPath, tool], ['--kind', 'checker']);
  assert.equal(r.code, 0, r.err); assert.equal(r.manifest.status, 'PASS');
  const n = run(dir, nodeTest(named));
  assert.equal(n.code, 0, n.err); assert.equal(n.manifest.status, 'PASS', JSON.stringify(n.manifest.reason));
});

test('EL-AT-03 không đạt: mọi kết cục đều được ghi, không cái nào thành PASS; mã thoát của lệnh gốc được giữ', async (t) => {
  const dir = fresh('ev');
  const cases = [];
  const expect = (label, r, status, code, cliExit) => {
    cases.push(label);
    assert.ok(r.manifest, `${label}: phải có manifest — ${r.err.slice(-300)}`);
    assert.equal(r.manifest.status, status, `${label}: ${JSON.stringify(r.manifest.reason)}`);
    assert.equal(r.manifest.reason?.code, code, label);
    assert.deepEqual(checkRun(r.manifest), [], label);
    assert.equal(r.code, cliExit, `${label}: mã thoát của bọc`);
  };
  await t.test('ca hỏng ⇒ FAIL, giữ mã thoát 1', () => {
    const r = run(dir, nodeTest(fixture('hong.test.mjs', `import { test } from 'node:test'; test('ok', () => {}); test('hỏng', () => { throw new Error('x'); });`)));
    expect('ca hỏng', r, 'FAIL', 'TESTS_FAILED', 1);
    assert.equal(r.manifest.exit_code, 1); assert.equal(r.manifest.counts.failed, 1);
  });
  await t.test('ca quá giờ của node:test (bị huỷ) ⇒ FAIL', () => {
    const r = run(dir, nodeTest(fixture('cham.test.mjs', `import { test } from 'node:test'; test('chậm', { timeout: 50 }, async () => { await new Promise((ok) => setTimeout(ok, 2000)); });`)));
    expect('huỷ', r, 'FAIL', 'TESTS_FAILED', 1);
    assert.equal(r.manifest.counts.cancelled, 1);
  });
  await t.test('bọc --timeout ⇒ TIMEOUT, cây tiến trình bị dừng, exit_code null', () => {
    const t0 = Date.now();
    const r = run(dir, [process.execPath, '-e', 'setTimeout(()=>{},120000)'], ['--kind', 'checker', '--report', 'off', '--timeout', '1500']);
    expect('timeout', r, 'TIMEOUT', 'TIMEOUT', 1);
    assert.equal(r.manifest.exit_code, null);
    assert.ok(Date.now() - t0 < 60_000, 'bọc phải dừng lệnh, không chờ hết 120 s');
  });
  await t.test('lệnh không chạy được ⇒ ERROR', () => {
    const r = run(dir, ['lenh-khong-ton-tai-el-p2'], ['--kind', 'checker', '--report', 'off']);
    expect('công cụ hỏng', r, 'ERROR', 'TOOL_ERROR', r.manifest?.exit_code);
    assert.notEqual(r.code, 0);
  });
  await t.test('PASS giả L-165: thoát 0 mà công cụ in KẾT LUẬN: KHÔNG ĐẠT ⇒ FAIL, bọc thoát 1', () => {
    const r = run(dir, [process.execPath, fixture('noi-doi.mjs', `console.log('KẾT LUẬN: KHÔNG ĐẠT (3 lỗi)'); process.exit(0);`)], ['--kind', 'checker']);
    expect('L-165', r, 'FAIL', 'TOOL_SAYS_FAIL', 1);
    assert.equal(r.manifest.exit_code, 0);
  });
  await t.test('thoát 0 nhưng JUnit có ca hỏng (lệnh nuốt mã thoát) ⇒ FAIL', () => {
    const inner = fixture('nuot.test.mjs', `import { test } from 'node:test'; test('hỏng', () => { throw new Error('x'); });`);
    const wrap = fixture('nuot.mjs', `import { spawnSync } from 'node:child_process'; spawnSync(process.execPath, ['--test', ${JSON.stringify(inner)}], { stdio: 'inherit' }); process.exit(0);`);
    const r = run(dir, [process.execPath, wrap]);
    expect('nuốt mã thoát', r, 'FAIL', 'TESTS_FAILED', 1);
    assert.equal(r.manifest.exit_code, 0);
  });
  await t.test('kind test thoát 0 mà không có báo cáo ⇒ UNKNOWN (không biết đã chạy gì)', () => {
    const r = run(dir, [process.execPath, '-e', '0']);
    expect('không báo cáo', r, 'UNKNOWN', 'NO_REPORT', 1);
  });
  await t.test('mẫu tệp không khớp tệp nào (node:test báo tests 0, thoát 0) ⇒ SKIPPED', () => {
    // lưu ý: node:test tính một tệp KHÔNG có test là 1 ca đạt (chính tệp đó) — đó là ngữ nghĩa của runner, bộ ghi không đoán lại
    const r = run(dir, nodeTest(path.join(fresh('rong'), '*.test.mjs')));
    expect('không ca', r, 'SKIPPED', 'NO_TESTS', 1);
  });
  await t.test('JUnit cụt (lệnh chết giữa khi ghi báo cáo) dù thoát 0 ⇒ UNKNOWN', () => {
    const junit = path.join(fresh('rp'), 'junit.xml');
    const r = run(dir, [process.execPath, fixture('cut.mjs', `import { writeFileSync } from 'node:fs'; writeFileSync(${JSON.stringify(junit)}, '<?xml version="1.0"?>\\n<testsuites>\\n<testcase name="a"/>'); process.exit(0);`)], ['--report-file', junit]);
    expect('JUnit cụt', r, 'UNKNOWN', 'REPORT_UNREADABLE', 1);
  });
  await t.test('JUnit lệch khối tổng kết của runner (báo cáo của lượt khác) dù thoát 0 ⇒ UNKNOWN', () => {
    const junit = path.join(fresh('rp'), 'junit.xml');
    const pass = fixture('lech.test.mjs', PASS_TESTS);
    const other = '<?xml version="1.0"?>\n<testsuites>\n<testcase name="a"/>\n<!-- tests 1 -->\n<!-- pass 1 -->\n<!-- fail 0 -->\n<!-- cancelled 0 -->\n<!-- skipped 0 -->\n<!-- todo 0 -->\n</testsuites>\n';
    const r = run(dir, [process.execPath, fixture('lech.mjs', `import { spawnSync } from 'node:child_process'; import { writeFileSync } from 'node:fs';
spawnSync(process.execPath, ['--test', ${JSON.stringify(pass)}], { stdio: 'inherit' }); writeFileSync(${JSON.stringify(junit)}, ${JSON.stringify(other)}); process.exit(0);`)], ['--report-file', junit]);
    expect('JUnit lệch', r, 'UNKNOWN', 'REPORT_UNREADABLE', 1);
  });
  assert.equal(cases.length, 10);
  assert.ok(!listRuns(dir).some((x) => x.status === 'PASS'), 'không lượt nào được thành PASS');
  assert.equal(ev(dir, ['verify', '--all']).code, 0, 'mọi lượt không đạt vẫn là bằng chứng hợp lệ');
});

test('EL-AT-04 đủ / một phần: lượt partial không bao giờ thay lượt full mới nhất', () => {
  const dir = fresh('ev');
  const file = fixture('p.test.mjs', PASS_TESTS);
  const full = run(dir, nodeTest(file), ['--scope', 'full', '--name', 'unit']);
  const part = run(dir, nodeTest(file), ['--scope', 'partial', '--name', 'unit', '--filter', 'một']);
  const partFail = run(dir, nodeTest(fixture('h.test.mjs', `import { test } from 'node:test'; test('h', () => { throw new Error('x'); });`)), ['--scope', 'partial', '--name', 'unit']);
  assert.equal(full.manifest.status, 'PASS'); assert.equal(part.manifest.status, 'PASS'); assert.equal(partFail.manifest.status, 'FAIL');
  assert.equal(part.manifest.scope.mode, 'partial'); assert.equal(part.manifest.scope.filter, 'một');
  assert.equal(latestRun(dir, { kind: 'test', mode: 'full', name: 'unit' }).run_id, full.id);
  assert.equal(latestRun(dir, { kind: 'test', mode: 'partial', name: 'unit' }).run_id, partFail.id);
  assert.match(ev(dir, ['latest', '--kind', 'test', '--name', 'unit']).out, new RegExp(`^${full.id} PASS test/full`));
});

test('EL-AT-05 chạy lại / chập chờn: lượt hỏng giữ nguyên, lượt chạy lại là lượt mới có retry_of', () => {
  const dir = fresh('ev');
  const marker = path.join(fresh('mk'), 'lan-dau');
  const file = fixture('chap-chon.test.mjs', `import { test } from 'node:test'; import { existsSync, writeFileSync } from 'node:fs';
test('chập chờn', () => { if (!existsSync(${JSON.stringify(marker)})) { writeFileSync(${JSON.stringify(marker)}, '1'); throw new Error('lần đầu hỏng'); } });`);
  const r1 = run(dir, nodeTest(file));
  assert.equal(r1.manifest.status, 'FAIL');
  const mf1 = path.join(dir, 'runs', r1.id, 'manifest.json');
  const before = readFileSync(mf1, 'utf8');
  const r2 = run(dir, nodeTest(file), ['--retry-of', r1.id]);
  assert.equal(r2.manifest.status, 'PASS'); assert.equal(r2.manifest.relations.retry_of, r1.id); assert.notEqual(r2.id, r1.id);
  assert.equal(readFileSync(mf1, 'utf8'), before, 'lượt hỏng không bị sửa');
  assert.deepEqual(listRuns(dir).map((x) => x.status), ['FAIL', 'PASS']);
  assert.ok(verifyRun(dir, r1.id).ok && verifyRun(dir, r2.id).ok);
  // retry_of trỏ lượt không có ⇒ không chốt; lệnh đạt nhưng bọc vẫn thoát khác 0 và nói rõ
  const r3 = run(dir, nodeTest(file), ['--retry-of', '20990101T000000000Z-0000000000000000']);
  assert.equal(r3.code, 70, r3.err); assert.match(r3.err, /KHÔNG GHI ĐƯỢC.*RELATION_UNKNOWN/);
});

test('EL-AT-06 song song: nhiều tiến trình, hai thư mục làm việc, một sổ ⇒ không trùng mã, không mất lượt; dựng lại chỉ mục khớp', async () => {
  const dir = fresh('ev');
  const other = fresh('worktree-khac'); // không phải repo git ⇒ lượt UNKNOWN NO_COMMIT, vẫn phải được ghi
  const N = 8;
  const go = (cwd) => new Promise((ok) => {
    const c = spawn(process.execPath, [BIN, 'run', '--kind', 'checker', '--report', 'off', '--', process.execPath, '-e', 'setTimeout(()=>{},150)'], { cwd, env: { ...process.env, BIZCITY_EVIDENCE_DIR: dir }, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = ''; c.stderr.on('data', (b) => { err += b; }); c.on('close', (code) => ok({ code, err }));
  });
  const res = await Promise.all(Array.from({ length: N }, (_, i) => go(i % 2 ? other : REPO)));
  assert.ok(res.every((r) => !/KHÔNG GHI ĐƯỢC/.test(r.err)), res.map((r) => r.err).join('\n'));
  const runs = listRuns(dir);
  assert.equal(runs.length, N); assert.equal(new Set(runs.map((r) => r.run_id)).size, N);
  assert.ok(runs.every((r) => r.state === 'COMMITTED'));
  assert.equal(runs.filter((r) => r.status === 'PASS').length, N / 2); assert.equal(runs.filter((r) => r.status === 'UNKNOWN').length, N / 2);
  const before = readHistory(dir);
  assert.equal(before.entries.length, N); assert.equal(before.broken, 0);
  // chỉ mục hỏng ⇒ dựng lại từ manifest, khớp bản ghi thêm
  writeFileSync(path.join(dir, 'history.jsonl'), '{hỏng\n');
  assert.equal(rebuildHistory(dir), N);
  const key = (e) => `${e.run_id}|${e.manifest_sha256}|${e.status}`;
  assert.deepEqual(readHistory(dir).entries.map(key).sort(), before.entries.map(key).sort());
  // mã lượt: 20 000 mã sinh liền (cùng mili giây) không trùng
  const ids = new Set(Array.from({ length: 20_000 }, () => newRunId().run_id));
  assert.equal(ids.size, 20_000);
});

test('EL-AT-07 sập / ghi hỏng: không bao giờ có lượt đạt; bọc nêu lỗi và thoát khác 0', async (t) => {
  await t.test('bọc bị giết giữa chừng ⇒ ABORTED (suy ra), không manifest, latest không thấy, verify báo lỗi', async () => {
    const dir = fresh('ev');
    const c = spawn(process.execPath, [BIN, 'run', '--kind', 'test', '--', process.execPath, '-e', 'setTimeout(()=>{},120000)'], { cwd: REPO, env: { ...process.env, BIZCITY_EVIDENCE_DIR: dir }, stdio: 'ignore' });
    const t0 = Date.now();
    while (!(existsSync(path.join(dir, 'runs')) && readdirSync(path.join(dir, 'runs')).some((id) => existsSync(path.join(dir, 'runs', id, 'running.json'))))) {
      if (Date.now() - t0 > 30_000) throw new Error('bọc không mở lượt');
      await new Promise((ok) => setTimeout(ok, 50));
    }
    await new Promise((ok) => setTimeout(ok, 300));
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(c.pid), '/T', '/F'], { stdio: 'ignore' }); else process.kill(c.pid, 'SIGKILL');
    await new Promise((ok) => c.on('close', ok));
    const runs = listRuns(dir);
    assert.equal(runs.length, 1); assert.equal(runs[0].state, 'ABORTED'); assert.equal(runs[0].status, 'ABORTED');
    assert.equal(latestRun(dir, { kind: 'test' }), null);
    const v = ev(dir, ['verify', runs[0].run_id]);
    assert.equal(v.code, 1); assert.match(v.out, /NOT_COMMITTED/);
  });
  await t.test('sổ không ghi được ⇒ lệnh vẫn chạy, bọc báo KHÔNG GHI ĐƯỢC và thoát 70 (lệnh đạt) hoặc giữ mã lệnh hỏng', () => {
    const blocker = path.join(fresh('ro'), 'la-tep');
    writeFileSync(blocker, 'không phải thư mục');
    const bad = path.join(blocker, 'evidence');
    const ok = run(bad, nodeTest(fixture('ok.test.mjs', `import { test } from 'node:test'; test('ok', () => {});`)));
    assert.equal(ok.code, 70); assert.match(ok.err, /KHÔNG GHI ĐƯỢC/);
    const hong = run(bad, nodeTest(fixture('h2.test.mjs', `import { test } from 'node:test'; test('h', () => { throw new Error('x'); });`)));
    assert.equal(hong.code, 1); assert.match(hong.err, /KHÔNG GHI ĐƯỢC/);
  });
  await t.test('manifest PASS thiếu bằng chứng bị từ chối khi chốt; chốt lại một lượt bị chặn (ghi-một-lần)', () => {
    const dir = fresh('ev');
    const r = run(dir, nodeTest(fixture('ok2.test.mjs', `import { test } from 'node:test'; test('ok', () => {});`)));
    const mf = path.join(dir, 'runs', r.id, 'manifest.json');
    const text = readFileSync(mf, 'utf8');
    assert.throws(() => commitRun(dir, JSON.parse(text)), /ALREADY_COMMITTED/);
    assert.equal(readFileSync(mf, 'utf8'), text);
    const { run_id, started_at } = newRunId();
    beginRun(dir, { run_id, started_at, kind: 'test', scope: { mode: 'full' } });
    const fake = { ...JSON.parse(text), run_id, started_at, source: {} }; // PASS không commit
    assert.throws(() => commitRun(dir, fake), /INVALID_MANIFEST.*R-VR-3/);
    assert.ok(!existsSync(path.join(dir, 'runs', run_id, 'manifest.json')));
    assert.equal(listRuns(dir).find((x) => x.run_id === run_id).status, 'RUNNING');
  });
});

test('EL-AT-09 toàn vẹn / nhập: sửa byte, sửa manifest, path traversal, symlink / junction thoát ⇒ chặn; nhập cùng băm idempotent, cùng mã khác băm ⇒ chặn', async (t) => {
  const mk = () => { const dir = fresh('ev'); const r = run(dir, nodeTest(fixture('i.test.mjs', PASS_TESTS))); assert.equal(r.manifest.status, 'PASS'); return { dir, id: r.id, rd: path.join(dir, 'runs', r.id) }; };
  await t.test('sửa một byte của artifact ⇒ ARTIFACT_TAMPERED', () => {
    const { dir, id, rd } = mk();
    const f = path.join(rd, 'artifacts', 'output.log'); const b = readFileSync(f); b[10] ^= 1; writeFileSync(f, b);
    const v = verifyRun(dir, id); assert.equal(v.ok, false); assert.ok(v.problems.some((p) => p.code === 'ARTIFACT_TAMPERED'));
    assert.equal(ev(dir, ['verify', id]).code, 1);
  });
  await t.test('sửa manifest (vẫn đúng khuôn) ⇒ MANIFEST_TAMPERED theo băm trong chỉ mục', () => {
    const { dir, id, rd } = mk();
    const f = path.join(rd, 'manifest.json'); const m = JSON.parse(readFileSync(f, 'utf8')); m.duration_ms += 1;
    rmSync(f); writeFileSync(f, `${JSON.stringify(m, null, 2)}\n`);
    assert.deepEqual(checkRun(m), []);
    const v = verifyRun(dir, id); assert.equal(v.ok, false); assert.ok(v.problems.some((p) => p.code === 'MANIFEST_TAMPERED'));
  });
  await t.test('path traversal trong artifact ⇒ chặn khi kiểm và khi nhập', () => {
    const { rd } = mk();
    const src = fresh('src'); const copy = path.join(src, path.basename(rd)); cpSync(rd, copy, { recursive: true });
    const f = path.join(copy, 'manifest.json'); const m = JSON.parse(readFileSync(f, 'utf8')); m.artifacts[0].path = '../../thoat.txt';
    writeFileSync(f, JSON.stringify(m));
    assert.throws(() => importRun(fresh('ev'), copy), /IMPORT_REJECTED.*(schema|PATH_TRAVERSAL)/);
  });
  await t.test('artifacts/ là junction / symlink trỏ ra ngoài (cùng nội dung, cùng băm) ⇒ SYMLINK', (tt) => {
    const { dir, id, rd } = mk();
    const outside = fresh('ngoai'); cpSync(path.join(rd, 'artifacts'), outside, { recursive: true });
    renameSync(path.join(rd, 'artifacts'), path.join(rd, 'artifacts.goc'));
    try { symlinkSync(outside, path.join(rd, 'artifacts'), 'junction'); } catch (e) { tt.skip(`máy không cho tạo junction / symlink (${e.code}) — chưa kiểm, không phải đạt`); return; }
    const v = verifyRun(dir, id); assert.equal(v.ok, false); assert.ok(v.problems.some((p) => p.code === 'SYMLINK'), JSON.stringify(v.problems));
  });
  await t.test('nhập: lần đầu nhập, lần hai cùng băm không làm gì, cùng mã khác băm bị chặn', () => {
    const { rd, id } = mk();
    const dest = fresh('ev');
    assert.deepEqual(importRun(dest, rd), { run_id: id, imported: true });
    assert.deepEqual(importRun(dest, rd), { run_id: id, imported: false });
    assert.equal(readHistory(dest).entries.length, 1);
    assert.ok(verifyRun(dest, id).ok);
    const src = fresh('src'); const copy = path.join(src, id); cpSync(rd, copy, { recursive: true });
    const f = path.join(copy, 'manifest.json'); const m = JSON.parse(readFileSync(f, 'utf8')); m.duration_ms += 7; writeFileSync(f, JSON.stringify(m, null, 2));
    assert.throws(() => importRun(dest, copy), /DUPLICATE_ID_DIFFERENT/);
    const ci = ev(dest, ['import', rd]); assert.equal(ci.code, 0); assert.match(ci.out, /cùng băm — không làm gì/);
  });
});

test('EL-AT-10 riêng tư: DSN có mật khẩu, token, JWT, đường dẫn máy, tên máy không lọt vào manifest, artifact hay chỉ mục', () => {
  const dir = fresh('ev');
  const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJlbC1wMi10ZXN0In0.c2lnbmF0dXJlLXZhbHVl';
  const machinePath = path.join(homedir(), 'du-an-bi-mat', 'x.txt');
  const leak = fixture('ro-ri.mjs', `console.log(process.argv.slice(2).join(' ')); console.log('cwd', process.cwd(), 'host', ${JSON.stringify(hostname())}); console.error('DATABASE_URL=postgres://u:mat-khau-goc@db:5432/x');`);
  const r = run(dir, [process.execPath, leak, 'postgres://admin:hunter2-el@db.local:5432/app', 'API_TOKEN=tok-el-p2-123456', jwt, machinePath, path.join(tmpdir(), 'tam', 'y.txt')], ['--kind', 'checker', '--name', `chay tu ${machinePath}`]);
  assert.ok(r.manifest, r.err);
  assert.deepEqual(checkRun(r.manifest), [], 'manifest phải qua R-VR-9');
  const rd = path.join(dir, 'runs', r.id);
  const all = [readFileSync(path.join(rd, 'manifest.json'), 'utf8'), ...readdirSync(path.join(rd, 'artifacts')).map((f) => readFileSync(path.join(rd, 'artifacts', f), 'utf8')), readFileSync(path.join(dir, 'history.jsonl'), 'utf8')].join('\n');
  for (const secret of ['hunter2-el', 'mat-khau-goc', 'tok-el-p2-123456', jwt, homedir(), homedir().replace(/\\/g, '/'), REPO, hostname()]) assert.ok(!all.includes(secret), `lọt: ${secret}`);
  for (const line of all.split('\n')) for (const [re, what] of LEAKS) assert.ok(!re.test(line), `${what} lọt: ${line.slice(0, 160)}`);
  const log = readFileSync(path.join(rd, 'artifacts', 'output.log'), 'utf8');
  assert.match(log, /postgres:\/\/<redacted>@db\.local/); assert.match(log, /<redacted:API_TOKEN>/); assert.match(log, /<jwt>/);
  assert.ok(!log.includes('admin'), 'tên người dùng trong DSN cũng bỏ');
  assert.ok(r.manifest.artifacts.every((a) => a.visibility === 'private'), 'artifact mặc định private');
});

test('EL-AT-11 hạn giữ: gc --dry-run không xoá; gc xoá artifact lượt cũ chưa ghim, giữ manifest + chỉ mục; verify báo unavailable', () => {
  const dir = fresh('ev');
  const file = fixture('g.test.mjs', `import { test } from 'node:test'; test('ok', () => {});`);
  const ids = [run(dir, nodeTest(file)).id, run(dir, nodeTest(file)).id, run(dir, nodeTest(file)).id];
  pinRun(dir, ids[0], 'release v0.8.0-beta.12');
  const later = new Date(Date.now() + 10 * 86_400_000);
  const hist = readFileSync(path.join(dir, 'history.jsonl'), 'utf8');
  const dry = gc(dir, { olderThanDays: 7, dryRun: true, now: later });
  assert.deepEqual(dry.map((x) => x.run_id), ids.slice(1)); assert.ok(dry.every((x) => !x.removed && x.bytes > 0));
  assert.ok(ids.every((id) => existsSync(path.join(dir, 'runs', id, 'artifacts', 'output.log'))), 'dry-run không được xoá');
  const cli = ev(dir, ['gc', '--older-than-days', '0', '--dry-run']); assert.equal(cli.code, 0); assert.match(cli.out, /gc --dry-run: 2 lượt/);
  const done = gc(dir, { olderThanDays: 7, now: later });
  assert.deepEqual(done.map((x) => x.run_id), ids.slice(1));
  assert.ok(existsSync(path.join(dir, 'runs', ids[0], 'artifacts', 'output.log')), 'lượt ghim giữ nguyên');
  assert.ok(ids.every((id) => existsSync(path.join(dir, 'runs', id, 'manifest.json'))), 'manifest không bao giờ bị xoá');
  assert.equal(readFileSync(path.join(dir, 'history.jsonl'), 'utf8'), hist, 'chỉ mục không đổi');
  const v = verifyRun(dir, ids[1]);
  assert.equal(v.ok, true); assert.equal(v.complete, false); assert.ok(v.problems.every((p) => p.code === 'ARTIFACT_UNAVAILABLE'));
  const cv = ev(dir, ['verify', '--all']); assert.equal(cv.code, 0); assert.match(cv.out, /thiếu artifact 2/);
  assert.equal(verifyRun(dir, ids[0]).complete, true);
});

test('EL-AT-21 gọn nhẹ: không phụ thuộc mới, không CSDL; đo chi phí ghi một lượt', (t) => {
  const pkg = JSON.parse(readFileSync(path.join(HERE, '..', 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies).sort(), ['@bizcity/platform', '@bizcity/server', 'pg'], 'EL không thêm phụ thuộc runtime');
  const dir = fresh('ev');
  const r = run(dir, nodeTest(fixture('c.test.mjs', `import { test } from 'node:test'; test('ok', () => {});`)));
  const tmpl = r.manifest;
  const ms = []; let bytes = 0;
  for (let i = 0; i < 40; i++) {
    const { run_id, started_at } = newRunId();
    const t0 = performance.now();
    beginRun(dir, { run_id, started_at, kind: 'test', scope: { mode: 'full' } });
    const a = addArtifact(dir, run_id, 'junit.xml', '<testsuites></testsuites>', { media_type: 'application/xml' });
    commitRun(dir, { ...tmpl, run_id, started_at, finished_at: started_at, artifacts: [a] });
    ms.push(performance.now() - t0);
    bytes += readFileSync(path.join(dir, 'runs', run_id, 'manifest.json')).length;
  }
  ms.sort((a, b) => a - b);
  const median = ms[20]; const p95 = ms[38]; const perRun = Math.round(bytes / 40);
  t.diagnostic(`chi phí ghi một lượt: trung vị ${median.toFixed(1)} ms · p95 ${p95.toFixed(1)} ms · manifest ${perRun} byte`);
  assert.ok(median < 250, `ghi một lượt quá chậm: ${median} ms`);
  assert.ok(perRun < 16 * 1024, `manifest quá to: ${perRun} byte`);
  assert.equal(readHistory(dir).entries.length, 41);

});
