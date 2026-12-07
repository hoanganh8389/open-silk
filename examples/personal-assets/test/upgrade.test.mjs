// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:00 PM Johnny Chu - Chu Hoàng Anh] DX-P0-C — DX-AT-07 (proposed id): a follow-up change on a workspace that ALREADY has data.
//   Revision 1 schema (9101 only) + data → apply revision 2 (9102, additive) → every old value kept, new optional field empty, new filter works,
//   old flows still pass. Real PostgreSQL, non-superuser role.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { core, fromCore } from '../core.mjs'; // TPL-5: the core is located by core.mjs
const { csdlMoi, themDonVi, nguoi, skip } = await import(core('platform/test/_csdl.mjs'));

process.env.DB_SET_ROLE = 'oc_app';
const url = await csdlMoi('oc_t_personal_assets_up');
const here = path.dirname(fileURLToPath(import.meta.url));
const MIG = path.join(here, '..', 'migrations');
let db;
after(async () => { await db?.destroy(); });

test('DX-AT-07 additive change keeps existing data; new filter works; old rules unchanged', { skip }, async () => {
  const pg = (await fromCore('pg')).default;
  const { runMigrations } = await import(core('platform/dist/db/migrate.js'));
  const admin = async (q, p) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return (await c.query(q, p)).rows; } finally { await c.end(); } };
  const grant = () => admin('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oc_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO oc_app');

  // revision 1: only 9101, with data written as revision 1 would have
  const rev1 = path.join(mkdtempSync(path.join(tmpdir(), 'pa-rev1-')), 'migrations'); mkdirSync(rev1);
  cpSync(path.join(MIG, '9101_personal_assets.sql'), path.join(rev1, '9101_personal_assets.sql'));
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'personal-assets', dir: rev1 }] });
  const t = await themDonVi(url, 'pa-up');
  await admin(`INSERT INTO pa_assets (tenant_id, name, category, purchased_on, purchase_price, status, created_by) VALUES
    ($1, 'Laptop', 'electronics', '2025-03-12', 28500000, 'in-use', 'user:1'), ($1, 'Xe máy', 'vehicle', '2023-06-20', 42000000, 'sold', 'user:1')`, [t]);
  const before = await admin('SELECT id, name, category, purchased_on::text, purchase_price::text, status, created_by, created_at::text FROM pa_assets ORDER BY id');

  // revision 2: the full migration folder (9102 added) — what `run.mjs dev` applies on restart
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'personal-assets', dir: MIG }] });
  await grant();
  const after2 = await admin('SELECT id, name, category, purchased_on::text, purchase_price::text, status, created_by, created_at::text, warranty_until FROM pa_assets ORDER BY id');
  assert.deepEqual(after2.map(({ warranty_until, ...r }) => r), before, 'every old value identical');
  assert.ok(after2.every((r) => r.warranty_until === null), 'new optional field starts empty (no guessed backfill)');
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'personal-assets', dir: MIG }] }); // re-run = no-op
  assert.equal((await admin("SELECT count(*)::int AS n FROM schema_migrations WHERE source = 'personal-assets'"))[0].n, 2, 'each migration once');

  const { Asset } = await import('../module.mjs');
  const { runAction } = await import(core('platform/dist/core/actions.js'));
  ({ db } = await import(core('platform/dist/db/client.js')));
  const { expiringSoon } = await import('../cards.mjs');
  const auth = nguoi(t, 1, 'documents:read', 'documents:write');
  let n = 0;
  const call = async (a, input) => (await runAction(a, input, { auth, requestId: `up-${++n}`, ...(a.effect === 'write' ? { idempotencyKey: `up-key-${String(n).padStart(4, '0')}` } : {}) })).data;

  const [laptop] = after2;
  await call(Asset.actions.update, { id: String(laptop.id), warranty_until: '2026-12-20' });
  const soon = expiringSoon(new Date(2026, 11, 3));
  assert.deepEqual(soon, { 'f.warranty_until.between': '2026-12-03..2027-01-02' });
  const hit = await call(Asset.actions.list, { ...soon, 'f.archived_at.null': 'true' });
  assert.deepEqual(hit.data.map((r) => r.name), ['Laptop'], 'expiring-soon filter');
  const late = await call(Asset.actions.list, expiringSoon(new Date(2027, 0, 10)));
  assert.equal(late.data.length, 0, 'outside the 30-day window ⇒ not expiring');
  // old rules still hold
  const tot = await call(Asset.actions.list, { 'f.archived_at.null': 'true', sums: '1', limit: '1' });
  assert.equal(tot.meta.sums.purchase_price, 70500000, 'sold still counts (decision 2026-12-03)');
  await assert.rejects(call(Asset.actions.create, { name: 'Lẻ', category: 'other', purchased_on: '2026-01-01', purchase_price: '1.5' }));
});
