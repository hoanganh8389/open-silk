// @bizcity-layer P audit
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 10:24 PM Johnny Chu - Chu Hoàng Anh] INIT — khởi tạo Bizcity Core Framework: sổ cái chỉ thêm, cửa nạp sự việc, CANON, hợp đồng, bộ kiểm chuẩn.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-10-30 11:27 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — bằng chứng chỉ thêm, chuỗi băm theo đơn vị, biên nhận (PHASES 2.6).
// [2026-10-30 07:46 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — transactional outbox, subscriber, đồng hồ, correlation_id.
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/core/audit.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-01 04:13 PM Johnny Chu - Chu Hoàng Anh] ADR-0010 — OpenTelemetry từ lõi (PHASE-018 W5): span ở khớp nối Platform + cổng Kernel, lọc thuộc tính, traceparent qua outbox
/**
 * Bằng chứng thao tác (bizcity_evidence@1) trên bảng audit_logs.
 *   writeEvidence()  runtime action gọi (core/actions.ts): đủ trường bằng chứng, trả biên nhận { evidenceId, hash, at }.
 *   writeAudit()     cách cũ, service gọi tay sau thao tác ghi (thêm, sửa, xoá, khoá kỳ…) — vẫn vào chuỗi băm.
 * Chuỗi băm (chain_seq, prev_hash, hash) và lớp chỉ thêm do trigger CSDL lo (migration 0036): không ai sửa, xoá được dòng đã ghi.
 * trace_id (migration 0047, ADR-0010): mã trace của yêu cầu — nối bằng chứng với trace / log; quan sát, không thuộc chuỗi băm.
 */
import type { AuthzRecord } from './authz/types.js';
import type { Db } from '../db/client.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { currentRequest } from './request-context.js';
import { currentTraceId } from './tracing.js';

// [2026-11-04 09:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 8b: bối cảnh action (AsyncLocalStorage) để writeAudit trong action ghi vào ghi chú bằng chứng (ACTION §4.4)
/**
 * Dòng nhật ký nghiệp vụ gom trong một action ghi, đưa vào `changes.notes.audit[]` của bằng chứng thay vì chèn audit_logs thứ hai.
 * @bizcity-role CTR TRS
 */
export interface AuditNote { action: string; objectType: string; objectId?: string; before?: unknown; after?: unknown }
/**
 * Per-action async-local scope that collects audit notes written during a write action so they land in the evidence record instead of extra `audit_logs` rows.
 * @bizcity-role CTR TRS
 */
export interface ActionScope {
  audit: AuditNote[];
  // [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 (ADR-0021 D5)
  /** Decisions taken on stored documents during this action; written to the evidence as `after_data.authz`. */
  authz?: AuthzRecord[];
}
const scopeStorage = new AsyncLocalStorage<ActionScope>();
/**
 * Return the `ActionScope` of the action currently running in this async context, or `undefined` outside an action.
 * @bizcity-role TRS RNT
 */
export const currentActionScope = (): ActionScope | undefined => scopeStorage.getStore();
/**
 * Run `fn` with `scope` as the current `ActionScope` (AsyncLocalStorage) so `writeAudit` calls inside it are collected as notes.
 * @bizcity-role TRS RNT
 */
export const runInActionScope = <T>(scope: ActionScope, fn: () => Promise<T>): Promise<T> => scopeStorage.run(scope, fn);

/**
 * Business audit entry: tenant, actor, action, object type/id and optional before/after snapshots, as accepted by `writeAudit`.
 * @bizcity-role CTR TRS
 */
export interface AuditEntry {
  tenantId: string;
  actor: string;
  action: string;
  objectType: string;
  objectId?: string;
  before?: unknown;
  after?: unknown;
}

// [2026-11-04 09:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 8b: sổ "nhật ký có người đọc" (ACTION §4.4)
/**
 * Tên nhật ký nghiệp vụ có chỗ đọc theo tên trong mã — trong action vẫn ghi dòng audit_logs riêng. `action` có thể là mẫu
 * `*.hậu-tố`. Thêm mục = có chỗ đọc mới, kèm dòng ở bảng ACTION §4.4 (SC-AUDIT-1 kiểm).
 * @bizcity-role TRS
 */
export const AUDIT_KEEP: ReadonlyArray<{ action: string; objectType?: string }> = [
  { action: 'costing.fill' }, // closing.service: phát hiện kết chuyển lỗi thời
  { action: '*.update', objectType: 'source_document' }, // document.repository: người sửa cuối của chứng từ
  { action: 'settings.item-auto-create' }, // catalog-rules.routes: người và lý do đổi lần cuối
  // [2026-11-09 08:50 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 — S004-15a: ledger.diagnostics ghép dòng mức ứng dụng với dòng của trigger 0089 theo _txid
  { action: 'ledger.entry.header_update' }, // ledger.diagnostics: LEDGER_HEADER_EDIT_UNATTRIBUTED
];

/**
 * Check whether an audit entry matches `AUDIT_KEEP` (exact action or `*suffix` pattern, optional object type) and must still be written as its own `audit_logs` row.
 * @bizcity-role TRS
 */
export function isAuditKept(e: Pick<AuditEntry, 'action' | 'objectType'>): boolean {
  return AUDIT_KEEP.some((k) => (k.action.startsWith('*') ? e.action.endsWith(k.action.slice(1)) : e.action === k.action) && (k.objectType === undefined || k.objectType === e.objectType));
}

/**
 * Trong action ghi: tên ngoài sổ → ghi chú của bằng chứng (notes.audit[]), không chèn dòng. Ngoài action: như cũ.
 * @bizcity-role TRS DAT
 */
export async function writeAudit(trx: Db, e: AuditEntry): Promise<void> {
  const scope = currentActionScope();
  if (scope && !isAuditKept(e)) {
    scope.audit.push({ action: e.action, objectType: e.objectType, objectId: e.objectId, before: e.before, after: e.after });
    return;
  }
  await insertAudit(trx, e);
}

async function insertAudit(trx: Db, e: AuditEntry): Promise<void> {
  await trx
    .insertInto('audit_logs')
    .values({
      tenant_id: e.tenantId,
      actor: e.actor,
      action: e.action,
      object_type: e.objectType,
      object_id: e.objectId ?? null,
      request_id: currentRequest()?.requestId ?? null,
      correlation_id: currentRequest()?.correlationId ?? null,
      trace_id: currentTraceId() ?? null,
      before_data: e.before === undefined ? null : JSON.stringify(e.before),
      after_data: e.after === undefined ? null : JSON.stringify(e.after),
    })
    .execute();
}

/**
 * Evidence record for one action call: an `AuditEntry` plus actor kind, delegation, module, request/correlation ids, idempotency key, input hash and result code.
 * @bizcity-role CTR TRS
 */
export interface EvidenceEntry extends AuditEntry {
  actorKind: 'user' | 'apikey' | 'ai' | 'system';
  actorVia?: string;
  onBehalfOf?: string;
  moduleId?: string;
  subject?: string;
  requestId?: string;
  /** Nối nhiều yêu cầu của một việc (X-Correlation-Id; mặc định lấy từ ngữ cảnh yêu cầu). */
  correlationId?: string;
  idempotencyKey?: string;
  inputHash?: string;
  result: { ok: true } | { ok: false; code: string };
}

/**
 * Biên nhận trả trong meta.receipt: giữ lại để hỏi GET /api/v1/evidence/:id và kiểm hash.
 * @bizcity-role CTR TRS
 */
export interface EvidenceReceipt {
  evidenceId: string;
  hash: string;
  at: string;
}

/**
 * Insert one evidence row into `audit_logs` (filling request, correlation and trace ids from context) and return its receipt: id, hash and ISO timestamp.
 * @bizcity-role TRS DAT
 */
export async function writeEvidence(trx: Db, e: EvidenceEntry): Promise<EvidenceReceipt> {
  const row = await trx
    .insertInto('audit_logs')
    .values({
      tenant_id: e.tenantId,
      actor: e.actor,
      actor_kind: e.actorKind,
      actor_via: e.actorVia ?? null,
      on_behalf_of: e.onBehalfOf ?? null,
      action: e.action,
      module_id: e.moduleId ?? null,
      object_type: e.objectType,
      object_id: e.objectId ?? null,
      subject: e.subject ?? null,
      request_id: e.requestId ?? currentRequest()?.requestId ?? null,
      correlation_id: e.correlationId ?? currentRequest()?.correlationId ?? null,
      trace_id: currentTraceId() ?? null,
      idempotency_key: e.idempotencyKey ?? null,
      input_hash: e.inputHash ?? null,
      result_ok: e.result.ok,
      result_code: e.result.ok ? null : e.result.code,
      before_data: e.before === undefined ? null : JSON.stringify(e.before),
      after_data: e.after === undefined ? null : JSON.stringify(e.after),
    })
    .returning(['id', 'hash', 'created_at'])
    .executeTakeFirstOrThrow();
  return { evidenceId: row.id, hash: row.hash ?? '', at: new Date(row.created_at).toISOString() };
}
