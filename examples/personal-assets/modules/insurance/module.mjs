// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — sample DROP-IN module: one entity on the module's own schema (mod_insurance) + one screen + defineModule.
/**
 * Dropped into examples/personal-assets/modules/insurance/, then:
 *   run.mjs modules discover            (reads bizcity.module.json only — this file is NOT imported)
 *   run.mjs modules install insurance --dry-run | --by "<name>"   (records version + code hash in modules.lock.json)
 *   run.mjs dev                         (restart: hash checked, this file imported, migrations into mod_insurance, actions mounted)
 *
 * The module imports NOTHING from the core: the loader hands it the public SDK (`sdk`). So the folder works wherever it is dropped, and the module
 * reaches only the APIs it is given. No ref field to personal.asset on purpose: a module entity runs as mod_insurance_rw, which cannot read the
 * app's tables (ADR-0011 D4).
 */
import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));

export default function insurance({ defineEntity, field, defineScreen, defineModule }) {
  const Policy = defineEntity({
    key: 'insurance.policy', label: 'Hợp đồng bảo hiểm', class: 'record', storage: { table: 'policies', module: 'insurance' }, lifecycle: 'archive',
    permissions: { read: 'documents:read', write: 'documents:write' }, path: '/api/v1/m/insurance/policies',
    fields: {
      provider: field.text('Công ty bảo hiểm', { max: 120, search: true }),
      policy_no: field.code('Số hợp đồng', { upper: true, unique: true, pattern: /^[A-Z0-9-]{3,40}$/, patternMessage: 'Chữ in hoa, số và gạch nối, 3–40 ký tự' }),
      asset_name: field.text('Tài sản được bảo hiểm', { max: 200, search: true }),
      starts_on: field.date('Hiệu lực từ'),
      ends_on: field.date('Hết hiệu lực'),
      premium: field.money('Phí bảo hiểm (VND)', { min: 0, scale: 0, sum: true }),
    },
    defaultSort: 'ends_on',
  });
  const PolicyScreen = defineScreen({
    entity: 'insurance.policy', views: ['list', 'form', 'detail'], searchable: ['provider', 'policy_no', 'asset_name'], filters: ['ends_on', 'archived_at'],
    actions: ['create', 'update', 'archive'], export: true, activities: true, menu: { group: 'personal', label: 'Bảo hiểm', order: 20 },
  });
  return defineModule({
    manifest, actions: Object.values(Policy.actions),
    requires: { core: '>=0.8.0-beta.0 <1.0.0' }, entities: [Policy], screens: [PolicyScreen],
    migrations: new URL('./migrations/', import.meta.url),
  });
}
