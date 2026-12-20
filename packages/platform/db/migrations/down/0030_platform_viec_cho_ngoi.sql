-- [2026-12-20 11:20 PM Johnny Chu - Chu Hoàng Anh] L1-07 (ADR-0022) — việc giao theo ghế không có người nhận nên không giữ được ở khuôn cũ.
DELETE FROM entity_tasks WHERE assignee_user_id IS NULL;
DROP INDEX IF EXISTS entity_tasks_seat_idx;
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_assignee_chk;
ALTER TABLE entity_tasks ALTER COLUMN assignee_user_id SET NOT NULL;
ALTER TABLE entity_tasks DROP COLUMN IF EXISTS due_at, DROP COLUMN IF EXISTS seat_scope_id, DROP COLUMN IF EXISTS seat_scope_type, DROP COLUMN IF EXISTS seat_tenant_role_id, DROP COLUMN IF EXISTS seat_role;
