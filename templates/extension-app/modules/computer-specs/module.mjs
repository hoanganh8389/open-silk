// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-08 09:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-30 — the extension module: attributes added to items, two actions under its own key.
//   Imports only the public SDK. No item table, unit, category, server or kernel code lives in this repository.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineModule, defineAction, z } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
/** The attributes this extension adds to an item (stored in mod_computer_specs.item_specs, keyed by item code). */
export const ATTRIBUTES = [
  { name: 'cpu', kind: 'text', label: 'CPU' },
  { name: 'ram_gb', kind: 'number', label: 'RAM (GB)' },
  { name: 'ssd_gb', kind: 'number', label: 'SSD (GB)' },
  { name: 'serial_tracking', kind: 'boolean', label: 'Serial tracking' },
];
const Attribute = z.object({ name: z.string(), kind: z.string(), label: z.string() });

const attributes = defineAction({
  id: 'computer-specs.attributes.get', title: 'Item attributes added by the extension', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ extends: z.string(), attributes: z.array(Attribute) }),
  expose: { http: { method: 'GET', path: '/api/v1/computer-specs/attributes' } },
  async handler() { return { extends: 'item', attributes: ATTRIBUTES }; },
});
const storage = defineAction({
  id: 'computer-specs.storage.get', title: 'Where the extension keeps its data', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ schema: z.string(), table: z.string(), key: z.array(z.string()) }),
  expose: { http: { method: 'GET', path: '/api/v1/computer-specs/storage' } },
  async handler() { return { schema: 'mod_computer_specs', table: 'item_specs', key: ['tenant_id', 'item_code'] }; },
});

export default { ...defineModule({ manifest, actions: [attributes, storage] }), dir: fileURLToPath(new URL('.', import.meta.url)) };
