// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// WSF-1 (ADR-0024) — shared world of the workspace tests: two tenants, store 7 (warehouses 70, 71) in region V1, store 8 (warehouse 80), invented people and roles.
import pg from 'pg';
import { csdlMoi, themDonVi } from './_csdl.mjs';

export async function world(name) {
  const url = await csdlMoi(name);
  const { providePort } = await import('../dist/core/ports.js');
  const { MASTERDATA } = await import('../dist/core/masterdata-port.js');
  const { registerModulePermissions } = await import('../dist/core/auth.js');
  const { registerRoles } = await import('../dist/core/roles.js');
  const W = { url, tree: { on: true, branch: { 7: { code: 'S7', path: 'V1' }, 8: { code: 'S8', path: 'V2' } }, warehouse: { 70: { branchId: '7', branchCode: 'S7' }, 71: { branchId: '7', branchCode: 'S7' }, 80: { branchId: '8', branchCode: 'S8' } },
    orgUnit: { 1: { code: 'V1', path: 'V1', branchIds: ['7'], branchCodes: ['S7'] } } } };
  const pick = (ids, map) => Object.fromEntries(ids.filter((x) => map[x]).map((x) => [x, map[x]]));
  providePort(MASTERDATA, () => ({ orgScopes: async (i) => { if (!W.tree.on) throw new Error('master data offline'); return { branch: pick(i.branch, W.tree.branch), warehouse: pick(i.warehouse, W.tree.warehouse), orgUnit: pick(i.orgUnit, W.tree.orgUnit) }; } }));
  registerModulePermissions('wst', [{ key: 'wst:read', label: 'See' }, { key: 'wst:cost', label: 'See cost' }, { key: 'wst:sign', label: 'Sign', operation: 'approve', separation: 'not_creator' }, { key: 'wst:reopen', label: 'Reopen', operation: 'approve' }, { key: 'wst:sync', label: 'Sync' }].map((p) => ({ ...p, roles: [] })));
  registerRoles('wst', [{ key: 'staff', label: 'Staff', permissions: [] }]);
  if (!url) return W;
  const c = W.c = new pg.Client({ connectionString: url }); await c.connect();
  W.t1 = await themDonVi(url, 'wsa'); W.t2 = await themDonVi(url, 'wsb');
  W.user = async (id, role = 'staff', tenant = W.t1) => { await c.query("INSERT INTO users (id, tenant_id, email, full_name, password_hash, role) VALUES ($1,$2,$3,$3,'x',$4)", [id, tenant, `u${id}@ws.vn`, role]); return W.auth(id, tenant, role); };
  W.auth = (id, tenant = W.t1, role = 'staff', perms = []) => ({ tenantId: tenant, actor: `user:${id}`, actorName: `U${id}`, kind: 'user', role, roles: [role], permissions: new Set(perms) });
  W.role = async (code, rules, kind = 'job', tenant = W.t1) => {
    const id = String((await c.query("INSERT INTO tenant_roles (tenant_id,code,label,kind,created_by) VALUES ($1,$2,$2,$3,'user:1') RETURNING id", [tenant, code, kind])).rows[0].id);
    for (const r of rules) await c.query("INSERT INTO tenant_role_rules (tenant_id,tenant_role_id,permission,effect,created_by) VALUES ($1,$2,$3,$4,'user:1')", [tenant, id, r.replace(/^!/, ''), r.startsWith('!') ? 'deny' : 'allow']);
    return id;
  };
  // [2026-12-24 04:18 PM Johnny Chu - Chu Hoàng Anh] L-242 — `day`: ngày bắt đầu hiệu lực (cột valid_from, mặc định hôm nay). Test mở bàn ở giờ cố định trong quá khứ cần ghế hiệu lực từ trước giờ đó; không truyền ⇒ như cũ.
  W.give = async (user, role, type, id = null, { purpose = 'operate', from = null, until = null, max = null, day = null, tenant = W.t1 } = {}) => String((await c.query(
    `INSERT INTO user_role_assignments (tenant_id,user_id,tenant_role_id,scope_type,scope_id,purpose,valid_from_at,valid_until,amount_max,valid_from,reason,granted_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,coalesce($10::date, (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date),'workspace test','user:1') RETURNING id`,
    [tenant, user, role, type, id, purpose, from, until, max, day])).rows[0].id);
  W.revoke = (id) => c.query("UPDATE user_role_assignments SET revoked_at = now(), revoked_by = 'user:1', revoke_reason = 'workspace test' WHERE id = $1", [id]);
  W.reason = async (p) => { try { await p; return 'OK'; } catch (e) { return e?.details?.reason ?? e?.code ?? e?.message; } };
  return W;
}
