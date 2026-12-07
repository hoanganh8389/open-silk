// [2026-11-25 10:34 AM Johnny Chu - Chu Hoàng Anh] USERS-1 — authzManifest(): ảnh chụp sổ quyền / vai / phạm vi khoá đúng khuôn bizcity_authz_manifest@1,
//   qua được bộ kiểm chung tools/users-check.mjs (schema + luật chéo), thứ tự ổn định, không xuất vai owner của nền.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const auth = await import('../dist/core/auth.js');
const roles = await import('../dist/core/roles.js');
const { authzManifest } = await import('../dist/core/authz-manifest.js');
// [2026-11-27 11:31 PM Johnny Chu - Chu Hoàng Anh] C2 — users-check thuộc open-platform (bizcity-platform), không theo gói sang open-core: đọc từ BIZCITY_PLATFORM_DIR hoặc repo cạnh bên
const TOOL = process.env.BIZCITY_PLATFORM_DIR
  ? join(process.env.BIZCITY_PLATFORM_DIR, 'tools/users-check.mjs')
  : fileURLToPath(new URL('../../../../bizcity-platform/tools/users-check.mjs', import.meta.url));
// [2026-12-05 02:17 PM Johnny Chu - Chu Hoàng Anh] TEST-ENV-ORDER (L-159) — thiếu repo bizcity-platform cạnh bên (máy CI / container Linux) ⇒ trước đây ca hỏng
//   MODULE_NOT_FOUND, còn ca ngược assert.throws lại "đạt" nhờ chính lỗi thiếu tệp (kiểm giả). Tách: khuôn manifest luôn chạy; phần users-check bỏ qua CÓ LÝ DO khi thiếu
//   công cụ (SKIP không phải PASS), và ca ngược phải bị bộ kiểm chặn thật (mã thoát 1 + có thông báo), không phải lỗi nạp.
const noTool = existsSync(TOOL) ? false : `không có ${TOOL} (cần repo bizcity-platform cạnh bên hoặc BIZCITY_PLATFORM_DIR) — phần users-check CHƯA chạy`;
let manifest;

test('authzManifest: đủ phần, sắp xếp ổn định, không có owner', () => {
  auth.registerModulePermissions('mrp', [
    { key: 'mrp:lenh-sx-xem', label: 'Xem lệnh sản xuất' },
    { key: 'mrp:lenh-sx-duyet', label: 'Duyệt lệnh sản xuất', risk: 'high' },
  ]);
  roles.registerRoles('mrp', [
    { key: 'to_truong', label: 'Tổ trưởng', permissions: ['mrp:lenh-sx-xem', 'reports:read', 'mrp:lenh-sx-xem'] },
    { key: 'quan_doc', label: 'Quản đốc', permissions: ['mrp:lenh-sx-duyet', 'mrp:lenh-sx-xem'] },
  ]);
  roles.registerApiScopes('mrp', { 'mrp:read': ['mrp:lenh-sx-xem'] });
  const m = authzManifest('open-mrp', {
    userMeta: [{ key: 'mrp.lenh.columns', label: 'Cột hiện', type: 'string[]' }],
    settings: [{ key: 'bizcity.mrp.ca_lam_viec', label: 'Ca làm việc', scopes: ['tenant'], permission: 'settings:write' }],
  });
  assert.equal(m.schema, 'bizcity_authz_manifest@1');
  assert.deepEqual(m.permissions.map((p) => p.key), ['mrp:lenh-sx-duyet', 'mrp:lenh-sx-xem']);
  assert.equal(m.permissions[0].risk, 'high');
  assert.deepEqual(m.roles.map((r) => r.key), ['quan_doc', 'to_truong']);
  assert.ok(!m.roles.some((r) => r.key === 'owner'));
  assert.deepEqual(m.roles[1].permissions, ['mrp:lenh-sx-xem', 'reports:read']); // bỏ trùng, sắp xếp
  assert.deepEqual(m.api_scopes['mrp:read'], ['mrp:lenh-sx-xem']);
  assert.ok(m.core_permissions.includes('users:write'));
  manifest = m;
  roles.resetRolesForTest();
});

test('authzManifest qua bộ kiểm chung users-check; phạm vi khoá mang quyền rủi ro cao ⇒ bộ kiểm chặn', { skip: noTool }, () => {
  assert.ok(manifest, 'cần ca khuôn manifest chạy trước');
  const dir = mkdtempSync(join(tmpdir(), 'authz-'));
  const ok = join(dir, 'ok.json');
  writeFileSync(ok, JSON.stringify(manifest));
  execFileSync(process.execPath, [TOOL, '--manifest', ok]); // ném lỗi nếu KHÔNG ĐẠT
  const bad = join(dir, 'bad.json');
  writeFileSync(bad, JSON.stringify({ ...manifest, api_scopes: { 'mrp:read': ['mrp:lenh-sx-duyet'] } }));
  const r = spawnSync(process.execPath, [TOOL, '--manifest', bad], { encoding: 'utf8' });
  assert.equal(r.status, 1, `bộ kiểm phải CHẶN (mã 1), không phải lỗi nạp: ${r.stderr.slice(0, 300)}`);
  assert.doesNotMatch(r.stderr, /MODULE_NOT_FOUND|Cannot find module/);
});
