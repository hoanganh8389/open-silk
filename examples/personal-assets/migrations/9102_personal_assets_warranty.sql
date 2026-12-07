-- [2026-12-03 08:00 PM Johnny Chu - Chu Hoàng Anh] DX-P0-C — follow-up request "thêm ngày hết hạn bảo hành + lọc tài sản sắp hết bảo hành": ADDITIVE only.
-- New nullable column (existing assets keep every value; no backfill, no rewrite); 9101 is not edited.
ALTER TABLE pa_assets ADD COLUMN IF NOT EXISTS warranty_until date;
CREATE INDEX IF NOT EXISTS pa_assets_tenant_warranty ON pa_assets (tenant_id, warranty_until) WHERE warranty_until IS NOT NULL;
COMMENT ON COLUMN pa_assets.warranty_until IS 'Warranty end date (optional). "Expiring soon" = from today to today + 30 days (scope.json revision 2).';
