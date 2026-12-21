-- [2026-12-21 09:05 AM Johnny Chu - Chu Hoàng Anh] L1-08 (ADR-0022) — việc giao cho ghế mang sẵn vai nhận khi quá hạn; quét ghi nơi đã chuyển tới. Mở rộng, chạy lại vô hại.
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS escalate_role text;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS escalate_tenant_role_id bigint;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS escalated_at timestamptz;
ALTER TABLE entity_tasks ADD COLUMN IF NOT EXISTS escalated_level text;
ALTER TABLE entity_tasks DROP CONSTRAINT IF EXISTS entity_tasks_escalate_chk;
ALTER TABLE entity_tasks ADD CONSTRAINT entity_tasks_escalate_chk CHECK (
  ((escalate_role IS NULL) AND (escalate_tenant_role_id IS NULL) AND escalated_at IS NULL AND escalated_level IS NULL)
  OR (seat_scope_type IS NOT NULL AND ((escalate_role IS NULL) <> (escalate_tenant_role_id IS NULL)) AND ((escalated_at IS NULL) = (escalated_level IS NULL))));
CREATE INDEX IF NOT EXISTS entity_tasks_escalate_idx ON entity_tasks (tenant_id, due_at) WHERE escalated_at IS NULL AND status = 'open' AND (escalate_role IS NOT NULL OR escalate_tenant_role_id IS NOT NULL);
