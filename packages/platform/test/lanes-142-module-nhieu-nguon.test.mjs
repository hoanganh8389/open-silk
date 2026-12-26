// [2026-12-26 10:36 PM Johnny Chu - Chu Hoàng Anh] LANES 142 — ModuleDef.migrations nhận nhiều thư mục; vẫn MỘT dãy của module (R-CORE-3):
//   tệp từ mọi thư mục áp theo tên, ghi sổ <khoá>/<tệp> một lần; tên trùng giữa hai thư mục ⇒ từ chối trước khi đụng CSDL; một thư mục như cũ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, HAU_TO, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l142');
const L = await import('../dist/core/module-lifecycle.js');
const M = await import('../dist/db/module-db.js');
const { db } = await import('../dist/db/client.js');

const thuMuc = (files) => { const d = mkdtempSync(path.join(tmpdir(), 'l142-')); for (const [n, s] of Object.entries(files)) writeFileSync(path.join(d, n), s); return d; };
const BANG = (t) => `CREATE TABLE ${t} (id serial PRIMARY KEY, tenant_id bigint NOT NULL);
ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY; ALTER TABLE ${t} FORCE ROW LEVEL SECURITY;
CREATE POLICY p_${t} ON ${t} USING (tenant_id = current_setting('app.tenant_id', true)::bigint);`;
const opts = { by: 'test', hashOf: L.hashOfIdentity, connectionString: url };
const KEY = `l142-${HAU_TO || 'x'}`; // vai mod_<khoá> là của cả máy chủ ⇒ khoá riêng theo worktree
const so = async (key) => (await sql`SELECT name FROM schema_migrations WHERE module = ${key} ORDER BY applied_at, name`.execute(db)).rows.map((r) => r.name);

before(async () => { if (url) await themDonVi(url, 'l142'); });
after(async () => { L.resetModules(); await db.destroy(); });

test('moduleMigrationFiles: gộp nhiều thư mục thành một dãy theo tên; trùng tên ⇒ MODULE_MIGRATION_DUPLICATE', async () => {
  const a = thuMuc({ '0001_a.sql': '', '0003_c.sql': '', 'readme.md': '' }), b = thuMuc({ '0002_b.sql': '', '0004_d.sql': '' });
  assert.deepEqual((await M.moduleMigrationFiles('k', [a, b])).map((x) => [x.file, x.dir]), [['0001_a.sql', a], ['0002_b.sql', b], ['0003_c.sql', a], ['0004_d.sql', b]]);
  await assert.rejects(M.moduleMigrationFiles('k', [a, thuMuc({ '0003_c.sql': '' })]), /MODULE_MIGRATION_DUPLICATE: module k có tệp 0003_c\.sql ở hai thư mục/);
});

test('installModules với hai thư mục: áp theo tên xen kẽ giữa hai thư mục, ghi sổ một dãy; chạy lại không áp gì', { skip }, async () => {
  const phan1 = thuMuc({ '0001_phieu.sql': BANG('phieu'), '0003_them_ma.sql': 'ALTER TABLE dong ADD COLUMN ma text;' });
  const phan2 = thuMuc({ '0002_dong.sql': BANG('dong') }); // 0003 sửa bảng của 0002 ⇒ chỉ chạy được nếu áp theo tên trên toàn bộ
  const m = { manifest: { key: KEY, version: '1.0.0' }, migrations: [phan1, new URL(`file:///${phan2.replaceAll('\\', '/')}/`)] };
  const r = await L.installModules([m], opts);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.installed, [KEY]);
  assert.deepEqual(await so(KEY), [`${KEY}/0001_phieu.sql`, `${KEY}/0002_dong.sql`, `${KEY}/0003_them_ma.sql`]);
  assert.deepEqual(await M.runModuleMigrations(KEY, [phan1, phan2], { connectionString: url }), [], 'chạy lại ⇒ không áp gì');
});

test('hai thư mục trùng tên tệp ⇒ module báo lỗi, không áp tệp nào; module khác vẫn cài', { skip }, async () => {
  const k = `${KEY}-trung`;
  const m = { manifest: { key: k, version: '1.0.0' }, migrations: [thuMuc({ '0001_x.sql': BANG('x') }), thuMuc({ '0001_x.sql': BANG('y') })] };
  const khac = { manifest: { key: `${KEY}-khac`, version: '1.0.0' }, migrations: thuMuc({ '0001_z.sql': BANG('z') }) };
  const r = await L.installModules([m, khac], opts);
  assert.ok(r.errors.some((e) => e.startsWith(`${k}: `) && /MODULE_MIGRATION_DUPLICATE/.test(e)), r.errors.join('; '));
  assert.deepEqual(await so(k), [], 'không áp tệp nào');
  assert.deepEqual(r.installed, [`${KEY}-khac`], 'một thư mục như cũ');
  assert.deepEqual(await so(`${KEY}-khac`), [`${KEY}-khac/0001_z.sql`]);
});
