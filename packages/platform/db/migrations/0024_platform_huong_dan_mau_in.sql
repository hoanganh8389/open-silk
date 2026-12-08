-- [2026-12-08 07:32 PM Johnny Chu - Chu Hoàng Anh] S046-14 lượt C app mỏng — lõi nhận chủ bốn bảng hướng dẫn / mẫu in của open-ketoan (PHASE-046 Q046-7, chủ duyệt 2026-12-08).
-- =============================================================================
-- 0024 Thẻ hướng dẫn + hồ sơ in + cấu hình mẫu in — hạ tầng chung, không chữ nghiệp vụ.
--   help_cards / help_places : thẻ hướng dẫn soạn trong hệ thống, gắn vào màn / hộp thoại (core/help).
--   print_profiles           : thông tin đơn vị trên bản in theo đơn vị → chi nhánh (core/print). Khuôn hồ sơ do app khai.
--   print_template_settings  : bật / tắt, mẫu mặc định, chỉnh nội dung mẫu in theo đơn vị / chi nhánh / người dùng (core/print).
-- Cấu trúc GIỮ ĐÚNG bản open-ketoan (0028, 0041, 0103, 0108, 0113 — đóng góp của Nguyễn Văn Thủy cho 0103 / 0108 / 0113): CSDL
--   open-ketoan đã có bốn bảng nên app khai tệp này là "đã có" (ghi nhận, không chạy); bản cài mới của app khác nhận bảng ở đây.
-- Mọi câu IF NOT EXISTS: chạy lại vô hại. Không cấp quyền cho vai của app (R-PLAT-1).
-- =============================================================================

CREATE TABLE IF NOT EXISTS help_cards (
  id          bigserial PRIMARY KEY,
  tenant_id   bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  title       text   NOT NULL DEFAULT '',
  body        text   NOT NULL DEFAULT '',
  format      text   NOT NULL DEFAULT 'html' CHECK (format IN ('md', 'html')),
  source_key  text   NOT NULL DEFAULT '',
  created_by  text   NOT NULL DEFAULT '',
  updated_by  text   NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS help_cards_tenant ON help_cards (tenant_id, lower(title));
COMMENT ON TABLE help_cards IS 'Thẻ hướng dẫn sử dụng soạn trong hệ thống (lõi 0024; bản gốc open-ketoan 0113).';
COMMENT ON COLUMN help_cards.id IS 'Mã thẻ.';
COMMENT ON COLUMN help_cards.tenant_id IS 'Đơn vị.';
COMMENT ON COLUMN help_cards.title IS 'Tiêu đề thẻ.';
COMMENT ON COLUMN help_cards.body IS 'Nội dung: HTML (soạn trong hệ thống) hoặc markdown (chép từ tài liệu có sẵn).';
COMMENT ON COLUMN help_cards.format IS 'md = markdown chép từ tài liệu có sẵn · html = soạn trong hệ thống.';
COMMENT ON COLUMN help_cards.source_key IS 'Khoá tài liệu gốc đã chép; trống = thẻ tạo mới.';
COMMENT ON COLUMN help_cards.created_by IS 'Người tạo.';
COMMENT ON COLUMN help_cards.updated_by IS 'Người sửa gần nhất.';
COMMENT ON COLUMN help_cards.created_at IS 'Lúc tạo.';
COMMENT ON COLUMN help_cards.updated_at IS 'Lúc sửa gần nhất.';

CREATE TABLE IF NOT EXISTS help_places (
  tenant_id   bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  place_key   text   NOT NULL CHECK (length(place_key) BETWEEN 1 AND 300),
  label       text   NOT NULL DEFAULT '',
  card_id     bigint REFERENCES help_cards(id) ON DELETE SET NULL,
  updated_by  text   NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, place_key)
);
CREATE INDEX IF NOT EXISTS help_places_card ON help_places (tenant_id, card_id);
-- Thêm so với bản open-ketoan: khoá ngoại card_id cần chỉ mục đúng cột đầu (LEAN-3, 0023) — xoá thẻ đặt NULL ở nơi gắn không quét cả bảng.
--   open-ketoan khai tệp này "đã có" thì thêm chỉ mục cùng tên bằng migration của app.
CREATE INDEX IF NOT EXISTS help_places_card_fk_idx ON help_places (card_id);
COMMENT ON TABLE help_places IS 'Định danh màn / hộp thoại → thẻ hướng dẫn đang gắn (lõi 0024; bản gốc open-ketoan 0113).';
COMMENT ON COLUMN help_places.tenant_id IS 'Đơn vị.';
COMMENT ON COLUMN help_places.place_key IS 'Định danh màn / hộp thoại do giao diện đặt.';
COMMENT ON COLUMN help_places.label IS 'Tên dễ đọc của nơi gắn (tiêu đề màn / hộp thoại).';
COMMENT ON COLUMN help_places.card_id IS 'Thẻ đang gắn; NULL = chưa gắn.';
COMMENT ON COLUMN help_places.updated_by IS 'Người gắn gần nhất.';
COMMENT ON COLUMN help_places.updated_at IS 'Lúc gắn gần nhất.';

CREATE TABLE IF NOT EXISTS print_profiles (
  id           bigserial PRIMARY KEY,
  tenant_id    bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  branch_code  text   NOT NULL DEFAULT '',
  profile      jsonb  NOT NULL DEFAULT '{}'::jsonb,
  updated_by   text   NOT NULL DEFAULT '',
  updated_at   timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT print_profiles_uniq UNIQUE (tenant_id, branch_code)
);
COMMENT ON TABLE print_profiles IS 'Hồ sơ in theo đơn vị / chi nhánh: thông tin đơn vị trên bản in, hiện / ẩn, ngày ký, người ký (lõi 0024; bản gốc open-ketoan 0103). Không có dòng = in theo mặc định.';
COMMENT ON COLUMN print_profiles.id IS 'Định danh dòng.';
COMMENT ON COLUMN print_profiles.tenant_id IS 'Đơn vị.';
COMMENT ON COLUMN print_profiles.branch_code IS 'Mã chi nhánh ghi đè; chuỗi rỗng = áp cả đơn vị.';
COMMENT ON COLUMN print_profiles.profile IS 'Phần khác mặc định; khuôn do app khai (printProfileRoutes({ schema, merge })).';
COMMENT ON COLUMN print_profiles.updated_by IS 'Người sửa gần nhất.';
COMMENT ON COLUMN print_profiles.updated_at IS 'Lúc sửa gần nhất.';

CREATE TABLE IF NOT EXISTS print_template_settings (
  id            bigserial PRIMARY KEY,
  tenant_id     bigint NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  template_code text   NOT NULL CHECK (template_code ~ '^[A-Za-z0-9]+:[a-z0-9-]+$'),
  scope         text   NOT NULL CHECK (scope IN ('tenant', 'branch', 'user')),
  scope_ref     text   NOT NULL DEFAULT '',
  is_enabled    boolean NOT NULL DEFAULT true,
  is_default    boolean NOT NULL DEFAULT false,
  overrides     jsonb  NOT NULL DEFAULT '{}'::jsonb,
  updated_by    text   NOT NULL DEFAULT '',
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT print_template_settings_scope_ref CHECK ((scope = 'tenant') = (scope_ref = '')),
  CONSTRAINT print_template_settings_uniq UNIQUE (tenant_id, template_code, scope, scope_ref)
);
CREATE INDEX IF NOT EXISTS print_template_settings_scope_idx ON print_template_settings (tenant_id, scope, scope_ref);
COMMENT ON TABLE print_template_settings IS 'Cấu hình mẫu in theo đơn vị / chi nhánh / người dùng: chỉ lưu phần khác mặc định trong code (lõi 0024; bản gốc open-ketoan 0028). Mẫu nào không có dòng thì in như mặc định.';
COMMENT ON COLUMN print_template_settings.template_code IS 'Mã mẫu cố định = mã màn + ":" + mã mẫu (danh mục mẫu do app giữ ở giao diện).';
COMMENT ON COLUMN print_template_settings.scope IS 'tenant = cả đơn vị; branch = một chi nhánh (chi nhánh cha áp cho chi nhánh con); user = riêng một người dùng.';
COMMENT ON COLUMN print_template_settings.scope_ref IS 'Mã chi nhánh (scope branch) hoặc id người dùng (scope user); rỗng khi scope tenant.';
COMMENT ON COLUMN print_template_settings.is_enabled IS 'false = ẩn mẫu này khỏi danh sách chọn mẫu của màn.';
COMMENT ON COLUMN print_template_settings.is_default IS 'Mẫu in khi bấm In (mỗi màn tối đa một mẫu mặc định trong cùng phạm vi).';
COMMENT ON COLUMN print_template_settings.overrides IS 'Phần chỉnh nội dung: title, copies, paper, signs [{title, note, name}], formNote, footer, showLogo. Trường không có = theo mẫu gốc.';
COMMENT ON COLUMN print_template_settings.updated_by IS 'Người sửa gần nhất.';
COMMENT ON COLUMN print_template_settings.updated_at IS 'Lúc sửa gần nhất.';

ALTER TABLE help_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE help_cards FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON help_cards;
CREATE POLICY tenant_isolation ON help_cards USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
ALTER TABLE help_places ENABLE ROW LEVEL SECURITY;
ALTER TABLE help_places FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON help_places;
CREATE POLICY tenant_isolation ON help_places USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
ALTER TABLE print_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE print_profiles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON print_profiles;
CREATE POLICY tenant_isolation ON print_profiles USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
ALTER TABLE print_template_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE print_template_settings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON print_template_settings;
CREATE POLICY tenant_isolation ON print_template_settings USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
