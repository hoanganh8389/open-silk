-- [2026-12-25 11:45 AM Johnny Chu - Chu Hoàng Anh] L-ENTITY-GACH-NGANG — trả ràng buộc khoá thực thể về khuôn cũ (module không gạch ngang).
-- Hỏng nếu đã có dòng của thực thể thuộc module có gạch ngang: chuyển / xoá các dòng đó trước (entity_activities chỉ thêm ⇒ cần bizcity.purge = on).
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES ('entity_activities', 'entity_type'), ('entity_field_values', 'entity_type'), ('import_jobs', 'entity_key')) AS v(bang, cot) LOOP
    IF to_regclass(r.bang) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', r.bang, r.bang || '_' || r.cot || '_check');
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I CHECK (%I ~ %L)', r.bang, r.bang || '_' || r.cot || '_check', r.cot, '^[a-z][a-z0-9]*\.[a-z][a-z0-9-]*$');
    END IF;
  END LOOP;
END $$;
