// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — năm trục của catalog khai bằng defineAxis, đọc bản ghi THẬT qua core.authority.records:
//   item (id ULID) phân trang đúng · category (id bigint) phân trang theo SỐ (10 sau 9, không theo chữ) · org_unit trả cột loại · list có đủ trục kèm số bản ghi
//   · module con chưa chọn ⇒ không đọc được (cổng catalogGate).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, nguoi, ma, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_catalog_truc');
const C = await import('../dist/index.js');
const PARTS = ['category', 'item', 'organization'];
if (url) {
  const pg = (await import('pg')).default;
  const { runMigrations } = await import('../../platform/dist/db/migrate.js');
  const { PLATFORM_MIGRATIONS_DIR } = await import('../../platform/dist/db/paths.js');
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'core', dir: PLATFORM_MIGRATIONS_DIR }, ...C.catalogMigrationSources(PARTS)] });
  const g = new pg.Client({ connectionString: url }); await g.connect();
  try { await g.query('GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO oc_app; GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO oc_app'); } finally { await g.end(); }
}
const A = await import('../../platform/dist/entity/authority.js');
const { runAction } = await import('../../platform/dist/core/actions.js');
const { db } = await import('../../platform/dist/db/client.js');

let t1;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'truc-1'); C.catalogModule({ instance: 'kiot-thu', parts: PARTS }); });
after(async () => { await db.destroy(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-tr-${++k}`, idempotencyKey: `tr-khoa-${String(k).padStart(4, '0')}` });
const chu = () => nguoi(t1, 1, 'catalog:read', 'catalog:write', 'documents:read');
const doc = () => nguoi(t1, 2, 'documents:read');
const data = async (def, input) => (await goi(def, input, chu())).data;

test('catalog khai đủ trục: list có axes kèm tên, entityType, tiền tố sự kiện, số bản ghi', { skip }, async () => {
  await data(C.createItem, { code: 'TRA-01', name: 'Trà xanh', uom: 'chai' });
  const l = (await goi(A.authorityListAction, {}, doc())).data;
  const item = l.axes.find((a) => a.axis === 'item');
  assert.deepEqual(item, { axis: 'item', label: 'Mặt hàng', module: 'catalog', entityType: 'item', eventPrefix: 'catalog.item.', hasRecords: true, count: 1 });
  assert.deepEqual(l.axes.map((a) => a.axis).filter((a) => ['category', 'item', 'org_unit', 'partner', 'warehouse'].includes(a)), ['category', 'item', 'org_unit', 'partner', 'warehouse']);
  assert.equal(l.axes.find((a) => a.axis === 'org_unit').eventPrefix, 'catalog.org-unit.');
});

test('item: bản ghi thật, phân trang theo id; tên / mã đúng như đã tạo', { skip }, async () => {
  for (const [code, name] of [['BANH-01', 'Bánh quy'], ['SUA-01', 'Sữa tươi'], ['CAFE-01', 'Cà phê']]) await data(C.createItem, { code, name, uom: 'gói' });
  const p1 = (await goi(A.authorityRecordsAction, { axis: 'item', limit: 3 }, doc())).data;
  assert.deepEqual([p1.entityType, p1.instance, p1.items.length, typeof p1.nextCursor], ['item', null, 3, 'string']);
  const p2 = (await goi(A.authorityRecordsAction, { axis: 'item', limit: 3, cursor: p1.nextCursor }, doc())).data;
  assert.deepEqual([p2.items.length, p2.nextCursor], [1, null]);
  const all = [...p1.items, ...p2.items];
  assert.deepEqual(all.map((r) => r.name).sort(), ['Bánh quy', 'Cà phê', 'Sữa tươi', 'Trà xanh']);
  assert.ok(all.every((r) => r.kind === null && /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/.test(r.id)));
  assert.deepEqual(all.map((r) => r.id), [...all.map((r) => r.id)].sort(), 'theo thứ tự id');
});

test('category (id bigint): phân trang theo SỐ — không bỏ sót, không lặp qua mốc 9 ⇒ 10', { skip }, async () => {
  for (let i = 1; i <= 12; i++) await data(C.createCategory, { kind: 'group', code: `NHOM-${i}`, name: `Nhóm ${i}` });
  const seen = [];
  let cursor;
  for (let n = 0; n < 10; n++) {
    const p = (await goi(A.authorityRecordsAction, { axis: 'category', limit: 5, ...(cursor ? { cursor } : {}) }, doc())).data;
    seen.push(...p.items);
    if (!p.nextCursor) break;
    cursor = p.nextCursor;
  }
  assert.equal(seen.length, 12, 'đủ 12, không lặp');
  assert.equal(new Set(seen.map((r) => r.id)).size, 12);
  assert.deepEqual(seen.map((r) => Number(r.id)), [...seen.map((r) => Number(r.id))].sort((a, b) => a - b), 'tăng theo số');
  assert.ok(seen.every((r) => r.kind === 'group'));
  assert.equal(await ma(goi(A.authorityRecordsAction, { axis: 'category', cursor: "1; drop" }, doc())), 'VALIDATION_ERROR', 'con trỏ bigint sai khuôn');
});

test('org_unit trả cột loại; trục của module con chưa chọn (partner) ⇒ không đọc được', { skip }, async () => {
  await data(C.createOrgUnit, { kind: 'legal_entity', code: 'CTY-A', name: 'Công ty A' });
  const r = (await goi(A.authorityRecordsAction, { axis: 'org_unit' }, doc())).data.items;
  assert.deepEqual(r.map((x) => [x.kind, x.name]), [['legal_entity', 'Công ty A']]);
  assert.equal(await ma(goi(A.authorityRecordsAction, { axis: 'partner' }, doc())), 'MODULE_DISABLED');
});
