// [2026-11-24 06:20 PM Johnny Chu - Chu Hoàng Anh] P2b-3 — kiểm cổng vai / quyền / phạm vi khoá: nền chỉ có owner; app khai vai; bộ cấu hình open-ketoan tái tạo
//   ĐÚNG bảng ROLE_PERMISSIONS / SCOPE_PERMISSIONS cũ (6ad77b6); migration 0002 nhận vai của app, vẫn chặn owner làm vai nền.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

// [2026-11-30 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST — CSDL trống riêng của worktree (không dùng CSDL quản trị chung)
const { csdlTrong } = await import('./_csdl.mjs');
const url = await csdlTrong('oc_t_roles');
process.env.DATABASE_URL ??= url ?? 'postgres://x@localhost/x';
const auth = await import('../dist/core/auth.js');
const roles = await import('../dist/core/roles.js');
const sorted = (s) => [...s].sort();

test('nền: chỉ owner, 12 quyền nền, phạm vi khoá nền', () => {
  assert.deepEqual(roles.listRoles().map((r) => r.key), ['owner']);
  assert.equal(auth.PERMISSIONS.length, 12);
  assert.ok(!auth.PERMISSIONS.includes('ledger:read'));
  assert.deepEqual(sorted(auth.rolePermissions('owner')), sorted(auth.PERMISSIONS));
  assert.deepEqual(sorted(auth.scopePermissions(['reports:read'])), ['conformance:read', 'reports:read']);
  assert.equal(auth.rolePermissions('accountant').size, 0); // vai chưa khai ⇒ không quyền
});

test('app khai vai: được; trùng app khác / sai dạng / quyền module cộng theo roles', () => {
  auth.registerModulePermissions('cake', [{ key: 'cake:inbox-xem', label: 'Xem hộp thư', roles: ['sale'] }]);
  roles.registerRoles('cake', [{ key: 'sale', label: 'Nhân viên bán hàng', permissions: ['documents:read'] }]);
  assert.deepEqual(sorted(auth.rolePermissions('sale')), ['cake:inbox-xem', 'documents:read']);
  assert.ok(auth.rolePermissions('owner').has('cake:inbox-xem')); // quản trị cao nhận mọi quyền module
  assert.throws(() => roles.registerRoles('khac', [{ key: 'sale', label: 'x', permissions: [] }]), /đã thuộc cake/);
  assert.throws(() => roles.registerRoles('cake', [{ key: 'Sai Vai', label: 'x', permissions: [] }]), /phải dạng/);
  roles.resetRolesForTest();
});

// [2026-12-06 03:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.6: phép thử "bộ cấu hình open-ketoan tái tạo đúng bảng vai cũ" chuyển sang open-ketoan (apps/api/test/ketoan-legacy-ban-sao.test.ts) cùng ketoanAuthzPreset.

test('migration 0002: vai của app vào được, owner không làm vai nền', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const { runMigrations } = await import('../dist/db/migrate.js');
  const { PLATFORM_MIGRATIONS_DIR } = await import('../dist/db/paths.js');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }] });
    const { rows: [t] } = await c.query("INSERT INTO tenants (code, name) VALUES ('hoa-mai', 'Shop Hoa Mai') RETURNING id");
    await c.query("INSERT INTO users (tenant_id, email, full_name, password_hash, role) VALUES ($1, 'a@x.vn', 'A', 'x', 'sale')", [t.id]);
    await assert.rejects(c.query("INSERT INTO users (tenant_id, email, full_name, password_hash, role) VALUES ($1, 'b@x.vn', 'B', 'x', 'Sai Vai')", [t.id]), /users_role_check/);
    await assert.rejects(c.query("INSERT INTO tenant_roles (tenant_id, code, label, kind, base_role, created_by) VALUES ($1, 'quan_ly', 'Quản lý', 'job', 'owner', 'wp:1')", [t.id]), /tenant_roles_base_role_check/);
  } finally { await c.end(); }
});
