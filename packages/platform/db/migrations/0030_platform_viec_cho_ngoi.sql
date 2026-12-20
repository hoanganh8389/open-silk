-- [2026-12-20 11:20 PM Johnny Chu - Chu Hoàng Anh] L1-07 (ADR-0022, B-lite Δ4) — việc giao cho "vai trò @ phạm vi" (ghế) thay vì một người, và hạn theo giờ.
-- Mở rộng, chạy lại vô hại. Không bảng vị trí: ai giữ ghế tính từ user_role_assignments lúc đọc.
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS seat_role text;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS seat_tenant_role_id bigint;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS seat_scope_type text;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS seat_scope_id bigint;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS due_at timestamptz;
ALTER TABLE entity_tasks ALTER COLUMN assignee_user_id DROP NOT NULL;
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_assignee_chk;
ALTER TABLE entity_tasks ADD CONSTRAINT entity_tasks_assignee_chk CHECK (
  CASE WHEN seat_scope_type IS NULL
    THEN assignee_user_id IS NOT NULL AND seat_role IS NULL AND seat_tenant_role_id IS NULL AND seat_scope_id IS NULL
    ELSE assignee_user_id IS NULL AND (seat_role IS NULL) <> (seat_tenant_role_id IS NULL)
      AND seat_scope_type IN ('tenant', 'branch', 'warehouse', 'org_unit') AND (seat_scope_type = 'tenant') = (seat_scope_id IS NULL)
  END);
CREATE INDEX IF NOT EXISTS entity_tasks_seat_idx ON entity_tasks (tenant_id, status, due_date) WHERE seat_scope_type IS NOT NULL;
