// [2026-12-22 08:50 AM Võ Hoàng] BL-28 — bộ lọc dùng chung theo vai (open-ketoan UAT80), phần giao diện lõi: kết quả lõi giữ `roles`, nhãn vai dễ đọc,
//   ô chọn vai khi lưu (không chọn = cả đơn vị). Lọc theo vai do máy chủ làm: platform bl-28-bo-loc-theo-vai.test.mjs (đóng góp)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createElement as h } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const V = await import('../dist/saved-views-model.js');
const { SharedRolePicker, SharedRolesProvider, SavedViews } = await import('../dist/components.js');

const VAI = [{ key: 'accountant', label: 'Kế toán' }, { key: 'storekeeper', label: 'Thủ kho' }];

test('UAT80 kết quả lõi giữ danh sách vai; mục cũ không có vai ⇒ rỗng; phần tử hỏng bị bỏ', () => {
  const r = V.sharedViewsOfResult({ canWrite: true, items: [
    { name: 'Chờ ghi sổ', search: 'status=cho', scope: 'tenant', roles: ['accountant', 7, null, 'storekeeper'] },
    { name: 'Tháng này', search: 'date=gte:2026-12-01', scope: 'tenant' },
  ] });
  assert.deepEqual(r.items.map((x) => [x.name, x.roles]), [['Chờ ghi sổ', ['accountant', 'storekeeper']], ['Tháng này', []]]);
});

test('UAT80 nhãn vai: tên vai app đưa, mã lạ giữ nguyên mã, không vai ⇒ chuỗi rỗng', () => {
  assert.equal(V.sharedRolesLabel(['accountant', 'storekeeper'], VAI), 'Kế toán, Thủ kho');
  assert.equal(V.sharedRolesLabel(['auditor'], VAI), 'auditor');
  assert.equal(V.sharedRolesLabel([], VAI), '');
  assert.equal(V.sharedRolesLabel(undefined), '');
});

test('UAT80 ô chọn vai: mỗi vai một ô, vai đã chọn được tích, có lời nhắc không chọn = cả đơn vị', () => {
  const html = renderToStaticMarkup(h(SharedRolePicker, { roles: VAI, value: ['storekeeper'], onChange: () => {} }));
  assert.match(html, /<legend>Chỉ cho vai<\/legend>/);
  assert.match(html, /value="accountant"\/?> Kế toán/);
  assert.match(html, /checked="" value="storekeeper"|value="storekeeper" checked=""/);
  assert.doesNotMatch(html, /checked="" value="accountant"|value="accountant" checked=""/);
  assert.match(html, /không chọn vai nào = cả đơn vị/);
});

test('BL-28 SavedViews dưới SharedRolesProvider: nút ban đầu không đổi', () => {
  const meta = { key: 'vidu.so', list: { filters: [] } };
  const call = () => new Promise(() => {});
  const a = renderToStaticMarkup(h(SavedViews, { meta, call, viewsKey: 'k', search: '', onSearch: () => {} }));
  const b = renderToStaticMarkup(h(SharedRolesProvider, { roles: VAI }, h(SavedViews, { meta, call, viewsKey: 'k', search: '', onSearch: () => {} })));
  assert.equal(b, a);
});
