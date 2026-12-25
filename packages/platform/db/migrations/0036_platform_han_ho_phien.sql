-- [2026-12-25 10:46 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — hạn phiên do app đặt cho phiên mở từ hệ thống ngoài (yêu cầu I → R 2026-12-20, open-ketoan S028-17).
-- =============================================================================
-- 0036 user_sessions.family_expires_at
--   issueExternalSession({ maxLifetimeSeconds }) đặt mốc hết hạn cho CẢ họ phiên: mỗi lần làm mới (core.auth.refresh) chép mốc này
--   sang dòng mới, và hạn vé làm mới / vé truy cập không vượt mốc. Chỉ rút ngắn được: hạn thật = min(chính sách AUTH_POLICY, mốc).
--   NULL = như trước (hạn theo AUTH_POLICY). Chỉ thêm cột (IF NOT EXISTS), không đổi dữ liệu cũ.
-- =============================================================================
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS family_expires_at timestamptz;
COMMENT ON COLUMN user_sessions.family_expires_at IS 'Mốc hết hạn của cả họ phiên do app đặt (issueExternalSession maxLifetimeSeconds, 0036); NULL = theo AUTH_POLICY. Đi theo cả họ phiên khi làm mới.';
