-- [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — Item Serial Framework (ADR-0017, bizcity_item_lifecycle@1 §2d; đặc tả chuyển giao Document × UIF v1.1 §I5):
--   định danh TỪNG đơn vị vật lý, bảng con của Item Master — một `item_id` có 0..N `seri_item_id`. Lõi là chủ lược đồ; app là chủ bản ghi nghiệp vụ.
-- =============================================================================
-- 0025 item_serials + item_serial_lines
--   item_serials       định danh + thuộc tính chung thật sự cần dùng chung. KHÔNG tiền, tài khoản, khấu hao, thuế (UIF-R07):
--                      hồ sơ tài sản / CCDC ở app (open-ketoan `assets`) trỏ về `seri_item_id`.
--     seri_item_id     ULID do lõi cấp (TS newId), không đổi khi đổi mục đích / loại / kho / người giữ / mã thẻ.
--     item_id          mặt hàng (bảng chủ của app: `items` / `cc_items`). NULL chỉ cho dữ liệu cũ chờ gắn (cách ly); đường SDK bắt buộc.
--                      Lõi không biết bảng mặt hàng của app ⇒ không khoá ngoài ở đây; app thêm khoá ngoài ở migration của mình.
--     serial_no        số hãng (IMEI, số khung…) nguyên bản; serial_norm = bản chuẩn hoá để so trùng (normalizeSerialNo).
--     serial_ns        vùng duy nhất của số hãng: '' = trong một item_id; khác rỗng (imei, vin…) = trong cả đơn vị.
--     code             mã tem / QR nội bộ, cố định, duy nhất trong đơn vị. Không phải barcode SKU.
--     source_*         chứng từ + dòng + thứ tự đơn vị sinh ra serial: gửi lại / chạy đồng thời không sinh đôi.
--   item_serial_lines  truy vết đơn vị ↔ dòng chứng từ, MỘT dòng / (serial, chứng từ, dòng, chuyển). Chỉ thêm. Trạng thái hiện tại của
--                      một đơn vị = to_state của dòng mới nhất (suy ra, không lưu độc lập) — cổng ghi dùng để chặn bán / cấp hai lần.
--                      Không thay document_links (chứng từ ↔ chứng từ) và không thay nhật ký nghiệp vụ của app (asset_events).
-- Chạy lại vô hại. Không cấp quyền cho vai của app (R-PLAT-1): vai chạy nhận quyền qua migrate() (ADR-0013).
-- =============================================================================

CREATE TABLE IF NOT EXISTS item_serials (
  seri_item_id    text        PRIMARY KEY CHECK (seri_item_id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  tenant_id       bigint      NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  item_id         text        CHECK (item_id IS NULL OR item_id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  serial_no       text        CHECK (serial_no IS NULL OR length(serial_no) BETWEEN 1 AND 120),
  serial_norm     text        CHECK (serial_norm IS NULL OR length(serial_norm) BETWEEN 1 AND 120),
  serial_ns       text        NOT NULL DEFAULT '' CHECK (serial_ns ~ '^$|^[a-z][a-z0-9_-]{0,31}$'),
  code            text        CHECK (code IS NULL OR code ~ '^[A-Za-z0-9_./:-]{1,64}$'),
  source_doc_ref  text,
  source_line_key text,
  source_ordinal  integer     CHECK (source_ordinal IS NULL OR source_ordinal >= 1),
  created_by      text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, seri_item_id),
  CHECK ((serial_no IS NULL) = (serial_norm IS NULL)),
  CHECK ((source_doc_ref IS NULL) = (source_line_key IS NULL) AND (source_doc_ref IS NULL) = (source_ordinal IS NULL))
);
CREATE INDEX IF NOT EXISTS item_serials_item_idx ON item_serials (tenant_id, item_id);
CREATE UNIQUE INDEX IF NOT EXISTS item_serials_source_key ON item_serials (tenant_id, source_doc_ref, source_line_key, source_ordinal) WHERE source_doc_ref IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS item_serials_no_item_key ON item_serials (tenant_id, item_id, serial_norm) WHERE serial_norm IS NOT NULL AND serial_ns = '';
CREATE UNIQUE INDEX IF NOT EXISTS item_serials_no_ns_key ON item_serials (tenant_id, serial_ns, serial_norm) WHERE serial_norm IS NOT NULL AND serial_ns <> '';
CREATE UNIQUE INDEX IF NOT EXISTS item_serials_code_key ON item_serials (tenant_id, code) WHERE code IS NOT NULL;
COMMENT ON TABLE item_serials IS 'Định danh từng đơn vị vật lý (0025, ADR-0017): bảng con của Item Master, một item_id — nhiều seri_item_id. Không tiền / tài khoản / khấu hao.';
COMMENT ON COLUMN item_serials.item_id IS 'Mặt hàng (bảng chủ của app). NULL chỉ cho dữ liệu cũ chờ gắn — đường SDK bắt buộc. Đổi item_id chỉ qua action điều chỉnh có duyệt (ADR-0017 D4).';

-- item_id đã gắn thì không đổi bằng UPDATE thường (ghép nhầm mã = action điều chỉnh có duyệt, đặt bizcity.serial_reassign = on trong giao dịch).
-- seri_item_id / tenant_id không bao giờ đổi. Không xoá (trừ bizcity.purge = on).
CREATE OR REPLACE FUNCTION bizcity_item_serials_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('bizcity.purge', true) = 'on' THEN RETURN COALESCE(NEW, OLD); END IF;
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'item_serials không xoá (ADR-0017 D5)' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.seri_item_id IS DISTINCT FROM OLD.seri_item_id OR NEW.tenant_id IS DISTINCT FROM OLD.tenant_id THEN
    RAISE EXCEPTION 'seri_item_id / tenant_id của đơn vị không đổi (ADR-0017 D1)' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.item_id IS NOT NULL AND NEW.item_id IS DISTINCT FROM OLD.item_id AND current_setting('bizcity.serial_reassign', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Đổi mặt hàng của đơn vị chỉ qua action điều chỉnh có duyệt (ADR-0017 D4)' USING ERRCODE = 'check_violation';
  END IF;
  IF (NEW.source_doc_ref, NEW.source_line_key, NEW.source_ordinal) IS DISTINCT FROM (OLD.source_doc_ref, OLD.source_line_key, OLD.source_ordinal) AND OLD.source_doc_ref IS NOT NULL THEN
    RAISE EXCEPTION 'Nguồn phát sinh của đơn vị không đổi (ADR-0017 D3)' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS item_serials_guard ON item_serials;
CREATE TRIGGER item_serials_guard BEFORE UPDATE OR DELETE ON item_serials FOR EACH ROW EXECUTE FUNCTION bizcity_item_serials_guard();

CREATE TABLE IF NOT EXISTS item_serial_lines (
  id            bigint      GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
  tenant_id     bigint      NOT NULL,
  seri_item_id  text        NOT NULL,
  item_id       text        NOT NULL CHECK (item_id ~ '^[0-9A-HJKMNP-TV-Z]{26}$'),
  doc_ref       text        NOT NULL CHECK (doc_ref ~ '^[a-z][a-z0-9-]*\.[a-z][a-z0-9_-]*:[A-Za-z0-9_.:-]{1,200}$'),
  line_key      text        NOT NULL CHECK (line_key ~ '^[A-Za-z0-9_.:-]{1,64}$'),
  transition    text        NOT NULL CHECK (transition ~ '^[a-z][a-z0-9_]{1,39}$'),
  from_state    text        NOT NULL,
  to_state      text        NOT NULL,
  type_key      text        NOT NULL,
  type_version  integer     NOT NULL CHECK (type_version >= 1),
  created_by    text        NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY (tenant_id, seri_item_id) REFERENCES item_serials (tenant_id, seri_item_id),
  UNIQUE (tenant_id, seri_item_id, doc_ref, line_key, transition)
);
CREATE INDEX IF NOT EXISTS item_serial_lines_serial_idx ON item_serial_lines (tenant_id, seri_item_id, id);
CREATE INDEX IF NOT EXISTS item_serial_lines_doc_idx ON item_serial_lines (tenant_id, doc_ref, line_key);
COMMENT ON TABLE item_serial_lines IS 'Truy vết đơn vị ↔ dòng chứng từ (0025, ADR-0017 D6): một dòng / (serial, chứng từ, dòng, chuyển). Chỉ thêm. Trạng thái hiện tại = to_state dòng mới nhất.';

CREATE OR REPLACE FUNCTION bizcity_item_serial_lines_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'item_serial_lines chỉ thêm, không sửa / xoá — đảo bằng bước mới (ADR-0017 D6)' USING ERRCODE = 'check_violation';
END $$;
DROP TRIGGER IF EXISTS item_serial_lines_append_only ON item_serial_lines;
CREATE TRIGGER item_serial_lines_append_only BEFORE UPDATE OR DELETE ON item_serial_lines
  FOR EACH ROW WHEN (current_setting('bizcity.purge', true) IS DISTINCT FROM 'on') EXECUTE FUNCTION bizcity_item_serial_lines_append_only();

ALTER TABLE item_serials ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_serials FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON item_serials;
CREATE POLICY tenant_isolation ON item_serials USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
ALTER TABLE item_serial_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE item_serial_lines FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_isolation ON item_serial_lines;
CREATE POLICY tenant_isolation ON item_serial_lines USING (bizcity_tenant_visible(tenant_id)) WITH CHECK (bizcity_tenant_visible(tenant_id));
