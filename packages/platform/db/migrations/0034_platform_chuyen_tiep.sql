-- [2026-12-21 10:09 PM Johnny Chu - Chu Hoàng Anh] BA-1 (ADR-0024 bổ sung) — phần còn lại của một nghĩa vụ ký có chuyển tiếp là một việc của ghế, có hạn mới và người nhận.
-- =============================================================================
-- 0034 cột carry_* của entity_tasks
--   carry_duty_id  nghĩa vụ gốc · carry_run_id  lượt kiểm sinh ra phần còn lại · carry_codes  các mã chênh · carry_reason  lý do
--   Việc này nhận, bàn giao, quá hạn, leo thang như mọi việc của ghế; đóng bằng kiểm lại, không đóng tay. Mỗi nghĩa vụ nhiều nhất một việc còn lại đang mở.
-- Mở rộng, chạy lại vô hại. Không đổi dòng dữ liệu cũ.
-- =============================================================================
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS carry_duty_id bigint REFERENCES workspace_duties(id);
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS carry_run_id bigint REFERENCES workspace_check_runs(id);
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS carry_codes text[];
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS carry_reason text;
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_carry_chk;
ALTER TABLE entity_tasks ADD CONSTRAINT entity_tasks_carry_chk CHECK (
  (carry_duty_id IS NULL AND carry_run_id IS NULL AND carry_codes IS NULL AND carry_reason IS NULL)
  OR (carry_duty_id IS NOT NULL AND carry_run_id IS NOT NULL AND carry_codes IS NOT NULL AND cardinality(carry_codes) > 0 AND carry_reason IS NOT NULL AND length(btrim(carry_reason)) >= 3
      AND duty_id IS NULL AND seat_scope_type IS NOT NULL AND due_at IS NOT NULL));
CREATE UNIQUE INDEX IF NOT EXISTS entity_tasks_carry_open_uq ON entity_tasks (carry_duty_id) WHERE carry_duty_id IS NOT NULL AND status = 'open';
CREATE INDEX IF NOT EXISTS entity_tasks_carry_duty_idx ON entity_tasks (carry_duty_id);
CREATE INDEX IF NOT EXISTS entity_tasks_carry_run_idx ON entity_tasks (carry_run_id);

COMMENT ON COLUMN entity_tasks.carry_duty_id IS 'Nghĩa vụ mà việc này giữ phần còn lại khi ký có chuyển tiếp (0034, ADR-0024).';
