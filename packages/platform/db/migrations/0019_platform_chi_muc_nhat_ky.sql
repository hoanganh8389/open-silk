-- [2026-12-03 10:35 PM Johnny Chu - Chu Hoàng Anh] SYNC-PULL-3 — chỉ mục cho feed theo vị trí giao dịch (SYNC-PULL-2, #271).
-- Feed đọc sync_changelog theo (tenant_id, axis) rồi lọc + sắp theo (txid, id); vị trí đã chốt cao nhất = ORDER BY txid DESC, id DESC LIMIT 1;
-- kiểm con trỏ = (tenant_id, axis, txid, id) bằng nhau. Chỉ mục cũ (tenant_id, axis, id) của 0018 không còn câu nào dùng ⇒ bỏ (đỡ ghi).
-- Chạy lại vô hại. Không cấp quyền cho vai của app (R-PLAT-1).
CREATE INDEX IF NOT EXISTS sync_changelog_pos_idx ON sync_changelog (tenant_id, axis, txid, id);
DROP INDEX IF EXISTS sync_changelog_axis_idx;
