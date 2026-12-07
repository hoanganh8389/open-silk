-- [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2b — mặt hàng trỏ về LOẠI vật phẩm (bizcity_item_lifecycle@1, chủ chốt 2026-12-05: không bảng mới, chỉ thêm cột).
--   Khai báo loại sống ở registry trong tiến trình (core/item-types.ts) nạp từ cấu hình / module; CSDL chỉ giữ CON TRỎ: khoá loại + phiên bản đã dùng (R-STD-UIF-8: bản cũ vẫn đọc được).
--   Additive, nullable, không khoá ngoại (loại là cấu hình, không phải dòng bảng) ⇒ không thêm bảng, không thêm chỉ mục, không đụng LEAN-1…5.
--   Nguồn migration `catalog-item` (dải 0910–0919). Mặt hàng cũ để trống = chưa gán loại.
ALTER TABLE cc_items ADD COLUMN IF NOT EXISTS type_key     text;
ALTER TABLE cc_items ADD COLUMN IF NOT EXISTS type_version integer;
ALTER TABLE cc_items DROP CONSTRAINT IF EXISTS cc_items_type_key_form;
ALTER TABLE cc_items ADD CONSTRAINT cc_items_type_key_form CHECK (type_key IS NULL OR type_key ~ '^[a-z][a-z0-9_]{1,39}(\.[a-z][a-z0-9_]{1,39}){0,3}$');
ALTER TABLE cc_items DROP CONSTRAINT IF EXISTS cc_items_type_pair;
ALTER TABLE cc_items ADD CONSTRAINT cc_items_type_pair CHECK ((type_key IS NULL) = (type_version IS NULL) AND (type_version IS NULL OR type_version >= 1));
COMMENT ON COLUMN cc_items.type_key IS 'Khoá loại vật phẩm (UIF, ví dụ retail.display_equipment) — trỏ registry loại trong tiến trình, không phải khoá ngoại. Đổi được khi mặt hàng còn nháp.';
COMMENT ON COLUMN cc_items.type_version IS 'Phiên bản loại đã gán lúc gán (R-STD-UIF-8): loại nâng phiên bản sau đó không đổi mặt hàng này; chứng từ ghi lại cùng cặp (type_key, type_version).';
