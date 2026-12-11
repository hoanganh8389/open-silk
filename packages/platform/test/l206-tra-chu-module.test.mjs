// [2026-12-11 07:42 PM Johnny Chu - Chu Hoàng Anh] L-206 — sau khôi phục pg_restore --no-owner / --no-acl, migration module kế tiếp phải chạy được (open-ketoan B5-1).
// Mô phỏng đúng trạng thái sau khôi phục, không cần pg_dump: schema + bảng thuộc người nạp; một bảng không có ACL nào (--no-acl);
// một bảng có quyền thu hồi có chủ ý (REVOKE DELETE khỏi _rw) — phải giữ nguyên.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { csdlTrong, HAU_TO, skip } from './_csdl.mjs';

const url = skip ? 'postgres://x@localhost/x' : await csdlTrong('oc_t_l206');
process.env.DATABASE_URL = url;
const { runModuleMigrations, moduleRoles } = await import('../dist/db/module-db.js');

const KEY = `l206-${HAU_TO || 'x'}`; // vai là của cả máy chủ ⇒ khoá riêng theo worktree
const R = moduleRoles(KEY);
const BANG = (ten) => `CREATE TABLE ${ten} (id serial PRIMARY KEY, tenant_id bigint NOT NULL, ghi text);
ALTER TABLE ${ten} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${ten} FORCE ROW LEVEL SECURITY;
CREATE POLICY p_${ten} ON ${ten} USING (tenant_id = current_setting('app.tenant_id', true)::bigint);`;

test('khôi phục --no-owner / --no-acl ⇒ migration module kế tiếp chạy được; quyền _rw cấp lại cho bảng mất ACL; quyền thu hồi có chủ ý giữ nguyên', { skip }, async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'l206-'));
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  const log = [];
  try {
    writeFileSync(path.join(dir, '0001_phieu.sql'), BANG('phieu'));
    assert.deepEqual(await runModuleMigrations(KEY, dir), ['0001_phieu.sql']);

    // trạng thái sau khôi phục bằng người nạp (vai đang kết nối)
    await c.query(`ALTER SCHEMA "${R.schema}" OWNER TO CURRENT_USER`);
    await c.query(`ALTER TABLE "${R.schema}".phieu OWNER TO CURRENT_USER`);
    await c.query(`REVOKE DELETE ON "${R.schema}".phieu FROM "${R.rw}"`); // thu hồi có chủ ý: phải giữ
    await c.query(`SET search_path TO "${R.schema}"`);
    await c.query(BANG('so_diem')); // bảng tạo bởi người nạp, không có ACL nào (như --no-acl)
    await c.query('RESET search_path');
    const acl = (await c.query(`SELECT relacl IS NULL AS trong FROM pg_class WHERE oid = '"${R.schema}".so_diem'::regclass`)).rows[0];
    assert.equal(acl.trong, true, 'mô phỏng --no-acl');

    writeFileSync(path.join(dir, '0002_them_cot.sql'), 'ALTER TABLE phieu ADD COLUMN ma text; ALTER TABLE so_diem ADD COLUMN diem int;');
    assert.deepEqual(await runModuleMigrations(KEY, dir, { log: (m) => log.push(m) }), ['0002_them_cot.sql']);
    assert.ok(log.some((m) => m.startsWith(`Module ${KEY}: đã tự sửa quyền sở hữu `) && m.endsWith('không cần làm gì thêm.')), log.join('\n'));

    const chu = (await c.query(`
      SELECT pg_get_userbyid(nspowner) AS chu FROM pg_namespace WHERE nspname = $1
      UNION ALL SELECT pg_get_userbyid(c.relowner) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = $1 AND c.relkind IN ('r', 'S')`, [R.schema])).rows;
    assert.deepEqual([...new Set(chu.map((x) => x.chu))], [R.owner], 'mọi thứ về mod_<key>_owner');
    const quyen = async (bang, q) => (await c.query(`SELECT has_table_privilege($1, $2, $3) AS co`, [R.rw, `"${R.schema}".${bang}`, q])).rows[0].co;
    assert.equal(await quyen('so_diem', 'SELECT'), true, 'bảng mất ACL: cấp lại đọc');
    assert.equal(await quyen('so_diem', 'INSERT'), true, 'bảng mất ACL: cấp lại ghi');
    assert.equal(await quyen('phieu', 'DELETE'), false, 'quyền thu hồi có chủ ý giữ nguyên');
    assert.equal(await quyen('phieu', 'SELECT'), true);

    log.length = 0;
    assert.deepEqual(await runModuleMigrations(KEY, dir, { log: (m) => log.push(m) }), []);
    assert.equal(log.some((m) => m.includes('đã tự sửa quyền sở hữu')), false, 'chạy lại: không sửa gì');
  } finally {
    await c.query(`DROP SCHEMA IF EXISTS "${R.schema}" CASCADE`).catch(() => {});
    await c.query(`DELETE FROM schema_migrations WHERE module = $1`, [KEY]).catch(() => {});
    await c.end();
    rmSync(dir, { recursive: true, force: true });
  }
});
