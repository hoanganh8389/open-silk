// [2026-12-10 11:51 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32, phần lõi) — cùng bộ phát hành chạy ở hai nơi: xuất ở "self-host" (CSDL A),
//   khôi phục vào "môi trường thử" (CSDL B trống), đối soát lược đồ + số dòng + nội dung. Mỗi thao tác một TIẾN TRÌNH THẬT (fixtures/at32-op.mjs),
//   pg_dump / pg_restore thật trong container máy thử. Không có docker / container ⇒ SKIP (không phải PASS).
//   Ca chặn: đích không trống ⇒ UAR_RESTORE_TARGET_NOT_EMPTY · bộ phát hành khác ⇒ UAR_ARTIFACT_MISMATCH (cho phép tường minh thì chạy, nêu khác gì)
//   · tệp dump bị sửa ⇒ UAR_BACKUP_INVALID trước khi chạm CSDL · ghi chen giữa lúc xuất ⇒ UAR_STATE, không để lại tệp dump.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { base, csdlMoi, csdlTrong } from '../../platform/test/_csdl.mjs';

const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const coDocker = !!base && spawnSync('docker', ['exec', CT, 'pg_dump', '--version'], { encoding: 'utf8' }).status === 0;
const skip = !base ? 'không có TEST_DATABASE_URL' : !coDocker ? `không có container ${CT} có pg_dump (đặt TEST_PG_CONTAINER)` : false;
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const OP = fileURLToPath(new URL('./fixtures/at32-op.mjs', import.meta.url));
const dir = mkdtempSync(path.join(tmpdir(), 'at32-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const q = async (url, sql, args = []) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const op = (url, arg) => {
  const env = { ...process.env, DATABASE_URL: url, NODE_ENV: 'test', OTEL_SDK_DISABLED: 'true' };
  delete env.DB_SET_ROLE;
  const r = spawnSync(process.execPath, [OP, JSON.stringify(arg)], { env, encoding: 'utf8', timeout: 180_000 });
  try { return JSON.parse(r.stdout); } catch { throw new Error(`tiến trình thao tác không trả JSON (mã ${r.status}): ${(r.stderr || r.stdout).slice(-800)}`); }
};
const L1 = { digest: 'a'.repeat(64), core: { version: '0.8.0-test' }, coreDigest: 'c'.repeat(64), app: { id: 'at32-app', version: '1.0.0' } };
const L2 = { ...L1, digest: 'b'.repeat(64), app: { id: 'at32-app', version: '1.1.0' } };

test('AT-32 (lõi): xuất ở self-host → khôi phục vào môi trường thử trống, cùng bộ phát hành; ca chặn', { skip, timeout: 600_000 }, async () => {
  const A = await csdlMoi('oc_t_at32_a');            // self-host: lõi đã migrate + dữ liệu app
  await q(A, 'CREATE SCHEMA mod_at32; CREATE TABLE at32_hang (id serial PRIMARY KEY, ten text NOT NULL); CREATE TABLE mod_at32.ghi_chu (id int PRIMARY KEY, noi_dung text)');
  await q(A, "INSERT INTO at32_hang (ten) SELECT 'hang ' || g FROM generate_series(1, 25) g; INSERT INTO mod_at32.ghi_chu VALUES (1, 'một'), (2, 'hai')");
  const file = path.join(dir, 'app.dump');

  // ① xuất: manifest có bộ phát hành, vân từng schema (cả schema của module), số dòng từng bảng
  const ex = op(A, { op: 'export', file, lock: L1 });
  assert.equal(ex.ok, true, JSON.stringify(ex.error));
  const m = ex.data;
  assert.equal(m.format, 'bizcity-instance-export@1');
  assert.deepEqual(m.artifact, { lockDigest: L1.digest, coreVersion: '0.8.0-test', coreDigest: L1.coreDigest, appId: 'at32-app', appVersion: '1.0.0' });
  assert.equal(m.rows['public.at32_hang'], 25);
  assert.equal(m.rows['mod_at32.ghi_chu'], 2);
  assert.ok(m.schemas.public && m.schemas.mod_at32, 'vân lược đồ có cả schema của module');
  assert.ok(m.schemaVersion, 'có phiên bản lược đồ lõi');
  assert.deepEqual(JSON.parse(readFileSync(`${file}.manifest.json`, 'utf8')), m);

  // ② khôi phục vào môi trường thử TRỐNG, cùng bộ phát hành ⇒ đối soát khớp, dữ liệu như nguồn
  const B = await csdlTrong('oc_t_at32_b');
  const rs = op(B, { op: 'restore', file, lock: L1 });
  assert.equal(rs.ok, true, JSON.stringify(rs.error));
  assert.deepEqual(rs.data.artifactDiff, []);
  assert.equal(rs.data.restoredRows, Object.values(m.rows).reduce((s, n) => s + n, 0));
  assert.deepEqual(await q(B, 'SELECT ten FROM at32_hang ORDER BY id LIMIT 2'), [{ ten: 'hang 1' }, { ten: 'hang 2' }]);
  assert.deepEqual(await q(B, 'SELECT noi_dung FROM mod_at32.ghi_chu ORDER BY id'), [{ noi_dung: 'một' }, { noi_dung: 'hai' }]);
  assert.deepEqual(await q(B, 'SELECT count(*)::int n FROM schema_migrations'), await q(A, 'SELECT count(*)::int n FROM schema_migrations'), 'sổ migration đi cùng ⇒ nơi nhận không áp lại');

  // ③ đích đã có dữ liệu ⇒ từ chối, không ghi đè
  const lai = op(B, { op: 'restore', file, lock: L1 });
  assert.equal(lai.error?.code, 'UAR_RESTORE_TARGET_NOT_EMPTY', JSON.stringify(lai));

  // ④ bộ phát hành khác ⇒ từ chối, nêu khác gì; cho phép tường minh ⇒ chạy và báo khác biệt
  const C = await csdlTrong('oc_t_at32_c');
  const khac = op(C, { op: 'restore', file, lock: L2 });
  assert.equal(khac.error?.code, 'UAR_ARTIFACT_MISMATCH', JSON.stringify(khac));
  assert.match(khac.error.details.join('\n'), /lock digest/);
  assert.deepEqual(await q(C, "SELECT count(*)::int n FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema')"), [{ n: 0 }], 'bị chặn ⇒ CSDL đích không bị chạm');
  const choPhep = op(C, { op: 'restore', file, lock: L2, allowOtherArtifact: true });
  assert.equal(choPhep.ok, true, JSON.stringify(choPhep.error));
  assert.ok(choPhep.data.artifactDiff.length > 0);

  // ⑤ tệp dump bị sửa sau khi xuất ⇒ từ chối trước khi chạm CSDL
  const hong = path.join(dir, 'hong.dump');
  copyFileSync(file, hong); copyFileSync(`${file}.manifest.json`, `${hong}.manifest.json`);
  const buf = readFileSync(hong); buf[Math.floor(buf.length / 2)] ^= 0xff; writeFileSync(hong, buf);
  const D = await csdlTrong('oc_t_at32_d');
  const sai = op(D, { op: 'restore', file: hong, lock: L1 });
  assert.equal(sai.error?.code, 'UAR_BACKUP_INVALID', JSON.stringify(sai));

  // ⑥ ghi chen giữa lúc xuất ⇒ UAR_STATE, không để lại tệp dump nửa vời
  const chen = path.join(dir, 'chen.dump');
  const ch = op(A, { op: 'export', file: chen, lock: L1, chenKhiXuat: true });
  assert.equal(ch.error?.code, 'UAR_STATE', JSON.stringify(ch));
  assert.equal(existsSync(chen) || existsSync(`${chen}.manifest.json`), false);
});
