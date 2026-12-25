-- [2026-12-25 11:45 AM Johnny Chu - Chu Hoàng Anh] L-ENTITY-GACH-NGANG — khoá thực thể có gạch ngang ở tên module (vd `tra-cuu.ho-so`).
-- =============================================================================
-- 0035 nới ràng buộc khoá thực thể cho khớp KEY_RE của defineEntity `^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$`:
--   entity_activities.entity_type (0009), entity_field_values.entity_type (0008), import_jobs.entity_key (0020).
--   Trước đây phần module không cho gạch ngang ⇒ khai thực thể qua, ghi nhật ký / giao việc / nhập nền mới hỏng 500 (check_violation).
-- Chỉ nới, không đổi dòng cũ (mọi giá trị cũ vẫn khớp khuôn mới). Bảng nào chưa có (app hoãn 0008 / 0009 / 0020) thì bỏ qua; chạy lại vô hại.
-- =============================================================================
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES ('entity_activities', 'entity_type'), ('entity_field_values', 'entity_type'), ('import_jobs', 'entity_key')) AS v(bang, cot) LOOP
    IF to_regclass(r.bang) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', r.bang, r.bang || '_' || r.cot || '_check');
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I ~ %L)', r.bang, r.bang || '_' || r.cot || '_check', r.cot, '^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]*$');
    END IF;
  END LOOP;
END $$;
