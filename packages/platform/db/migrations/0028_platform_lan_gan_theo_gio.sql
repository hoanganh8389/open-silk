-- [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 (ADR-0021 D1) — lần gán vai theo giờ phút.
-- =============================================================================
-- 0028 user_role_assignments.valid_from_at / valid_until
--   valid_from / valid_to (ngày, giờ Việt Nam) giữ nguyên làm cửa sổ ngoài; hai cột mới thu hẹp bên trong: còn hiệu lực khi ngày đạt
--   VÀ valid_from_at <= now() VÀ now() < valid_until (nửa khoảng: uỷ quyền tới 17:00 thì 17:00 đã hết). NULL = như trước.
--   Chỉ thêm cột (IF NOT EXISTS), không đổi dữ liệu cũ.
-- =============================================================================
ALTER TABLE user_role_assignments ADD COLUMN IF NOT EXISTS valid_from_at timestamptz;
ALTER TABLE user_role_assignments ADD COLUMN IF NOT EXISTS valid_until timestamptz;
ALTER TABLE user_role_assignments DROP CONSTRAINT IF EXISTS user_role_assignments_window_chk;
ALTER TABLE user_role_assignments ADD CONSTRAINT user_role_assignments_window_chk
  CHECK (valid_from_at IS NULL OR valid_until IS NULL OR valid_until > valid_from_at);
COMMENT ON COLUMN user_role_assignments.valid_until IS 'Hết hiệu lực đúng giờ phút (0028); NULL = theo valid_to.';
