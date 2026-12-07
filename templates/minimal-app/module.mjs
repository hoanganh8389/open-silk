// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-04 06:40 PM Johnny Chu - Chu Hoàng Anh] TPL-0.1 — minimal-app: the whole server side = ONE entity + ONE screen.
/**
 * Change this file to make the app yours: rename the entity, add fields (then add a migration — never edit one that already ran).
 * The core generates validation, create / update / archive / get / list (search, filter, sort, paging) / export, activity log, permissions,
 * idempotency and the `minimal.item.changed` event; web-shell draws list / form / detail from the screen metadata.
 */
import { core } from './core.mjs';
const { defineEntity, field } = await import(core('platform/dist/entity/entity.js'));
const { defineScreen } = await import(core('platform/dist/entity/screen.js'));

export const Item = defineEntity({
  key: 'minimal.item', label: 'Mục', class: 'record', storage: { table: 'mn_items' }, lifecycle: 'archive',
  permissions: { read: 'documents:read', write: 'documents:write' }, path: '/api/v1/minimal/items',
  fields: {
    name: field.text('Tên', { max: 200, search: true }),
    note: field.text('Ghi chú', { max: 1000, default: '' }),
  },
  defaultSort: 'name',
});

export const ItemScreen = defineScreen({
  entity: 'minimal.item', views: ['list', 'form', 'detail'],
  searchable: ['name'], filters: ['archived_at'],
  actions: ['create', 'update', 'archive'], export: true, activities: true,
  menu: { group: 'minimal', label: 'Mục', order: 10 },
});
