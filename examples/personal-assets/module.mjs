// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:38 PM Johnny Chu - Chu Hoàng Anh] DX-P0 — personal-assets: the whole server side of the app = ONE entity + ONE screen (OpenSilk declarative framework).
/**
 * From request.md: name, group, purchase date, purchase price, status; search; total purchase price.
 * The core generates validation, create / update / archive / get / list (search, filter, sort, cursor, exact sums) / export, activity log,
 * permissions, idempotency and the `personal.asset.changed` event. web-shell draws list / form / detail from the screen metadata.
 * Table: migrations/9101_personal_assets.sql (the core never creates app tables — ADR-0001 D2).
 *
 * The same declarations drive the mockup (preview.mjs, in-memory, no database) and the running app (app.mjs, PostgreSQL),
 * so what the user approves is what gets built.
 */
import { core } from './core.mjs'; // TPL-5: the core is located by core.mjs
const { defineEntity, field } = await import(core('platform/dist/entity/entity.js'));
const { defineScreen } = await import(core('platform/dist/entity/screen.js'));

export const CATEGORIES = ['electronics', 'vehicle', 'furniture', 'jewelry', 'other'];
export const STATUSES = ['in-use', 'stored', 'broken', 'sold'];

export const Asset = defineEntity({
  key: 'personal.asset', label: 'Tài sản', class: 'record', storage: { table: 'pa_assets' }, lifecycle: 'archive',
  permissions: { read: 'documents:read', write: 'documents:write' }, path: '/api/v1/personal/assets',
  fields: {
    name: field.text('Tên tài sản', { max: 200, search: true }),
    category: field.enum('Nhóm tài sản', CATEGORIES, { valueLabels: { electronics: 'Điện tử', vehicle: 'Xe cộ', furniture: 'Nội thất', jewelry: 'Trang sức', other: 'Khác' } }),
    purchased_on: field.date('Ngày mua'),
    // whole VND (scope.json): scale 0 ⇒ "1.5" is rejected, not rounded; `sum` ⇒ the list returns an exact numeric total with sums=1
    purchase_price: field.money('Giá mua (VND)', { min: 0, scale: 0, sum: true }),
    status: field.enum('Trạng thái', STATUSES, { default: 'in-use', valueLabels: { 'in-use': 'Đang dùng', stored: 'Cất kho', broken: 'Hỏng', sold: 'Đã bán' } }),
    // [2026-12-03 08:00 PM Johnny Chu - Chu Hoàng Anh] DX-P0-C — follow-up request: warranty end date (optional, migration 9102 — additive)
    warranty_until: field.date('Hết hạn bảo hành', { optional: true }),
    note: field.text('Ghi chú', { max: 1000, default: '', list: false }),
  },
  defaultSort: 'purchased_on',
});

export const AssetScreen = defineScreen({
  entity: 'personal.asset', views: ['list', 'form', 'detail'],
  searchable: ['name'], filters: ['category', 'status', 'purchased_on', 'warranty_until', 'archived_at'],
  actions: ['create', 'update', 'archive'], export: true, activities: true,
  menu: { group: 'personal', label: 'Tài sản', order: 10 },
});
