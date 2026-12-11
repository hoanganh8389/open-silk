// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — khung chạy check dùng chung: phán trạng thái, baseline bánh cóc, worker cắt check treo, ngữ cảnh app, lane diagnostics
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const C = await import('../dist/conformance/index.js');
let tmp, checks, diags;
const w = (rel, body) => { const f = path.join(tmp, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, body); return f; };

before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'conf-'));
  checks = path.join(tmp, 'checks');
  diags = path.join(tmp, 'diagnostics');
  w('checks/a/pass.check.mjs', `export default { id: 'C-1', title: 'đạt', run: (ctx) => ({ examined: 3, findings: [] }) };`);
  w('checks/a/many.check.mjs', `export const checks = [
    { id: 'C-2', title: 'hai phát hiện', run: (ctx) => ({ findings: [ctx.finding('x.ts', 10, 'thiếu A'), ctx.finding('y.ts', 4, 'thiếu B')] }) },
    { id: 'C-3', title: 'chỉ cảnh báo', enforce: 'info', run: (ctx) => ({ findings: [ctx.finding('z.ts', 1, 'nên sửa')] }) },
    { id: 'C-10', title: 'chưa bắt buộc', enforce: 'planned', run: () => ({ findings: [{ file: 'q', message: 'chưa' }] }) },
  ];`);
  w('checks/b/boom.check.mjs', `export default { id: 'C-4', title: 'ném lỗi', run: () => { throw new Error('vỡ'); } };`);
  w('checks/b/ctx.check.mjs', `export default { id: 'C-5', title: 'đọc ngữ cảnh app', run: (ctx) => ({ findings: ctx.appName === 'ke-toan' && ctx.mode === 'repo' ? [] : [ctx.finding(null, null, 'thiếu ngữ cảnh app: ' + ctx.appName)] }) };`);
  w('checks/b/README.md', 'không phải check');
  w('diagnostics/db.diag.mjs', `export const checks = [
    { id: 'D-1', title: 'cần CSDL', run: (ctx) => ({ examined: ctx.db.rows, findings: [] }) },
    { id: 'D-2', title: 'đạt rỗng', run: () => ({ examined: 0, findings: [] }) },
    { id: 'D-3', title: 'planned vẫn chạy', enforce: 'planned', run: () => ({ readiness: 0.5 }) },
  ];`);
  w('ctx.mjs', `export function createContext(base) { return { ...base, appName: 'ke-toan' }; }`);
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const opts = (x = {}) => ({ root: tmp, dirs: [{ dir: checks }, { dir: diags }], contextModule: path.join(tmp, 'ctx.mjs'), jobs: 2, ...x });
const byId = (rep) => Object.fromEntries(rep.results.map((r) => [r.id, r]));

test('dấu vân tay không phụ thuộc số dòng; key thắng message; bỏ dấu thời gian', () => {
  assert.equal(C.fingerprint('X', { file: 'a.ts', line: 3, message: 'm  n' }), C.fingerprint('X', { file: 'a.ts', line: 99, message: 'm n' }));
  assert.equal(C.fingerprint('X', { file: 'a.ts', message: 'đổi chữ', key: 'k1' }), 'X|a.ts|k1');
  assert.equal(C.fingerprint('X', { file: null, message: 'lúc 2026-12-11T10:00:00.000Z hỏng' }), 'X|-|lúc  hỏng');
});

test('không có baseline: phát hiện mới ⇒ fail; info ⇒ warn; planned; lỗi ⇒ error; ngữ cảnh app; diagnostics không CSDL ⇒ skip (planned vẫn chạy); exit 1', async () => {
  const rep = await C.runChecks(opts());
  const r = byId(rep);
  assert.equal(r['C-1'].status, 'pass'); assert.equal(r['C-1'].examined, 3);
  assert.equal(r['C-2'].status, 'fail'); assert.equal(r['C-2'].findings.length, 2);
  assert.equal(r['C-3'].status, 'warn');
  assert.equal(r['C-10'].status, 'planned');
  assert.equal(r['C-4'].status, 'error'); assert.match(r['C-4'].error, /vỡ/);
  assert.equal(r['C-5'].status, 'pass', JSON.stringify(r['C-5'].findings));
  assert.equal(r['D-1'].status, 'skip'); assert.equal(r['D-2'].status, 'skip'); assert.equal(r['D-3'].status, 'planned');
  assert.equal(r['C-2'].file, 'checks/a/many.check.mjs');
  assert.deepEqual(rep.results.map((x) => x.id).filter((id) => id.startsWith('C-')), ['C-1', 'C-2', 'C-3', 'C-4', 'C-5', 'C-10'], 'sắp số tự nhiên');
  assert.equal(rep.exitCode, 1);
  assert.equal(rep.partial, false);
});

test('diagnostics có CSDL: chạy ở luồng chính với db.handle; examined 0 ⇒ ghi chú "đạt rỗng"', async () => {
  const rep = await C.runChecks(opts({ lane: 'diagnostics', db: { available: true, handle: { rows: 7 } } }));
  const r = byId(rep);
  assert.equal(r['D-1'].status, 'pass'); assert.equal(r['D-1'].examined, 7);
  assert.equal(r['D-2'].status, 'pass'); assert.match(r['D-2'].notes.join(' '), /đạt rỗng/);
  assert.equal(rep.partial, true);
});

test('baseline bánh cóc: nợ đã biết ⇒ debt; cập nhật từ chối tăng, cho phép khi được duyệt, tự bớt khi đã sửa; strict + nợ đã sửa chưa dọn ⇒ exit 1', async () => {
  const file = path.join(tmp, 'baseline.json');
  const noErr = () => opts({ dirs: [{ dir: path.join(checks, 'a') }] }); // bỏ check lỗi (C-4) để cập nhật được
  const first = await C.runChecks(noErr());
  assert.throws(() => C.updateBaseline(first, file), /chỉ được bớt: 2 nợ mới/);
  assert.equal(fs.existsSync(file), false, 'từ chối thì không ghi');
  const u = C.updateBaseline(first, file, { allowIncrease: true, today: '2026-12-11' });
  assert.deepEqual([u.before, u.after, u.added.length], [0, 2, 2]);
  const b = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.equal(b.contract, 'bizcity_check_baseline@1'); assert.deepEqual(Object.keys(b.checks), ['C-2'], 'info / planned không vào baseline');
  // người duyệt ghi lý do — lần cập nhật sau giữ lại
  b.checks['C-2'].debts[0].why = 'ADR-1'; fs.writeFileSync(file, JSON.stringify(b));
  const second = await C.runChecks({ ...noErr(), baselineFile: file });
  assert.equal(byId(second)['C-2'].status, 'debt');
  assert.equal(second.exitCode, 0);
  // sửa một nợ: phát hiện y.ts biến mất ⇒ fixed; strict ⇒ đỏ; cập nhật ⇒ bớt, giữ why
  w('checks/a/many.check.mjs', fs.readFileSync(path.join(checks, 'a/many.check.mjs'), 'utf8').replace(", ctx.finding('y.ts', 4, 'thiếu B')", ''));
  const third = await C.runChecks({ ...noErr(), baselineFile: file, strict: true });
  assert.equal(byId(third)['C-2'].status, 'debt'); assert.equal(third.fixed, 1); assert.equal(third.exitCode, 1, 'strict');
  const u3 = C.updateBaseline(third, file);
  assert.deepEqual([u3.before, u3.after], [2, 1]);
  assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).checks['C-2'].debts[0].why, 'ADR-1');
});

test('cập nhật baseline: từ chối lần chạy một phần và lần chạy có check lỗi', async () => {
  const file = path.join(tmp, 'b2.json');
  await assert.rejects(async () => C.updateBaseline(await C.runChecks(opts({ only: ['C-1'] })), file), /chạy đủ/);
  await assert.rejects(async () => C.updateBaseline(await C.runChecks(opts()), file), /check lỗi/);
  await assert.rejects(() => C.runChecks(opts({ only: ['KHONG-CO'] })), /không có check: KHONG-CO/);
});

test('check treo bị cắt theo timeoutMs, worker được thay, các check sau vẫn chạy', async () => {
  const d = path.join(tmp, 'treo');
  w('treo/1.check.mjs', `export default { id: 'T-1', title: 'treo', run: () => new Promise(() => {}) };`);
  w('treo/2.check.mjs', `export default { id: 'T-2', title: 'sau', run: () => ({ findings: [] }) };`);
  const rep = await C.runChecks({ root: tmp, dirs: [{ dir: d }], jobs: 1, timeoutMs: 800 });
  const r = byId(rep);
  assert.equal(r['T-1'].status, 'error'); assert.match(r['T-1'].error, /quá 800 ms/);
  assert.equal(r['T-2'].status, 'pass');
});

test('trùng id giữa hai tệp ⇒ lỗi rõ; check thiếu run ⇒ lỗi rõ; mô-đun ngữ cảnh thiếu createContext ⇒ check báo error', async () => {
  w('trung/a.check.mjs', `export default { id: 'X-1', title: 'a', run: () => ({}) };`);
  w('trung/b.check.mjs', `export default { id: 'X-1', title: 'b', run: () => ({}) };`);
  await assert.rejects(() => C.discoverChecks([{ dir: path.join(tmp, 'trung') }]), /trùng id check X-1/);
  w('thieu/a.check.mjs', `export default { id: 'Y-1', title: 'a' };`);
  await assert.rejects(() => C.discoverChecks([{ dir: path.join(tmp, 'thieu') }]), /thiếu id hoặc run/);
  w('ctxhong.mjs', 'export const x = 1;');
  const rep = await C.runChecks({ root: tmp, dirs: [{ dir: path.join(checks, 'a') }], only: ['C-1'], contextModule: pathToFileURL(path.join(tmp, 'ctxhong.mjs')).href });
  assert.equal(byId(rep)['C-1'].status, 'error'); assert.match(byId(rep)['C-1'].error, /createContext/);
});
