-- [2026-12-20 09:50 PM Johnny Chu - Chu Hoàng Anh] L1-04 (ADR-0021 D3)
ALTER TABLE user_role_assignments DROP CONSTRAINT IF EXISTS user_role_assignments_amount_chk;
ALTER TABLE user_role_assignments DROP COLUMN IF EXISTS amount_max;
