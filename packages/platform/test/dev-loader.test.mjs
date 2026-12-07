// [2026-12-04 08:18 PM Johnny Chu - Chu Hoàng Anh] DX-LOADER — test của bộ nạp module drop-in dùng chung (@bizcity/module-sdk/dev-loader, PHASE-005 · 50 §7 L-7).
//   Không cần CSDL: sổ cài (lock), băm mã TRƯỚC khi import, dry-run không ghi, cần người duyệt, cài lại cùng mã không ghi lại, mã bị sửa / thư mục mất /
//   thư mục thoát ra ngoài / bản lệch / không export hàm ⇒ bỏ qua có lý do (không ném), chặn khi NODE_ENV=production (L-4), mặt tiền module không xuất bộ nạp (L-1).
//   Vòng đời đầy đủ trên CSDL thật: examples/personal-assets/test/modules.test.mjs, templates/minimal-app/test/modules.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { appendFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL ??= 'postgres://no-database@dev-loader.invalid/none'; // bộ nạp không mở kết nối nào
process.env.OTEL_SDK_DISABLED = 'true';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SAMPLE = path.join(ROOT, 'examples', 'personal-assets', 'modules', 'insurance');
const { createDropInLoader, DROP_IN_SDK } = await import('../../module-sdk/dist/dev-loader.js');
const { hashModuleDir } = await import('../dist/core/module-registry.js');

function fresh() {
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-devload-'));
  const dir = path.join(tmp, 'modules'); mkdirSync(dir);
  cpSync(SAMPLE, path.join(dir, 'insurance'), { recursive: true });
  return { tmp, dir, L: createDropInLoader({ dir, lockFile: path.join(tmp, 'modules.lock.json') }) };
}
const code = (fn) => { try { fn(); return 'OK'; } catch (e) { return e.code ?? e.message; } };

test('install: khám chỉ đọc; dry-run không ghi; cần người duyệt; ghi một dòng lock có băm; cài lại cùng mã ⇒ unchanged', () => {
  const { L, dir } = fresh();
  assert.deepEqual(L.folders().map((f) => path.basename(f)), ['insurance']);
  const r = L.inspect('insurance', ['personal.asset.list']);
  assert.deepEqual([r.ok, r.manifest.id, r.plan.action], [true, 'personal.insurance', 'install']);
  assert.equal(L.install('insurance', { dryRun: true }).outcome, 'dry-run');
  assert.equal(existsSync(L.lockFile), false, 'dry-run không tạo lock');
  assert.equal(code(() => L.install('insurance', {})), 'VALIDATION_ERROR', 'không có người duyệt ⇒ từ chối');
  const w = L.install('insurance', { by: 'người duyệt', now: new Date('2026-12-04T00:00:00Z') });
  assert.equal(w.outcome, 'written');
  assert.deepEqual(L.readLock().modules.map((m) => [m.key, m.version, m.dir, m.hash, m.installedBy, m.installedAt]),
    [['insurance', r.manifest.version, 'insurance', hashModuleDir(path.join(dir, 'insurance')), 'người duyệt', '2026-12-04T00:00:00.000Z']]);
  assert.equal(L.install('insurance', { by: 'người khác' }).outcome, 'unchanged');
  assert.equal(L.readLock().modules[0].installedBy, 'người duyệt', 'không ghi lại');
});

test('install từ chối: thư mục chứa khoá khác, manifest hỏng, trùng action của app', () => {
  const { L, dir } = fresh();
  cpSync(path.join(dir, 'insurance'), path.join(dir, 'other'), { recursive: true });
  assert.equal(code(() => L.install('other', { by: 'x' })), 'VALIDATION_ERROR', 'tên thư mục ≠ khoá module');
  writeFileSync(path.join(dir, 'other', 'bizcity.module.json'), '{ hỏng');
  assert.equal(L.inspect('other').ok, false);
  assert.equal(code(() => L.install('insurance', { by: 'x', appActionIds: ['insurance.policy.list'] })), 'VALIDATION_ERROR', 'action đã có trong app');
  assert.equal(existsSync(L.lockFile), false);
});

test('load: module nhận SDK công khai; mã bị sửa / thư mục mất / thư mục thoát ra ngoài / bản lệch / không export hàm ⇒ bỏ qua có lý do, không ném', async () => {
  const { L, dir, tmp } = fresh();
  L.install('insurance', { by: 'x' });
  const ok = await L.load();
  assert.deepEqual([ok.loaded.map((m) => m.manifest.key), ok.skipped], [['insurance'], []]);
  assert.ok(ok.loaded[0].actions.some((a) => a.id === 'insurance.policy.create'));
  assert.ok(Object.isFrozen(DROP_IN_SDK) && typeof DROP_IN_SDK.defineModule === 'function');

  appendFileSync(path.join(dir, 'insurance', 'module.mjs'), '\n// đổi sau khi cài\n');
  assert.match((await L.load()).skipped[0].reason, /code changed since install/);

  const lock = L.readLock();
  const write = (patch) => writeFileSync(L.lockFile, JSON.stringify({ modules: [{ ...lock.modules[0], ...patch }] }));
  const outside = path.join(tmp, 'ngoai'); cpSync(SAMPLE, outside, { recursive: true });
  write({ dir: '../ngoai', hash: hashModuleDir(outside) });
  assert.match((await L.load()).skipped[0].reason, /outside/);
  write({ dir: 'khong-co' });
  assert.match((await L.load()).skipped[0].reason, /is gone/);
});

test('load: bản trong mã ≠ bản trong lock, hoặc module.mjs không export hàm ⇒ bỏ qua có lý do', async () => {
  // module nhỏ không có thực thể (mỗi tiến trình chỉ khai một thực thể một lần, nên không dùng lại insurance ở đây)
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-devload-tiny-'));
  const dir = path.join(tmp, 'modules'); const mdir = path.join(dir, 'tiny'); mkdirSync(mdir, { recursive: true });
  const L = createDropInLoader({ dir, lockFile: path.join(tmp, 'lock.json') });
  const manifest = { contract: 'bizcity_module@1', id: 'personal.tiny', key: 'tiny', kind: 'module', version: '1.0.0', label: 'Tiny', description: 'test', owners: ['@t'], standard: '^1.0', requires: { capabilities: [] }, actions: [] };
  writeFileSync(path.join(mdir, 'bizcity.module.json'), JSON.stringify(manifest));
  const entry = (v) => `export default ({ defineModule }) => defineModule({ manifest: { ...${JSON.stringify(manifest)}, version: '${v}' }, actions: [] });\n`;
  const lockIt = () => writeFileSync(L.lockFile, JSON.stringify({ modules: [{ key: 'tiny', id: 'personal.tiny', version: '1.0.0', dir: 'tiny', hash: hashModuleDir(mdir), installedBy: 'x', installedAt: 'x' }] }));
  writeFileSync(path.join(mdir, 'module.mjs'), entry('2.0.0')); lockIt();
  assert.match((await L.load()).skipped[0].reason, /declares tiny@2\.0\.0, lock says tiny@1\.0\.0/);
  // thư mục khác: ESM giữ bản đã import theo URL trong cùng tiến trình
  const nd = path.join(dir, 'nofn'); mkdirSync(nd); writeFileSync(path.join(nd, 'bizcity.module.json'), JSON.stringify({ ...manifest, id: 'personal.nofn', key: 'nofn' }));
  writeFileSync(path.join(nd, 'module.mjs'), 'export const x = 1;\n');
  writeFileSync(L.lockFile, JSON.stringify({ modules: [{ key: 'nofn', id: 'personal.nofn', version: '1.0.0', dir: 'nofn', hash: hashModuleDir(nd), installedBy: 'x', installedAt: 'x' }] }));
  const r = await L.load();
  assert.deepEqual(r.loaded, []); assert.match(r.skipped[0].reason, /must export default/);
});

test('L-4: NODE_ENV=production ⇒ install và load từ chối (FORBIDDEN), không ghi gì, không import gì', async () => {
  const { L } = fresh();
  const was = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    assert.equal(code(() => L.install('insurance', { by: 'x' })), 'FORBIDDEN');
    assert.equal(existsSync(L.lockFile), false);
    await assert.rejects(L.load(), (e) => e.code === 'FORBIDDEN' && /chỉ dùng khi dev/.test(e.message));
  } finally { if (was === undefined) delete process.env.NODE_ENV; else process.env.NODE_ENV = was; }
});

test('L-1: mặt tiền @bizcity/module-sdk (thứ module import) không xuất bộ nạp; package.json có đường vào riêng ./dev-loader', async () => {
  const sdk = await import('../../module-sdk/dist/index.js');
  assert.equal('createDropInLoader' in sdk, false);
  const pkg = JSON.parse(readFileSync(path.join(ROOT, 'packages', 'module-sdk', 'package.json'), 'utf8'));
  assert.equal(pkg.exports['./dev-loader'].import, './dist/dev-loader.js');
});
