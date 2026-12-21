-- [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024 bổ sung) — bỏ cột carry_*: việc giữ phần còn lại ở lại như việc thường của ghế (đóng tay được); chữ ký và mã chuyển tiếp trong workspace_decisions còn nguyên.
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_carry_chk;
DROP INDEX IF EXISTS entity_tasks_carry_open_uq;
DROP INDEX IF EXISTS entity_tasks_carry_duty_idx;
DROP INDEX IF EXISTS entity_tasks_carry_run_idx;
ALTER TABLE entity_tasks DROP COLUMN IF EXISTS carry_duty_id, DROP COLUMN IF EXISTS carry_run_id, DROP COLUMN IF EXISTS carry_codes, DROP COLUMN IF EXISTS carry_reason;
