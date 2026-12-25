// [2026-11-28 12:18 AM Johnny Chu - Chu Hoàng Anh] C3 — thêm 0003 (users.external_sub), 0004 (tenant_secret_keys, tenant_secrets) gom từ open-ketoan
// [2026-11-24 06:15 PM Johnny Chu - Chu Hoàng Anh] P2b-2 — kiểm migration nền 0001_platform_nen_tang trên Postgres thật: đủ 26 bảng nền, không bảng kế toán,
//   nhật ký kiểm có chuỗi băm và chỉ thêm, RLS FORCE. Chạy: TEST_DATABASE_URL=… npm test. Không có TEST_DATABASE_URL ⇒ bỏ qua.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';

// [2026-11-30 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST — CSDL trống riêng của worktree (không dùng CSDL quản trị chung)
const { csdlTrong } = await import('./_csdl.mjs');
const url = await csdlTrong('oc_t_nen_tang');
process.env.DATABASE_URL ??= url ?? 'postgres://x@localhost/x';
const { runMigrations } = await import('../dist/db/migrate.js');
const { PLATFORM_MIGRATIONS_DIR } = await import('../dist/db/paths.js');

// [2026-11-30 09:15 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 2 — thêm sync_cursors · sync_inbox · sync_quarantine (0014)
// [2026-11-30 09:30 PM Johnny Chu - Chu Hoàng Anh] S002-4c — thêm event_inbox (0013)
// [2026-12-05 12:16 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — thêm auth_throttle (0022), user_sessions (0021), user_tokens (0022)
const NEN = ['action_requests', 'api_keys', 'app_installations', 'audit_logs', 'auth_throttle', 'business_documents', 'data_authority', 'document_activities', 'document_attachments', 'document_drafts', 'document_links', 'document_sequences', 'document_signatures', 'document_versions', 'entity_activities', 'entity_field_values', 'entity_links', 'entity_tasks', 'event_deliveries', 'event_inbox', 'event_outbox', 'help_cards', 'help_places', 'import_jobs', 'item_serial_lines', 'item_serials', 'library_change_requests', 'library_settings', 'mcp_confirm_tokens', 'module_registry', 'notification_deliveries', 'notification_prefs', 'notification_reads', 'notifications', 'policy_registry', 'print_profiles', 'print_template_settings', 'setting_values', 'sync_changelog', 'sync_cursors', 'sync_inbox', 'sync_quarantine', 'tenant_modules', 'tenant_role_rules', 'tenant_roles', 'tenant_secret_keys', 'tenant_secrets', 'tenants', 'user_meta_values', 'user_role_assignments', 'user_sessions', 'user_tokens', 'users', 'workspace_check_runs', 'workspace_decisions', 'workspace_duties']; // [2026-12-08 07:32 PM Johnny Chu - Chu Hoàng Anh] S046-14 — bốn bảng 0024 // [2026-12-03 12:17 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — 0018 sync_changelog // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — 0020 import_jobs // [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — hai bảng 0025

test('migration nền: đủ bảng nền, không bảng kế toán, nhật ký chỉ thêm có chuỗi băm, RLS FORCE', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    // [2026-12-19 03:30 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R — thêm 0027 (bizcity_refresh_stats, ADR-0020) vào danh sách migration lõi.
    // [2026-12-20 09:38 PM Johnny Chu - Chu Hoàng Anh] L1-02 — thêm 0028 (cửa sổ giờ của lần gán, ADR-0021 D1).
    // [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3) — thêm 0029 (hạn mức của lần gán).
    assert.deepEqual(await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }] }), ['0001_platform_nen_tang.sql', '0002_platform_vai_theo_app.sql', '0003_platform_external_sub.sql', '0004_platform_secrets.sql', '0005_platform_truc_chung_tu.sql', '0006_platform_bac_cai_dat_mo.sql', '0007_platform_danh_muc_co_che.sql', '0008_platform_gia_tri_truong_mo_rong.sql', '0009_platform_hoat_dong_thuc_the.sql', '0010_platform_viec_co_han.sql', '0011_platform_quy_tac_thong_bao.sql', '0012_platform_giao_ban_cai_khac.sql', '0013_platform_so_nhan.sql', '0014_platform_so_nhan_dong_bo.sql', '0015_platform_xu_ly_so_nhan.sql', '0016_platform_loi_moi_chuyen_chu.sql', '0017_platform_tuy_chon_ca_nhan.sql', '0018_platform_nhat_ky_thay_doi.sql', '0019_platform_chi_muc_nhat_ky.sql', '0020_platform_viec_nhap.sql', '0021_platform_nguoi_dung_phien.sql', '0022_platform_ma_mot_lan_bo_ham.sql', '0023_platform_chi_muc_khoa_ngoai.sql', '0024_platform_huong_dan_mau_in.sql', '0025_platform_item_serials.sql', '0026_platform_phien_quyen_cap_ngoai.sql', '0027_platform_lam_moi_thong_ke.sql', '0028_platform_lan_gan_theo_gio.sql', '0029_platform_han_muc_lan_gan.sql', '0030_platform_viec_cho_ngoi.sql', '0031_platform_viec_leo_thang.sql', '0032_platform_phieu_lam_do.sql', '0033_platform_ban_lam_viec.sql', '0034_platform_chuyen_tiep.sql', '0035_platform_khoa_thuc_the_gach_ngang.sql', '0036_platform_han_ho_phien.sql']); // [2026-12-08 07:32 PM Johnny Chu - Chu Hoàng Anh] S046-14 — 0024 // [2026-12-05 12:16 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — 0021, 0022 // [2026-11-30 07:32 PM Johnny Chu - Chu Hoàng Anh] S002-4b — 0012 // [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — 0020
    const tables = (await c.query("SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations' ORDER BY 1")).rows.map((r) => r.tablename);
    assert.deepEqual(tables, NEN);
    const { rows: [t] } = await c.query("INSERT INTO tenants (code, name) VALUES ('hoa-mai', 'Shop Hoa Mai') RETURNING id");
    await c.query("INSERT INTO audit_logs (tenant_id, actor, action, object_type, object_id) VALUES ($1, 'wp:1', 'a', 'x', '1'), ($1, 'wp:1', 'b', 'x', '2')", [t.id]);
    const { rows: [h] } = await c.query('SELECT count(*) FILTER (WHERE hash IS NOT NULL)::int AS h, count(*) FILTER (WHERE prev_hash IS NOT NULL)::int AS p FROM audit_logs');
    assert.deepEqual(h, { h: 2, p: 1 });
    await assert.rejects(c.query("UPDATE audit_logs SET action = 'sua'"), /chỉ được thêm/);
    const { rows: [f] } = await c.query("SELECT count(*)::int AS n FROM pg_class WHERE relforcerowsecurity AND relnamespace = 'public'::regnamespace");
    assert.ok(f.n >= 20, `RLS FORCE trên ${f.n} bảng`);
  } finally { await c.end(); }
});
