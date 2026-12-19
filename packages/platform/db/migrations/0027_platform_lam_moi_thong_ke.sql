-- [2026-12-19 03:20 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R (ADR-0020, chủ duyệt 2026-12-19) — làm mới thống kê bảng sau lần nhập lớn.
-- =============================================================================
-- 0027 bizcity_refresh_stats(regclass)
--   Vai chạy của app (ADR-0013) không làm chủ bảng; trên Postgres 16 nó gọi ANALYZE chỉ nhận WARNING "permission denied … skipping it" và
--   KHÔNG làm gì. Sau lần nhập nhiều dòng, kế hoạch truy vấn dựa trên thống kê cũ (danh sách đọc + sắp cả đơn vị) tới khi autovacuum chạy.
--   Hàm này chạy ANALYZE với quyền của chủ hàm (người chạy migration), chỉ cho bảng thường / bảng phân vùng ở schema public hoặc mod_*.
--   Trả 'analyzed' khi đã làm; 'not_owner' khi chủ hàm cũng không có quyền ANALYZE bảng đó (vd bảng module thuộc mod_<khoá>_owner) — không
--   giả vờ đã làm. Đối tượng khác ⇒ lỗi 42501. Không đọc / trả dữ liệu dòng nào. Lõi gọi sau lần nhập ≥ 1 000 dòng (entity import / import-start).
--   Chạy lại được (CREATE OR REPLACE). Đảo: down/0027_platform_lam_moi_thong_ke.sql.
-- =============================================================================
CREATE OR REPLACE FUNCTION bizcity_refresh_stats(rel regclass) RETURNS text
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog
AS $fn$
DECLARE
  kind "char";
  nsp name;
  owner oid;
BEGIN
  SELECT c.relkind, n.nspname, c.relowner INTO kind, nsp, owner
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE c.oid = rel;
  IF NOT FOUND OR kind NOT IN ('r', 'p') OR NOT (nsp = 'public' OR nsp LIKE 'mod\_%') THEN
    RAISE EXCEPTION 'bizcity_refresh_stats: % is not an allowed table', rel USING ERRCODE = '42501';
  END IF;
  IF NOT (
    (SELECT r.rolsuper FROM pg_roles r WHERE r.rolname = current_user)
    OR pg_has_role(current_user, owner, 'USAGE')
    OR pg_has_role(current_user, (SELECT d.datdba FROM pg_database d WHERE d.datname = current_database()), 'USAGE')
  ) THEN
    RETURN 'not_owner';
  END IF;
  EXECUTE format('ANALYZE %s', rel);
  RETURN 'analyzed';
END
$fn$;
REVOKE ALL ON FUNCTION bizcity_refresh_stats(regclass) FROM PUBLIC;
COMMENT ON FUNCTION bizcity_refresh_stats(regclass) IS 'ANALYZE một bảng public / mod_* bằng quyền chủ hàm (0027, ADR-0020); vai chạy của app nhận EXECUTE qua quyền mặc định (ADR-0013).';
