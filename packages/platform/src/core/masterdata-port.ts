// @bizcity-layer P core/ports
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 12:55 AM Johnny Chu - Chu Hoàng Anh] S004-W2-9 (ADR-0001 D5, B-15) — cổng MASTERDATA: lõi hỏi CHỦ danh mục (open-ketoan) về cây đơn vị / kho
//   thay cho SQL đọc thẳng `branches` / `warehouses`. Cùng tiến trình (ngoài tiến trình: API + changefeed của chủ). Khác `entity_links` (lane T):
//   cổng này TRA danh mục của chủ; entity_links ÁNH XẠ ID xuyên instance (LANES §3).
//   Chỉ khai hàm đã có người gọi (R-PLAT-3): `orgScopes` cho phạm vi vai. `resolveItem` / `resolveEntity` (ADR-0001 D5) thêm khi có chỗ gọi.
import type { Db } from '../db/client.js';
import { definePort, findPort } from './ports.js';

/**
 * Định danh (bigint dạng chuỗi) cần tra, theo loại phạm vi của lần gán vai.
 * @bizcity-role CTR GRD
 */
export interface OrgScopeIds { branch: readonly string[]; warehouse: readonly string[]; orgUnit: readonly string[] }

/**
 * Kết quả tra; định danh không có ở chủ thì KHÔNG có khoá (lõi coi là không cấp phạm vi đó).
 * @bizcity-role CTR GRD
 */
export interface OrgScopeInfo {
  /** `path` (optional): unit path of the branch (joined by `\`); lets a task escalate up the unit tree. */
  branch: Record<string, { code: string; path?: string }>;
  warehouse: Record<string, { branchId: string; branchCode: string }>;
  /** `path` nối bằng `\` (ORG_PATH_SEP của bộ máy quyền); `branchIds` / `branchCodes`: chính nút + mọi chi nhánh trong cây con. */
  orgUnit: Record<string, { code: string; path: string; branchIds: string[]; branchCodes: string[] }>;
}

/**
 * Master-data port contract: `orgScopes()` resolves branch, warehouse and org-unit ids into scope info.
 * @bizcity-role CTR INT GRD
 */
export interface MasterdataPort {
  orgScopes(ids: OrgScopeIds): Promise<OrgScopeInfo>;
}

/**
 * Port `masterdata` through which an app resolves org-scope ids (branches, warehouses, org units) for authorization.
 * @bizcity-role INT GRD
 */
export const MASTERDATA = definePort<MasterdataPort>('masterdata');

/**
 * Cổng cho mã lõi chạy ngoài action (bộ máy quyền): chỉ đọc. Chưa có nhà cấp ⇒ undefined — nơi gọi phải ĐÓNG (không cấp phạm vi).
 * @bizcity-role INT GRD
 */
export function masterdataFor(conn: Db, tenantId: string, actionId: string): MasterdataPort | undefined {
  return findPort<MasterdataPort>(MASTERDATA.name, { tx: conn, auth: undefined, tenantId, actionId, effect: 'read', dryRun: false });
}

/**
 * Empty `OrgScopeInfo` (no branches, warehouses or org units resolved), used when no master-data provider is available.
 * @bizcity-role GRD
 */
export const EMPTY_ORG_SCOPES: OrgScopeInfo = { branch: {}, warehouse: {}, orgUnit: {} };
