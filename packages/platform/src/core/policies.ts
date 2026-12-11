// @bizcity-layer P bizcity.config
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-09 06:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W2b (S031-29, chữ chốt PHASE-031 · 00 §14): getPolicyVersion — một bản kèm nội dung inline, cho cửa nạp tính lại
// [2026-11-08 11:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W3b (S031-26, chữ chốt PHASE-031 · 00 §11): bizcity.policy.published / .retired qua outbox, cùng giao dịch với việc ghi
// [2026-11-07 09:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W1 (S031-4, chữ chốt PHASE-031 · 00 §7): sổ đăng ký chính sách — đăng ký bản, đóng bản cũ, tìm bản hiệu lực tại ngày chứng từ, liệt kê, ngừng
/**
 * SỔ ĐĂNG KÝ CHÍNH SÁCH (Policy Registry, ADR-0031; bảng policy_registry, migration 0079).
 *
 * Module chủ giữ NỘI DUNG chính sách; ở đây chỉ giữ PHONG BÌ của từng bản: khoá, bản, phạm vi, hiệu lực của bản theo ngày
 * chứng từ, băm nội dung, Rule Contract, người phát hành. Bản đã phát hành không sửa (trigger chặn): đổi = đăng ký bản mới,
 * bản trước tự đóng ở ngày trước hiệu lực bản mới, nên mọi ngày có đúng một bản (T031-TR-2).
 *
 * Gọi trong giao dịch của action ghi nội dung, để nội dung và phong bì cùng thành công hoặc cùng lùi.
 */
import { sql } from 'kysely';
import type { Db } from '../db/client.js';
import { contentHash } from './documents.js';
import { Errors } from './errors.js';
import { emitEvent, type EventActorKind } from './events.js';

/**
 * Where a policy version's content lives: owner `module` table, `settings`, or `inline` in the registry row.
 * @bizcity-role CTR POL
 */
export type PolicyStore = 'module' | 'settings' | 'inline';

/** "user:5" / "apikey:3" → tác nhân của sự kiện; chuỗi khác (test, hệ thống) là system. */
function eventActor(actor: string | undefined): { kind: EventActorKind; id: string } {
  const m = /^(user|apikey):(.+)$/.exec(actor ?? '');
  return m ? { kind: m[1] as EventActorKind, id: m[2]! } : { kind: 'system', id: actor || 'system' };
}

/**
 * Metadata of one policy version: key, id, version, owner module, rule contract, scope, effective dates, status, storage location, content hash and publisher.
 * @bizcity-role CTR POL
 */
export interface PolicyEnvelope {
  policyKey: string;
  policyId: string;
  version: number;
  ownerModule: string;
  ruleContract: string;
  scope: Record<string, unknown>;
  /** Hiệu lực của bản theo ngày chứng từ (YYYY-MM-DD); null = từ đầu / chưa đóng. */
  effectiveFrom: string | null;
  effectiveTo: string | null;
  status: 'published' | 'retired';
  store: PolicyStore;
  storeRef: string;
  contentHash: string;
  legalRef: string | null;
  publishedBy: string;
  publishedAt: string;
  reason: string | null;
}

/**
 * Input for `registerPolicyVersion`: tenant, owner module, policy key / id / version, rule contract, scope, effective date, store, content or hash, actor and reason.
 * @bizcity-role CTR POL
 */
export interface RegisterPolicyInput {
  tenantId: string;
  ownerModule: string;
  policyKey: string;
  policyId: string;
  version: number;
  ruleContract: string;
  scope?: Record<string, unknown>;
  effectiveFrom: string | null;
  store: PolicyStore;
  storeRef?: string;
  /** Nội dung để băm; lưu vào cột content chỉ khi store = inline. */
  content: unknown;
  /** Băm có sẵn của module (vd bản nạp ngược); bỏ trống thì băm content bằng contentHash. */
  hash?: string;
  actor: string;
  reason?: string | null;
  legalRef?: string | null;
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const day = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

type Row = {
  policy_key: string; policy_id: string; version: number; owner_module: string; rule_contract: string; scope: Record<string, unknown>;
  effective_from: unknown; effective_to: unknown; status: 'published' | 'retired'; store: PolicyStore; store_ref: string; content_hash: string;
  legal_ref: string | null; published_by: string; published_at: unknown; reason: string | null;
};
const COLS = sql`policy_key, policy_id, version, owner_module, rule_contract, scope, effective_from::text AS effective_from, effective_to::text AS effective_to,
  status, store, store_ref, content_hash, legal_ref, published_by, published_at, reason`;
const toEnvelope = (r: Row): PolicyEnvelope => ({
  policyKey: r.policy_key, policyId: r.policy_id, version: Number(r.version), ownerModule: r.owner_module, ruleContract: r.rule_contract, scope: r.scope ?? {},
  effectiveFrom: day(r.effective_from), effectiveTo: day(r.effective_to), status: r.status, store: r.store, storeRef: r.store_ref, contentHash: r.content_hash,
  legalRef: r.legal_ref, publishedBy: r.published_by, publishedAt: r.published_at instanceof Date ? r.published_at.toISOString() : String(r.published_at), reason: r.reason,
});

/**
 * Mọi bản của một chính sách, bản cũ trước.
 * @bizcity-role POL DAT
 */
export async function listPolicyVersions(trx: Db, tenantId: string, policyId: string): Promise<PolicyEnvelope[]> {
  const r = await sql<Row>`SELECT ${COLS} FROM policy_registry WHERE tenant_id = ${tenantId} AND policy_id = ${policyId} ORDER BY version`.execute(trx);
  return r.rows.map(toEnvelope);
}

/**
 * Bản phủ ngày chứng từ `at` (kể cả bản đã ngừng — chứng từ cũ vẫn trỏ được).
 * @bizcity-role POL DAT
 */
export async function resolvePolicy(trx: Db, tenantId: string, policyId: string, at: string): Promise<PolicyEnvelope | undefined> {
  if (!DATE_RE.test(at)) throw Errors.validation(`Ngày "${at}" sai khuôn YYYY-MM-DD`);
  const r = await sql<Row>`
    SELECT ${COLS} FROM policy_registry
    WHERE tenant_id = ${tenantId} AND policy_id = ${policyId}
      AND (effective_from IS NULL OR effective_from <= ${at}::date) AND (effective_to IS NULL OR effective_to >= ${at}::date)
    ORDER BY version DESC LIMIT 1`.execute(trx);
  return r.rows[0] ? toEnvelope(r.rows[0]) : undefined;
}

/**
 * Đăng ký một bản. Bản 1 được hiệu lực từ đầu (effectiveFrom null); bản sau có effectiveFrom không sớm hơn bản trước
 * (không viết lại quá khứ) và đóng bản trước ở effectiveFrom − 1 ngày trong cùng giao dịch.
 * @bizcity-role POL DAT
 */
export async function registerPolicyVersion(trx: Db, input: RegisterPolicyInput): Promise<PolicyEnvelope> {
  const { tenantId, policyId, version } = input;
  if (input.effectiveFrom !== null && !DATE_RE.test(input.effectiveFrom)) throw Errors.validation(`Ngày áp "${input.effectiveFrom}" sai khuôn YYYY-MM-DD`);
  const prev = (await listPolicyVersions(trx, tenantId, policyId)).at(-1);
  let closes: { version: number; effectiveTo: string } | null = null;
  if (version !== (prev?.version ?? 0) + 1) throw Errors.conflict(`Chính sách ${input.policyKey}: bản ${version} không nối tiếp bản ${prev?.version ?? 0} — có người vừa lưu, tải lại rồi lưu lại`);
  if (prev) {
    if (input.effectiveFrom === null) throw Errors.validation(`Chính sách ${input.policyKey}: bản ${version} phải có ngày áp cho chứng từ`);
    // Cùng ngày áp với bản trước được (sửa nhiều lần trong ngày): bản trước thành khoảng rỗng, không ngày nào chọn nó.
    if (prev.effectiveFrom !== null && input.effectiveFrom < prev.effectiveFrom) {
      throw Errors.validation(`Chính sách ${input.policyKey}: ngày áp ${input.effectiveFrom} sớm hơn ngày áp của bản ${prev.version} (${prev.effectiveFrom}) — không viết lại quá khứ`);
    }
    if (prev.effectiveTo !== null) throw Errors.conflict(`Chính sách ${input.policyKey}: bản ${prev.version} đã đóng ở ${prev.effectiveTo} — không nối thêm bản`);
    const closed = await sql<{ effective_to: string }>`UPDATE policy_registry SET effective_to = ${input.effectiveFrom}::date - 1
      WHERE tenant_id = ${tenantId} AND policy_id = ${policyId} AND version = ${prev.version} AND effective_to IS NULL
      RETURNING effective_to::text AS effective_to`.execute(trx);
    closes = closed.rows[0] ? { version: prev.version, effectiveTo: closed.rows[0].effective_to } : null;
  }
  const hash = input.hash ?? contentHash(input.content);
  const inline = input.store === 'inline' ? JSON.stringify(input.content ?? null) : null;
  const r = await sql<Row>`
    INSERT INTO policy_registry (tenant_id, policy_key, policy_id, version, owner_module, rule_contract, scope, effective_from, store, store_ref, content, content_hash, legal_ref, published_by, reason)
    VALUES (${tenantId}, ${input.policyKey}, ${policyId}, ${version}, ${input.ownerModule}, ${input.ruleContract}, ${JSON.stringify(input.scope ?? {})}::jsonb,
            ${input.effectiveFrom}::date, ${input.store}, ${input.storeRef ?? ''}, ${inline}::jsonb, ${hash}, ${input.legalRef ?? null}, ${input.actor}, ${input.reason?.trim() || null})
    RETURNING ${COLS}`.execute(trx);
  const env = toEnvelope(r.rows[0]!);
  // Chỉ định danh + băm, KHÔNG nội dung: nguồn nhận sự kiện rồi tải lại bằng GET /api/v1/policies (một nguồn sự thật, 00 §11).
  await emitEvent(trx, {
    tenantId, type: 'bizcity.policy.published', subject: `policy:${policyId}`, source: 'bizcity.platform', actor: eventActor(input.actor),
    dedupeKey: `policy.published:${policyId}:${version}`,
    data: { policyId, policyKey: env.policyKey, version, ownerModule: env.ownerModule, ruleContract: env.ruleContract, effectiveFrom: env.effectiveFrom, contentHash: env.contentHash, closes },
  });
  return env;
}

// [2026-11-08 01:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-031 — W3a (S031-13, chữ chốt PHASE-031 · 00 §9): liệt kê bản đang hiệu lực kèm nội dung inline; phát hành một bản inline
/**
 * A `PolicyEnvelope` plus its `content` when stored inline (null when the content lives in the owner module's table).
 * @bizcity-role CTR POL
 */
export interface PublishedPolicy extends PolicyEnvelope {
  /** Nội dung khi `store = inline`; null khi nội dung ở bảng của module chủ. */
  content: unknown;
}

/**
 * Các bản `published` phủ ngày `at` (hiệu lực của BẢN, theo ngày chứng từ). Mỗi chính sách tối đa một bản vì sổ đăng ký bảo đảm
 * mỗi ngày đúng một bản. `ruleContractPrefix` lọc theo miền, vd "sale." (bản ngừng và bản ngoài ngày không có mặt).
 * @bizcity-role POL DAT
 */
export async function listPublishedPolicies(trx: Db, tenantId: string, opts: { at: string; ruleContractPrefix?: string }): Promise<PublishedPolicy[]> {
  if (!DATE_RE.test(opts.at)) throw Errors.validation(`Ngày "${opts.at}" sai khuôn YYYY-MM-DD`);
  const prefix = opts.ruleContractPrefix ? `${opts.ruleContractPrefix.replace(/[\\%_]/g, '\\$&')}%` : '%';
  const r = await sql<Row & { content: unknown }>`
    SELECT ${COLS}, content FROM policy_registry
    WHERE tenant_id = ${tenantId} AND status = 'published'
      AND (effective_from IS NULL OR effective_from <= ${opts.at}::date) AND (effective_to IS NULL OR effective_to >= ${opts.at}::date)
      AND rule_contract LIKE ${prefix}
    ORDER BY policy_key, version`.execute(trx);
  return r.rows.map((x) => ({ ...toEnvelope(x), content: x.content ?? null }));
}

/**
 * Input for `publishInlinePolicy`: tenant, owner module, policy key, rule contract, scope, required effective date, content, actor and optional reason / legal reference.
 * @bizcity-role CTR POL
 */
export interface PublishInlineInput {
  tenantId: string;
  /** Module chủ (vd ban-hang): phần đầu của policyId. */
  ownerModule: string;
  policyKey: string;
  ruleContract: string;
  scope?: Record<string, unknown>;
  /** Bắt buộc: chính sách inline không có "áp từ đầu" như bản nạp ngược của mua hàng. */
  effectiveFrom: string;
  content: unknown;
  actor: string;
  reason?: string | null;
  legalRef?: string | null;
}

/**
 * policyId ổn định của một chính sách inline: <module>:inline:<mã>.
 * @bizcity-role POL
 */
export const inlinePolicyId = (ownerModule: string, policyKey: string) => `${ownerModule}:inline:${policyKey}`;

/**
 * Phát hành một bản chính sách inline (nội dung ở cột content). Bản kế = bản cuối + 1; bản trước tự đóng ở ngày áp − 1
 * (registerPolicyVersion). Chính sách đã ngừng không nhận thêm bản — dùng mã mới.
 * @bizcity-role POL DAT
 */
export async function publishInlinePolicy(trx: Db, input: PublishInlineInput): Promise<PolicyEnvelope> {
  if (!DATE_RE.test(input.effectiveFrom)) throw Errors.validation(`Ngày áp "${input.effectiveFrom}" sai khuôn YYYY-MM-DD`);
  const policyId = inlinePolicyId(input.ownerModule, input.policyKey);
  const prev = (await listPolicyVersions(trx, input.tenantId, policyId)).at(-1);
  if (prev?.status === 'retired') throw Errors.conflict(`Chính sách ${input.policyKey} đã ngừng — không phát hành thêm bản, dùng mã mới`);
  return registerPolicyVersion(trx, {
    tenantId: input.tenantId, ownerModule: input.ownerModule, policyKey: input.policyKey, policyId, version: (prev?.version ?? 0) + 1,
    ruleContract: input.ruleContract, scope: input.scope, effectiveFrom: input.effectiveFrom, store: 'inline', storeRef: '',
    content: input.content, actor: input.actor, reason: input.reason, legalRef: input.legalRef,
  });
}

// [2026-11-10 09:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-031 — S031-31 (RV-R1-04, chữ chốt PHASE-031 · 00 §16): ngừng đóng effective_to bằng ngày ngừng
/**
 * Ngừng chính sách: các bản đang published chuyển retired VÀ bản còn mở (effective_to NULL) được đóng ở `effectiveTo` (mặc định hôm nay;
 * không sớm hơn effective_from − 1). Chứng từ có ngày ≤ ngày ngừng vẫn hợp lệ, sau đó cửa nạp báo IN-POL-002; chứng từ cũ vẫn tra được.
 * Bản đã đóng từ trước (có bản mới thay) giữ nguyên. Trả số bản đổi.
 * @bizcity-role POL DAT
 */
export async function retirePolicy(trx: Db, tenantId: string, policyId: string, actor?: string, effectiveTo?: string): Promise<number> {
  if (effectiveTo !== undefined && !DATE_RE.test(effectiveTo)) throw Errors.validation(`Ngày ngừng "${effectiveTo}" sai khuôn YYYY-MM-DD`);
  const day = effectiveTo ? sql`${effectiveTo}::date` : sql`current_date`;
  const r = await sql<{ version: number; effective_to: string }>`UPDATE policy_registry
      SET status = 'retired', effective_to = CASE WHEN effective_to IS NULL THEN GREATEST(${day}, effective_from - 1) ELSE effective_to END
    WHERE tenant_id = ${tenantId} AND policy_id = ${policyId} AND status = 'published' RETURNING version, effective_to::text AS effective_to`.execute(trx);
  if (!r.rows.length) return 0;
  const last = r.rows.reduce((a, x) => (Number(x.version) > Number(a.version) ? x : a));
  await emitEvent(trx, {
    tenantId, type: 'bizcity.policy.retired', subject: `policy:${policyId}`, source: 'bizcity.platform', actor: eventActor(actor),
    dedupeKey: `policy.retired:${policyId}:${last.version}`, data: { policyId, retiredVersions: r.rows.map((x) => Number(x.version)).sort((a, b) => a - b), effectiveTo: last.effective_to },
  });
  return r.rows.length;
}

/**
 * Một bản cụ thể của một chính sách, kèm nội dung khi `store = inline` (null khi nội dung ở bảng của module chủ). Kể cả bản đã đóng /
 * ngừng — chứng từ cũ vẫn tính lại được theo đúng bản nguồn đã nêu (00 §14 mục 3).
 * @bizcity-role POL DAT
 */
export async function getPolicyVersion(trx: Db, tenantId: string, policyId: string, version: number): Promise<PublishedPolicy | undefined> {
  const r = await sql<Row & { content: unknown }>`SELECT ${COLS}, content FROM policy_registry WHERE tenant_id = ${tenantId} AND policy_id = ${policyId} AND version = ${version}`.execute(trx);
  return r.rows[0] ? { ...toEnvelope(r.rows[0]), content: r.rows[0].content ?? null } : undefined;
}

// ── Điểm mở rộng tính lại kết quả (IN-POL-004, 00 §14) ────────────────────────────────────────────────────────────────────
/**
 * Kernel không được import Rule Contract (nằm ở apps/api, tầng module-sdk) và code ngoài Kernel chỉ đi qua cổng @bizcity/kernel (SC-KERNEL-6).
 * Platform là tầng trung lập cả hai cùng dùng: apps/api ĐĂNG KÝ một hàm tính lại khi nạp (cùng kiểu `registerSubscribers` của outbox); cửa nạp
 * (Kernel, policy-check.ts) gọi nó để kiểm kết quả nguồn gửi. Hàm trả null khi KHÔNG tính được — cửa nạp im lặng, không đoán. Chưa đăng ký → im lặng.
 * @bizcity-role CTR POL
 */
export interface RecomputeLine { lineKey?: string; sku: string; itemId?: string; qty: number }
/**
 * Input to the registered `PolicyRecompute` hook: tenant, the exact source policy version, document date, branch, channel and non-gift lines.
 * @bizcity-role CTR POL
 */
export interface RecomputeRequest {
  tenantId: string;
  /** Phong bì của đúng bản nguồn nêu (không phải bản hiện hành). */
  envelope: PolicyEnvelope;
  docDate: string;
  branchCode?: string;
  channel?: string;
  /** Các dòng KHÔNG phải quà — đầu vào của luật. */
  lines: RecomputeLine[];
}
/**
 * Output of `PolicyRecompute`: the gift lines (sku, optional item id, quantity) the policy yields.
 * @bizcity-role CTR POL
 */
export interface RecomputeResult { gifts: { sku: string; itemId?: string; qty: number }[] }
/**
 * Recompute hook signature: given a policy version and document lines, return expected gifts, or null when it cannot compute.
 * @bizcity-role CTR POL
 */
export type PolicyRecompute = (trx: Db, req: RecomputeRequest) => Promise<RecomputeResult | null>;

let recomputeImpl: PolicyRecompute | null = null;
/**
 * Register the process-wide `PolicyRecompute` hook the intake calls to recheck source policy results; replaces any previous hook.
 * @bizcity-role POL RNT
 */
export function registerPolicyRecompute(fn: PolicyRecompute): void { recomputeImpl = fn; }
/**
 * Return the registered `PolicyRecompute` hook, or null when none is registered.
 * @bizcity-role POL ADP
 */
export const policyRecompute = (): PolicyRecompute | null => recomputeImpl;
