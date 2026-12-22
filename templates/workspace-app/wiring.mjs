// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-21 07:52 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — what only the app knows: its permissions, its unit tree, its staff list. The module imports just the SDK; this file talks to the core.
import { sql } from 'kysely';
import { registerModulePermissions } from '@bizcity/platform/core/auth';
import { MASTERDATA } from '@bizcity/platform/core/masterdata-port';
import { providePort } from '@bizcity/platform/core/ports';
import { registerRoles } from '@bizcity/platform/core/roles';
import { WORKSPACE_CALENDAR } from '@bizcity/platform/core/workspace/calendar';
import { WORKSPACE_ROSTER } from '@bizcity/platform/core/workspace/registry';
import store from './modules/store/module.mjs';

registerModulePermissions('store', store.manifest.permissions.map((p) => ({ ...p, roles: [] })));
registerRoles('store', [{ key: 'staff', label: 'Nhân viên', permissions: [] }]); // sign-in role: carries nothing, a seat carries the rights

// Unit tree: region > store > warehouse. A read error must reach the core as an error, never as an empty tree.
providePort(MASTERDATA, ({ tx, tenantId }) => ({
  async orgScopes(ids) {
    const { rows } = await sql`SELECT id::text, kind, code, path, parent_id::text FROM store_places WHERE tenant_id = ${tenantId}`.execute(tx);
    const by = new Map(rows.map((r) => [r.id, r])), pick = (list, kind, make) => Object.fromEntries(list.map((id) => by.get(id)).filter((r) => r?.kind === kind).map((r) => [r.id, make(r)]));
    const under = (r) => rows.filter((x) => x.kind === 'branch' && x.path.startsWith(`${r.path}\\`));
    return {
      branch: pick(ids.branch, 'branch', (r) => ({ code: r.code, path: r.path })),
      warehouse: pick(ids.warehouse, 'warehouse', (r) => ({ branchId: r.parent_id, branchCode: by.get(r.parent_id)?.code ?? '' })),
      orgUnit: pick(ids.orgUnit, 'org_unit', (r) => ({ code: r.code, path: r.path, branchIds: under(r).map((x) => x.id), branchCodes: under(r).map((x) => x.code) })),
    };
  },
}));
// [2026-12-21 11:27 PM Johnny Chu - Chu Hoàng Anh] BA-C4 (ADR-0024) — when the business day of each place begins. A warehouse follows its store; a region and the whole tenant use 00:00 here.
providePort(WORKSPACE_CALENDAR, ({ tx, tenantId }) => ({
  async rules(places) {
    const { rows } = await sql`SELECT p.id::text, coalesce(b.day_cutoff, p.day_cutoff) AS cutoff FROM store_places p LEFT JOIN store_places b ON b.tenant_id = p.tenant_id AND b.id = p.parent_id AND p.kind = 'warehouse'
      WHERE p.tenant_id = ${tenantId}`.execute(tx), by = new Map(rows.map((r) => [r.id, r.cutoff]));
    return places.map((p) => { const cutoff = p.type === 'tenant' ? '00:00' : by.get(p.id); return cutoff ? { timeZone: 'Asia/Ho_Chi_Minh', cutoff } : null; });
  },
}));
providePort(WORKSPACE_ROSTER, ({ tx, tenantId }) => ({
  async people() { return (await sql`SELECT code AS ref, name, user_id::text AS "userId" FROM store_staff WHERE tenant_id = ${tenantId} ORDER BY code`.execute(tx)).rows; },
}));
