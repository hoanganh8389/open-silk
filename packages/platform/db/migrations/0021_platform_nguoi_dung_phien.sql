-- [2026-12-05 12:16 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B3 (PHASE-003 · 50, bizcity_users@1 1.2.0 §15.2): cột mới của users + bảng user_sessions (giữ số ở CLAIMS).
-- =============================================================================
-- 0021 người dùng + phiên đăng nhập thu hồi được.
--   users thêm: password_set_at (rỗng = chưa có mật khẩu dùng được — lời mời chưa nhận), must_change_password (mật khẩu tạm), invited_at,
--   invited_by, signup_pending (tự đăng ký chờ duyệt), failed_login_count + locked_until (tạm khoá do sai mật khẩu, R-USER-26).
--   Trạng thái người dùng SUY RA từ các cột này (userStatus, R-USER-31) — không có cột "status".
--   Backfill password_set_at = created_at CHỈ ở lần thêm cột (người dùng cũ coi như đã có mật khẩu); chạy lại không ghi đè lời mời mới.
--
--   user_sessions: mỗi lần đăng nhập / xoay vé làm mới một dòng. id = claim `ssn` của vé truy cập (sid là site, R-SITE-4).
--     refresh_hash = sha256 hex của vé làm mới (KHÔNG lưu vé); family_id nối các dòng của cùng một lần đăng nhập (dùng lại vé đã xoay ⇒
--     thu hồi cả họ, R-USER-20); family_started_at = đầu họ (hạn tuyệt đối 30 ngày); session_version = users.session_version lúc cấp.
--     revoked_reason ∈ rotated · logout · logout_all · refresh_reused · expired · user_state · admin · password_changed.
--     step_up_at = lần nhập lại mật khẩu gần nhất của phiên (R-USER-29); second_factor_at = chỗ ghi "đã qua bước 2" cho 2FA sau này.
--     user_agent cắt 200 ký tự; ip_prefix che một khúc (203.0.113.* / IPv6 /64) — không lưu IP đầy đủ.
--   Dọn: dòng hết hạn / thu hồi quá 30 ngày (lịch core.auth-cleanup).
-- Chạy lại vô hại. Không cấp quyền cho vai của app (R-PLAT-1).
-- =============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'users' AND column_name = 'password_set_at') THEN
    ALTER TABLE users ADD COLUMN password_set_at timestamptz;
    UPDATE users SET password_set_at = created_at;
  END IF;
END $$;
ALTER TABLE users ADD COLUMN IF NOT EXISTS must_change_password boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_at timestamptz;
ALTER TABLE users ADD COLUMN IF NOT EXISTS invited_by text CHECK (invited_by IS NULL OR length(invited_by) BETWEEN 1 AND 200);
ALTER TABLE users ADD COLUMN IF NOT EXISTS signup_pending boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count integer NOT NULL DEFAULT 0 CHECK (failed_login_count >= 0);
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;
COMMENT ON COLUMN users.password_set_at IS 'Lúc đặt mật khẩu dùng được (0021). NULL = chưa có (lời mời chưa nhận) ⇒ đăng nhập trả AUTH_INVALID_CREDENTIALS như sai mật khẩu.';
COMMENT ON COLUMN users.must_change_password IS 'Đang dùng mật khẩu tạm (0021): chỉ gọi được core.auth.me / change-password / logout (R-USER-22).';
COMMENT ON COLUMN users.failed_login_count IS 'Số lần sai mật khẩu liên tiếp từ lần đúng gần nhất / lần quản trị gỡ (0021, R-USER-26). Khoá ở mỗi bội số của ngưỡng.';
COMMENT ON COLUMN users.locked_until IS 'Tạm khoá do sai mật khẩu tới lúc này (0021); NULL / đã qua = không khoá.';

CREATE TABLE IF NOT EXISTS user_sessions (
  id                uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id         bigint      NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id           bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  refresh_hash      text        NOT NULL UNIQUE CHECK (refresh_hash ~ '^[0-9a-f]{64}$'),
  family_id         uuid        NOT NULL,
  family_started_at timestamptz NOT NULL DEFAULT now(),
  session_version   integer     NOT NULL DEFAULT 0,
  created_at        timestamptz NOT NULL DEFAULT now(),
  last_used_at      timestamptz NOT NULL DEFAULT now(),
  expires_at        timestamptz NOT NULL,
  revoked_at        timestamptz,
  revoked_reason    text CHECK (revoked_reason IS NULL OR revoked_reason IN ('rotated', 'logout', 'logout_all', 'refresh_reused', 'expired', 'user_state', 'admin', 'password_changed')),
  user_agent        text CHECK (user_agent IS NULL OR length(user_agent) <= 200),
  ip_prefix         text CHECK (ip_prefix IS NULL OR length(ip_prefix) <= 64),
  step_up_at        timestamptz,
  second_factor_at  timestamptz,
  CHECK ((revoked_at IS NULL) = (revoked_reason IS NULL))
);
CREATE INDEX IF NOT EXISTS user_sessions_user_idx ON user_sessions (tenant_id, user_id) WHERE revoked_at IS NULL;
CREATE INDEX IF NOT EXISTS user_sessions_family_idx ON user_sessions (family_id);
CREATE INDEX IF NOT EXISTS user_sessions_expires_idx ON user_sessions (expires_at);
COMMENT ON TABLE user_sessions IS 'Phiên đăng nhập (0021, bizcity_users@1 §11): id = claim ssn của vé truy cập; chỉ lưu băm vé làm mới; family_id phát hiện dùng lại vé đã xoay. Dọn sau 30 ngày.';

ALTER TABLE user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON user_sessions;
CREATE POLICY tenant_isolation ON user_sessions USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
