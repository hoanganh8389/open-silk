// [2026-12-07 08:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-28 — KHÔNG KHÔI PHỤC ĐÈ GIAO DỊCH MỚI, trên Postgres thật (pg_dump / pg_restore thật trong container máy thử).
//   restoreSite sau khi chặn ghi đo vân database đang chạy, so với manifest của bản sao lưu (UAR-AT-20):
//   không ghi gì sau sao lưu ⇒ khôi phục bình thường, `discarded` rỗng; có giao dịch mới (thêm / sửa dòng) hoặc lược đồ đổi ⇒ TỪ CHỐI (SiteRestoreNewerDataError,
//   mã SITE_RESTORE_FAILED, nêu đúng bảng), site mở lại nguyên trạng: cùng database, giữ giao dịch mới, không database tạm, registry không ghi khôi phục;
//   người vận hành xác nhận `discardNewer: true` ⇒ khôi phục, `discarded` nêu phần bỏ, database cũ (giữ giao dịch mới) ở previousDb.
//   Đột biến đã thử (2026-12-07): bỏ bước so · so trước khi chặn ghi · bỏ qua discardNewer luôn coi như true · không mở lại site khi từ chối ⇒ đều đỏ.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFileSync, mkdtempSync, readFileSync, unlinkSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { base, csdlMoi, csdlTrong, HAU_TO } from './_csdl.mjs';

const pg = createRequire(import.meta.url)('pg');
const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const coDocker = !!base && docker('exec', CT, 'pg_dump', '--version').status === 0;
const skip = !base ? 'không có TEST_DATABASE_URL' : !coDocker ? `không có container ${CT} có pg_dump (đặt TEST_PG_CONTAINER)` : false;
process.env.CONTROL_MIGRATIONS_DIR = fileURLToPath(new URL('./fixtures/control-migrations', import.meta.url));

const siteUrl = await csdlMoi('oc_t_at28_site'); // TRƯỚC mọi import ../dist (cấu hình lõi đọc DATABASE_URL lúc nạp)
const B = await import('../dist/db/site-backup.js');


const inCt = (conn) => { const u = new URL(conn); return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] }; };
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} lỗi (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); return r.stdout; };
let n = 0;
const tmpIn = () => `/tmp/oc_at28_${HAU_TO}_${process.pid}_${++n}.dump`;
const vao = (file) => { const t = tmpIn(); chay(docker('cp', file, `${CT}:${t}`), 'docker cp vào'); return t; };
/** `beforeDump`: chạy SAU khi backupSite xuất ảnh chụp, TRƯỚC pg_dump — giả một lần ghi chen vào giữa. */
let beforeDump = null;
const dockerPgTools = {
  async available() { return coDocker; },
  async dump(conn, file) { return this.dumpAt(conn, file, null); },
  async dumpAt(conn, file, snapshot) {
    if (beforeDump) await beforeDump();
    const c = inCt(conn); const t = tmpIn();
    try { chay(docker('exec', ...c.env, CT, 'pg_dump', '--format=custom', `--file=${t}`, ...(snapshot ? [`--snapshot=${snapshot}`] : []), ...c.args, c.db), 'pg_dump'); chay(docker('cp', `${CT}:${t}`, file), 'docker cp ra'); }
    finally { docker('exec', CT, 'rm', '-f', t); }
  },
  async list(file) { const t = vao(file); try { return chay(docker('exec', CT, 'pg_restore', '--list', t), 'pg_restore --list'); } finally { docker('exec', CT, 'rm', '-f', t); } },
  async restore(conn, file) {
    const c = inCt(conn); const t = vao(file);
    try { chay(docker('exec', ...c.env, CT, 'pg_restore', '--exit-on-error', `--dbname=${c.db}`, ...c.args, t), 'pg_restore'); } finally { docker('exec', CT, 'rm', '-f', t); }
  },
};

const q1 = async (url, sql, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const PARENT = `oc_t_at28_cha_${HAU_TO}`;
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f().catch(() => undefined); });

test('AT-28 restoreSite: không có gì mới ⇒ khôi phục; giao dịch mới / lược đồ đổi ⇒ từ chối, site nguyên vẹn; discardNewer ⇒ khôi phục, nêu phần bỏ', { skip, timeout: 300_000 }, async () => {
  const siteDb = new URL(siteUrl).pathname.slice(1);
  const ctlUrl = await csdlTrong('oc_t_at28_ctl');
  const Reg = await import('../dist/db/site-registry.js');
  const P = await import('../dist/db/site-provisioner.js');
  await q1(base, `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PARENT}') THEN CREATE ROLE ${PARENT} NOLOGIN; END IF; END $$`).catch((e) => { if (e.code !== '23505' && e.code !== '42710') throw e; });
  await Reg.configureSiteRegistryForTest(ctlUrl);
  P.configureProvisionerForTest({ adminUrl: base, parentRole: PARENT });
  B.setPgToolsForTest(dockerPgTools);
  cleanup.push(async () => {
    const left = await q1(base, 'SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE $2', [siteDb, `${siteDb}\\_%`]);
    for (const { datname } of left) await q1(base, `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
    await q1(base, `DROP DATABASE IF EXISTS "${new URL(ctlUrl).pathname.slice(1)}" WITH (FORCE)`);
    await q1(base, `DROP ROLE IF EXISTS ${PARENT}`);
  });
  cleanup.push(async () => { B.setPgToolsForTest(undefined); await Reg.configureSiteRegistryForTest(undefined); });

  await q1(siteUrl, `CREATE TABLE hang_thu (id int PRIMARY KEY, ten text NOT NULL, gia numeric(18,2) NOT NULL DEFAULT 0);
    INSERT INTO hang_thu SELECT g, 'Hàng ' || g, g * 1000.5 FROM generate_series(1, 200) g;`);
  const ver = await q1(siteUrl, "SELECT max(name) v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'");
  const slug = `at28-${HAU_TO || 'x'}`.slice(0, 30);
  const siteId = P.newSiteId();
  await Reg.ensureControlSchema();
  await q1(ctlUrl, `INSERT INTO sites (id, slug, status, db_host, db_name, schema_version) VALUES ($1, $2, 'active', '127.0.0.1', $3, $4)`, [siteId, slug, siteDb, ver[0].v]);
  const dir = mkdtempSync(path.join(tmpdir(), 'oc-at28-'));
  const reg = async () => (await q1(ctlUrl, 'SELECT status, resume_status, db_name, restored_from, previous_db FROM sites WHERE id = $1', [siteId]))[0];
  const phu = async () => (await q1(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY 1', [`${siteDb}\\_%`])).map((x) => x.datname);
  const dong = async (url = siteUrl) => (await q1(url, 'SELECT count(*)::int n, sum(gia)::text s FROM hang_thu'))[0];
  const dbUrl = (name) => { const u = new URL(base); u.pathname = `/${name}`; return u.toString(); };

  // 1. không ghi gì sau sao lưu ⇒ khôi phục được, không mất gì
  const bk1 = await B.backupSite(slug, { dir });
  const r1 = await B.restoreSite(slug, bk1.id, { drainMs: 0 });
  assert.deepEqual(r1.discarded, [], 'không có giao dịch nào mới hơn bản sao lưu');
  assert.equal((await dong()).n, 200);
  for (const d of await phu()) await q1(base, `DROP DATABASE IF EXISTS "${d}" WITH (FORCE)`); // database cũ của lần 1

  // 2. sao lưu, rồi có giao dịch mới ⇒ từ chối; site nguyên trạng
  const bk2 = await B.backupSite(slug, { dir });
  await q1(siteUrl, "INSERT INTO hang_thu VALUES (9001, 'bán sau sao lưu', 99); UPDATE hang_thu SET gia = 1 WHERE id = 7");
  const sauGhi = await dong();
  const regTruoc = await reg();
  const e2 = await B.restoreSite(slug, bk2.id, { drainMs: 0 }).then(() => null, (e) => e);
  assert.ok(e2, 'phải từ chối khôi phục đè giao dịch mới');
  assert.equal(e2.name, 'SiteRestoreNewerDataError');
  assert.equal(e2.code, 'SITE_RESTORE_FAILED');
  assert.ok(e2 instanceof B.SiteBackupError);
  assert.deepEqual(e2.newerData, ['public.hang_thu: 201 dòng, bản sao lưu 200']);
  assert.match(e2.message, /discardNewer/);
  assert.deepEqual(await dong(), sauGhi, 'giao dịch mới còn nguyên');
  assert.deepEqual(await reg(), regTruoc, 'site mở lại (active), cùng database, registry không ghi khôi phục');
  assert.deepEqual(await phu(), [], 'không để lại database tạm / database cũ');

  // 3. chỉ sửa một dòng (cùng số dòng) ⇒ vẫn bắt được; lược đồ đổi ⇒ bắt được
  const bk3 = await B.backupSite(slug, { dir });
  await q1(siteUrl, "UPDATE hang_thu SET ten = 'sửa sau sao lưu' WHERE id = 3");
  const e3 = await B.restoreSite(slug, bk3.id, { drainMs: 0 }).then(() => null, (e) => e);
  assert.deepEqual(e3?.newerData, ['public.hang_thu: cùng 201 dòng nhưng nội dung khác']);
  const bk4 = await B.backupSite(slug, { dir });
  await q1(siteUrl, 'CREATE INDEX hang_thu_ten ON hang_thu (ten)');
  const e4 = await B.restoreSite(slug, bk4.id, { drainMs: 0 }).then(() => null, (e) => e);
  assert.equal(e4?.newerData?.length, 1);
  assert.match(e4.newerData[0], /^lược đồ: /);
  assert.equal((await reg()).status, 'active');

  // 4. người vận hành xác nhận bỏ phần mới ⇒ khôi phục; phần bỏ được nêu; database cũ giữ giao dịch mới để lùi
  const r5 = await B.restoreSite(slug, bk2.id, { drainMs: 0, discardNewer: true });
  assert.deepEqual(r5.discarded.map((x) => x.split(':')[0]).sort(), ['lược đồ', 'public.hang_thu']);
  assert.equal((await dong()).n, 200, 'site về đúng bản sao lưu');
  assert.equal((await q1(dbUrl(r5.previousDb), 'SELECT count(*)::int n FROM hang_thu WHERE id = 9001'))[0].n, 1, 'database cũ giữ giao dịch mới (lùi được)');
  assert.deepEqual(await reg(), { status: 'active', resume_status: null, db_name: siteDb, restored_from: bk2.id, previous_db: r5.previousDb });
});
