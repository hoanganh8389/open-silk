// [2026-12-07 08:45 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — NÂNG LÕI TRÊN BẢN SAO bằng thao tác migrate THẬT của Runner, trên Postgres thật.
//   CSDL nguồn = một site đang ở bản lõi cũ (chỉ áp tới 0018, nguồn 'core' như Runner) + dữ liệu nghiệp vụ. Trình diễn tập (tools/dien-tap) chép nguồn, chạy
//   `migrate()` của @bizcity/server (như `ops.mjs migrate` của app — áp lõi 0019…mới nhất) trên bản chép và đo bất biến từng bước:
//   B1 nâng cấp không chạm dữ liệu · B2 chạy lại giống hệt · B3 quay lui (khôi phục) giống hệt trước nâng cấp · B4 nâng cấp lại tái lập.
//   CSDL nguồn KHÔNG bị chạm (vẫn ở 0018, dữ liệu nguyên). Ca hỏng: nâng lõi kèm một migration app không lặp lại được ⇒ B2 hỏng (bắt trên bản sao).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { base, csdlTrong, skip, tenCsdl, HAU_TO } from './_csdl.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const CORE = path.join(here, '../db/migrations');
const SERVER = new URL('../../server/dist/index.js', import.meta.url).href;
const CU = '0018';
const NGUON = tenCsdl('oc_t_at28_cu');
const url = await csdlTrong('oc_t_at28_cu');
process.env.NODE_ENV = 'test'; process.env.OTEL_SDK_DISABLED = 'true';
if (url) process.env.DATABASE_URL = url;
const { dienTap } = await import(new URL('../../../tools/dien-tap/dien-tap.mjs', import.meta.url).href);

const dir = mkdtempSync(path.join(tmpdir(), 'at28-up-'));
const q = async (u, sql, args) => { const c = new pg.Client({ connectionString: u }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
after(async () => { if (base) for (const { datname } of await q(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1', [`dt\\_at28%`])) await q(base, `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`); });

/** Thư mục migration lõi tới `upto` (bản lõi cũ). */
function coreUpTo(upto) {
  const d = path.join(dir, `core-${upto}`); mkdirSync(d, { recursive: true });
  for (const f of readdirSync(CORE).filter((x) => x.endsWith('.sql') && x.slice(0, 4) <= upto)) copyFileSync(path.join(CORE, f), path.join(d, f));
  return d;
}
/** Lệnh migrate của app = thao tác migrate của Runner (lõi đang cài + nguồn migration của app). */
function lenhMigrate(ten, appDirs = []) {
  const f = path.join(dir, `${ten}.mjs`);
  const migrations = appDirs.map((d, i) => ({ name: `app${i}`, dir: d }));
  writeFileSync(f, [
    `const { migrate } = await import(${JSON.stringify(SERVER)});`,
    `console.log('APPLIED', (await migrate({ migrations: ${JSON.stringify(migrations)} })).length);`,
    'process.exit(0);', '',
  ].join('\n'));
  return `"${process.execPath}" "${f}"`;
}
const chay = (nhan, lenh) => dienTap({ server: base, nguon: NGUON, nhan: HAU_TO ? `${nhan}_${HAU_TO}` : nhan, lenhMigrate: lenh, hoSo: 'core', out: path.join(dir, nhan) });
const buoc = (bb) => Object.fromEntries(bb.buoc.map((b) => [b.ma, b.dat]));
const soMigration = () => q(url, 'SELECT max(name) v, count(*)::int n FROM schema_migrations');
// site ở bản lõi cũ (nguồn 'core' như Runner) + dữ liệu nghiệp vụ — dùng chung cho mọi ca (mỗi ca chạy riêng được)
before(async () => {
  if (!url) return;
  const { runMigrations } = await import('../dist/db/migrate.js');
  await runMigrations(() => {}, { sources: [{ name: 'core', dir: coreUpTo(CU) }], connectionString: url });
  await q(url, `INSERT INTO tenants (id, code, name) VALUES (1, 'at28', 'AT28');
    INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES (1, 1, 'chu@at28.vn', 'Chủ', 'x', 'owner'), (2, 1, 'ketoan@at28.vn', 'Kế toán', 'x', 'viewer');`);
});

test('AT-28 nâng lõi trên bản sao (migrate thật của Runner, lõi 0019…mới nhất): B1–B4 đạt; nguồn vẫn ở bản cũ, dữ liệu nguyên', { skip, timeout: 300_000 }, async () => {
  const truoc = await soMigration();
  assert.match(truoc[0].v, new RegExp(`^${CU}_`));
  assert.ok(readdirSync(CORE).some((f) => f.slice(0, 4) > CU && f.endsWith('.sql')), 'có migration lõi mới hơn bản cũ để nâng');

  const bb = await chay('at28up', lenhMigrate('migrate-tot'));
  assert.deepEqual(buoc(bb), { B1: true, B2: true, B3: true, B4: true }, JSON.stringify(bb.buoc.filter((b) => !b.dat), null, 1).slice(0, 2000));
  assert.equal(bb.dat, true);
  assert.deepEqual(await soMigration(), truoc, 'CSDL nguồn vẫn ở bản lõi cũ');
  assert.deepEqual((await q(url, 'SELECT email FROM users ORDER BY id')).map((x) => x.email), ['chu@at28.vn', 'ketoan@at28.vn']);
});

test('AT-28 nâng lõi kèm migration app SỬA NGẦM dữ liệu cũ ⇒ trình diễn tập bắt ở B1 trên bản sao; nguồn không bị chạm', { skip, timeout: 300_000 }, async () => {
  // migration app hỏng: sửa dữ liệu người dùng có sẵn (không khai trong danh sách trắng). Bộ migrate ghi sổ nên không chạy lại — lỗi phải lộ ra ở B1.
  const d = path.join(dir, 'app-hong'); mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, '9001_sua_ngam_nguoi_dung.sql'), "UPDATE users SET full_name = full_name || ' (đã đổi)';\n");
  const truoc = await soMigration();
  const bb = await chay('at28hong', lenhMigrate('migrate-hong', [d]));
  assert.equal(bb.dat, false);
  assert.equal(buoc(bb).B1, false, 'nâng cấp chạm dữ liệu ⇒ B1 hỏng');
  assert.ok(bb.buoc.find((b) => b.ma === 'B1').lech.some((l) => l.ma === 'H-3.users'), JSON.stringify(bb.buoc.find((b) => b.ma === 'B1').lech));
  assert.deepEqual(await soMigration(), truoc, 'nguồn không bị chạm');
  assert.deepEqual((await q(url, 'SELECT full_name FROM users ORDER BY id')).map((x) => x.full_name), ['Chủ', 'Kế toán']);
});

test('AT-28 migration app sửa CỘT MỚI 0021 của users (H-3 không băm các cột này) ⇒ W-10 bắt ở B1', { skip, timeout: 300_000 }, async () => {
  const d = path.join(dir, 'app-cot-moi'); mkdirSync(d, { recursive: true });
  writeFileSync(path.join(d, '9001_khoa_nguoi_dung.sql'), 'UPDATE users SET failed_login_count = 3;\n');
  const bb = await chay('at28cot', lenhMigrate('migrate-cot-moi', [d]));
  const b1 = bb.buoc.find((b) => b.ma === 'B1');
  assert.equal(b1.dat, false);
  assert.deepEqual(b1.lech.map((l) => l.ma), ['W-10'], JSON.stringify(b1.lech));
});
