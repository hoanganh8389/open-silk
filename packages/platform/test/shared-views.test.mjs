// [2026-12-02 10:52 PM Johnny Chu - Chu Hoàng Anh] KHUNG-VIEWS-1 — bộ lọc dùng chung theo đơn vị / chi nhánh trên Postgres thật:
//   lưu / thay / xoá theo tên (settings:write), mọi người đọc; chi nhánh: có thật (cổng MASTERDATA) + trong phạm vi vai (ghi lẫn đọc);
//   mỗi lần sửa một phiên bản ở setting_values, không đổi thì không thêm; hai người lưu cùng lúc không mất của nhau; khuôn giá trị chặt; trợ lý không ghi.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_shared_views');
const V = await import('../dist/core/shared-views.js');
const ST = await import('../dist/core/settings.js');
const { providePort } = await import('../dist/core/ports.js');
const { MASTERDATA } = await import('../dist/core/masterdata-port.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');

const CN = { 7: 'CN7', 8: 'CN8' };
providePort(MASTERDATA, () => ({ orgScopes: async (ids) => ({ branch: Object.fromEntries(ids.branch.filter((x) => CN[x]).map((x) => [x, { code: CN[x] }])), warehouse: {}, orgUnit: {} }) }));

let c, t1, t2;
before(async () => { if (!url) return; t1 = await themDonVi(url, 'loc-1'); t2 = await themDonVi(url, 'loc-2'); c = new pg.Client({ connectionString: url }); await c.connect(); });
after(async () => { await c?.end(); await db.destroy(); });
let k = 0;
const goi = (def, input, auth, via) => runAction(def, input, { auth, requestId: `r-loc-${++k}`, idempotencyKey: `loc-khoa-${String(k).padStart(4, '0')}`, ...(via ? { via } : {}) });
const ql = (extra = {}) => ({ ...nguoi(t1, 9, 'documents:read', 'settings:write'), ...extra });
const xem = (extra = {}) => ({ ...nguoi(t1, 2, 'documents:read'), ...extra });
const MAN = 'thu.don';
const ds = async (auth = xem()) => (await goi(V.sharedViewsListAction, { screen: MAN }, auth)).data;
const soPhienBan = async () => (await c.query(`SELECT count(*)::int n FROM setting_values WHERE key = 'bizcity.list.shared_views'`)).rows[0].n;

test('khuôn giá trị saved-views (chặt): màn sai khuôn, quá 20 bộ lọc, tên rỗng / dài, trường lạ ⇒ lỗi; đúng ⇒ null', () => {
  assert.equal(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: 'Chờ duyệt', search: 'status=cho', by: 'user:1', at: '2026-12-02T00:00:00Z' }] } }), null);
  assert.match(ST.checkSettingValue('saved-views', []), /đối tượng/);
  assert.match(ST.checkSettingValue('saved-views', { 'Sai Man': { views: [] } }), /sai khuôn/);
  assert.match(ST.checkSettingValue('saved-views', { 'thu.don': { views: Array.from({ length: 21 }, (_, i) => ({ name: `v${i}`, search: '' })) } }), /≤ 20/);
  assert.match(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: ' ', search: '' }] } }), /1–60/);
  assert.match(ST.checkSettingValue('saved-views', { 'thu.don': { views: [{ name: 'a', search: '', script: 'x' }] } }), /trường lạ "script"/);
  assert.equal(ST.settingsRegistry().get('bizcity.list.shared_views').valueType, 'saved-views');
});

test('đơn vị: người quản trị lưu / thay theo tên (không phân biệt hoa thường) / xoá; mọi người đọc; người tạo + lúc; không đổi ⇒ không thêm phiên bản', { skip }, async () => {
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Chờ duyệt', search: 'status=cho' }, ql());
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Tháng này', search: 'date=gte:2026-12-01' }, ql());
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'chờ DUYỆT', search: 'status=cho&sort=-date' }, ql());
  const r = await ds();
  assert.deepEqual(r.items.map((x) => [x.name, x.search, x.scope, x.by]), [['chờ DUYỆT', 'status=cho&sort=-date', 'tenant', 'user:9'], ['Tháng này', 'date=gte:2026-12-01', 'tenant', 'user:9']]);
  assert.equal(r.canWrite, false, 'người xem không ghi được');
  const n = await soPhienBan();
  assert.equal((await goi(V.sharedViewsDeleteAction, { screen: MAN, name: 'không có' }, ql())).data.removed, false);
  assert.equal(await soPhienBan(), n, 'xoá thứ không có ⇒ không thêm phiên bản');
  assert.equal((await goi(V.sharedViewsDeleteAction, { screen: MAN, name: 'tháng NÀY' }, ql())).data.removed, true);
  assert.deepEqual((await ds()).items.map((x) => x.name), ['chờ DUYỆT']);
  assert.deepEqual((await ds({ ...nguoi(t2, 2, 'documents:read') })).items, [], 'đơn vị khác không thấy');
});

test('chi nhánh: phải có thật; vai giới hạn chỉ ghi / đọc chi nhánh của mình; vai không giới hạn thấy mọi chi nhánh', { skip }, async () => {
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'X', search: '', scope: 'branch', branchId: '99' }, ql())), 'NOT_FOUND');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'X', search: '', scope: 'branch' }, ql())), 'VALIDATION_ERROR', 'thiếu branchId');
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Kho CN7', search: 'branch=CN7', scope: 'branch', branchId: '7' }, ql({ branchScope: ['CN7'] }));
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Kho CN8', search: '', scope: 'branch', branchId: '8' }, ql({ branchScope: ['CN7'] }))), 'FORBIDDEN');
  await goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Kho CN8', search: 'branch=CN8', scope: 'branch', branchId: '8' }, ql());
  const cn7 = (await ds(xem({ branchScope: ['CN7'] }))).items;
  assert.deepEqual(cn7.map((x) => [x.name, x.scope, x.branchCode]), [['chờ DUYỆT', 'tenant', null], ['Kho CN7', 'branch', 'CN7']]);
  assert.deepEqual((await ds()).items.map((x) => x.branchCode), [null, 'CN7', 'CN8'], 'không giới hạn ⇒ thấy mọi chi nhánh');
  assert.deepEqual((await ds(xem({ branchScope: [] }))).items.map((x) => x.scope), ['tenant'], 'phạm vi rỗng ⇒ chỉ của đơn vị');
});

test('ghi đồng thời: hai người lưu cùng lúc hai bộ lọc khác tên ⇒ còn cả hai; trần 20 bộ lọc / màn ⇒ lỗi rõ; quyền / trợ lý', { skip }, async () => {
  await Promise.all([goi(V.sharedViewsSaveAction, { screen: 'thu.kho', name: 'A', search: 'a=1' }, ql()), goi(V.sharedViewsSaveAction, { screen: 'thu.kho', name: 'B', search: 'b=1' }, ql())]);
  assert.deepEqual((await goi(V.sharedViewsListAction, { screen: 'thu.kho' }, xem())).data.items.map((x) => x.name).sort(), ['A', 'B']);
  for (let i = 0; i < 18; i++) await goi(V.sharedViewsSaveAction, { screen: 'thu.kho', name: `V${i}`, search: '' }, ql());
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: 'thu.kho', name: 'Thừa', search: '' }, ql())), 'VALIDATION_ERROR');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Y', search: '?a=1' }, ql())), 'ZOD', 'chuỗi lọc không có "?"');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Y', search: '' }, xem())), 'FORBIDDEN');
  assert.equal(await ma(goi(V.sharedViewsSaveAction, { screen: MAN, name: 'Y', search: '' }, ql(), 'mcp:thu')), 'FORBIDDEN');
  const h = (await c.query(`SELECT created_by, reason FROM setting_values WHERE key = 'bizcity.list.shared_views' AND tenant_id = $1 ORDER BY id LIMIT 1`, [t1])).rows[0];
  assert.deepEqual(h, { created_by: 'user:9', reason: 'lưu bộ lọc "Chờ duyệt"' }, 'lịch sử: ai, lý do');
});
