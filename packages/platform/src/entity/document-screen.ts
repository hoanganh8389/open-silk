// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-F3-3 — màn chứng từ (PHASE-005 · 40, ảnh "DB-2026-0142"): defineDocumentScreen khai màn cho một loại
// chứng từ quản lý (defineDocumentType) ⇒ danh sách qua core.document.list (lọc sẵn loại), chi tiết có Hoạt động + Chuỗi chứng từ + nút workflow người gọi
// được phép (workflow.allowed). Ba action chung: core.document.detail / .transition / .note — chuyển trạng thái luôn qua workflow.plan (quyền từng bước,
// tách nhiệm, lý do bắt buộc), không có đường ghi trạng thái khác (SC-ENT-1 cho lớp document).
import { z } from 'zod';
import { defineAction, type AnyActionDef } from '../core/actions.js';
import type { Permission } from '../core/auth.js';
import { documentSpine, documentType } from '../core/document-spine.js';
import { documents } from '../core/documents.js';
import { assertModuleKeyEnabled } from '../core/module-registry.js';
import { listDefJson } from '../core/list.js';
import { documentList, documentListAction } from '../core/document-search.js';
import { notifyMentions } from './mentions.js';
import { actorNames } from './entity.js';
import { labelKeysOf, registerScreenDef, setDocumentScreenMeta, type DocumentScreenDef } from './screen.js';

const DOC_COLUMNS = ['doc_no', 'doc_date', 'title', 'partner_ref', 'org_unit_code', 'status_raw', 'total', 'created_by'] as const;

/**
 * Input to `defineDocumentScreen`: managed document type, label, list columns and filters, and the app's create action.
 * @bizcity-role CTR UIX DOC
 */
export interface DocumentScreenInput {
  /** Loại chứng từ đã khai bằng defineDocumentType (loại quản lý, có workflow). */
  type: string;
  label?: string;
  /** [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — khoá dịch của nhãn màn chứng từ. (đóng góp) */
  labelKey?: string;
  columns?: readonly (typeof DOC_COLUMNS)[number][];
  filters?: readonly (typeof DOC_COLUMNS)[number][];
  /** Action lập phiếu của app (chủ loại chứng từ) — lớp document không có "create" sinh sẵn. */
  create?: AnyActionDef;
  activities?: boolean;
  menu?: { group: string; label?: string; labelKey?: string; order?: number };
}

/**
 * Khai màn cho một loại chứng từ quản lý. Loại phản chiếu (mirror) không có nút workflow ở lõi — trạng thái thuộc app nguồn.
 * @bizcity-role UIX DOC
 */
export function defineDocumentScreen(input: DocumentScreenInput): DocumentScreenDef {
  const t = documentType(input.type);
  const who = `defineDocumentScreen ${input.type}`;
  if (!t.workflow) throw new Error(`${who}: loại phản chiếu — màn chi tiết dùng trạng thái của app nguồn; khai màn ở app đó`);
  const cols = input.columns ?? ['doc_no', 'doc_date', 'title', 'partner_ref', 'status_raw', 'total'];
  for (const c of [...cols, ...(input.filters ?? [])]) if (!DOC_COLUMNS.includes(c)) throw new Error(`${who}: SC-ENT-4 — cột "${c}" không có ở danh sách chứng từ`);
  if (input.create && input.create.effect !== 'write') throw new Error(`${who}: create phải là action ghi`);
  const label = input.label ?? t.label;
  const lk = labelKeysOf(who, input, input.menu); // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 (đóng góp)
  return registerScreenDef({
    kind: 'document', key: input.type, label, docType: input.type, views: ['list', 'detail', ...(input.create ? ['form' as const] : [])],
    columns: [...cols], filters: [...(input.filters ?? ['doc_date', 'status_raw'])], activities: input.activities !== false,
    create: input.create ?? null, permission: 'documents:read',
    states: Object.fromEntries(Object.entries(t.workflow.labels()).map(([k, v]) => [k, { label: v, group: t.workflow!.group(k)! }])),
    ...lk.screen,
    ...(input.menu ? { menu: { group: input.menu.group, label: input.menu.label ?? label, ...lk.menu, order: input.menu.order ?? 100 } } : {}),
  });
}

/**
 * Metadata màn chứng từ (cùng khuôn ScreenMeta của web-shell, `kind: 'document'`).
 * @bizcity-role UIX
 */
export function documentScreenMeta(s: DocumentScreenDef, can: (p: Permission) => boolean) {
  if (!can(s.permission)) return null;
  const lj = listDefJson(documentList.def);
  const col = (n: string) => lj.columns.find((c) => c.field === n)!;
  const create = s.create && (s.create.permission === 'public' || can(s.create.permission as Permission))
    ? { verb: 'create', id: s.create.id, label: s.create.title, effect: 'write' as const, permission: s.create.permission } : null;
  return {
    kind: 'document' as const, key: s.key, entity: s.docType, class: 'document', label: s.label, views: s.views,
    list: {
      action: documentListAction.id, fixed: { 'f.doc_type.eq': s.docType },
      columns: s.columns.map((n) => ({ name: n, label: col(n).label, type: col(n).type, ...(col(n).sort ? { sort: true } : {}) })),
      search: ['doc_no', 'title'], filters: s.filters.map((n) => ({ name: n, label: col(n).label, type: col(n).type, ops: col(n).filter, ...(n === 'status_raw' ? { values: Object.keys(s.states) } : {}) })),
      defaultSort: lj.defaultSort, archived: true,
    },
    form: null,
    detail: { action: 'core.document.detail', activities: s.activities, document: { transition: 'core.document.transition', note: 'core.document.note', states: s.states } },
    actions: create ? [create] : [], bulk: [], import: null, export: can('documents:read') ? { action: 'core.document.export', formats: ['csv', 'json', 'ndjson'] } : null,
    ...(s.menu ? { menu: s.menu } : {}),
  };
}

const Ref = z.string().regex(/^[a-z][a-z0-9_-]*\.[a-z][a-z0-9_-]*:.+$/, 'docRef dạng <module>.<loại>:<id>');

// [2026-12-06 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 — action của LÕI mang chứng từ của module (docRef `<module>.<loại>:<id>`): mã action là core.*
//   nên runAction không chặn ⇒ xem / chuyển trạng thái (workflow) / ghi chú chứng từ của module ĐÃ TẮT vẫn được. Chặn theo module của docRef, cùng luật runAction.
const gateDoc = (ctx: { tenant: { id: string }; data: { tx: unknown } }, docRef: string) =>
  assertModuleKeyEnabled(docRef.split(".")[0]!, ctx.tenant.id || undefined, ctx.data.tx as never);

/**
 * `core.document.detail` — đầu phiếu + nhãn trạng thái + hoạt động + chuỗi chứng từ + nút workflow người gọi được phép.
 * @bizcity-role DOC UIX
 */
export const documentDetailAction = defineAction({
  id: 'core.document.detail', title: 'Xem chứng từ', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ docRef: Ref }), output: z.record(z.string(), z.unknown()),
  expose: { http: { method: 'GET', path: '/api/v1/documents/:docRef/detail' }, mcp: true, ai: 'read' },
  async handler(ctx, { docRef }) {
    await gateDoc(ctx, docRef);
    const tx = ctx.data.tx;
    const h = await documentSpine.get(tx, ctx.tenant.id, docRef);
    const t = documentType(h.type);
    const actor = { id: ctx.actor.id, can: (p: Permission) => ctx.can(p) };
    const verbs = t.workflow && !h.archived ? t.workflow.allowed({ id: docRef, status: h.status, createdBy: h.createdBy }, actor) : [];
    // [2026-12-04 06:09 PM Johnny Chu - Chu Hoàng Anh] DX-UI-DETAIL — Hoạt động + người lập hiện tên (actorNames), không mã thô "user:1".
    const acts = await documentSpine.activities(tx, ctx.tenant.id, docRef);
    const names = await actorNames(tx, ctx.tenant.id, [h.createdBy, ...acts.map((a) => a.actor)]);
    return {
      header: { ...h, createdByName: names.get(h.createdBy) ?? null }, statusLabel: t.workflow?.label(h.status) ?? h.status,
      transitions: verbs.map((v) => ({ verb: v, title: t.workflow!.transition(v).title ?? v, requiresReason: t.workflow!.requiresReason(v) })),
      activities: acts.map((a) => ({ ...a, actorName: names.get(a.actor) ?? null })),
      chain: await documents.links(tx, ctx.tenant.id, docRef),
      canNote: ctx.can('documents:write'),
    };
  },
});

/**
 * `core.document.transition` — chuyển trạng thái qua workflow (quyền của bước, tách nhiệm, lý do); không có đường ghi trạng thái khác.
 * @bizcity-role DOC GRD
 */
export const documentTransitionAction = defineAction({
  id: 'core.document.transition', title: 'Chuyển trạng thái chứng từ', permission: 'documents:read', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ docRef: Ref, verb: z.string().regex(/^[a-z][a-z0-9_-]*$/), reason: z.string().max(500).optional() }), output: z.record(z.string(), z.unknown()),
  expose: { http: { method: 'POST', path: '/api/v1/documents/:docRef/transition' }, mcp: true },
  async handler(ctx, { docRef, verb, reason }) {
    await gateDoc(ctx, docRef);
    const r = await documentSpine.transition(ctx.data.tx, ctx.tenant.id, docRef, verb, { id: ctx.actor.id, can: (p: Permission) => ctx.can(p) }, { reason });
    return r as unknown as Record<string, unknown>;
  },
});

/**
 * `core.document.note` — ghi chú vào Hoạt động của chứng từ (chỉ thêm).
 * @bizcity-role DOC
 */
export const documentNoteAction = defineAction({
  id: 'core.document.note', title: 'Ghi chú chứng từ', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ docRef: Ref, body: z.string().trim().min(1).max(2000) }), output: z.object({ ok: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/documents/:docRef/notes' }, mcp: true },
  async handler(ctx, { docRef, body }) {
    await gateDoc(ctx, docRef);
    await documentSpine.note(ctx.data.tx, ctx.tenant.id, docRef, body, ctx.actor.id);
    // [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — @nhắc trong ghi chú chứng từ ⇒ thông báo
    await notifyMentions(ctx.data.tx, ctx.tenant.id, docRef, body, ctx.actor.id, docRef.split(':')[1] ?? docRef);
    return { ok: true };
  },
});

setDocumentScreenMeta(documentScreenMeta);
