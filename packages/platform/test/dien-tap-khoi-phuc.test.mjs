// [2026-12-04 09:31 AM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 4 (Trust Engine TE0-5, DB-10 / §11.4 "khôi phục chưa từng được chứng minh") — DIỄN TẬP SAO LƯU → KHÔI PHỤC trên Postgres thật:
//   backupSite (pg_dump thật, tự kiểm) → đổi dữ liệu + lược đồ → restoreSite → đối soát: dữ liệu và ẢNH CHỤP LƯỢC ĐỒ (db/schema-snapshot) trùng bản trước khi sao lưu,
//   database cũ giữ đúng trạng thái đã đổi (để lùi), registry ghi restored_from / previous_db, site trở lại active. Ca hỏng: tệp sao lưu bị cắt ⇒ từ chối,
//   site giữ nguyên database và dữ liệu, không để lại database tạm.
//   pg_dump / pg_restore chạy TRONG container của máy thử (setPgToolsForTest) — máy dev không cần cài bộ công cụ. Không có docker / container ⇒ SKIP (không phải PASS).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { base, csdlMoi, csdlTrong, HAU_TO } from './_csdl.mjs';

const CT = process.env.TEST_PG_CONTAINER ?? 'oc-test-pg-i';
const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8', windowsHide: true });
const coDocker = !!base && docker('exec', CT, 'pg_dump', '--version').status === 0;
const skip = !base ? 'không có TEST_DATABASE_URL' : !coDocker ? `không có container ${CT} có pg_dump (đặt TEST_PG_CONTAINER)` : false;

process.env.CONTROL_MIGRATIONS_DIR = fileURLToPath(new URL('./fixtures/control-migrations', import.meta.url));

/** Bộ công cụ pg chạy trong container: tệp nằm ở máy chạy test (backupSite stat / đổi tên tệp), chép vào / ra bằng docker cp. */
const inCt = (conn) => { const u = new URL(conn); return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] }; };
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} lỗi (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); return r.stdout; };
let n = 0;
const vao = (file) => { const t = `/tmp/oc_kp_${HAU_TO}_${process.pid}_${++n}.dump`; chay(docker('cp', file, `${CT}:${t}`), 'docker cp vào'); return t; };
const dockerPgTools = {
  async available() { return coDocker; },
  async dump(conn, file) {
    const c = inCt(conn); const t = `/tmp/oc_kp_${HAU_TO}_${process.pid}_${++n}.dump`;
    try { chay(docker('exec', ...c.env, CT, 'pg_dump', '--format=custom', `--file=${t}`, ...c.args, c.db), 'pg_dump'); chay(docker('cp', `${CT}:${t}`, file), 'docker cp ra'); }
    finally { docker('exec', CT, 'rm', '-f', t); }
  },
  async list(file) { const t = vao(file); try { return chay(docker('exec', CT, 'pg_restore', '--list', t), 'pg_restore --list'); } finally { docker('exec', CT, 'rm', '-f', t); } },
  async restore(conn, file) {
    const c = inCt(conn); const t = vao(file);
    try { chay(docker('exec', ...c.env, CT, 'pg_restore', '--exit-on-error', `--dbname=${c.db}`, ...c.args, t), 'pg_restore'); } finally { docker('exec', CT, 'rm', '-f', t); }
  },
};

const q1 = async (url, sql, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const dbUrl = (name) => { const u = new URL(base); u.pathname = `/${name}`; return u.toString(); };
const PARENT = `oc_t_kp_cha_${HAU_TO}`;
const cleanup = [];
after(async () => {
  for (const f of cleanup.reverse()) await f().catch(() => undefined);
});

test('TE0-5: sao lưu → đổi dữ liệu và lược đồ → khôi phục ⇒ dữ liệu + lược đồ trùng bản trước, database cũ giữ để lùi; tệp hỏng ⇒ từ chối, site nguyên vẹn', { skip, timeout: 300_000 }, async () => {
  const siteUrl = await csdlMoi('oc_t_kp_site');
  const siteDb = new URL(siteUrl).pathname.slice(1);
  const ctlUrl = await csdlTrong('oc_t_kp_ctl');
  const B = await import('../dist/db/site-backup.js');
  const Reg = await import('../dist/db/site-registry.js');
  const P = await import('../dist/db/site-provisioner.js');
  const S = await import('../dist/db/schema-snapshot.js');
  const { appliedSchemaVersion } = await import('../dist/db/migrate.js');

  await q1(base, `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PARENT}') THEN CREATE ROLE ${PARENT} NOLOGIN; END IF; END $$`).catch((e) => { if (e.code !== '23505' && e.code !== '42710') throw e; });
  await Reg.configureSiteRegistryForTest(ctlUrl);
  P.configureProvisionerForTest({ adminUrl: base, parentRole: PARENT });
  B.setPgToolsForTest(dockerPgTools);
  // chạy ngược thứ tự đẩy: ĐÓNG pool điều khiển trước, rồi mới xoá CSDL (xoá trước ⇒ pool còn mở bị cắt, lỗi rơi sau khi test xong)
  cleanup.push(async () => {
    const left = await q1(base, `SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE $2`, [siteDb, `${siteDb}\\_%`]);
    for (const { datname } of left) await q1(base, `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
    await q1(base, `DROP DATABASE IF EXISTS "${new URL(ctlUrl).pathname.slice(1)}" WITH (FORCE)`);
    await q1(base, `DROP ROLE IF EXISTS ${PARENT}`);
  });
  cleanup.push(async () => { B.setPgToolsForTest(undefined); await Reg.configureSiteRegistryForTest(undefined); });

  // dữ liệu nghiệp vụ mẫu (bảng có ràng buộc, chỉ mục, mặc định) + lược đồ lõi đã có từ csdlMoi
  await q1(siteUrl, `CREATE TABLE hang_thu (id int PRIMARY KEY, ten text NOT NULL, gia numeric(18,2) NOT NULL DEFAULT 0 CHECK (gia >= 0));
    CREATE INDEX hang_thu_ten ON hang_thu (ten);
    INSERT INTO hang_thu VALUES (1, 'Gạo', 25000), (2, 'Muối', 8000), (3, 'Đường', 22000);`);
  const ver = await q1(siteUrl, "SELECT max(name) v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'");
  const slug = `tekp-${HAU_TO || 'x'}`.slice(0, 30);
  const siteId = P.newSiteId();
  await Reg.ensureControlSchema();
  await q1(ctlUrl, `INSERT INTO sites (id, slug, status, db_host, db_name, schema_version) VALUES ($1, $2, 'active', '127.0.0.1', $3, $4)`, [siteId, slug, siteDb, ver[0].v]);

  const chup = async (url) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return await S.schemaSnapshot(c); } finally { await c.end(); } };
  const duLieu = (url) => q1(url, 'SELECT id, ten, gia::text FROM hang_thu ORDER BY id');
  const truocLuoc = await chup(siteUrl);
  const truocDuLieu = await duLieu(siteUrl);

  // 1. sao lưu thật, tự kiểm
  const dir = mkdtempSync(path.join(tmpdir(), 'oc-kp-'));
  const bk = await B.backupSite(slug, { dir });
  assert.ok(existsSync(bk.file) && bk.bytes > 0, 'tệp sao lưu có trên đĩa');
  assert.ok(bk.tables >= 10, `bản sao lưu đếm đủ bảng (${bk.tables})`);
  assert.equal((await B.listBackups(slug))[0].id, bk.id);

  // 2. sau sao lưu: dữ liệu đổi + lược đồ đổi (như một sự cố / một nâng cấp lỗi)
  await q1(siteUrl, `DELETE FROM hang_thu WHERE id = 2; UPDATE hang_thu SET gia = 1 WHERE id = 1; INSERT INTO hang_thu VALUES (9, 'Hàng lạ', 5);
    ALTER TABLE hang_thu ADD COLUMN ghi_chu text; DROP INDEX hang_thu_ten;`);
  const sauDoiLuoc = await chup(siteUrl);
  assert.notEqual(S.schemaFingerprint(sauDoiLuoc), S.schemaFingerprint(truocLuoc));

  // 3. ca hỏng TRƯỚC: tệp bị cắt ⇒ từ chối, site giữ nguyên database + dữ liệu đang có, không để lại database tạm
  const hong = path.join(dir, 'hong.dump');
  writeFileSync(hong, readFileSync(bk.file).subarray(0, 200));
  const bkHong = (await q1(ctlUrl, `INSERT INTO site_backups (id, site_id, file, bytes, tables, reason, verified) VALUES ($1, $2, $3, 200, $4, 'manual', true) RETURNING id`, [P.newSiteId(), siteId, hong, bk.tables]))[0].id;
  await assert.rejects(B.restoreSite(slug, bkHong, { drainMs: 0 }), (e) => ['SITE_BACKUP_NOT_FOUND', 'SITE_RESTORE_FAILED'].includes(e.code));
  assert.deepEqual((await duLieu(siteUrl)).map((x) => x.id), [1, 3, 9], 'dữ liệu hiện tại không bị chạm');
  assert.equal(S.schemaFingerprint(await chup(siteUrl)), S.schemaFingerprint(sauDoiLuoc), 'lược đồ hiện tại không bị chạm');
  assert.equal((await q1(ctlUrl, 'SELECT status FROM sites WHERE id = $1', [siteId]))[0].status, 'active');
  assert.deepEqual(await q1(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1', [`${siteDb}\\_kp\\_%`]), [], 'không để lại database tạm');

  // 4. khôi phục bản tốt
  // [2026-12-07 08:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — bộ công cụ ở đây không có dumpAt ⇒ bản sao lưu không manifest ⇒ không đối chiếu được giao dịch mới ⇒ từ chối,
  //   site nguyên vẹn; đây là lùi sau sự cố (dữ liệu đổi là phần hỏng) ⇒ người vận hành xác nhận discardNewer.
  await assert.rejects(B.restoreSite(slug, bk.id, { drainMs: 0 }), (e) => e.name === 'SiteRestoreNewerDataError' && /thiếu manifest/.test(e.newerData[0]));
  assert.deepEqual((await duLieu(siteUrl)).map((x) => x.id), [1, 3, 9], 'từ chối ⇒ dữ liệu hiện tại không bị chạm');
  assert.equal((await q1(ctlUrl, 'SELECT status FROM sites WHERE id = $1', [siteId]))[0].status, 'active');
  const r = await B.restoreSite(slug, bk.id, { drainMs: 0, discardNewer: true });
  assert.deepEqual(r.discarded, ['(không đối chiếu được: thiếu manifest)']);
  assert.equal(r.backupId, bk.id);
  assert.match(r.previousDb, new RegExp(`^${siteDb}_cu_`));
  assert.equal(r.schemaChanged, false);

  // 5. đối soát: dữ liệu + lược đồ trùng bản trước sao lưu; database cũ giữ đúng trạng thái đã đổi; registry ghi vết
  assert.deepEqual(await duLieu(siteUrl), truocDuLieu, 'dữ liệu về đúng bản đã sao lưu');
  const sauKhoiPhuc = await chup(siteUrl);
  assert.deepEqual(S.diffSchemas(truocLuoc, sauKhoiPhuc), { onlyA: [], onlyB: [], changed: [] }, 'lược đồ trùng từng mục');
  assert.equal(S.schemaFingerprint(sauKhoiPhuc), S.schemaFingerprint(truocLuoc));
  const cu = dbUrl(r.previousDb);
  assert.deepEqual((await q1(cu, 'SELECT id FROM hang_thu ORDER BY id')).map((x) => x.id), [1, 3, 9], 'database cũ giữ trạng thái trước khi khôi phục (để lùi)');
  const vc = new pg.Client({ connectionString: siteUrl }); await vc.connect();
  try { assert.equal(await appliedSchemaVersion(vc), ver[0].v); } finally { await vc.end(); }
  const row = (await q1(ctlUrl, 'SELECT status, resume_status, restored_from, previous_db, schema_version FROM sites WHERE id = $1', [siteId]))[0];
  assert.deepEqual(row, { status: 'active', resume_status: null, restored_from: bk.id, previous_db: r.previousDb, schema_version: ver[0].v });
});
