// [2026-12-07 10:25 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-05 (L-181) — Runner không nạp mã ngoài phần được băm, trên Postgres thật.
//   Kịch bản tấn công: module cài sạch (sổ ghi băm), SAU ĐÓ thêm junction `lib` → thư mục ngoài. Băm thư mục không đổi (symlink không được băm)
//   ⇒ trước bản sửa: production nạp như thường. Sau: production từ chối (UAR_MODULE_ESCAPE trong chi tiết), dev nạp kèm cảnh báo; khai `root`
//   ⇒ thư mục module (qua junction) nằm ngoài gốc artifact cũng bị từ chối. Mỗi bước một tiến trình con (fixtures/at05-boot.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at05_server');
const BOOT = fileURLToPath(new URL('./fixtures/at05-boot.mjs', import.meta.url));
function step(op, env) {
  const r = spawnSync(process.execPath, [BOOT], { env: { ...process.env, DATABASE_URL: url, AT05_OP: op, AT05_ROOT: '', ...env }, encoding: 'utf8', timeout: 150_000 });
  const line = r.stdout.split('\n').find((l) => l.startsWith('JSON '));
  assert.ok(line && r.stdout.includes('END'), `bước ${op} không xong (mã ${r.status}): ${(r.stdout + r.stderr).slice(-1200)}`);
  return JSON.parse(line.slice(5));
}

test('AT-05 Runner: junction ra ngoài thêm sau khi cài ⇒ production từ chối, dev cảnh báo; thư mục ngoài gốc artifact ⇒ từ chối', { skip, timeout: 900_000 }, () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'oc-at05-srv-'));
  const app = path.join(tmp, 'app'); const mod = path.join(app, 'modules', 'esc5'); mkdirSync(mod, { recursive: true });
  writeFileSync(path.join(mod, 'index.mjs'), 'export default 1;\n');
  const outside = path.join(tmp, 'outside'); mkdirSync(outside); writeFileSync(path.join(outside, 'evil.mjs'), 'export const evil = 1;\n');

  assert.deepEqual(step('install', { AT05_DIR: mod }).installed, ['esc5']);
  assert.deepEqual(step('boot', { AT05_DIR: mod, AT05_PROFILE: 'production', AT05_ROOT: app }), { state: 'loaded' }, 'sạch, trong gốc ⇒ nạp');

  symlinkSync(outside, path.join(mod, 'lib'), 'junction');
  const prod = step('boot', { AT05_DIR: mod, AT05_PROFILE: 'production' });
  assert.equal(prod.error, 'UAR_MODULE_NOT_INSTALLED', JSON.stringify(prod));
  assert.match(prod.details.join('\n'), /^esc5: UAR_MODULE_ESCAPE lib: symlink trỏ ra ngoài thư mục module/);
  const dev = step('boot', { AT05_DIR: mod, AT05_PROFILE: 'dev' });
  assert.match(dev.state, /^loaded \(warning: .*UAR_MODULE_ESCAPE lib: symlink/, JSON.stringify(dev));
  rmSync(path.join(mod, 'lib'));

  // thư mục module là junction từ trong gốc trỏ ra ngoài: nội dung đủ, băm khớp ⇒ không khai gốc thì nạp; khai gốc ⇒ từ chối
  const via = path.join(tmp, 'other-app'); mkdirSync(via); const linked = path.join(via, 'esc5'); symlinkSync(mod, linked, 'junction');
  assert.deepEqual(step('boot', { AT05_DIR: linked, AT05_PROFILE: 'production' }), { state: 'loaded' });
  const rooted = step('boot', { AT05_DIR: linked, AT05_PROFILE: 'production', AT05_ROOT: via });
  assert.equal(rooted.error, 'UAR_MODULE_NOT_INSTALLED', JSON.stringify(rooted));
  assert.match(rooted.details.join('\n'), /UAR_MODULE_ESCAPE .*ngoài gốc artifact/);
});
