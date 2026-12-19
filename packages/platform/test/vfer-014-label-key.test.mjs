// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — labelKey cạnh label: kiểm khuôn lúc khai, vi giữ label, en dịch theo danh mục, thiếu bản dịch ⇒ label; core.meta.* theo ngôn ngữ người gọi (đóng góp)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_vfer014');
const I = await import('../dist/core/i18n.js');
const ST = await import('../dist/core/settings.js');
const { defineEntity, field } = await import('../dist/entity/entity.js');
const { defineScreen, screenMeta, localizeScreenMeta, screensMetaAction, menuMetaAction, labelKeysOf } = await import('../dist/entity/screen.js');
const { runAction } = await import('../dist/core/actions.js');
const { db } = await import('../dist/db/client.js');
after(async () => { await db.destroy(); });

I.defineMessages('vfer14', {
  vi: { 'kho.ten': 'Kho hàng', 'kho.ma': 'Mã kho', 'kho.ten_kho': 'Tên kho', 'menu.kho': 'Danh sách kho' },
  en: { 'kho.ten': 'Warehouses', 'kho.ma': 'Warehouse code', 'menu.kho': 'Warehouse list' },
});
const Kho = defineEntity({
  key: 'vfer14.kho', label: 'Kho', labelKey: 'vfer14:kho.ten', class: 'config', storage: { table: 'vfer14_kho' },
  permissions: { read: 'documents:read', write: 'documents:write' },
  fields: { code: field.code('Mã', { unique: true, labelKey: 'vfer14:kho.ma' }), name: field.text('Tên', { search: true, labelKey: 'vfer14:kho.ten_kho' }), note: field.text('Ghi chú', { optional: true }) },
});
const man = defineScreen({ entity: 'vfer14.kho', views: ['list', 'form'], filters: ['code'], actions: ['create'], menu: { group: 'kho', labelKey: 'vfer14:menu.kho', label: 'Kho', order: 5 } });
const ALL = () => true;

test('isMessageId / translateLabel: vi luôn giữ label; en có bản dịch ⇒ dịch; chưa dịch / không khoá ⇒ label', () => {
  assert.equal(I.isMessageId('vfer14:kho.ma'), true);
  for (const x of ['kho.ma', ':a', 'Vfer:a', 'vfer14:', 'vfer14:Kho', 42]) assert.equal(I.isMessageId(x), false, String(x));
  assert.equal(I.translateLabel('vi', 'vfer14:kho.ma', 'Mã'), 'Mã');
  assert.equal(I.translateLabel('en', 'vfer14:kho.ma', 'Mã'), 'Warehouse code');
  assert.equal(I.translateLabel('en', 'vfer14:kho.ten_kho', 'Tên'), 'Tên', 'en chưa dịch ⇒ label, không lấy bản vi của danh mục');
  assert.equal(I.translateLabel('en', undefined, 'Ghi chú'), 'Ghi chú');
  assert.equal(I.translateLabel('en', 'khong:co', 'X'), 'X');
});

test('khai sai khuôn labelKey ⇒ báo lúc khai (trường, thực thể, màn, menu)', () => {
  const ent = (o) => { try { defineEntity({ key: 'vfer14.sai', label: 'Sai', class: 'config', storage: { table: 'vfer14_sai' }, permissions: { read: 'documents:read' }, fields: { code: field.code('Mã') }, ...o }); return 'OK'; } catch (e) { return e.message; } };
  assert.match(ent({ labelKey: 'khong-co-vung' }), /labelKey "khong-co-vung" phải dạng/);
  assert.match(ent({ fields: { code: field.code('Mã', { labelKey: 'A:b' }) } }), /trường code: labelKey "A:b"/);
  assert.throws(() => labelKeysOf('x', { labelKey: 'sai' }), /labelKey "sai"/);
  assert.throws(() => labelKeysOf('x', {}, { labelKey: 'sai' }), /labelKey "sai"/);
  const k = (labelKey) => ({ labelKey });
  assert.deepEqual(labelKeysOf('x', { labelKey: 'a:b' }, { group: 'g' }), { screen: k('a:b'), menu: k('a:b') }, 'menu không nhãn riêng ⇒ khoá của màn');
  assert.deepEqual(labelKeysOf('x', { labelKey: 'a:b' }, { label: 'Riêng' }), { screen: k('a:b') }, 'menu có nhãn riêng mà không khoá ⇒ không dịch theo màn');
  assert.deepEqual(labelKeysOf('x', {}, undefined, 'e:t'), { screen: k('e:t') }, 'màn không nhãn ⇒ khoá của thực thể');
  assert.deepEqual(labelKeysOf('x', { label: 'Riêng' }, undefined, 'e:t'), {}, 'màn có nhãn riêng ⇒ không lấy khoá thực thể');
});

test('màn không khai nhãn ⇒ khoá của thực thể; localizeScreenMeta en dịch màn, cột, bộ lọc, ô form, menu; vi giữ nguyên', () => {
  assert.equal(man.labelKey, 'vfer14:kho.ten');
  const m = screenMeta(man, ALL);
  assert.equal(localizeScreenMeta(m, man, 'vi'), m, 'vi ⇒ trả nguyên đối tượng');
  const en = localizeScreenMeta(m, man, 'en');
  assert.equal(en.label, 'Warehouses');
  assert.deepEqual(en.list.columns.map((c) => c.label), ['Warehouse code', 'Tên', 'Ghi chú']);
  assert.deepEqual(en.list.filters.map((c) => c.label), ['Warehouse code']);
  assert.deepEqual(en.form.fields.map((f) => f.label), ['Warehouse code', 'Tên', 'Ghi chú']);
  assert.equal(en.menu.label, 'Warehouse list');
  assert.equal(m.label, 'Kho', 'không sửa đối tượng gốc');
  assert.equal(man.menu.label, 'Kho');
});

test('core.meta.screens + core.meta.menu: đơn vị mặc định ⇒ chữ Việt; đơn vị đặt en ⇒ nhãn dịch', { skip }, async () => {
  const t = await themDonVi(url, 'vfer14-1');
  const xem = nguoi(t, 1, 'documents:read');
  const goi = async (a, i, id) => (await runAction(a, i, { auth: xem, requestId: id })).data;
  const vi = (await goi(screensMetaAction, { key: 'vfer14.kho' }, 'r-14-1')).screens[0];
  assert.deepEqual([vi.label, vi.list.columns[0].label, vi.menu.label], ['Kho', 'Mã', 'Kho']);
  assert.deepEqual((await goi(menuMetaAction, {}, 'r-14-2')).groups.find((g) => g.group === 'kho').items[0].label, 'Kho');
  await ST.setSetting(db, { tenantId: t, actor: 'user:9', can: () => true }, I.LOCALE_KEY, { value: 'en' });
  const en = (await goi(screensMetaAction, { key: 'vfer14.kho' }, 'r-14-3')).screens[0];
  assert.deepEqual([en.label, en.list.columns[0].label, en.list.columns[1].label, en.menu.label], ['Warehouses', 'Warehouse code', 'Tên', 'Warehouse list']);
  assert.deepEqual((await goi(menuMetaAction, {}, 'r-14-4')).groups.find((g) => g.group === 'kho').items[0].label, 'Warehouse list');
});
