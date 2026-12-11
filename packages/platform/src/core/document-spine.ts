// @bizcity-layer P documents
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-28 07:52 PM Johnny Chu - Chu Hoàng Anh] S003-14 + S003-19 — trục chứng từ chung (NC-007 §3, §8), học WordPress:
//   register_post_type → defineDocumentType · wp_posts → business_documents · post_status + transition → workflow YAML + transition()
//   postmeta → business_documents.meta (khoá khai trong loại, kiểm bằng zod) · comments / nhật ký → document_activities (chỉ thêm)
//   trash → huỷ (cancelled) + lưu trữ (archived_at), không xoá (R-DEL) · tiền tệ + tỷ giá ở đầu phiếu, đóng băng khi rời nháp (R-FX).
/**
 * App mới (open-cake, open-hrm, open-kiot…) ghi đầu phiếu qua đây; open-ketoan vẫn đồng bộ business_documents bằng trigger từ bảng nguồn
 * — một loại chứng từ chỉ một cách ghi (loại khai ở đây = lõi ghi). Bảng dòng chi tiết là của app, khoá theo doc_ref.
 * Mọi hàm nhận giao dịch của người gọi (trong action: ctx.data.tx — ctx.documents.* gói sẵn).
 */
import { z } from 'zod';
import { BASE_CURRENCY, CURRENCY_RE, currencyDigits, decimalFromDb, roundCurrency, toBaseAmount, type DocRef } from '@bizcity/contracts';
import { assertLinesTotal, type MoneyLine } from './money-invariants.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { documents } from './documents.js';
import type { Workflow, WorkflowActor, StatusGroup } from './workflow.js';

// [2026-11-28 08:18 PM Johnny Chu - Chu Hoàng Anh] S003-14b — hai cách ghi, mỗi loại đúng một (R-DOCX-1):
//   quản lý (workflow): lõi cấp số, giữ trạng thái — create / update / transition.
//   phản chiếu (mirror): app giữ bảng nguồn + trạng thái (vd yêu cầu đặt hàng của open-cake, trạng thái do cửa hàng gửi về), lõi giữ bản đầu phiếu
//   để tìm chứng từ toàn hệ + dòng hoạt động — như trigger đồng bộ business_documents của open-ketoan. App gọi mirror() sau mỗi lần ghi.
/**
 * Declaration of a document type `<module>.<type>`: either managed (number `series` + `workflow`) or mirrored (app status map to standard groups), plus allowed meta schema.
 * @bizcity-role CTR DOC
 */
export interface DocumentTypeDef {
  /** `<module>.<loại>` — là tiền tố của doc_ref (loại quản lý: trùng `workflow.type`). */
  type: string;
  label: string;
  /** Loại quản lý: dãy số (chữ hoa / số, ≤ 10 ký tự): số chứng từ `<series>-<năm>-<số>`. */
  series?: string;
  /** Loại quản lý: workflow YAML. */
  workflow?: Workflow;
  /** Loại phản chiếu: trạng thái của app → sáu nhóm chuẩn (STD-DOC-4). */
  mirror?: { statuses: Record<string, StatusGroup> };
  /** Khoá meta được phép (như register_meta): không khai = không nhận meta. */
  meta?: z.ZodObject;
}

// Khớp doc_ref (spine 1.2): phần loại cho gạch dưới (cake.order_request); loại quản lý còn phải khớp workflow (chỉ gạch nối).
const TYPE_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9_-]*$/;
const GROUPS: readonly StatusGroup[] = ['draft', 'pending', 'approved', 'in_progress', 'done', 'cancelled'];
const types = new Map<string, DocumentTypeDef>();

/**
 * Validate and register a document type; throws if the type id is malformed, it declares both or neither workflow / mirror, or the type is already registered differently.
 * @bizcity-role DOC GRD
 */
export function defineDocumentType(def: DocumentTypeDef): DocumentTypeDef {
  if (!TYPE_RE.test(def.type)) throw new Error(`Loại chứng từ dạng <module>.<loại>: ${def.type}`);
  if (!!def.workflow === !!def.mirror) throw new Error(`Loại ${def.type}: khai đúng một trong workflow (lõi quản lý) hoặc mirror (app giữ trạng thái)`);
  if (def.workflow) {
    if (!def.series) throw new Error(`Loại ${def.type} (quản lý) cần series`);
    if (def.workflow.type !== def.type) throw new Error(`Loại ${def.type} khác workflow.type ${def.workflow.type}`);
    if (!def.workflow.statesIn('draft').length) throw new Error(`Workflow ${def.type} cần ít nhất một trạng thái nhóm draft (trạng thái đầu)`);
  } else {
    const bad = Object.entries(def.mirror!.statuses).filter(([k, g]) => !/^[a-z][a-z0-9_]*$/.test(k) || !GROUPS.includes(g));
    if (!Object.keys(def.mirror!.statuses).length || bad.length) throw new Error(`Loại ${def.type}: bảng trạng thái phản chiếu sai (${bad.map(([k, g]) => `${k}→${g}`).join(', ') || 'trống'})`);
  }
  if (types.has(def.type) && types.get(def.type) !== def) throw new Error(`Loại chứng từ ${def.type} đã khai`);
  types.set(def.type, def);
  return def;
}
/**
 * Return the registered document type definition; throws `NOT_FOUND` if the type is unknown.
 * @bizcity-role DOC
 */
export function documentType(type: string): DocumentTypeDef {
  const t = types.get(type);
  if (!t) throw Errors.notFound(`loại chứng từ ${type}`);
  return t;
}
/**
 * Return all registered document type definitions.
 * @bizcity-role DOC
 */
export function listDocumentTypes(): DocumentTypeDef[] { return [...types.values()]; }
type ManagedDef = DocumentTypeDef & { workflow: Workflow; series: string };
function managed(type: string): ManagedDef {
  const t = documentType(type);
  if (!t.workflow) throw Errors.conflict(`${t.label} (${type}) do app giữ trạng thái — app ghi đầu phiếu qua mirror(), không tạo / sửa / chuyển ở lõi`);
  return t as ManagedDef;
}

/**
 * Tiền của đầu phiếu. Cùng tiền hạch toán: chỉ `total`. Ngoại tệ: `currency` + `fxRate` + `totalFc` ⇒ `total` tính ở máy chủ.
 * @bizcity-role CTR DOC
 */
export interface MoneyInput { total?: number; currency?: string; fxRate?: number; totalFc?: number }
/**
 * Input for creating or updating a document header: money fields, date, title, partner, org unit, meta and optional `lines` whose sum must equal the total.
 * @bizcity-role CTR DOC
 */
export interface DocumentHeaderInput extends MoneyInput {
  date?: string;
  title?: string;
  partnerRef?: string;
  orgUnitCode?: string;
  meta?: Record<string, unknown>;
  // [2026-11-29 10:47 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — dòng tiền của chứng từ (không lưu ở trục; bảng dòng là của app): có ⇒ lõi kiểm Σ dòng = tổng trước khi ghi
  /** Thành tiền từng dòng, theo tiền của chứng từ (ngoại tệ ⇒ so với `totalFc`). Truyền vào thì Σ dòng ≠ tổng ⇒ chặn ghi, lỗi chỉ đúng chứng từ + dòng. */
  lines?: MoneyLine[];
}
/**
 * Đầu phiếu phản chiếu từ bảng nguồn của app.
 * @bizcity-role CTR DOC
 */
export interface MirrorInput extends DocumentHeaderInput {
  /** Khoá trong doc_ref: `<type>:<key>` (vd ULID của app). */
  key: string;
  /** Trạng thái của app (khai trong mirror.statuses). */
  status: string;
  docNo?: string;
  version?: number;
}
/**
 * Shared document header: reference, type, number, date, title, partner, org unit, status and group, version, money fields, meta, actors and archived flag.
 * @bizcity-role CTR DOC
 */
export interface DocumentHeader {
  docRef: DocRef; type: string; docNo: string; date: string | null; title: string; partnerRef: string; orgUnitCode: string;
  status: string; group: StatusGroup; version: number; total: number; currency: string; fxRate: number; totalFc: number | null;
  meta: Record<string, unknown>; createdBy: string; approvedBy: string; archived: boolean;
}

/**
 * R-FX-1..3: quy về tiền hạch toán; cùng tiền ⇒ tỷ giá 1, không có nguyên tệ.
 * @bizcity-role POL FND
 */
export function resolveMoney(m: MoneyInput, base = BASE_CURRENCY): { total: number; currency: string; fxRate: number; totalFc: number | null } {
  const currency = m.currency ?? base;
  if (!CURRENCY_RE.test(currency)) throw Errors.validation(`Mã tiền tệ ISO 4217 (ba chữ hoa): ${currency}`);
  if (currency === base) {
    if (m.fxRate !== undefined && m.fxRate !== 1) throw Errors.validation(`Chứng từ bằng ${base} thì tỷ giá là 1`);
    return { total: roundCurrency(m.total ?? 0, base), currency, fxRate: 1, totalFc: null };
  }
  if (!(m.fxRate! > 0)) throw Errors.validation(`Chứng từ bằng ${currency} cần tỷ giá > 0 (R-FX-3)`);
  if (m.totalFc === undefined) throw Errors.validation(`Chứng từ bằng ${currency} cần tổng nguyên tệ (totalFc)`);
  const totalFc = roundCurrency(m.totalFc, currency);
  const total = toBaseAmount(totalFc, m.fxRate!, base);
  if (m.total !== undefined && roundCurrency(m.total, base) !== total) throw Errors.validation(`Tổng ${base} phải = ${totalFc} ${currency} × ${m.fxRate} = ${total} (máy chủ tính, R-FX-2)`);
  return { total, currency, fxRate: m.fxRate!, totalFc };
}

const checkMeta = (t: DocumentTypeDef, meta: Record<string, unknown>) => {
  if (!Object.keys(meta).length) return meta;
  if (!t.meta) throw Errors.validation(`Loại ${t.type} không khai meta — thêm khoá vào defineDocumentType trước khi ghi`);
  const r = t.meta.partial().strict().safeParse(meta);
  if (!r.success) throw Errors.validation(`Meta của ${t.type} sai: ${r.error.issues.map((i) => `${i.path.join('.') || '(khoá lạ)'}: ${i.message}`).join('; ')}`);
  return r.data as Record<string, unknown>;
};

type Row = Record<string, unknown> & { doc_ref: string; doc_type: string; status_raw: string; status: string };
const toHeader = (r: Row): DocumentHeader => ({
  docRef: r.doc_ref as DocRef, type: r.doc_type, docNo: String(r.doc_no), date: r.doc_date ? String(r.doc_date).slice(0, 10) : null, title: String(r.title),
  partnerRef: String(r.partner_ref), orgUnitCode: String(r.org_unit_code), status: r.status_raw, group: r.status as StatusGroup, version: Number(r.version),
  // [2026-12-10 08:50 PM Johnny Chu - Chu Hoàng Anh] L-135 (DK-080 D11) — cột numeric đọc bằng decimalFromDb: vượt độ chính xác số JSON ⇒ ném lỗi, không trả số sai (trước: Number())
  total: decimalFromDb(r.total) ?? 0, currency: String(r.currency), fxRate: decimalFromDb(r.fx_rate) ?? 1, totalFc: decimalFromDb(r.total_fc) ?? null,
  meta: (r.meta ?? {}) as Record<string, unknown>, createdBy: String(r.created_by), approvedBy: String(r.approved_by), archived: r.archived_at != null,
});

const activity = (tx: Db, tenantId: string, docRef: string, a: { kind: 'create' | 'transition' | 'note' | 'meta' | 'archive' | 'restore'; actor: string; from?: string; to?: string; reason?: string; body?: string; data?: unknown }) =>
  tx.insertInto('document_activities').values({
    tenant_id: tenantId, doc_ref: docRef, kind: a.kind, from_status: a.from ?? null, to_status: a.to ?? null, reason: a.reason ?? '', body: a.body ?? '',
    data: JSON.stringify(a.data ?? {}), actor: a.actor,
  }).execute();

async function load(tx: Db, tenantId: string, docRef: string, lock = false): Promise<Row> {
  let q = tx.selectFrom('business_documents').selectAll().where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef);
  if (lock) q = q.forUpdate();
  const r = await q.executeTakeFirst();
  if (!r) throw Errors.notFound(`chứng từ ${docRef}`);
  return r as unknown as Row;
}

/**
 * Core document header service: create numbered drafts, update, transition through the workflow and mirror app-owned documents into `business_documents` with activity records.
 * @bizcity-role DOC DAT
 */
export const documentSpine = {
  /** Tạo đầu phiếu ở trạng thái nháp đầu tiên, cấp số theo dãy của loại, ghi hoạt động "create". */
  async create(tx: Db, tenantId: string, type: string, input: DocumentHeaderInput, actor: string, opts: { baseCurrency?: string } = {}): Promise<DocumentHeader> {
    const t = managed(type);
    const money = resolveMoney(input, opts.baseCurrency);
    const meta = checkMeta(t, input.meta ?? {});
    const docNo = await documents.nextNumber(tx, tenantId, type.split('.')[0]!, t.series, input.date ? { date: input.date } : {});
    const docRef = `${type}:${docNo}`;
    // [2026-11-29 10:47 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — Σ dòng = tổng, kiểm trước khi ghi; lỗi nêu số chứng từ + dòng (số vừa cấp bị huỷ cùng giao dịch)
    if (input.lines) assertLinesTotal({ docRef, docNo, label: t.label }, money.totalFc ?? money.total, input.lines, { scale: currencyDigits(money.currency), field: money.totalFc == null ? 'total' : 'totalFc' });
    const first = t.workflow.statesIn('draft')[0]!;
    const row = await tx.insertInto('business_documents').values({
      tenant_id: tenantId, doc_ref: docRef, module: type.split('.')[0]!, doc_type: type, doc_no: docNo, doc_date: input.date ?? null,
      title: input.title ?? '', partner_ref: input.partnerRef ?? '', org_unit_code: input.orgUnitCode ?? '', status_raw: first, status: 'draft',
      total: String(money.total), currency: money.currency, fx_rate: String(money.fxRate), total_fc: money.totalFc == null ? null : String(money.totalFc),
      meta: JSON.stringify(meta), created_by: actor,
    }).returningAll().executeTakeFirstOrThrow();
    await activity(tx, tenantId, docRef, { kind: 'create', actor, to: first });
    return toHeader(row as unknown as Row);
  },

  async get(tx: Db, tenantId: string, docRef: string): Promise<DocumentHeader> { return toHeader(await load(tx, tenantId, docRef)); },

  /** Sửa đầu phiếu — chỉ khi đang nháp (R-FX: tiền và tỷ giá đóng băng khi rời nháp; sửa sau duyệt = phiên bản mới). */
  async update(tx: Db, tenantId: string, docRef: string, patch: DocumentHeaderInput, actor: string, opts: { baseCurrency?: string } = {}): Promise<DocumentHeader> {
    const r = await load(tx, tenantId, docRef, true);
    const t = managed(r.doc_type);
    if (!t.workflow.editable(r.status_raw)) throw Errors.conflict(`${t.label} ${r.doc_no} đang "${t.workflow.label(r.status_raw)}": chỉ sửa được khi nháp`);
    const cur = toHeader(r);
    const moneyTouched = ['total', 'currency', 'fxRate', 'totalFc'].some((k) => k in patch);
    const money = moneyTouched ? resolveMoney({ currency: cur.currency, ...(cur.totalFc == null ? { total: cur.total } : { fxRate: cur.fxRate, totalFc: cur.totalFc }), ...patch }, opts.baseCurrency) : null;
    const meta = patch.meta ? checkMeta(t, { ...cur.meta, ...patch.meta }) : undefined;
    // [2026-11-29 10:47 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — sửa có kèm dòng ⇒ kiểm Σ dòng = tổng sau khi sửa
    if (patch.lines) {
      const m = money ?? { total: cur.total, currency: cur.currency, totalFc: cur.totalFc };
      assertLinesTotal({ docRef, docNo: cur.docNo, label: t.label }, m.totalFc ?? m.total, patch.lines, { scale: currencyDigits(m.currency), field: m.totalFc == null ? 'total' : 'totalFc' });
    }
    const row = await tx.updateTable('business_documents').set({
      ...(patch.date !== undefined ? { doc_date: patch.date } : {}), ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.partnerRef !== undefined ? { partner_ref: patch.partnerRef } : {}), ...(patch.orgUnitCode !== undefined ? { org_unit_code: patch.orgUnitCode } : {}),
      ...(money ? { total: String(money.total), currency: money.currency, fx_rate: String(money.fxRate), total_fc: money.totalFc == null ? null : String(money.totalFc) } : {}),
      ...(meta ? { meta: JSON.stringify(meta) } : {}), updated_at: new Date().toISOString(),
    }).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).returningAll().executeTakeFirstOrThrow();
    if (meta) await activity(tx, tenantId, docRef, { kind: 'meta', actor, data: patch.meta });
    return toHeader(row as unknown as Row);
  },

  /** Chuyển trạng thái theo workflow (quyền, tách nhiệm, lý do — workflow.plan); ghi hoạt động "transition". */
  async transition(tx: Db, tenantId: string, docRef: string, verb: string, who: WorkflowActor, input: { reason?: string } = {}): Promise<DocumentHeader & { ledger: boolean }> {
    const r = await load(tx, tenantId, docRef, true);
    const t = managed(r.doc_type);
    if (r.archived_at) throw Errors.conflict(`${r.doc_no} đang lưu trữ — khôi phục trước`);
    const step = t.workflow.plan(verb, { id: docRef, status: r.status_raw, createdBy: String(r.created_by) }, who, input);
    const approved = step.group === 'approved';
    const row = await tx.updateTable('business_documents').set({
      status_raw: step.to, status: step.group, updated_at: new Date().toISOString(),
      ...(approved ? { approved_by: who.id, approved_at: new Date().toISOString() } : {}),
    }).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).returningAll().executeTakeFirstOrThrow();
    await activity(tx, tenantId, docRef, { kind: 'transition', actor: who.id, from: step.from, to: step.to, reason: input.reason?.trim(), data: { verb, ...(step.level ? { level: step.level } : {}) } });
    return { ...toHeader(row as unknown as Row), ledger: step.ledger };
  },

  /**
   * Phản chiếu đầu phiếu từ bảng nguồn của app (loại mirror): thêm nếu chưa có (hoạt động "create"), cập nhật nếu đã có; trạng thái đổi ⇒
   * hoạt động "transition" (từ → tới, lý do). Gọi lặp với cùng dữ liệu không ghi thêm hoạt động.
   */
  async mirror(tx: Db, tenantId: string, type: string, input: MirrorInput, actor: string, opts: { reason?: string; baseCurrency?: string } = {}): Promise<DocumentHeader> {
    const t = documentType(type);
    if (!t.mirror) throw Errors.conflict(`${t.label} (${type}) do lõi quản lý trạng thái — dùng create / transition, không mirror`);
    const group = t.mirror.statuses[input.status];
    if (!group) throw Errors.validation(`Trạng thái "${input.status}" chưa khai trong ${type} (mirror.statuses)`);
    if (!/^[A-Za-z0-9_.:-]{1,200}$/.test(input.key)) throw Errors.validation(`Khoá chứng từ không hợp lệ: ${input.key}`);
    const docRef = `${type}:${input.key}`;
    const money = resolveMoney(input, opts.baseCurrency);
    const meta = checkMeta(t, input.meta ?? {});
    const prev = await tx.selectFrom('business_documents').select(['status_raw']).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).forUpdate().executeTakeFirst();
    const v = {
      doc_no: input.docNo ?? input.key, doc_date: input.date ?? null, title: input.title ?? '', partner_ref: input.partnerRef ?? '', org_unit_code: input.orgUnitCode ?? '',
      status_raw: input.status, status: group, version: input.version ?? 1, total: String(money.total), currency: money.currency, fx_rate: String(money.fxRate),
      total_fc: money.totalFc == null ? null : String(money.totalFc), meta: JSON.stringify(meta), updated_at: new Date().toISOString(),
    };
    let row;
    if (!prev) {
      row = await tx.insertInto('business_documents').values({ ...v, tenant_id: tenantId, doc_ref: docRef, module: type.split('.')[0]!, doc_type: type, created_by: actor })
        .returningAll().executeTakeFirstOrThrow();
      await activity(tx, tenantId, docRef, { kind: 'create', actor, to: input.status });
    } else {
      row = await tx.updateTable('business_documents').set(v).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).returningAll().executeTakeFirstOrThrow();
      if (prev.status_raw !== input.status) await activity(tx, tenantId, docRef, { kind: 'transition', actor, from: prev.status_raw, to: input.status, reason: opts.reason?.trim() });
    }
    return toHeader(row as unknown as Row);
  },

  /** Ghi chú (chatter). */
  async note(tx: Db, tenantId: string, docRef: string, body: string, actor: string): Promise<void> {
    if (!body.trim()) throw Errors.validation('Ghi chú trống');
    await load(tx, tenantId, docRef);
    await activity(tx, tenantId, docRef, { kind: 'note', actor, body: body.trim() });
  },

  /** Lưu trữ — chỉ chứng từ đã kết thúc (nhóm done / cancelled); không xoá (R-DEL). */
  async archive(tx: Db, tenantId: string, docRef: string, actor: string, reason: string): Promise<void> {
    const r = await load(tx, tenantId, docRef, true);
    if (!['done', 'cancelled'].includes(r.status)) throw Errors.conflict(`${r.doc_no} chưa kết thúc (đang ${r.status_raw}) — huỷ hoặc hoàn tất trước khi lưu trữ`);
    if (!reason.trim()) throw Errors.validation('Cần ghi lý do lưu trữ');
    if (r.archived_at) return;
    await tx.updateTable('business_documents').set({ archived_at: new Date().toISOString() }).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).execute();
    await activity(tx, tenantId, docRef, { kind: 'archive', actor, reason: reason.trim() });
  },

  async restore(tx: Db, tenantId: string, docRef: string, actor: string): Promise<void> {
    const r = await load(tx, tenantId, docRef, true);
    if (!r.archived_at) return;
    await tx.updateTable('business_documents').set({ archived_at: null }).where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).execute();
    await activity(tx, tenantId, docRef, { kind: 'restore', actor });
  },

  /** Hoạt động cũ → mới. */
  async activities(tx: Db, tenantId: string, docRef: string) {
    const rows = await tx.selectFrom('document_activities').selectAll().where('tenant_id', '=', tenantId).where('doc_ref', '=', docRef).orderBy('id').execute();
    return rows.map((a) => ({ kind: a.kind, from: a.from_status, to: a.to_status, reason: a.reason, body: a.body, data: a.data, actor: a.actor, at: new Date(a.created_at as unknown as string).toISOString() }));
  },
};
