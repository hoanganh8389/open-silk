-- [2026-12-21 07:32 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — bỏ nghĩa vụ, lượt kiểm, quyết định chốt và phần nhận việc / bàn giao: MẤT mọi chữ ký chốt của bàn làm việc (biên nhận trong audit_logs còn).
-- Việc sinh từ nghĩa vụ bị xoá cùng nghĩa vụ; việc thường giữ nguyên.
DELETE FROM entity_tasks WHERE duty_id IS NOT NULL OR ref LIKE 'core.duty:%';
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_claim_chk;
DROP INDEX IF EXISTS entity_tasks_duty_uq;
DROP INDEX IF EXISTS entity_tasks_duty_fk_idx;
DROP INDEX IF EXISTS entity_tasks_handover_idx;
ALTER TABLE entity_tasks DROP COLUMN IF EXISTS duty_id, DROP COLUMN IF EXISTS version, DROP COLUMN IF EXISTS claimed_by_user_id, DROP COLUMN IF EXISTS claimed_seat, DROP COLUMN IF EXISTS claimed_at,
  DROP COLUMN IF EXISTS handover_to_user_id, DROP COLUMN IF EXISTS handover_reason, DROP COLUMN IF EXISTS handover_at;
DROP TABLE IF EXISTS workspace_decisions;
DROP TABLE IF EXISTS workspace_check_runs;
DROP TABLE IF EXISTS workspace_duties;
DROP FUNCTION IF EXISTS bizcity_workspace_append_only();
