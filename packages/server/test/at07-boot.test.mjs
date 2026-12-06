// [2026-12-06 03:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-07 — tiêm lỗi ở TỪNG bước khởi động của createServer, bằng TIẾN TRÌNH THẬT:
//   mỗi kịch bản một tiến trình con KHÔNG gọi process.exit ⇒ tự thoát được trong thời hạn nghĩa là không rò tài nguyên (pool, socket, bộ hẹn giờ); treo = rò.
//   Kiểm thêm: đúng mã lỗi UAR_*, pool của lõi về 0 kết nối; listen lỗi ⇒ START_FAILED rồi close() ⇒ STOPPED.
//   Khởi động lại (start → close hai lần với module ĐÃ cài) ⇒ hook cài đặt không chạy lại, sổ migration không thêm dòng (start không cài, không migrate).
//   Kiểm (2026-12-06): đột biến bỏ closeDb() khi extend lỗi ⇒ ca "extend" đỏ — do khẳng định CONN = 0 bắt, KHÔNG phải do "tự thoát": pool của pg tự đóng kết nối
//   rảnh sau 10 s (idleTimeoutMillis) nên tiến trình vẫn thoát được (~12 s). "Tự thoát" bắt rò kiểu socket / bộ hẹn giờ ref; "CONN = 0" bắt rò kết nối CSDL.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at07');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const BOOT = fileURLToPath(new URL('./fixtures/at07-boot.mjs', import.meta.url));
const children = new Set();
after(() => { for (const c of children) c.kill('SIGKILL'); });

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}

/** Chạy một kịch bản; trả { exited, code, out }. Không thoát trong `ms` ⇒ exited=false (rò tài nguyên), giết con. */
function boot(mode, ms = 20_000, extraEnv = {}) {
  return new Promise((resolve) => {
    const child = spawn(process.execPath, [BOOT], { env: { ...process.env, DATABASE_URL: url, AT07_MODE: mode, ...extraEnv }, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    child.stdout.on('data', (b) => { out += b; });
    child.stderr.on('data', (b) => { out += b; });
    const timer = setTimeout(() => { child.kill('SIGKILL'); }, ms);
    let ended = false;
    child.on('exit', (code, sig) => { clearTimeout(timer); children.delete(child); ended = sig !== 'SIGKILL'; resolve({ exited: ended, code, out }); });
  });
}
const field = (out, k) => out.split('\n').filter((l) => l.startsWith(`${k} `)).map((l) => l.slice(k.length + 1));

const CASES = [
  ['config', 'UAR_CONFIG_MISSING', /DATABASE_URL/],
  ['plan', 'UAR_MODULE_PLAN', /khong-co/],
  ['not-installed', 'UAR_MODULE_NOT_INSTALLED', /at07-chua-cai/],
  ['lock-drift', 'UAR_LOCK_DRIFT', /core 0\.0\.1 locked/],
  ['registry-drift', 'UAR_LOCK_DRIFT', /registry sha256:0000/],
  ['assembly', 'Error', /Trùng mã action: at07\.thu\.doc/],
  ['extend', 'Error', /extend hỏng/],
];
for (const [mode, code, msg] of CASES) {
  test(`AT-07 lỗi ở bước "${mode}" ⇒ ${code}, tiến trình tự thoát (không rò), pool về 0`, { skip, timeout: 40_000 }, async () => {
    const r = await boot(mode);
    assert.ok(r.exited, `tiến trình phải TỰ thoát — treo nghĩa là còn tài nguyên mở:\n${r.out.slice(-600)}`);
    assert.equal(r.code, 0);
    assert.deepEqual(field(r.out, 'CODE'), [code], r.out);
    assert.match(field(r.out, 'MSG')[0] ?? '', msg);
    if (mode !== 'config') assert.deepEqual(field(r.out, 'CONN'), ['0'], 'pool của lõi không còn kết nối');
  });
}

test('AT-07 listen lỗi (cổng bận) ⇒ START_FAILED; close() ⇒ STOPPED; tiến trình tự thoát', { skip, timeout: 40_000 }, async () => {
  const r = await boot('listen');
  assert.ok(r.exited, r.out.slice(-600));
  assert.deepEqual(field(r.out, 'CODE'), ['EADDRINUSE'], r.out);
  assert.deepEqual(field(r.out, 'STATE'), ['START_FAILED', 'STOPPED']);
  assert.deepEqual(field(r.out, 'CONN'), ['0']);
});

test('AT-07 đường thành công: start → close ⇒ STOPPED, tiến trình tự thoát (mốc so cho các ca lỗi)', { skip, timeout: 40_000 }, async () => {
  const r = await boot('ok');
  assert.ok(r.exited, r.out.slice(-600));
  assert.deepEqual(field(r.out, 'CODE'), ['ok']);
  assert.deepEqual(field(r.out, 'STATE'), ['STOPPED']);
  assert.deepEqual(field(r.out, 'CONN'), ['0']);
});

test('AT-07 khởi động lại hai lần với module ĐÃ cài ⇒ hook cài đặt không chạy lại, sổ migration không thêm dòng', { skip, timeout: 90_000 }, async () => {
  await q('CREATE TABLE at07_hook (n int)');
  const { installModules, hashOfIdentity } = await import('@bizcity/platform/core/module-lifecycle');
  const mod = { manifest: { key: 'at07-mod', version: '1.0.0' }, lifecycle: { async onInstall() { await q('INSERT INTO at07_hook VALUES (1)'); } } };
  const rep = await installModules([mod], { by: 'at07', hashOf: hashOfIdentity, connectionString: url });
  assert.deepEqual(rep.installed, ['at07-mod']);
  const before = { hook: (await q('SELECT count(*)::int AS c FROM at07_hook'))[0].c, mig: (await q('SELECT count(*)::int AS c FROM schema_migrations'))[0].c };
  assert.equal(before.hook, 1);
  for (let i = 0; i < 2; i += 1) {
    const r = await boot('restart', 20_000);
    assert.ok(r.exited, r.out.slice(-600));
    assert.deepEqual(field(r.out, 'CODE'), ['ok'], r.out);
    assert.deepEqual(field(r.out, 'MODULES'), ['{"at07-mod":"loaded"}'], 'module đã cài được nạp, không cài lại');
  }
  assert.equal((await q('SELECT count(*)::int AS c FROM at07_hook'))[0].c, 1, 'hook cài đặt không chạy lại');
  assert.equal((await q('SELECT count(*)::int AS c FROM schema_migrations'))[0].c, before.mig, 'start không migrate');
  const { db } = await import('@bizcity/platform/db/client'); await db.destroy();
});
