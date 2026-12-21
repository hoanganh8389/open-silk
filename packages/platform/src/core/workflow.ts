// @bizcity-layer P documents
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G1): dời từ apps/api/src/core/workflow.ts sang Platform để module SDK dùng (ctx không cần, chỉ plan); quyền nhận cả <module>:<việc>
// [2026-10-31 03:26 PM Johnny Chu - Chu Hoàng Anh] PHASE-012 — máy trạng thái khai báo documents.workflow: tệp *.workflow.yaml, 5 nhóm chuẩn, duyệt nhiều cấp, tách nhiệm, chỉ người lập, bắt buộc lý do (PHASES 3.5).
/**
 * Máy trạng thái khai báo (năng lực `documents.workflow`, bizcity_document@1 §5, R-WF-1…7).
 * Mỗi loại chứng từ một tệp `<loại>.workflow.yaml` cạnh mã của phân hệ:
 *   states       trạng thái → nhóm chuẩn (draft / pending / approved / done / cancelled) + nhãn tiếng Việt
 *   transitions  chuyển: từ đâu (`from`), sang đâu (`to`), quyền (một quyền, hoặc theo trạng thái nguồn), `sod` (người duyệt khác
 *                người lập), `owner` (chỉ người lập, trừ khi có quyền ghi ở đây), `requires: [reason]`, `ledger` (chuyển chạm sổ);
 *                hoặc `levels` — duyệt nhiều cấp: số cấp chứng từ cần (`levelsRequired`) do phân hệ tính từ ngưỡng cấu hình (R-WF-6),
 *                đủ cấp thì nhảy thẳng sang đích của cấp cuối.
 * Runtime chỉ QUYẾT ĐỊNH (`plan`): trạng thái hiện tại có được chuyển không, ai được chuyển, sang đâu. Ghi trạng thái, cột riêng
 * (người duyệt, lúc duyệt…) và nộp sổ là việc của action phân hệ; bằng chứng do action runtime ghi (STD-DOC-3).
 * Tệp YAML được chép sang dist khi dựng (apps/api/scripts/chep-tep-khai-bao.mjs).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { z } from 'zod';
import { PERMISSIONS, type AuthContext, type Permission } from './auth.js';
import { Errors } from './errors.js';
import { currentActionScope } from './audit.js';
import { defineCache } from '../cache/cache.js';

// [2026-11-19 Nguyễn Văn Thủy] thêm in_progress (đang thực hiện) theo vòng đời Nháp → Trình → Duyệt → Thực hiện → Hoàn tất (0166) (đóng góp)
/**
 * Status groups every workflow state maps to: `draft`, `pending`, `approved`, `in_progress`, `done` and `cancelled`.
 * @bizcity-role DOC CTR
 */
export const STATUS_GROUPS = ['draft', 'pending', 'approved', 'in_progress', 'done', 'cancelled'] as const;
/**
 * Workflow status group, one of `STATUS_GROUPS`.
 * @bizcity-role CTR DOC
 */
export type StatusGroup = (typeof STATUS_GROUPS)[number];

const stateName = z.string().regex(/^[a-z][a-z0-9_]*$/, 'tên trạng thái: chữ thường, số, gạch dưới');
// Quyền của Core hoặc quyền module khai trong manifest (<module>:<việc>, kiểm lúc chạy bằng registry quyền).
// Tiền tố trùng nhóm quyền của Core (documents:, payments:…) thì phải là quyền Core có thật — bắt gõ sai như documents:fly.
const CORE_PREFIXES = new Set(PERMISSIONS.map((p) => p.split(':')[0]));
const permission = z.union([z.enum(PERMISSIONS), z.string().regex(/^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/).refine((p) => !CORE_PREFIXES.has(p.split(':')[0]!), 'quyền Core không có')]).transform((p) => p as Permission);
const levelSchema = z.object({
  from: stateName, to: stateName, permission,
  denied: z.string().min(1).optional().describe('Thông báo khi thiếu quyền cấp này'),
}).strict();
const transitionSchema = z.object({
  title: z.string().min(1).optional().describe('Tên chuyển cho thông báo, nút; mặc định = tên chuyển'),
  from: z.array(stateName).min(1).optional(),
  to: stateName.optional(),
  permission: z.union([permission, z.record(stateName, permission)]).optional(),
  levels: z.array(levelSchema).min(2).optional(),
  // [2026-11-10 10:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-25 đợt 1 (RV-R1-11, DOCUMENT 1.4.0 §5.1, R-WF-17): sod: warn — ghi dấu người lập tự chuyển, không chặn
  sod: z.union([z.boolean(), z.literal('warn')]).default(false),
  owner: permission.optional().describe('Chỉ người lập được chuyển, trừ khi có quyền này'),
  // [2026-12-21 09:34 AM Johnny Chu - Chu Hoàng Anh] L1-09 (BL-05) — điều kiện của hồ sơ ngoại lệ: bằng chứng bắt buộc, người khác kiểm lại, điều kiện đóng
  requires: z.array(z.enum(['reason', 'evidence', 'no_open_items'])).default([]),
  other_than: z.array(z.string().regex(/^[a-z][a-z0-9-]*$/)).default([]).describe('Người chuyển phải khác người đã làm các chuyển này trên chứng từ (người khác kiểm lại)'),
  ledger: z.boolean().default(false).describe('Chuyển này nộp / huỷ sự việc kế toán (R-WF-3)'),
  blocked: z.record(z.union([stateName, z.literal('*')]), z.string().min(1)).default({}).describe('Thông báo riêng khi đang ở trạng thái không chuyển được; "*" = mọi trạng thái còn lại'),
  denied: z.string().min(1).optional(),
}).strict();
const workflowSchema = z.object({
  type: z.string().regex(/^[a-z0-9-]+\.[a-z0-9-]+$/, 'type dạng <module>.<loại>'),
  label: z.string().min(1).optional().describe('Tên loại chứng từ cho thông báo; mặc định = type'),
  states: z.record(stateName, z.object({ group: z.enum(STATUS_GROUPS), label: z.string().min(1).optional() }).strict()),
  transitions: z.record(z.string().regex(/^[a-z][a-z0-9-]*$/, 'tên chuyển: chữ thường, số, gạch nối'), transitionSchema),
}).strict();

type RawSpec = z.infer<typeof workflowSchema>;
type TransitionSpec = RawSpec['transitions'][string] & { title: string };
/**
 * Workflow đã đọc, nhãn / tên chuyển thiếu đã điền mặc định.
 * @bizcity-role CTR DOC
 */
export interface WorkflowSpec {
  type: string; label: string;
  states: Record<string, { group: StatusGroup; label: string }>;
  transitions: Record<string, TransitionSpec>;
}
const normalize = (r: RawSpec): WorkflowSpec => ({
  type: r.type,
  label: r.label ?? r.type,
  states: Object.fromEntries(Object.entries(r.states).map(([k, v]) => [k, { group: v.group, label: v.label ?? k }])),
  transitions: Object.fromEntries(Object.entries(r.transitions).map(([k, t]) => [k, { ...t, title: t.title ?? k }])),
});

/**
 * Chứng từ đang xét: trạng thái, người lập, số cấp duyệt cần (khi có `levels`).
 * @bizcity-role CTR DOC
 */
// [2026-11-10 10:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-25 đợt 1 (RV-R1-11, DOCUMENT 1.4.0 §5.1, R-WF-17): id để ghi dấu tự duyệt
export interface WorkflowDoc {
  id?: string | null; status: string; createdBy?: string | null; levelsRequired?: number | null;
  /** Actors who already performed each transition on this document (for `other_than`); omit and such a transition is refused. */
  performedBy?: Readonly<Record<string, readonly string[]>>;
  /** Items still open (for `requires: [no_open_items]`); omit and such a transition is refused. */
  openItems?: number | null;
}
/**
 * Inputs a transition may ask for: a reason, evidence references (non-empty strings), or both.
 * @bizcity-role CTR DOC
 */
export interface WorkflowInput { reason?: string; evidence?: readonly string[] }
/**
 * Actor performing a workflow transition: id and a permission check function.
 * @bizcity-role CTR DOC GRD
 */
export interface WorkflowActor { id: string; can(p: Permission): boolean }
/**
 * Người chuyển lấy từ AuthContext (phân hệ chưa chuyển sang defineAction; trong action dùng ctx.actor.id + ctx.can).
 * @bizcity-role DOC ADP
 */
export const workflowActor = (auth: AuthContext): WorkflowActor => ({ id: auth.actor, can: (p) => auth.permissions.has(p) });
/**
 * Planned workflow transition: verb, from and to states, target status group, approval level reached, whether it touches the ledger and whether it was self-approved.
 * @bizcity-role CTR DOC
 */
export interface WorkflowStep {
  verb: string; from: string; to: string; group: StatusGroup;
  /** Cấp vừa duyệt (1, 2…) khi chuyển có `levels`. */
  level?: number;
  ledger: boolean;
  // [2026-11-10 10:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-25 đợt 1 (RV-R1-11, DOCUMENT 1.4.0 §5.1, R-WF-17): người lập tự chuyển ở chuyển sod: warn (đã ghi dấu nếu đang trong action)
  selfApproved?: boolean;
}

// [2026-11-10 10:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-25 đợt 1 (RV-R1-11, DOCUMENT 1.4.0 §5.1, R-WF-17): dấu tự duyệt dùng chung
/**
 * Tên dòng nhật ký ghi dấu người lập tự duyệt (sod: warn) — chẩn đoán LEDGER_SELF_APPROVED đọc tên này.
 * @bizcity-role DOC TRS
 */
export const SELF_APPROVE_NOTE = 'workflow.sod.self_approve';
/**
 * Ghi dấu người lập tự duyệt vào ghi chú bằng chứng của action đang chạy (`notes.audit[]`, ACTION §4.4). Không chặn, không ghi
 * CSDL. Trả false khi không ở trong action (không có bằng chứng để ghi vào) — luồng bật sod: warn phải chạy trong action.
 * @bizcity-role DOC TRS
 */
export function noteSelfApproval(n: { objectType: string; objectId?: string | null; verb: string; from?: string; to?: string; createdBy: string }): boolean {
  const scope = currentActionScope();
  if (!scope) return false;
  scope.audit.push({ action: SELF_APPROVE_NOTE, objectType: n.objectType, objectId: n.objectId ?? undefined, after: { verb: n.verb, from: n.from, to: n.to, createdBy: n.createdBy } });
  return true;
}

/** Kiểm nghĩa (ngoài khuôn): trạng thái tham chiếu có thật, cấp duyệt nối nhau, chuyển chạm sổ đúng chỗ. */
function semanticErrors(s: WorkflowSpec): string[] {
  const out: string[] = [];
  const has = (st: string) => Object.hasOwn(s.states, st);
  const groupOf = (st: string) => s.states[st]?.group;
  if (!Object.values(s.states).some((x) => x.group === 'draft')) out.push('cần ít nhất một trạng thái nhóm draft');
  for (const [verb, t] of Object.entries(s.transitions)) {
    const at = `transitions.${verb}`;
    if (t.levels) {
      if (t.from || t.to || t.permission) out.push(`${at}: đã khai levels thì không khai from / to / permission`);
      t.levels.forEach((l, i) => {
        for (const st of [l.from, l.to]) if (!has(st)) out.push(`${at}.levels[${i}]: trạng thái "${st}" chưa khai`);
        const next = t.levels![i + 1];
        if (next && next.from !== l.to) out.push(`${at}.levels[${i + 1}].from phải là "${l.to}" (đích của cấp ${i + 1})`);
        if (groupOf(l.from) !== 'pending') out.push(`${at}.levels[${i}].from "${l.from}" phải thuộc nhóm pending`);
        if (next && groupOf(l.to) !== 'pending') out.push(`${at}.levels[${i}].to "${l.to}" (cấp giữa) phải thuộc nhóm pending`);
      });
      const last = t.levels.at(-1)!;
      if (groupOf(last.to) !== 'approved') out.push(`${at}: cấp cuối phải sang trạng thái nhóm approved`);
      continue;
    }
    if (!t.from || !t.to || !t.permission) { out.push(`${at}: cần from, to, permission (hoặc levels)`); continue; }
    for (const st of [...t.from, t.to]) if (!has(st)) out.push(`${at}: trạng thái "${st}" chưa khai`);
    if (typeof t.permission === 'object') {
      for (const st of t.from) if (!t.permission[st]) out.push(`${at}.permission: thiếu quyền cho trạng thái nguồn "${st}"`);
      for (const st of Object.keys(t.permission)) if (!t.from.includes(st)) out.push(`${at}.permission: "${st}" không thuộc from`);
    }
    // R-WF-3: chỉ chuyển sang đã duyệt / hoàn tất / huỷ, hoặc rút khỏi đã duyệt / hoàn tất, mới chạm sổ.
    const touches = ['approved', 'in_progress', 'done', 'cancelled'].includes(groupOf(t.to) ?? '') || t.from.every((st) => ['approved', 'in_progress', 'done'].includes(groupOf(st) ?? ''));
    if (t.ledger && !touches) out.push(`${at}: ledger chỉ dùng cho chuyển sang nhóm approved / done / cancelled hoặc rút khỏi approved / done (R-WF-3)`);
    for (const v of t.other_than) if (!Object.hasOwn(s.transitions, v)) out.push(`${at}.other_than: chuyển "${v}" chưa khai`);
    if (t.sod && t.owner) out.push(`${at}: sod (người chuyển khác người lập) và owner (chỉ người lập) loại trừ nhau`);
  }
  for (const [verb, t] of Object.entries(s.transitions)) {
    for (const st of Object.keys(t.blocked)) if (st !== '*' && !has(st)) out.push(`transitions.${verb}.blocked: trạng thái "${st}" chưa khai`);
  }
  return out;
}

/**
 * Parsed document workflow: query states, labels and groups, look up transitions and their permission gates, and `plan` a transition (checking permission, approval levels and segregation of duties).
 * @bizcity-role DOC GRD
 */
export class Workflow {
  constructor(readonly spec: WorkflowSpec, readonly source: string) {}

  get type(): string { return this.spec.type; }
  group(state: string): StatusGroup | undefined { return this.spec.states[state]?.group; }
  label(state: string): string { return this.spec.states[state]?.label ?? state; }
  labels(): Record<string, string> { return Object.fromEntries(Object.entries(this.spec.states).map(([k, v]) => [k, v.label])); }
  /** Các trạng thái thuộc một nhóm chuẩn (vd lọc "đang chờ duyệt" = nhóm pending). */
  statesIn(group: StatusGroup): string[] { return Object.entries(this.spec.states).filter(([, v]) => v.group === group).map(([k]) => k); }
  /** Sửa nội dung được khi trạng thái thuộc nhóm draft (bizcity_document@1 §5). */
  editable(state: string): boolean { return this.group(state) === 'draft'; }
  transition(verb: string): TransitionSpec {
    const t = this.spec.transitions[verb];
    if (!t) throw new Error(`${this.source}: chưa khai chuyển "${verb}"`);
    return t;
  }
  /** Quyền vào action của chuyển: quyền duy nhất nếu có; chuyển theo cấp / theo trạng thái thì kiểm trong `plan`. */
  gate(verb: string): Permission {
    const t = this.transition(verb);
    return typeof t.permission === 'string' ? t.permission : 'documents:read';
  }
  requiresReason(verb: string): boolean { return this.transition(verb).requires.includes('reason'); }

  /**
   * Quyết định một chuyển: ném CONFLICT (trạng thái không cho), FORBIDDEN (thiếu quyền, tách nhiệm, không phải người lập),
   * VALIDATION_ERROR (thiếu lý do). Trả trạng thái đích; chưa ghi gì.
   */
  plan(verb: string, doc: WorkflowDoc, actor: WorkflowActor, input: WorkflowInput = {}): WorkflowStep {
    // [2026-11-10 10:10 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-25 đợt 1 (RV-R1-11, DOCUMENT 1.4.0 §5.1, R-WF-17): plan ghi dấu tự duyệt; allowed() chỉ hỏi, không ghi
    const step = this.decide(verb, doc, actor, input);
    if (step.selfApproved) noteSelfApproval({ objectType: this.spec.type, objectId: doc.id, verb, from: step.from, to: step.to, createdBy: doc.createdBy! });
    return step;
  }

  private decide(verb: string, doc: WorkflowDoc, actor: WorkflowActor, input: WorkflowInput): WorkflowStep {
    const t = this.transition(verb);
    const from = doc.status;
    const blocked = () => Errors.conflict(t.blocked[from] ?? t.blocked['*'] ?? `${this.spec.label} đang "${this.label(from)}": không ${t.title.toLowerCase()} được`);
    let to: string, need: Permission, denied = t.denied, level: number | undefined;
    if (t.levels) {
      const i = t.levels.findIndex((l) => l.from === from);
      if (i < 0) throw blocked();
      const l = t.levels[i]!;
      level = i + 1;
      const required = Math.min(Math.max(doc.levelsRequired ?? 1, 1), t.levels.length);
      to = level >= required ? t.levels.at(-1)!.to : l.to;
      need = l.permission;
      denied = l.denied ?? denied;
    } else {
      if (!t.from!.includes(from)) throw blocked();
      to = t.to!;
      need = typeof t.permission === 'string' ? t.permission : t.permission![from]!;
    }
    if (!actor.can(need)) throw Errors.forbidden(denied ?? `Bạn không có quyền ${t.title.toLowerCase()} ${this.spec.label.toLowerCase()}`);
    const self = !!doc.createdBy && doc.createdBy === actor.id;
    if (t.sod === true && self) throw Errors.forbidden(`Người ${t.title.toLowerCase()} phải khác người lập ${this.spec.label.toLowerCase()} (tách nhiệm)`);
    if (t.owner && doc.createdBy && doc.createdBy !== actor.id && !actor.can(t.owner)) {
      throw Errors.forbidden(`Bạn chỉ ${t.title.toLowerCase()} được ${this.spec.label.toLowerCase()} do chính mình lập`);
    }
    // [2026-12-21 09:34 AM Johnny Chu - Chu Hoàng Anh] L1-09 (BL-05) — người khác kiểm lại, rồi gom đủ điều còn thiếu vào MỘT lỗi
    if (t.other_than.length) {
      if (!doc.performedBy) throw Errors.forbidden(`Chưa có lịch sử người làm: không chứng minh được người ${t.title.toLowerCase()} khác người đã ${t.other_than.map((v) => this.transition(v).title.toLowerCase()).join(' / ')}`);
      const same = t.other_than.find((v) => doc.performedBy![v]?.includes(actor.id));
      if (same) throw Errors.forbidden(`Người ${t.title.toLowerCase()} phải khác người đã ${this.transition(same).title.toLowerCase()} ${this.spec.label.toLowerCase()} (người khác kiểm lại)`);
    }
    const missing: { need: 'reason' | 'evidence' | 'no_open_items'; open?: number }[] = [];
    if (t.requires.includes('reason') && !input.reason?.trim()) missing.push({ need: 'reason' });
    if (t.requires.includes('evidence') && !input.evidence?.some((e) => e.trim())) missing.push({ need: 'evidence' });
    if (t.requires.includes('no_open_items') && !(doc.openItems === 0)) missing.push({ need: 'no_open_items', ...(typeof doc.openItems === 'number' ? { open: doc.openItems } : {}) });
    if (missing.length === 1 && missing[0]!.need === 'reason') throw Errors.validation(`Cần ghi lý do khi ${t.title.toLowerCase()}`, { missing });
    if (missing.length) {
      const say = (m: (typeof missing)[number]) => m.need === 'reason' ? 'lý do' : m.need === 'evidence' ? 'bằng chứng đính kèm' : m.open ? `còn ${m.open} mục chưa xử lý` : 'chưa biết còn mục nào chưa xử lý';
      throw Errors.validation(`Chưa ${t.title.toLowerCase()} được ${this.spec.label.toLowerCase()}: thiếu ${missing.map(say).join('; ')}`, { missing });
    }
    return { verb, from, to, group: this.group(to)!, level, ledger: t.ledger, ...(t.sod === 'warn' && self ? { selfApproved: true } : {}) };
  }

  /** Các chuyển người này làm được với chứng từ này (giao diện hiện nút, AI biết bước kế). */
  allowed(doc: WorkflowDoc, actor: WorkflowActor): string[] {
    return Object.keys(this.spec.transitions).filter((verb) => {
      try { this.decide(verb, doc, actor, { reason: 'x', evidence: ['x'] }); return true; } catch { return false; }
    });
  }
}

/**
 * Đọc và kiểm một workflow từ nội dung YAML. Sai khuôn / sai nghĩa → Error nêu đủ chỗ sai (lỗi lập trình, không phải lỗi người dùng).
 * @bizcity-role DOC GRD
 */
export function parseWorkflow(text: string, source: string): Workflow {
  let raw: unknown;
  try { raw = parse(text); } catch (e) { throw new Error(`${source}: YAML sai — ${(e as Error).message}`); }
  const r = workflowSchema.safeParse(raw);
  if (!r.success) throw new Error(`${source}: ${r.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ')}`);
  const spec = normalize(r.data);
  const errs = semanticErrors(spec);
  if (errs.length) throw new Error(`${source}: ${errs.join('; ')}`);
  return new Workflow(spec, source);
}

// [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — đệm tệp workflow dời sang defineCache (ADR-0007, R-STD-CACHE-1): phạm vi 'global' (tệp cạnh mã, không
//   thuộc site / đơn vị), hạn 5 phút; tệp hỏng ⇒ ném như cũ, không vào đệm; hiện ở listCaches / Bàn soi; CACHE=off đọc thẳng tệp.
const cache = defineCache<Workflow>({ name: 'core.workflow.files', scope: 'global', max: 500,
  invalidatedBy: ['tệp *.workflow.yaml đổi (hết hạn 5 phút)'] });
/**
 * Nạp tệp workflow cạnh mã phân hệ: `loadWorkflow(new URL('./x.workflow.yaml', import.meta.url))`. Đọc lại tệp tối đa mỗi 5 phút.
 * @bizcity-role DOC
 */
export function loadWorkflow(url: URL): Workflow {
  return cache.wrapSync(url.href, {}, () => {
    const file = fileURLToPath(url);
    return parseWorkflow(readFileSync(file, 'utf8'), file);
  });
}
