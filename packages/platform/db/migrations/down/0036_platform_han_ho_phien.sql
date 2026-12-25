-- [2026-12-25 10:46 PM Johnny Chu - Chu Hoàng Anh] SSO-HAN — bỏ mốc hết hạn của họ phiên; phiên đang có mốc trở về hạn theo AUTH_POLICY.
ALTER TABLE user_sessions DROP COLUMN IF EXISTS family_expires_at;
