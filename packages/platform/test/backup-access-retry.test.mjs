// [2026-12-12 03:25 PM Johnny Chu - Chu Hoàng Anh] LCL-ASSET — hai tuyên bố của Open Library về sao lưu:
//   (1) backup.security.access: tệp sao lưu và manifest chỉ tài khoản chạy dịch vụ đọc được (0600, thư mục mới 0700). Quyền kiểu POSIX nên ca này BỎ QUA trên Windows
//       (SKIP không phải PASS — lượt bằng chứng phải chạy trên Linux).
//   (2) backup.idempotency.retry: sao lưu / khôi phục bị ngắt giữa chừng rồi chạy lại ⇒ một kết quả nhất quán, không dòng sổ thừa, không database tạm sót.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { base, csdlMoi, csdlTrong, HAU_TO } from './_csdl.mjs';

const pg = createRequire(import.meta.url)('pg');
const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const coDocker = !!base && docker('exec', CT, 'pg_dump', '--version').status === 0;
process.env.CONTROL_MIGRATIONS_DIR = fileURLToPath(new URL('./fixtures/control-migrations', import.meta.url));

const siteUrl = await csdlMoi('oc_t_bkar_site'); // TRƯỚC mọi import ../dist
const B = await import('../dist/db/site-backup.js');

const q1 = async (url, sql, args) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(sql, args)).rows; } finally { await c.end(); } };
const PARENT = `oc_t_bkar_cha_${HAU_TO}`;
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f().catch(() => undefined); });

/** Đăng ký một site trỏ CSDL thử, registry riêng; trả slug. Gọi một lần. */
let dung;
function site() {
  return (dung ??= (async () => {
    const siteDb = new URL(siteUrl).pathname.slice(1);
    const ctlUrl = await csdlTrong('oc_t_bkar_ctl');
    const Reg = await import('../dist/db/site-registry.js');
    const P = await import('../dist/db/site-provisioner.js');
    await q1(base, `DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${PARENT}') THEN CREATE ROLE ${PARENT} NOLOGIN; END IF; END $$`).catch((e) => { if (e.code !== '23505' && e.code !== '42710') throw e; });
    await Reg.configureSiteRegistryForTest(ctlUrl);
    P.configureProvisionerForTest({ adminUrl: base, parentRole: PARENT });
    cleanup.push(async () => {
      for (const { datname } of await q1(base, 'SELECT datname FROM pg_database WHERE datname = $1 OR datname LIKE $2', [siteDb, `${siteDb}\\_%`])) await q1(base, `DROP DATABASE IF EXISTS "${datname}" WITH (FORCE)`);
      await q1(base, `DROP DATABASE IF EXISTS "${new URL(ctlUrl).pathname.slice(1)}" WITH (FORCE)`);
      await q1(base, `DROP ROLE IF EXISTS ${PARENT}`);
    });
    cleanup.push(async () => { B.setPgToolsForTest(undefined); await Reg.configureSiteRegistryForTest(undefined); });
    await q1(siteUrl, "CREATE TABLE hang_thu (id int PRIMARY KEY, ten text NOT NULL); INSERT INTO hang_thu SELECT g, 'Hàng ' || g FROM generate_series(1, 100) g;");
    const ver = await q1(siteUrl, "SELECT max(name) v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'");
    const slug = `bkar-${HAU_TO || 'x'}`.slice(0, 30);
    await Reg.ensureControlSchema();
    await q1(ctlUrl, "INSERT INTO sites (id, slug, status, db_host, db_name, schema_version) VALUES ($1, $2, 'active', '127.0.0.1', $3, $4)", [P.newSiteId(), slug, siteDb, ver[0].v]);
    return { slug, siteDb, ctlUrl };
  })());
}

/** Công cụ giả: đủ cho đường ghi tệp, không cần pg_dump. */
const fake = {
  async available() { return true; },
  async dump(_c, file) { writeFileSync(file, 'dump'); },
  async dumpAt(_c, file) { writeFileSync(file, 'dump'); },
  async list() { return '1; 1259 1 TABLE public hang_thu owner'; },
  async restore() { throw new Error('không dùng'); },
};

const skipAccess = !base ? 'không có TEST_DATABASE_URL' : process.platform === 'win32' ? 'quyền tệp kiểu POSIX không có trên Windows' : false;
test('sao lưu: tệp và manifest chỉ tài khoản dịch vụ đọc được, thư mục mới cũng vậy', { skip: skipAccess }, async () => {
  const { slug } = await site();
  B.setPgToolsForTest(fake);
  const cu = process.umask(0o022); // umask thường gặp: mặc định tệp sẽ là 0644
  try {
    const dir = path.join(mkdtempSync(path.join(tmpdir(), 'oc-bkar-')), 'moi');
    const bk = await B.backupSite(slug, { dir });
    const mode = (f) => statSync(f).mode & 0o777;
    assert.equal(mode(bk.file), 0o600, 'tệp sao lưu');
    assert.equal(mode(B.manifestPath(bk.file)), 0o600, 'manifest');
    assert.equal(mode(path.dirname(bk.file)), 0o700, 'thư mục của site');
    assert.equal(mode(dir), 0o700, 'thư mục sao lưu mới tạo');
  } finally { process.umask(cu); }
});

const skipRetry = !base ? 'không có TEST_DATABASE_URL' : !coDocker ? `không có container ${CT} có pg_dump (đặt TEST_PG_CONTAINER)` : false;
const inCt = (conn) => { const u = new URL(conn); return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] }; };
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} lỗi (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); return r.stdout; };
let n = 0;
const tmpIn = () => `/tmp/oc_bkar_${HAU_TO}_${process.pid}_${++n}.dump`;
const vao = (file) => { const t = tmpIn(); chay(docker('cp', file, `${CT}:${t}`), 'docker cp vào'); return t; };
let ngat = null; // 'dump' | 'restore'
const real = {
  async available() { return coDocker; },
  async dump(conn, file) { return this.dumpAt(conn, file, null); },
  async dumpAt(conn, file, snapshot) {
    if (ngat === 'dump') { writeFileSync(file, 'PGDMP nửa chừng'); throw new Error('pg_dump bị ngắt'); }
    const c = inCt(conn); const t = tmpIn();
    try { chay(docker('exec', ...c.env, CT, 'pg_dump', '--format=custom', `--file=${t}`, ...(snapshot ? [`--snapshot=${snapshot}`] : []), ...c.args, c.db), 'pg_dump'); chay(docker('cp', `${CT}:${t}`, file), 'docker cp ra'); }
    finally { docker('exec', CT, 'rm', '-f', t); }
  },
  async list(file) { const t = vao(file); try { return chay(docker('exec', CT, 'pg_restore', '--list', t), 'pg_restore --list'); } finally { docker('exec', CT, 'rm', '-f', t); } },
  async restore(conn, file) {
    const c = inCt(conn); const t = vao(file);
    try { chay(docker('exec', ...c.env, CT, 'pg_restore', '--exit-on-error', `--dbname=${c.db}`, ...c.args, t), 'pg_restore'); } finally { docker('exec', CT, 'rm', '-f', t); }
    if (ngat === 'restore') throw new Error('pg_restore bị ngắt sau khi đã chép một phần');
  },
};

test('sao lưu / khôi phục bị ngắt rồi chạy lại ⇒ một kết quả nhất quán', { skip: skipRetry, timeout: 300_000 }, async () => {
  const { slug, siteDb, ctlUrl } = await site();
  B.setPgToolsForTest(real);
  const dir = mkdtempSync(path.join(tmpdir(), 'oc-bkar-'));
  const rows = () => q1(ctlUrl, 'SELECT id, file FROM site_backups WHERE starts_with(file, $1)', [dir]);
  const phu = () => q1(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1 ORDER BY 1', [`${siteDb}\\_%`]);

  ngat = 'dump';
  await assert.rejects(B.backupSite(slug, { dir }), (e) => e.code === 'SITE_BACKUP_FAILED');
  assert.deepEqual(await rows(), [], 'lượt ngắt không ghi sổ sao lưu');
  assert.deepEqual(readdirSync(path.join(dir, slug)).filter((f) => f.endsWith('.dump') || f.endsWith('.manifest.json')), [], 'tệp dở không mang tên bản sao lưu');

  ngat = null;
  await new Promise((r) => setTimeout(r, 1100)); // tên tệp theo giây
  const bk = await B.backupSite(slug, { dir });
  assert.deepEqual((await rows()).map((r) => r.id), [bk.id], 'chạy lại ⇒ đúng một bản');

  ngat = 'restore';
  await assert.rejects(B.restoreSite(slug, bk.id, { drainMs: 0 }), (e) => e.code === 'SITE_RESTORE_FAILED');
  assert.deepEqual(await phu(), [], 'không sót database tạm');
  assert.equal((await q1(ctlUrl, 'SELECT status, db_name FROM sites WHERE slug = $1', [slug]))[0].status, 'active');
  assert.equal((await q1(siteUrl, 'SELECT count(*)::int n FROM hang_thu'))[0].n, 100, 'site giữ nguyên');

  ngat = null;
  const r = await B.restoreSite(slug, bk.id, { drainMs: 0 });
  assert.deepEqual((await phu()).map((x) => x.datname), [r.previousDb], 'chỉ còn database cũ, không database tạm');
  assert.equal((await q1(siteUrl, 'SELECT count(*)::int n FROM hang_thu'))[0].n, 100);
  assert.deepEqual((await rows()).map((x) => x.id), [bk.id]);
});
