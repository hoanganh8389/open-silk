-- [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — tuỳ chọn cá nhân của người dùng (≈ wp_usermeta) ở lõi + ctx.userMeta (giữ số ở CLAIMS, #206).
-- =============================================================================
-- 0017 user_meta_values — một giá trị mỗi (đơn vị, người dùng, khoá): cột đang ẩn, bộ lọc đã lưu, khổ giấy in hay dùng…
--   Tên bảng KHÁC `user_meta` của open-cake (0103) CÓ CHỦ Ý, cùng lý do 0008: trình chạy migration sắp mọi nguồn theo tên tệp ⇒ 0017 của lõi chạy
--   TRƯỚC 0103 của Cake trên CSDL mới; lõi tạo `user_meta` thì CREATE TABLE của Cake (không IF NOT EXISTS) hỏng ⇒ Cake vỡ khi nâng lõi (LANES §7 T-2).
--   open-cake dời dữ liệu user_meta sang bảng này theo khuôn expand → backfill → so khớp → chuyển → bỏ (NC-008 ADR-P7), ở repo open-cake.
--   Khoá phải đăng ký (registerUserMetaKeys, khuôn UserMetaKeyDef của authz manifest) và giá trị được kiểm theo kiểu — ở tầng mã, không ở DB.
--   Không đặt ở đây: tiền, số lượng, quyền, danh tính kênh, bí mật (R-DATA-2) — đây chỉ là tuỳ chọn hiển thị / thói quen của một người.
-- =============================================================================

CREATE TABLE IF NOT EXISTS user_meta_values (
  tenant_id   bigint      NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id     bigint      NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key         text        NOT NULL CHECK (key ~ '^(bizcity\.)?[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$'),
  value       jsonb       NOT NULL CHECK (octet_length(value::text) <= 16384),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  updated_by  text        NOT NULL,
  PRIMARY KEY (tenant_id, user_id, key)
);
COMMENT ON TABLE user_meta_values IS 'Tuỳ chọn cá nhân (≈ wp_usermeta, S003-2). Khoá phải đăng ký (registerUserMetaKeys); giá trị kiểm theo kiểu ở tầng mã; ≤ 16 KB.';

ALTER TABLE user_meta_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_meta_values FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON user_meta_values;
CREATE POLICY tenant_isolation ON user_meta_values USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
