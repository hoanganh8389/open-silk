-- [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3) — hạn mức duyệt theo từng lần gán.
-- =============================================================================
-- 0029 user_role_assignments.amount_max
--   NULL = không giới hạn thêm (như trước). Chỉ áp cho quyền có operation 'approve' (bộ tính quyết). Chỉ thêm cột, không đổi dữ liệu cũ.
-- =============================================================================
ALTER TABLE user_role_assignments ADD COLUMN IF NOT EXISTS amount_max numeric;
ALTER TABLE user_role_assignments DROP CONSTRAINT IF EXISTS user_role_assignments_amount_chk;
ALTER TABLE user_role_assignments ADD CONSTRAINT user_role_assignments_amount_chk CHECK (amount_max IS NULL OR amount_max > 0);
COMMENT ON COLUMN user_role_assignments.amount_max IS 'Hạn mức duyệt của lần gán (0029); NULL = không giới hạn thêm.';
