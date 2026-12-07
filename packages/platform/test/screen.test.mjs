// [2026-11-29 02:01 PM Johnny Chu - Chu Hoàng Anh] S005-F3-1 — defineScreen phía máy chủ: khai đúng mẫu của chủ ⇒ metadata list / form / detail; SC-ENT-4 chặn
// lúc nạp (nút không có action, trường lạ, lớp không sinh ghi, xlsx chưa có); quyền lọc nút trước khi tới trình duyệt; menu theo nhóm; bí danh registerScreens.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_screen');
const { defineEntity, field } = await import('../dist/entity/entity.js');
const { defineScreen, registerScreens, screenMeta, listScreens, screensMetaAction, menuMetaAction } = await import('../dist/entity/screen.js');
const { defineAction, runAction } = await import('../dist/core/actions.js');
const { NhomKhach } = await import('./golden/nhom-khach.mjs');
const { db } = await import('../dist/db/client.js');
after(async () => { await db.destroy(); });

const MatHang = defineEntity({
  key: 'thu.mat-hang', label: 'Mặt hàng', class: 'master', storage: { table: 'thu_mat_hang' }, permissions: { read: 'documents:read' },
  fields: { code: field.code('Mã', { unique: true }), name: field.text('Tên', { search: true }), nhom: field.enum('Nhóm', ['a', 'b']) },
});
const xacNhan = defineAction({
  id: 'golden.nhom-khach.duyet-ck', title: 'Duyệt chiết khấu', permission: 'payments:approve', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ id: z.string() }), output: z.object({ ok: z.boolean() }), expose: {}, async handler() { return { ok: true }; },
});
const loi = (input) => { try { defineScreen(input); return 'OK'; } catch (e) { return e.message; } };
const ALL = () => true;

test('mẫu của chủ: views / searchable / filters / actions / import / export / activities ⇒ metadata đủ ba màn', () => {
  const s = defineScreen({
    entity: 'golden.nhom-khach', views: ['list', 'form', 'detail'], searchable: ['code', 'name'], filters: ['discount', 'archived_at'],
    actions: ['create', 'update', 'archive', xacNhan], bulk: ['archive'], import: true, export: true, activities: true,
    menu: { group: 'ban-hang', label: 'Nhóm khách', order: 20 },
  });
  const m = screenMeta(s, ALL);
  assert.deepEqual(m.list.columns.map((c) => c.name), ['code', 'name', 'discount'], 'cột mặc định = trường list, bỏ archived_at; note list:false bị bỏ');
  assert.deepEqual(m.list.search, ['code', 'name']);
  assert.deepEqual(m.list.filters.find((f) => f.name === 'discount').ops.includes('gte'), true);
  assert.equal(m.list.action, 'golden.nhom-khach.list');
  assert.deepEqual(m.form.fields.map((f) => [f.name, f.required]), [['code', true], ['name', true], ['discount', false], ['note', false]]);
  assert.deepEqual(m.actions.map((a) => a.id), ['golden.nhom-khach.create', 'golden.nhom-khach.update', 'golden.nhom-khach.archive', 'golden.nhom-khach.duyet-ck']);
  assert.deepEqual([m.import.id, m.export.action, m.export.formats], ['golden.nhom-khach.import', 'golden.nhom-khach.export', ['csv', 'json', 'ndjson', 'xlsx']]); // [2026-12-03 08:32 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — mặc định có xlsx
  assert.deepEqual([m.detail.action, m.detail.activities], ['golden.nhom-khach.get', true]);
  assert.equal(JSON.stringify(m).includes('golden_nhom_khach'), false, 'không lộ bảng');
});

// [2026-12-07 06:49 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 — màn của thực thể trong module có khoá "-"
test('màn của thực thể trong module có khoá "-"', () => {
  defineEntity({
    key: 'kiem-ke.the', label: 'Thẻ kiểm kê', class: 'config', storage: { table: 'the', module: 'kiem-ke' },
    permissions: { read: 'documents:read', write: 'documents:write' }, fields: { code: field.code('Mã', { unique: true }) },
  });
  const s = defineScreen({ entity: 'kiem-ke.the', views: ['list', 'form'], actions: ['create'] });
  const m = screenMeta(s, ALL);
  assert.equal(m.list.action, 'kiem-ke.the.list');
  assert.deepEqual(m.actions.map((a) => a.id), ['kiem-ke.the.create']);
  assert.match(loi({ key: 'kiem_ke.the-2', entity: 'kiem-ke.the', views: ['list'] }), /<module>\.<màn>|khoá|key/i);
});

test('SC-ENT-4 chặn lúc nạp', () => {
  assert.match(loi({ entity: 'thu.khong-co', views: ['list'] }), /chưa khai/);
  assert.match(loi({ key: 'thu.mh-1', entity: 'thu.mat-hang', views: ['list', 'form'], actions: ['create'] }), /SC-ENT-4 .*lớp master không sinh ghi/);
  assert.match(loi({ key: 'thu.mh-2', entity: 'thu.mat-hang', views: ['list'], actions: ['xoa-het'] }), /không phải động từ/);
  assert.match(loi({ key: 'thu.mh-3', entity: 'thu.mat-hang', views: ['list'], filters: ['gia'] }), /bộ lọc không có/);
  assert.match(loi({ key: 'thu.mh-4', entity: 'thu.mat-hang', views: ['list'], searchable: ['nhom'] }), /trường tìm "nhom" chưa khai search/);
  assert.match(loi({ key: 'thu.mh-5', entity: 'thu.mat-hang', views: ['list'], export: ['pdf'] }), /pdf/); // [2026-12-03 08:31 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 xuất — xlsx đã có ở lõi; dạng chưa có (pdf) vẫn bị chặn lúc nạp
  assert.match(loi({ key: 'thu.mh-6', entity: 'thu.mat-hang', views: ['list'], import: true }), /không có action "import"/);
  assert.match(loi({ key: 'thu.mh-7', entity: 'thu.mat-hang', views: [] }), /views/);
  assert.match(loi({ key: 'golden.nhom-khach', entity: 'golden.nhom-khach', views: ['list'] }), /đã khai/);
});

test('lớp master: màn chỉ đọc được — danh sách / chi tiết / xuất; nút nghiệp vụ của chủ truyền bằng action', () => {
  const [s] = registerScreens([{ key: 'thu.mat-hang', entity: 'thu.mat-hang', views: ['list', 'detail'], searchable: ['name'], filters: ['nhom'], export: true }]);
  const m = screenMeta(s, ALL);
  assert.deepEqual(m.actions, []);
  assert.deepEqual(m.list.filters[0].values, ['a', 'b']);
  assert.equal(m.form, null);
});

test('quyền lọc nút trước khi tới trình duyệt; không đọc được thực thể ⇒ không có màn', () => {
  const s = listScreens().find((x) => x.key === 'golden.nhom-khach');
  const chiXem = screenMeta(s, (p) => p === 'documents:read');
  assert.deepEqual(chiXem.actions, [], 'không quyền ghi ⇒ không có nút');
  assert.equal(chiXem.import, null);
  assert.ok(chiXem.export, 'xuất theo quyền đọc');
  const ghiKhongDuyet = screenMeta(s, (p) => p !== 'payments:approve');
  assert.deepEqual(ghiKhongDuyet.actions.map((a) => a.verb), ['create', 'update', 'archive'], 'thiếu payments:approve ⇒ mất nút duyệt chiết khấu');
  assert.equal(screenMeta(s, () => false), null);
});

test('core.meta.screens + core.meta.menu theo quyền người gọi', { skip }, async () => {
  const t = await themDonVi(url, 'screen-1');
  const xem = nguoi(t, 1, 'documents:read');
  const r = (await runAction(screensMetaAction, { key: 'golden.nhom-khach' }, { auth: xem, requestId: 'r-scr-1' })).data.screens;
  assert.equal(r.length, 1);
  assert.deepEqual(r[0].actions, []);
  const menu = (await runAction(menuMetaAction, {}, { auth: xem, requestId: 'r-scr-2' })).data.groups;
  assert.deepEqual(menu, [{ group: 'ban-hang', items: [{ screen: 'golden.nhom-khach', label: 'Nhóm khách', order: 20 }] }]);
  const khong = (await runAction(screensMetaAction, {}, { auth: nguoi(t, 2, 'payments:approve'), requestId: 'r-scr-3' })).data.screens;
  assert.equal(khong.length, 0);
});
