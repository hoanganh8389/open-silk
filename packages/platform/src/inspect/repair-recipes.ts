// @bizcity-layer P observability
// [2026-12-03 10:33 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 2 — recipe sửa của lõi (EXPERIMENTAL). Nạp tệp này ⇒ khai recipe; app chọn nạp.
import { defineRepairRecipe } from './repair.js';
import { forgetTenantModules } from '../core/module-registry.js';

/** F1: đệm "phân hệ tắt" của MỘT đơn vị lệch CSDL ⇒ xoá mục đệm của đơn vị đó; lần đọc sau nạp lại từ tenant_modules. Không đụng dữ liệu nghiệp vụ. */
export const refreshDisabledModulesCache = defineRepairRecipe({
  id: 'core.modules.refresh-disabled-cache', version: 1, owner: 'platform', risk: 'F1',
  title: 'Làm mới đệm phân hệ tắt của một đơn vị',
  matchChecks: ['MODULES_CACHE_FRESH'], layer: 'L1',
  mutates: ['cache:core.modules.disabled'], permission: 'conformance:run',
  knowledge: ['core.L-11', 'core.L-119'],
  async apply({ tenantId }) { forgetTenantModules(tenantId); },
});
