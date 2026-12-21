-- [2026-12-21 09:05 AM Johnny Chu - Chu Hoàng Anh] L1-08 (ADR-0022)
DROP INDEX IF EXISTS entity_tasks_escalate_idx;
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_escalate_chk;
ALTER TABLE entity_tasks DROP COLUMN IF EXISTS escalated_level, DROP COLUMN IF EXISTS escalated_at, DROP COLUMN IF EXISTS escalate_tenant_role_id, DROP COLUMN IF EXISTS escalate_role;
