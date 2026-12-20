-- [2026-12-20 08:12 PM Johnny Chu - Chu Hoàng Anh] L1-02 — đảo 0028. Mất giờ phút: lần gán có hạn theo giờ sẽ kéo tới hết ngày valid_to.
ALTER TABLE user_role_assignments DROP CONSTRAINT IF EXISTS user_role_assignments_window_chk;
ALTER TABLE user_role_assignments DROP COLUMN IF EXISTS valid_until;
ALTER TABLE user_role_assignments DROP COLUMN IF EXISTS valid_from_at;
