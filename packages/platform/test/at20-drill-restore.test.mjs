// [2026-12-07 03:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-20 — backup → khôi phục vào database CÁCH LY → đối soát → đo RPO / RTO, trên Postgres thật (pg_dump / pg_restore thật).
//   backupSite đo vân dữ liệu (mỗi bảng: số dòng + tổng băm dòng) + vân lược đồ TRONG CÙNG ảnh chụp với pg_dump (pg_export_snapshot ⇒ --snapshot), ghi <tệp>.manifest.json.
//   Ca nhất quán: bộ công cụ thử CHÈN một dòng vào site sau khi xuất ảnh chụp, trước khi pg_dump chạy ⇒ có --snapshot thì tệp + vân vẫn khớp (dòng mới không vào cả hai).
//   drillRestore: khôi phục vào <db>_dt_<giờ> (không PUBLIC, không vai cha nối được), đối soát với manifest, đo RTO / RPO, xoá database đó; site đang chạy KHÔNG bị chạm.
//   Ca hỏng: tệp đổi sau khi ghi manifest ⇒ từ chối trước khi khôi phục; manifest nói khác bản khôi phục ⇒ ok:false nêu đúng bảng; thiếu manifest ⇒ SITE_BACKUP_NOT_FOUND.
//   pg_dump / pg_restore chạy TRONG container máy thử (như TE0-5). Không có docker / container ⇒ SKIP (không phải PASS).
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

const siteUrl = await csdlMoi('oc_t_at20_site'); // TRƯỚC mọi import ../dist (cấu hình lõi đọc DATABASE_URL lúc nạp)
const B = await import('../dist/db/site-backup.js');

test('AT-20 compareFingerprints: khớp ⇒ rỗng; lược đồ / số dòng / nội dung / bảng thiếu / bảng lạ ⇒ nêu đúng chỗ', () => {
  const a = { schemaFingerprint: 'f1', tables: { 'public.a': { rows: 2, sum: '10' }, 'public.b': { rows: 0, sum: '0' } } };
  assert.deepEqual(B.compareFingerprints(a, structuredClone(a)), []);
  const lech = B.compareFingerprints(a, { schemaFingerprint: 'f2', tables: { 'public.a': { rows: 2, sum: '11' }, 'public.c': { rows: 1, sum: '5' } } });
  assert.deepEqual(lech.map((x) => x.split(':')[0]).sort(), ['lược đồ', 'public.a', 'public.b', 'public.c']);
  assert.match(lech.join('\n'), /public\.a: cùng 2 dòng nhưng nội dung khác/);
  assert.match(B.compareFingerprints(a, { ...a, tables: { ...a.tables, 'public.a': { rows: 3, sum: '10' } } })[0], /public\.a: 3 dòng, bản sao lưu 2/);
});

const inCt = (conn) => { const u = new URL(conn); return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] }; };
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} lỗi (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); return r.stdout; };
let n = 0;
const tmpIn = () => `/tmp/oc_at20_${HAU_TO}_${process.pid}_${++n}.dump`;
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
const PARENT = `oc_t_at20_cha_${HAU_TO}`;
const cleanup = [];
after(async () => { for (const f of cleanup.reverse()) await f().catch(() => undefined); });

test('AT-20 sao lưu (vân trong cùng ảnh chụp) → diễn tập khôi phục cách ly → đối soát khớp, đo RPO / RTO; site đang chạy không bị chạm; ca hỏng bị bắt', { skip, timeout: 300_000 }, async () => {
  const siteDb = new URL(siteUrl).pathname.slice(1);
  const ctlUrl = await csdlTrong('oc_t_at20_ctl');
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
  cleanup.push(async () => { beforeDump = null; B.setPgToolsForTest(undefined); await Reg.configureSiteRegistryForTest(undefined); });

  await q1(siteUrl, `CREATE TABLE hang_thu (id int PRIMARY KEY, ten text NOT NULL, gia numeric(18,2) NOT NULL DEFAULT 0, ghi_chu jsonb);
    INSERT INTO hang_thu SELECT g, 'Hàng ' || g, g * 1000.5, jsonb_build_object('lo', g % 7) FROM generate_series(1, 500) g;`);
  const ver = await q1(siteUrl, "SELECT max(name) v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'");
  const slug = `at20-${HAU_TO || 'x'}`.slice(0, 30);
  const siteId = P.newSiteId();
  await Reg.ensureControlSchema();
  await q1(ctlUrl, `INSERT INTO sites (id, slug, status, db_host, db_name, schema_version) VALUES ($1, $2, 'active', '127.0.0.1', $3, $4)`, [siteId, slug, siteDb, ver[0].v]);

  // 1. sao lưu; một lần ghi chen vào SAU khi xuất ảnh chụp, TRƯỚC pg_dump ⇒ không có trong tệp, không có trong vân
  beforeDump = async () => { await q1(siteUrl, "INSERT INTO hang_thu VALUES (9001, 'ghi chen giữa sao lưu', 1, NULL)"); beforeDump = null; };
  const dir = mkdtempSync(path.join(tmpdir(), 'oc-at20-'));
  const bk = await B.backupSite(slug, { dir });
  const mf = JSON.parse(readFileSync(B.manifestPath(bk.file), 'utf8'));
  assert.equal(mf.schema, 'bizcity_backup_manifest@1');
  assert.equal(mf.tables['public.hang_thu'].rows, 500, 'vân đo trong ảnh chụp: dòng ghi chen không tính');
  assert.equal((await q1(siteUrl, 'SELECT count(*)::int n FROM hang_thu'))[0].n, 501, 'dòng ghi chen đã vào site');
  assert.ok(Object.keys(mf.tables).length >= 10 && mf.dumpSha256.length === 64);

  // 2. site tiếp tục ghi sau sao lưu (dữ liệu RPO sẽ mất nếu khôi phục bản này)
  await q1(siteUrl, "UPDATE hang_thu SET ten = 'đổi sau sao lưu' WHERE id = 1; INSERT INTO hang_thu VALUES (9002, 'sau sao lưu', 2, NULL)");
  await new Promise((r) => setTimeout(r, 300));
  const ctlBefore = await q1(ctlUrl, 'SELECT status, db_name, restored_from, previous_db FROM sites WHERE id = $1', [siteId]);

  // 3. diễn tập cách ly — giữ database lại để kiểm quyền nối
  const d = await B.drillRestore(slug, { keep: true });
  assert.equal(d.ok, true, d.mismatches.join('\n'));
  assert.deepEqual(d.mismatches, []);
  assert.equal(d.backupId, bk.id, 'mặc định = bản mới nhất');
  assert.ok(d.rtoMs > 0 && d.rtoMs < 300_000, `RTO ${d.rtoMs}`);
  assert.ok(d.rpoMs >= 300, `RPO = tuổi ảnh chụp lúc diễn tập (${d.rpoMs} ms)`);
  assert.equal(d.snapshotAt, mf.snapshotAt);
  assert.equal(d.rows, Object.values(mf.tables).reduce((s, t) => s + t.rows, 0));
  assert.match(d.isolatedDb, new RegExp(`^${siteDb}_dt_`));
  assert.equal(d.kept, true);
  const acl = await q1(base, `SELECT has_database_privilege($1, $2, 'CONNECT') AS cha, (SELECT datacl::text FROM pg_database WHERE datname = $2) AS acl`, [PARENT, d.isolatedDb]);
  assert.equal(acl[0].cha, false, 'vai cha của các site không nối được database cách ly');
  assert.doesNotMatch(acl[0].acl ?? '', /(^|[{,])=[^,}]*c/, 'PUBLIC không có CONNECT');
  assert.equal((await q1(base.replace(/\/[^/]*$/, `/${d.isolatedDb}`), 'SELECT count(*)::int n FROM hang_thu'))[0].n, 500, 'bản cách ly = đúng ảnh chụp');
  await q1(base, `DROP DATABASE "${d.isolatedDb}" WITH (FORCE)`);

  // site đang chạy không bị chạm
  assert.deepEqual(await q1(ctlUrl, 'SELECT status, db_name, restored_from, previous_db FROM sites WHERE id = $1', [siteId]), ctlBefore);
  assert.equal((await q1(siteUrl, 'SELECT count(*)::int n FROM hang_thu'))[0].n, 502, 'site giữ mọi dòng ghi sau sao lưu');

  // 4. không giữ ⇒ database cách ly bị xoá
  const d2 = await B.drillRestore(slug, { backupId: bk.id });
  assert.equal(d2.ok, true);
  assert.deepEqual(await q1(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1', [`${siteDb}\\_dt\\_%`]), [], 'không để lại database cách ly');

  // 5. ca hỏng: manifest nói khác bản khôi phục ⇒ ok:false, nêu đúng bảng, vẫn dọn
  const mfPath = B.manifestPath(bk.file);
  const goc = readFileSync(mfPath, 'utf8');
  writeFileSync(mfPath, JSON.stringify({ ...mf, tables: { ...mf.tables, 'public.hang_thu': { rows: 499, sum: mf.tables['public.hang_thu'].sum } } }));
  const d3 = await B.drillRestore(slug);
  assert.equal(d3.ok, false);
  assert.deepEqual(d3.mismatches, ['public.hang_thu: 500 dòng, bản sao lưu 499']);
  assert.deepEqual(await q1(base, 'SELECT datname FROM pg_database WHERE datname LIKE $1', [`${siteDb}\\_dt\\_%`]), []);
  writeFileSync(mfPath, goc);

  // tệp sao lưu đổi sau khi ghi manifest ⇒ từ chối trước khi khôi phục
  const bytes = readFileSync(bk.file);
  appendFileSync(bk.file, Buffer.from('x'));
  const d4 = await B.drillRestore(slug);
  assert.equal(d4.ok, false); assert.equal(d4.isolatedDb, '');
  assert.match(d4.mismatches[0], /tệp sao lưu đổi sau khi ghi manifest/);
  writeFileSync(bk.file, bytes);

  // thiếu manifest ⇒ SITE_BACKUP_NOT_FOUND (bản cũ trước AT-20)
  unlinkSync(mfPath);
  await assert.rejects(B.drillRestore(slug), (e) => e.code === 'SITE_BACKUP_NOT_FOUND' && /không có manifest/.test(e.message));
  assert.ok(!existsSync(mfPath));
});
