// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 11:33 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 §3b luật 3 — đối soát tiền trên chứng từ ĐÃ ghi: lỗi vào danh sách việc cần sửa (việc có hạn giao người lập,
// hiện ở "Việc của tôi") + một dòng Hoạt động trên chứng từ; không chỉ nằm trong log. Không bảng mới: dùng entity_tasks (0010) và document_activities (0005).
/**
 *   core.money.audit         (đọc)  kiểm Σ dòng = tổng trên chứng từ đã ghi của một loại ⇒ danh sách lỗi đủ trường §3b (chứng từ, link, lệch, cách sửa)
 *   core.money.audit-record  (ghi)  như trên, rồi mỗi lỗi: một việc "Sửa lệch tiền" giao người lập + thông báo + dòng Hoạt động; chạy lại không tạo trùng
 * Dòng tiền lấy từ nguồn app khai bằng registerDocumentLines(type, provider). Chứng từ đã huỷ / lưu trữ không kiểm.
 */
import { z } from 'zod';
import { sql, type Kysely } from 'kysely';
import { currencyDigits, normalizeDecimal } from '@bizcity/contracts';
import { defineAction } from '../core/actions.js';
import type { Db } from '../db/client.js';
import { documentType } from '../core/document-spine.js';
import { AppError, Errors } from '../core/errors.js';
import { assertLinesTotal, docLink, documentLinesProvider } from '../core/money-invariants.js';
import { sendNotification } from '../core/notify.js';
import { activeUsers } from './mentions.js';

const any = (tx: unknown) => tx as Kysely<any>;

/**
 * One money mismatch found by `auditDocumentTotals`: document ref, number and link, violated rule, message, expected/actual/diff amounts, creator and details.
 * @bizcity-role CTR TRS
 */
export interface MoneyAuditFinding {
  docRef: string; docNo: string; link: string; rule: string; message: string;
  expected?: string; actual?: string; diff?: string; createdBy: string; details: Record<string, unknown>;
}

/**
 * Kiểm các chứng từ của một loại (theo doc_ref tăng dần, sau `after`, tối đa `limit`). Trả số đã kiểm + lỗi + con trỏ lượt sau.
 * @bizcity-role TRS GRD
 */
export async function auditDocumentTotals(tx: Db, tenantId: string, opts: { type: string; limit?: number; after?: string }): Promise<{ checked: number; findings: MoneyAuditFinding[]; next: string | null }> {
  const t = documentType(opts.type);
  const provider = documentLinesProvider(opts.type);
  if (!provider) throw Errors.validation(`Loại ${opts.type} chưa khai nguồn dòng tiền — app gọi registerDocumentLines('${opts.type}', …) trước khi đối soát`, { field: 'type' });
  const limit = Math.min(Math.max(opts.limit ?? 500, 1), 2000);
  let q = any(tx).selectFrom('business_documents').select(['doc_ref', 'doc_no', 'total', 'total_fc', 'currency', 'created_by'])
    .where('tenant_id', '=', tenantId).where('doc_type', '=', opts.type).where('archived_at', 'is', null).where('status', '<>', 'cancelled');
  if (opts.after) q = q.where('doc_ref', '>', opts.after);
  const docs = await q.orderBy('doc_ref').limit(limit + 1).execute() as { doc_ref: string; doc_no: string; total: string; total_fc: string | null; currency: string; created_by: string }[];
  const page = docs.slice(0, limit);
  const lines = await provider(tx, tenantId, page.map((d) => d.doc_ref));
  const findings: MoneyAuditFinding[] = [];
  for (const d of page) {
    const ls = lines.get(d.doc_ref);
    if (!ls) continue;
    try {
      assertLinesTotal({ docRef: d.doc_ref, docNo: d.doc_no, label: t.label }, normalizeDecimal(String(d.total_fc ?? d.total)), ls, { scale: currencyDigits(d.currency), field: d.total_fc == null ? 'total' : 'totalFc' });
    } catch (e) {
      const det = (e as AppError).details as Record<string, unknown> | undefined;
      if (!(e instanceof AppError) || typeof det?.rule !== 'string' || !det.rule.startsWith('R-MONEY-11')) throw e;
      findings.push({
        docRef: d.doc_ref, docNo: d.doc_no, link: String(det.link ?? docLink(d.doc_ref)), rule: det.rule, message: e.message,
        ...(det.expected !== undefined ? { expected: String(det.expected) } : {}), ...(det.actual !== undefined ? { actual: String(det.actual) } : {}),
        ...(det.diff !== undefined ? { diff: String(det.diff) } : {}), createdBy: d.created_by, details: det,
      });
    }
  }
  return { checked: page.length, findings, next: docs.length > limit ? page.at(-1)!.doc_ref : null };
}

const Finding = z.object({
  docRef: z.string(), docNo: z.string(), link: z.string(), rule: z.string(), message: z.string(),
  expected: z.string().optional(), actual: z.string().optional(), diff: z.string().optional(), details: z.record(z.string(), z.unknown()),
});
const Input = z.object({ type: z.string().min(3).max(80), limit: z.number().int().min(1).max(2000).optional(), after: z.string().max(120).optional() });
const strip = ({ createdBy: _c, ...f }: MoneyAuditFinding) => f;

/**
 * `core.money.audit` — đối soát (chỉ đọc): danh sách chứng từ lệch tiền, mỗi mục đủ để mở đúng chứng từ và sửa.
 * @bizcity-role TRS
 */
export const moneyAuditAction = defineAction({
  id: 'core.money.audit', title: 'Đối soát tiền trên chứng từ', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: Input, output: z.object({ checked: z.number().int(), findings: z.array(Finding), next: z.string().nullable() }),
  expose: { http: { method: 'GET', path: '/api/v1/money/audit' }, mcp: true, ai: 'read' },
  async handler(ctx, input) {
    const r = await auditDocumentTotals(ctx.data.tx as Db, ctx.tenant.id, input);
    return { checked: r.checked, findings: r.findings.map(strip), next: r.next };
  },
});

/**
 * `core.money.audit-record` — đối soát rồi ghi việc cần sửa: mỗi lỗi một việc "Sửa lệch tiền" giao người lập (nếu là người dùng đang hoạt động) + thông báo
 * + một dòng Hoạt động trên chứng từ. Đã có việc đang mở cho cùng (chứng từ, luật) ⇒ không tạo thêm. Người lập không phải người dùng ⇒ vẫn ghi Hoạt động, báo lại ở `unassigned`.
 * @bizcity-role TRS DOC
 */
export const moneyAuditRecordAction = defineAction({
  id: 'core.money.audit-record', title: 'Đối soát tiền và giao việc sửa', permission: 'documents:write', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: Input,
  output: z.object({ checked: z.number().int(), recorded: z.number().int(), alreadyOpen: z.number().int(), unassigned: z.array(z.object({ docRef: z.string(), docNo: z.string() })), next: z.string().nullable() }),
  expose: { http: { method: 'POST', path: '/api/v1/money/audit' }, mcp: true },
  async handler(ctx, input) {
    const tx = ctx.data.tx as Db;
    const r = await auditDocumentTotals(tx, ctx.tenant.id, input);
    let recorded = 0, alreadyOpen = 0;
    const unassigned: { docRef: string; docNo: string }[] = [];
    for (const f of r.findings) {
      const title = `Sửa lệch tiền: ${f.message}`.slice(0, 200);
      const open = await any(tx).selectFrom('entity_tasks').select('id').where('tenant_id', '=', ctx.tenant.id).where('ref', '=', f.docRef).where('status', '=', 'open')
        .where(sql<boolean>`title LIKE ${'Sửa lệch tiền: %'}`).executeTakeFirst();
      if (open) { alreadyOpen++; continue; }
      await any(tx).insertInto('document_activities').values({
        tenant_id: ctx.tenant.id, doc_ref: f.docRef, kind: 'system', body: f.message, actor: ctx.actor.id,
        data: JSON.stringify({ event: 'money.audit.finding', rule: f.rule, expected: f.expected, actual: f.actual, diff: f.diff, link: f.link }),
      }).execute();
      const uid = /^user:(\d{1,18})$/.exec(f.createdBy)?.[1];
      if (!uid || !(await activeUsers(tx, ctx.tenant.id, [uid])).has(uid)) { unassigned.push({ docRef: f.docRef, docNo: f.docNo }); recorded++; continue; }
      const task = await any(tx).insertInto('entity_tasks').values({ tenant_id: ctx.tenant.id, ref: f.docRef, title, assignee_user_id: uid, created_by: ctx.actor.id })
        .returning('id').executeTakeFirstOrThrow();
      await sendNotification(tx, ctx.tenant.id, 'core.money', {
        to: { userId: uid }, title: `Cần sửa: ${f.docNo} lệch tiền`, body: f.message, link: f.link, dedupeKey: `money-audit:${task.id}`,
      });
      recorded++;
    }
    return { checked: r.checked, recorded, alreadyOpen, unassigned, next: r.next };
  },
});
