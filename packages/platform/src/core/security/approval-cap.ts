// @bizcity-layer P permissions
// [2026-12-20 10:01 PM Johnny Chu - Chu Hoàng Anh] L1-04 (chủ chốt 2026-12-20) — người bị giới hạn hạn mức không cấp được quyền duyệt lớn hơn hạn mức của mình, qua bất kỳ đường nào
import type { Db } from '../../db/client.js';
import { listModulePermissions } from '../auth.js';
import { buildCatalog, codePermissions } from '../authz/catalog.js';
import { approvalLimit } from '../authz/engine.js';
import { loadAuthzSnapshot } from '../authz/store.js';
import { ERROR_CODES } from '@bizcity/contracts';
import { AppError } from '../errors.js';

/**
 * Refuse when the grantor's own approval limit on one of `permissions` is lower than the limit being granted (`amount`; `null` = unlimited).
 * A grantor who holds the permission without a limit (for example through an approving primary role) may grant anything.
 * @bizcity-role GRD
 */
export async function assertApprovalCap(tx: Db, tenantId: string, grantorId: string, permissions: Iterable<string>, amount: number | null, what: string): Promise<void> {
  const approve = new Set(listModulePermissions().filter((p) => p.operation === 'approve').map((p) => p.key));
  const asked = [...permissions].filter((p) => approve.has(p));
  if (!asked.length) return;
  const snap = await loadAuthzSnapshot(tx, tenantId, grantorId);
  const catalog = buildCatalog(codePermissions());
  for (const permission of asked) {
    const cap = approvalLimit({ principal: { kind: 'user', id: grantorId }, permission, now: new Date(), authzVersion: snap.authzVersion, catalog, assignments: snap.assignments, roles: snap.roles });
    if (cap != null && (amount == null || amount > cap)) {
      throw new AppError(ERROR_CODES.FORBIDDEN, `${what}: hạn mức duyệt ${permission} của bạn là ${cap} — chỉ cấp được tới số đó (ghi amountMax), không cấp không giới hạn`, 403,
        { reason: 'AUTHZ_ROLE_EXCEEDS_GRANTOR', permission, amountMax: cap });
    }
  }
}
