// [2026-12-07 10:00 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 (L-181) — không nạp mã ngoài phần được băm; symlink / junction / path traversal bị chặn.
//   Lỗ (trước bản sửa): hashModuleDir chỉ băm tệp thật (Dirent.isFile) ⇒ symlink trỏ ra ngoài thư mục module KHÔNG nằm trong băm, cũng không trong bizcity.lock.json:
//   cài xong, thêm `lib` → thư mục ngoài (hoặc đổi mã ở đó) ⇒ băm y nguyên, bộ nạp dev / installModules / Runner đều nạp.
//   Không cần CSDL. Windows: symlink tệp cần quyền (EPERM) ⇒ phần đó bỏ qua; junction thư mục chạy không cần quyền nên phủ đường chính.
//   Runner production trên CSDL thật: packages/server/test/at05-load-policy.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL ??= 'postgres://no-database@at05.invalid/none'; // không mở kết nối
process.env.OTEL_SDK_DISABLED = 'true';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SAMPLE = path.join(ROOT, 'examples', 'personal-assets', 'modules', 'insurance');
const { hashModuleDir, moduleDirEscapes } = await import('../dist/core/module-registry.js');
const { createDropInLoader } = await import('../../module-sdk/dist/dev-loader.js');
const L = await import('../dist/core/module-lifecycle.js');

const link = (target, at) => symlinkSync(target, at, 'junction'); // junction: thư mục, Windows không cần quyền; Linux / macOS bỏ qua kiểu
function tree() {
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-at05-'));
  const mod = path.join(tmp, 'app', 'modules', 'm'); mkdirSync(path.join(mod, 'sub'), { recursive: true });
  writeFileSync(path.join(mod, 'index.mjs'), 'export default 1;\n');
  writeFileSync(path.join(mod, 'sub', 'a.mjs'), 'export const a = 1;\n');
  const outside = path.join(tmp, 'outside'); mkdirSync(outside);
  writeFileSync(path.join(outside, 'evil.mjs'), 'export const evil = 1;\n');
  return { tmp, app: path.join(tmp, 'app'), mod, outside };
}

test('AT-05 lỗ đã có: băm thư mục bỏ qua junction ra ngoài — đổi mã ngoài đó, băm không đổi (vì vậy cần cổng riêng)', () => {
  const { mod, outside } = tree();
  const h0 = hashModuleDir(mod);
  link(outside, path.join(mod, 'lib'));
  writeFileSync(path.join(outside, 'evil.mjs'), 'export const evil = 2; // đổi sau khi cài\n');
  assert.equal(hashModuleDir(mod), h0, 'băm giữ nguyên (không lệch sổ bản cài đang chạy) — chỗ thoát do moduleDirEscapes bắt');
  assert.match(moduleDirEscapes(mod).join('\n'), /^lib: symlink trỏ ra ngoài thư mục module/);
});

test('AT-05 moduleDirEscapes: sạch ⇒ rỗng; junction trong ⇒ được; ra ngoài / gãy ⇒ nêu; node_modules bỏ qua; gốc artifact', () => {
  const { tmp, app, mod, outside } = tree();
  assert.deepEqual(moduleDirEscapes(mod), []);
  assert.deepEqual(moduleDirEscapes(mod, app), [], 'trong gốc');
  link(path.join(mod, 'sub'), path.join(mod, 'alias'));
  assert.deepEqual(moduleDirEscapes(mod), [], 'junction trỏ vào trong thư mục module: đích đã được băm');
  mkdirSync(path.join(mod, 'node_modules'));
  link(outside, path.join(mod, 'node_modules', 'dep'));
  assert.deepEqual(moduleDirEscapes(mod), [], 'node_modules ngoài phạm vi băm (như hashModuleDir)');
  link(outside, path.join(mod, 'sub', 'deep'));
  assert.deepEqual(moduleDirEscapes(mod).map((x) => x.split(':')[0]), ['sub/deep'], 'ở thư mục con cũng bắt');
  const gone = path.join(tmp, 'gone'); mkdirSync(gone); link(gone, path.join(mod, 'broken')); rmSync(gone, { recursive: true });
  assert.ok(moduleDirEscapes(mod).some((x) => /^broken: symlink gãy/.test(x)), moduleDirEscapes(mod).join('; '));
  // thư mục module là junction ra ngoài gốc artifact ⇒ nêu khi có gốc
  const { mod: m2 } = tree();
  const viaLink = path.join(app, 'modules', 'm2'); link(m2, viaLink);
  assert.deepEqual(moduleDirEscapes(viaLink), [], 'không khai gốc: nội dung tự đủ ⇒ không nêu');
  assert.match(moduleDirEscapes(viaLink, app)[0], /thư mục module trỏ tới .*, ngoài gốc artifact/);
  assert.match(moduleDirEscapes(path.join(app, 'modules', '..', '..', 'outside'), app)[0], /ngoài gốc artifact/, 'path traversal (..) ra ngoài gốc');
  assert.match(moduleDirEscapes(path.join(tmp, 'khong-co'))[0], /thư mục không có/);
});

test('AT-05 symlink TỆP ra ngoài (Linux / macOS; Windows cần quyền ⇒ bỏ qua)', (t) => {
  const { mod, outside } = tree();
  try { symlinkSync(path.join(outside, 'evil.mjs'), path.join(mod, 'evil.mjs'), 'file'); } catch (e) { if (e.code === 'EPERM') return t.skip('symlink tệp cần quyền trên máy này'); throw e; }
  assert.match(moduleDirEscapes(mod).join('\n'), /^evil\.mjs: symlink trỏ ra ngoài/);
});

test('AT-05 bộ nạp dev: cài xong thêm junction ra ngoài ⇒ load bỏ qua (UAR_MODULE_ESCAPE); install đã từ chối (discover); lock trỏ ../ ⇒ bỏ qua', async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-at05-dev-'));
  const dir = path.join(tmp, 'modules'); mkdirSync(dir);
  cpSync(SAMPLE, path.join(dir, 'insurance'), { recursive: true });
  const D = createDropInLoader({ dir, lockFile: path.join(tmp, 'modules.lock.json') });
  assert.equal(D.install('insurance', { by: 'người duyệt' }).outcome, 'written');
  assert.deepEqual((await D.load()).loaded.map((m) => m.manifest.key), ['insurance'], 'sạch ⇒ nạp');
  const outside = path.join(tmp, 'outside'); mkdirSync(outside); writeFileSync(path.join(outside, 'x.mjs'), 'export {};\n');
  link(outside, path.join(dir, 'insurance', 'lib'));
  const r = await D.load();
  assert.deepEqual(r.loaded, [], 'trước bản sửa: nạp (băm không đổi)');
  assert.match(r.skipped[0].reason, /UAR_MODULE_ESCAPE/);
  assert.throws(() => D.install('insurance', { by: 'người duyệt' }), /lib: liên kết tượng trưng không được phép/, 'install đã chặn từ trước (discover) — lỗ chỉ ở load');
  rmSync(path.join(dir, 'insurance', 'lib'));
  // path traversal qua lock: dir "../outside-mod"
  cpSync(SAMPLE, path.join(tmp, 'outside-mod'), { recursive: true });
  const lock = D.readLock(); lock.modules[0].dir = '../outside-mod'; writeFileSync(D.lockFile, JSON.stringify(lock));
  const r2 = await D.load();
  assert.deepEqual(r2.loaded, []);
  assert.match(r2.skipped[0].reason, /resolves outside|UAR_MODULE_ESCAPE/);
});

test('AT-05 installModules: không ghi băm cho thư mục có chỗ thoát (lỗi trước khi chạm CSDL)', async () => {
  const { mod, outside } = tree();
  link(outside, path.join(mod, 'lib'));
  const rep = await L.installModules([{ manifest: { key: 'esc', version: '1.0.0' }, dir: mod }], { by: 'test' });
  assert.equal(rep.installed.length, 0);
  assert.match(rep.errors.join('\n'), /^esc: mã module thoát khỏi thư mục được băm — lib: symlink trỏ ra ngoài .*UAR_MODULE_ESCAPE/);
});
