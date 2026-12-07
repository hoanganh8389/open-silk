-- [2026-12-05 07:38 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 12 (Trust T02 · LEAN-3, lane T theo chỉ đạo chủ) — chỉ mục cho khoá ngoại thiếu chỉ mục (L-164).
-- =============================================================================
-- 0023 chỉ mục cho 16 khoá ngoại mà cột của nó không là cột ĐẦU của chỉ mục nào ⇒ xoá / sửa dòng cha (tenants, users, tenant_roles,
--   app_installations, event_inbox) quét cả bảng con. Chỉ THÊM chỉ mục, không đổi cột / ràng buộc / dữ liệu; IF NOT EXISTS ⇒ chạy lại an toàn.
--   14 chỉ mục phủ 16 khoá: chỉ mục (tenant_id, x) cũng phủ khoá ngoại (tenant_id) ở bảng đó, nên không lập thêm chỉ mục tiền tố (LEAN-2).
--   Lưu ý vận hành: CREATE INDEX trong giao dịch migration giữ khoá ghi bảng tới khi xong; các bảng này nhỏ ở lõi (phiên, vé, thông báo
--   có thể lớn ở site lâu năm — chạy migration giờ thấp điểm).
-- =============================================================================
CREATE INDEX IF NOT EXISTS api_keys_tenant_app_fk_idx ON api_keys (tenant_id, app_key);
CREATE INDEX IF NOT EXISTS event_inbox_conflict_of_fk_idx ON event_inbox (conflict_of);
CREATE INDEX IF NOT EXISTS mcp_confirm_tokens_tenant_fk_idx ON mcp_confirm_tokens (tenant_id);
CREATE INDEX IF NOT EXISTS notification_reads_tenant_fk_idx ON notification_reads (tenant_id);
CREATE INDEX IF NOT EXISTS notification_reads_user_fk_idx ON notification_reads (user_id);
CREATE INDEX IF NOT EXISTS notifications_recipient_fk_idx ON notifications (recipient_user_id);
CREATE INDEX IF NOT EXISTS tenant_role_rules_role_fk_idx ON tenant_role_rules (tenant_id, tenant_role_id);
CREATE INDEX IF NOT EXISTS user_meta_values_user_fk_idx ON user_meta_values (user_id);
CREATE INDEX IF NOT EXISTS user_role_assignments_role_fk_idx ON user_role_assignments (tenant_id, tenant_role_id);
CREATE INDEX IF NOT EXISTS user_role_assignments_user_fk_idx ON user_role_assignments (user_id);
CREATE INDEX IF NOT EXISTS user_sessions_tenant_fk_idx ON user_sessions (tenant_id);
CREATE INDEX IF NOT EXISTS user_sessions_user_fk_idx ON user_sessions (user_id);
CREATE INDEX IF NOT EXISTS user_tokens_tenant_fk_idx ON user_tokens (tenant_id);
CREATE INDEX IF NOT EXISTS user_tokens_user_fk_idx ON user_tokens (user_id);
