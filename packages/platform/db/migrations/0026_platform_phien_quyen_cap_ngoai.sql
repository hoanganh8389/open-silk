-- [2026-12-11 01:07 PM Johnny Chu - Chu Hoàng Anh] SSO-CORE-1 — phiên lõi cho đăng nhập qua hệ thống quản trị (open-ketoan S045-23, chủ 2026-12-11 "SSO chọn a").
-- =============================================================================
-- 0026 user_sessions.granted_perms
--   Vé SSO của app (vd. đăng nhập từ trang quản trị WordPress) mang danh sách quyền do hệ thống bên đó cấp. Trước đây app ký vé cũ
--   không có phiên (không có dòng user_sessions) ⇒ đăng xuất không thu hồi được. Nay app gọi `issueExternalSession` của lõi: phiên có
--   dòng, và quyền được cấp lưu ở ĐÂY để mỗi lần làm mới (core.auth.refresh) ký lại đúng quyền đó — không tin quyền do máy khách gửi lại.
--   NULL = phiên thường (quyền theo vai trò chính + vai trò bổ sung). Khác NULL = quyền cố định cho cả họ phiên, kể cả mảng rỗng.
--   Chỉ thêm cột (IF NOT EXISTS), không đổi dữ liệu cũ.
-- =============================================================================
ALTER TABLE user_sessions ADD COLUMN IF NOT EXISTS granted_perms text[]
  CHECK (granted_perms IS NULL OR cardinality(granted_perms) <= 1000);
COMMENT ON COLUMN user_sessions.granted_perms IS 'Quyền do hệ thống ngoài cấp khi đăng nhập qua SSO (0026); NULL = theo vai trò. Đi theo cả họ phiên khi làm mới.';
