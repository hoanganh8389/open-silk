// [2026-12-05 08:10 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b — mặt hàng trỏ về loại vật phẩm (bizcity_item_lifecycle@1): chỉ thêm CỘT (type_key, type_version), không bảng mới.
//   Chạy thật trên PostgreSQL: loại phải đã đăng ký; phiên bản loại được ghim lúc gán; đổi loại chỉ khi còn nháp; CHECK ở CSDL giữ cặp + khuôn khoá.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_catalog_itype');
const C = await import('../dist/index.js');
const T = await import('../../platform/dist/core/item-types.js');
const PARTS = ['category', 'item', 'uom'];
if (url) {
  const { runMigrations } = await import('../../platform/dist/db/migrate.js');
  const { PLATFORM_MIGRATIONS_DIR } = await import('../../platform/dist/db/paths.js');
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, ...C.catalogMigrationSources(PARTS)] });
  const g = new pg.Client({ connectionString: url }); await g.connect();
  try { await g.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oc_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO oc_app'); } finally { await g.end(); }
}
const { runAction } = await import('../../platform/dist/core/actions.js');
const { db } = await import('../../platform/dist/db/client.js');

let t1, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'ty-1'); c = new pg.Client({ connectionString: url }); await c.connect(); C.catalogModule({ instance: 'ty-test', parts: PARTS }); });
after(async () => { await c?.end(); await db.destroy(); T.clearItemTypes(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-ty-${++k}`, idempotencyKey: `ty-khoa-${String(k).padStart(4, '0')}` });
const chu = () => nguoi(t1, 1, 'catalog:read', 'catalog:write');
const loi = async (p) => { try { await p; return null; } catch (e) { return e; } };
const data = async (def, input) => (await goi(def, input, chu())).data;
const dong = async (id) => (await c.query('SELECT type_key, type_version FROM cc_items WHERE id = $1', [id])).rows[0];

const tool = () => T.listItemProfiles().find((p) => p.id === 'tool');
const def = (over = {}) => { const p = tool(); return { key: 'retail.display_equipment', extends: 'tool', capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over }; };

test('không thêm bảng: migration 0912 chỉ thêm hai cột cho cc_items', { skip }, async () => {
  const cols = (await c.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'cc_items' AND column_name IN ('type_key', 'type_version') ORDER BY 1")).rows.map((r) => r.column_name);
  assert.deepEqual(cols, ['type_key', 'type_version']);
  const tabs = (await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_name LIKE 'cc\\_%' ORDER BY 1")).rows.map((r) => r.table_name);
  assert.ok(!tabs.some((t) => /type/.test(t)), `không có bảng loại: ${tabs.join(', ')}`);
});

test('loại chưa đăng ký ⇒ VALIDATION (TYPE_UNKNOWN); đã đăng ký ⇒ ghim phiên bản lúc gán', { skip }, async () => {
  T.clearItemTypes();
  const e = await loi(goi(C.createItem, { code: 'TB-01', name: 'Kệ trưng bày', uom: 'cái', type_key: 'retail.display_equipment' }, chu()));
  assert.equal(e?.code, 'VALIDATION_ERROR'); assert.equal(e?.details?.reason, 'TYPE_UNKNOWN');
  assert.equal(await ma(goi(C.createItem, { code: 'TB-02', name: 'x', uom: 'cái', type_key: 'Retail Display' }, chu())), 'ZOD', 'khuôn khoá loại');
  T.defineItemType(def());
  const a = await data(C.createItem, { code: 'TB-03', name: 'Kệ A', uom: 'cái', type_key: 'retail.display_equipment' });
  assert.deepEqual([a.type_key, a.type_version], ['retail.display_equipment', 1]);
  assert.deepEqual(await dong(a.id), { type_key: 'retail.display_equipment', type_version: 1 });
  const none = await data(C.createItem, { code: 'TB-04', name: 'Chưa loại', uom: 'cái' });
  assert.deepEqual([none.type_key, none.type_version], [null, null], 'mặt hàng không gán loại vẫn như cũ');
});

test('R-STD-UIF-8: loại nâng phiên bản không đổi mặt hàng cũ; mặt hàng mới nhận phiên bản mới', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def());
  const old = await data(C.createItem, { code: 'TB-10', name: 'Kệ cũ', uom: 'cái', type_key: 'retail.display_equipment' });
  T.defineItemType(def({ version: 2, capabilities: [...tool().required, 'repair', 'inspect'] }));
  const moi = await data(C.createItem, { code: 'TB-11', name: 'Kệ mới', uom: 'cái', type_key: 'retail.display_equipment' });
  assert.equal(old.type_version, 1); assert.equal(moi.type_version, 2);
  assert.equal((await dong(old.id)).type_version, 1, 'bản cũ còn nguyên ở CSDL');
});

test('đổi / bỏ loại chỉ khi còn nháp; đã active thì khoá (TYPE_LOCKED)', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def()); T.defineItemType(def({ key: 'retail.shelf' }));
  const a = await data(C.createItem, { code: 'TB-20', name: 'Kệ', uom: 'cái' });
  const g = await data(C.updateItem, { id: a.id, type_key: 'retail.shelf' });
  assert.equal(g.type_key, 'retail.shelf'); assert.equal(g.type_version, 1);
  assert.equal((await data(C.updateItem, { id: a.id, type_key: 'retail.display_equipment' })).type_key, 'retail.display_equipment');
  const bo = await data(C.updateItem, { id: a.id, type_key: null });
  assert.deepEqual([bo.type_key, bo.type_version], [null, null], 'bỏ loại xoá cả phiên bản');
  assert.equal((await loi(goi(C.updateItem, { id: a.id, type_key: 'khong.co' }, chu())))?.details?.reason, 'TYPE_UNKNOWN');
  await data(C.updateItem, { id: a.id, type_key: 'retail.shelf' });
  await data(C.setItemStatus, { id: a.id, status: 'active' });
  const e = await loi(goi(C.updateItem, { id: a.id, type_key: 'retail.display_equipment' }, chu()));
  assert.equal(e?.code, 'CONFLICT'); assert.equal(e?.details?.reason, 'TYPE_LOCKED');
  assert.equal((await data(C.updateItem, { id: a.id, name: 'Kệ đã dùng' })).type_key, 'retail.shelf', 'sửa tên không đụng loại');
});

test('CSDL giữ cặp (type_key, type_version) và khuôn khoá — không tin riêng service', { skip }, async () => {
  const id = (await c.query("SELECT id FROM cc_items WHERE type_key IS NULL LIMIT 1")).rows[0].id;
  for (const sql of [
    `UPDATE cc_items SET type_key = 'a.b' WHERE id = '${id}'`,
    `UPDATE cc_items SET type_version = 1 WHERE id = '${id}'`,
    `UPDATE cc_items SET type_key = 'A B', type_version = 1 WHERE id = '${id}'`,
    `UPDATE cc_items SET type_key = 'ab.cd', type_version = 0 WHERE id = '${id}'`,
  ]) await assert.rejects(c.query(sql), (e) => e.code === '23514', sql);
});
