// [2026-12-06 01:36 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến THEO LOẠI của mặt hàng (bizcity_item_lifecycle@1): khai trong loại, giá trị ở entity_field_values (không bảng mới), đọc theo loại + phiên bản đã ghim.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_catalog_ifields');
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

let t1, t2, c;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'if-1'); t2 = await themDonVi(url, 'if-2'); c = new pg.Client({ connectionString: url }); await c.connect(); C.catalogModule({ instance: 'if-test', parts: PARTS }); });
after(async () => { await c?.end(); await db.destroy(); T.clearItemTypes(); });
let k = 0;
const goi = (def, input, auth) => runAction(def, input, { auth, requestId: `r-if-${++k}`, idempotencyKey: `if-khoa-${String(k).padStart(4, '0')}` });
const chu = (t = t1) => nguoi(t, 1, 'catalog:read', 'catalog:write');
const loi = async (p) => { try { await p; return null; } catch (e) { return e; } };
const data = async (def, input, t = t1) => (await goi(def, input, chu(t))).data;
const tool = () => T.listItemProfiles().find((p) => p.id === 'tool');
const def = (over = {}) => { const p = tool(); return { key: 'retail.display_equipment', extends: 'tool', capabilities: [...p.required], transitions: p.transitions.filter((x) => !x.optional).map((x) => x.id), keys: [...p.keys], ...over }; };
const FIELDS = { brand: { kind: 'text', label: 'Hãng', required: true, max: 50 }, power_w: { kind: 'number', label: 'Công suất (W)' }, bought_on: { kind: 'date', label: 'Ngày mua' }, fragile: { kind: 'bool', label: 'Dễ vỡ' }, grade: { kind: 'enum', label: 'Hạng', values: ['a', 'b', 'c'] } };
let n = 0;
const mkItem = (extra = {}) => data(C.createItem, { code: `TF-${++n}`, name: 'Kệ', uom: 'cái', type_key: 'retail.display_equipment', ...extra });

test('khai báo (không CSDL): kiểu hợp lệ; sai khuôn bị chặn; không tiền / quan hệ; ≤ 20; loại con kế thừa, không đổi kiểu trường của cha; bản mới không bỏ trường', () => {
  T.clearItemTypes();
  const a = T.defineItemType(def({ fields: FIELDS }));
  assert.deepEqual(Object.keys(a.fields).sort(), Object.keys(FIELDS).sort());
  for (const bad of [{ kind: 'money', label: 'Giá' }, { kind: 'ref', label: 'Đối tác' }, { kind: 'enum', label: 'x' }, { kind: 'text', label: 'x', values: ['a'] }, { kind: 'number', label: 'x', max: 5 }, { kind: 'enum', label: 'x', values: ['a', 'a'] }, { kind: 'text', label: '' }, { kind: 'text', label: 'x', extra: 1 }]) {
    T.clearItemTypes(); assert.throws(() => T.defineItemType(def({ fields: { f1: bad } })), /sai|enum|values|max|label/i, JSON.stringify(bad));
  }
  T.clearItemTypes(); assert.throws(() => T.defineItemType(def({ fields: { 'Bad-Name': { kind: 'text', label: 'x' } } })), /sai/i);
  T.clearItemTypes(); assert.throws(() => T.defineItemType(def({ fields: Object.fromEntries(Array.from({ length: 21 }, (_, i) => [`f${i + 10}`, { kind: 'text', label: 'x' }])) })), /20|tối đa/);
  T.clearItemTypes(); T.defineItemType(def({ fields: FIELDS }));
  const child = T.defineItemType(def({ key: 'retail.display_equipment.led', extends: 'retail.display_equipment', fields: { lumen: { kind: 'number', label: 'Lumen' } } }));
  assert.ok(child.fields.brand && child.fields.lumen, 'con kế thừa trường của cha + thêm riêng');
  assert.throws(() => T.defineItemType(def({ key: 'retail.display_equipment.xl', extends: 'retail.display_equipment', fields: { brand: { kind: 'number', label: 'Hãng' } } })), /không đổi trường của cha/);
  assert.throws(() => T.defineItemType(def({ version: 2, fields: { brand: FIELDS.brand } })), /không bỏ/, 'v2 bỏ trường của v1');
  assert.throws(() => T.defineItemType(def({ version: 2, fields: { ...FIELDS, power_w: { kind: 'text', label: 'x' } } })), /không bỏ|đổi kiểu/, 'v2 đổi kiểu');
  assert.ok(T.defineItemType(def({ version: 2, fields: { ...FIELDS, weight: { kind: 'number', label: 'Khối lượng' } } })).fields.weight, 'v2 chỉ thêm');
});

test('đầu-cuối: đọc (thiếu bắt buộc) → ghi → đọc lại; giá trị ở entity_field_values, KHÔNG bảng mới; null xoá, bắt buộc không xoá', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def({ fields: FIELDS }));
  const it = await mkItem();
  const r0 = await data(C.itemFields, { id: it.id });
  assert.equal(r0.type_key, 'retail.display_equipment'); assert.equal(r0.fields.length, 5);
  assert.deepEqual(r0.missing_required, ['brand']);
  const r1 = await data(C.setItemFields, { id: it.id, values: { brand: 'Hòa Phát', power_w: '12.5', bought_on: '2026-11-03', fragile: true, grade: 'b' } });
  assert.deepEqual(r1.missing_required, []);
  assert.deepEqual(Object.fromEntries(r1.fields.map((f) => [f.name, f.value])), { brand: 'Hòa Phát', power_w: '12.5', bought_on: '2026-11-03', fragile: true, grade: 'b' });
  const rows = (await c.query("SELECT field, value FROM entity_field_values WHERE entity_id = $1 AND entity_type = 'catalog.item' ORDER BY field", [it.id])).rows;
  assert.deepEqual(rows.map((r) => r.field), ['type.bought_on', 'type.brand', 'type.fragile', 'type.grade', 'type.power_w']);
  const tabs = (await c.query("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND (table_name ~ 'field' OR table_name ~ 'type')")).rows.map((r) => r.table_name);
  assert.deepEqual(tabs, ['entity_field_values'], 'không bảng mới cho trường tuỳ biến');
  const r2 = await data(C.setItemFields, { id: it.id, values: { grade: null } });
  assert.equal(r2.fields.find((f) => f.name === 'grade').value, null);
  const e = await loi(goi(C.setItemFields, { id: it.id, values: { brand: null } }, chu())); assert.equal(e?.details?.reason, 'FIELD_REQUIRED');
});

test('ca âm: trường lạ, sai kiểu, ngoài enum, ngày không có thật, quá dài, số sai khuôn, quá nhiều chữ số; mặt hàng không loại; ngừng; thiếu quyền', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def({ fields: FIELDS }));
  const it = await mkItem();
  const reason = async (values) => (await loi(goi(C.setItemFields, { id: it.id, values }, chu())))?.details?.reason;
  assert.equal(await reason({ ghost: 'x' }), 'FIELD_UNKNOWN');
  assert.equal(await ma(goi(C.setItemFields, { id: it.id, values: { power_w: 12.5 } }, chu())), 'ZOD', 'số thật (float) bị chặn từ khuôn nhập; number là chuỗi thập phân');
  assert.equal(await reason({ power_w: '12.55555' }), 'FIELD_INVALID');
  assert.equal(await reason({ power_w: '1e3' }), 'FIELD_INVALID');
  assert.equal(await reason({ grade: 'z' }), 'FIELD_INVALID');
  assert.equal(await reason({ bought_on: '2026-02-30' }), 'FIELD_INVALID');
  assert.equal(await reason({ brand: 'x'.repeat(51) }), 'FIELD_INVALID');
  assert.equal(await reason({ fragile: 'yes' }), 'FIELD_INVALID');
  assert.equal(await ma(goi(C.setItemFields, { id: it.id, values: {} }, chu())), 'ZOD');
  const none = await data(C.createItem, { code: 'TF-NT', name: 'Không loại', uom: 'cái' });
  assert.equal((await loi(goi(C.setItemFields, { id: none.id, values: { brand: 'x' } }, chu())))?.details?.reason, 'NO_TYPE');
  assert.deepEqual((await data(C.itemFields, { id: none.id })).fields, []);
  assert.equal(await ma(goi(C.setItemFields, { id: it.id, values: { brand: 'x' } }, nguoi(t1, 1, 'catalog:read'))), 'FORBIDDEN');
  await data(C.setItemStatus, { id: it.id, status: 'retired' });
  assert.equal((await loi(goi(C.setItemFields, { id: it.id, values: { brand: 'x' } }, chu())))?.code, 'CONFLICT');
});

test('phiên bản ghim: mặt hàng tạo ở v1 vẫn đọc theo trường v1 sau khi loại lên v2 thêm trường; đơn vị khác không thấy', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def({ fields: { brand: FIELDS.brand } }));
  const it = await mkItem();
  await data(C.setItemFields, { id: it.id, values: { brand: 'A' } });
  T.defineItemType(def({ version: 2, fields: { ...FIELDS } }));
  const r = await data(C.itemFields, { id: it.id });
  assert.equal(r.type_version, 1); assert.deepEqual(r.fields.map((f) => f.name), ['brand'], 'v1 ghim — không thấy trường mới của v2');
  assert.equal((await loi(goi(C.setItemFields, { id: it.id, values: { power_w: '1' } }, chu())))?.details?.reason, 'FIELD_UNKNOWN');
  const other = await data(C.createItem, { code: 'TF-OTHER', name: 'x', uom: 'cái', type_key: 'retail.display_equipment' }, t2).catch(() => null);
  assert.equal((await loi(goi(C.itemFields, { id: it.id }, chu(t2))))?.code, 'NOT_FOUND', 'đơn vị khác không đọc được');
  void other;
  T.clearItemTypes();
  assert.equal((await loi(goi(C.itemFields, { id: it.id }, chu())))?.details?.reason, 'TYPE_NOT_LOADED', 'loại chưa nạp ⇒ nói rõ, không trả rỗng');
});

// [2026-12-06 11:30 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5b — bảng / xuất / nhập hàng loạt trường tuỳ biến theo loại.
const TYPE = 'retail.display_equipment';
test('bảng: cột = trường của loại, giá trị đúng, phân trang keyset, chỉ mặt hàng của loại và của đơn vị mình', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def({ fields: FIELDS }));
  const a = await mkItem(); const b = await mkItem(); const d = await mkItem();
  await data(C.setItemFields, { id: a.id, values: { brand: 'A', fragile: true } });
  await data(C.setItemFields, { id: b.id, values: { brand: 'B', power_w: '7' } });
  await data(C.createItem, { code: 'TF-NOTYPE', name: 'Không loại', uom: 'cái' });
  await data(C.createItem, { code: 'TF-OTHERT', name: 'Đơn vị khác', uom: 'cái', type_key: TYPE }, t2).catch(() => null);
  const p1 = await data(C.itemFieldsTable, { type_key: TYPE, limit: 2 });
  assert.deepEqual(p1.columns.map((x) => x.name), Object.keys(FIELDS));
  assert.equal(p1.rows.length, 2); assert.ok(p1.next_cursor);
  const all = [...p1.rows]; let cur = p1.next_cursor, pages = 1;
  while (cur) { const p = await data(C.itemFieldsTable, { type_key: TYPE, limit: 2, cursor: cur }); all.push(...p.rows); cur = p.next_cursor; pages++; }
  assert.ok(pages >= 2 && new Set(all.map((r) => r.item_id)).size === all.length, 'keyset: không trùng, không sót');
  for (const x of [a, b, d]) assert.ok(all.some((r) => r.item_id === x.id), 'đủ mặt hàng vừa tạo');
  assert.ok(all.every((r) => r.code.startsWith('TF-')) && all.every((r) => r.code !== 'TF-NOTYPE' && r.code !== 'TF-OTHERT'));
  const ra = all.find((r) => r.item_id === a.id); assert.deepEqual([ra.values.brand, ra.values.fragile, ra.values.power_w], ['A', true, null]);
  assert.equal(all.find((r) => r.item_id === d.id).values.brand, null, 'chưa nhập = null, không đoán');
  assert.ok(!('price' in ra) && !Object.keys(ra.values).some((k) => /price|cost|amount/i.test(k)), 'không tiền');
  assert.equal((await data(C.itemFieldsTable, { type_key: TYPE }, t2)).rows.every((r) => r.code !== a.code), true, 'đơn vị khác không thấy');
  assert.equal((await loi(goi(C.itemFieldsTable, { type_key: 'no.such' }, chu())))?.code, 'NOT_FOUND');
  assert.equal(await ma(goi(C.itemFieldsTable, { type_key: TYPE }, nguoi(t1, 1))), 'FORBIDDEN');
});

test('nhập: chạy thử không ghi; tất cả hoặc không gì; lỗi theo dòng; ô trống bỏ qua; ghi thật thấy ở bảng + xuất .xlsx', { skip }, async () => {
  T.clearItemTypes(); T.defineItemType(def({ fields: FIELDS }));
  const a = await mkItem(); const b = await mkItem(); const other = await data(C.createItem, { code: 'TF-OT', name: 'x', uom: 'cái' });
  const good = [{ code: a.code, values: { brand: 'Xuân Hòa', power_w: '3.5', fragile: 'true', grade: '' } }, { code: b.code, values: { brand: 'Hòa Phát' } }];
  const dry = await data(C.importItemFields, { type_key: TYPE, rows: good });
  assert.deepEqual([dry.ok, dry.errors.length, dry.written], [2, 0, false]);
  assert.equal((await data(C.itemFields, { id: a.id })).fields.find((f) => f.name === 'brand').value, null, 'chạy thử không ghi');
  const bad = await data(C.importItemFields, { type_key: TYPE, dry_run: false, rows: [...good, { code: 'KHONG-CO', values: { brand: 'x' } }, { code: other.code, values: { brand: 'x' } }, { code: a.code, values: { brand: 'y' } }, { code: b.code, values: { grade: 'z' } }, { code: b.code, values: { ghost: 'x' } }] });
  assert.equal(bad.written, false);
  assert.deepEqual(bad.errors.map((e) => [e.row, e.reason]), [[3, 'ITEM_NOT_FOUND'], [4, 'TYPE_MISMATCH'], [5, 'DUPLICATE_CODE'], [6, 'DUPLICATE_CODE'], [7, 'DUPLICATE_CODE']]);
  assert.equal((await data(C.itemFields, { id: b.id })).fields.find((f) => f.name === 'brand').value, null, 'một dòng sai ⇒ không ghi dòng nào');
  const e2 = await data(C.importItemFields, { type_key: TYPE, rows: [{ code: a.code, values: { grade: 'z' } }, { code: b.code, values: { ghost: 'x' } }, { code: b.code, values: {} }] });
  assert.deepEqual(e2.errors.map((e) => [e.row, e.reason, e.field]), [[1, 'FIELD_INVALID', 'grade'], [2, 'FIELD_UNKNOWN', 'ghost'], [3, 'DUPLICATE_CODE', null]]);
  const ok = await data(C.importItemFields, { type_key: TYPE, dry_run: false, rows: good });
  assert.deepEqual([ok.ok, ok.written], [2, true]);
  const t = await data(C.itemFieldsTable, { type_key: TYPE });
  const rb = t.rows.find((r) => r.item_id === a.id); assert.deepEqual([rb.values.brand, rb.values.power_w, rb.values.fragile], ['Xuân Hòa', '3.5', true]);
  const x = await data(C.exportItemFields, { type_key: TYPE });
  assert.equal(x.rows, t.rows.length); assert.ok(Buffer.from(x.content, 'base64').subarray(0, 2).toString() === 'PK', 'xlsx là zip');
  assert.equal(await ma(goi(C.importItemFields, { type_key: TYPE, rows: good }, nguoi(t1, 1, 'catalog:read'))), 'FORBIDDEN');
  assert.equal(await ma(goi(C.importItemFields, { type_key: TYPE, rows: [] }, chu())), 'ZOD');
});
