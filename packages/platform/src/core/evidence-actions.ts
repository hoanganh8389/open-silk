// @bizcity-layer P audit
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:09 PM Johnny Chu - Chu Hoàng Anh] S046-12 — lượt A app mỏng: bề mặt bằng chứng rút từ open-ketoan (modules/system/evidence.routes.ts), cùng mã action, cùng đường
//   core.evidence.verify  GET /api/v1/evidence/verify  (conformance:run) bản niêm phong theo ngày: tệp ↔ manifest ↔ CSDL; chỉ số đếm và mã, không nội dung dòng
//   core.evidence.get     GET /api/v1/evidence/:id     (documents:read) một bản ghi + kiểm: băm tính lại có khớp, có nối đúng dòng liền trước
//   Sửa khi rút: khuôn ngày `from` / `to` bản app viết /^d{4}-d{2}-d{2}$/ (thiếu `\`) ⇒ mọi ngày hợp lệ bị từ chối; ở đây dùng \d.
// Kiểm cả chuỗi của đơn vị: tự chẩn đoán EVIDENCE_CHAIN. App gắn: mountActions(app, [...EVIDENCE_ACTIONS]) — verify đứng trước get để /verify không bị /:id nuốt.
import { sql } from 'kysely';
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import { Errors } from './errors.js';
import { idSchema } from './http.js';
import { addDays, SEAL_MAX_DAYS, verifySeals, vnToday } from './evidence-export.js';

const evidenceSchema = z.object({
  id: z.string(),
  at: z.string(),
  actor: z.object({ kind: z.string(), id: z.string(), via: z.string().nullable(), onBehalfOf: z.string().nullable() }),
  action: z.string(),
  module: z.string().nullable(),
  subject: z.string().nullable(),
  object: z.object({ type: z.string(), id: z.string().nullable() }),
  requestId: z.string().nullable(),
  idempotencyKey: z.string().nullable(),
  inputHash: z.string().nullable(),
  result: z.object({ ok: z.boolean(), code: z.string().nullable() }),
  changes: z.object({ before: z.unknown(), after: z.unknown() }),
  chain: z.object({ seq: z.string().nullable(), prevHash: z.string().nullable(), hash: z.string().nullable() }),
  verify: z.object({ hashValid: z.boolean().nullable(), linked: z.boolean().nullable() }).describe('null = dòng trước khi có chuỗi băm'),
});

/**
 * Action `core.evidence.get`: return one evidence record with `verify.hashValid` (recomputed hash matches) and `verify.linked` (prev_hash chains to the prior row).
 * @bizcity-role TRS
 */
export const evidenceGetAction = defineAction({
  id: 'core.evidence.get', title: 'Một bản ghi bằng chứng, kèm kiểm băm', tags: ['Bằng chứng'],
  description: 'Kiểm biên nhận: so `hash` với hash trong meta.receipt đã nhận; verify.hashValid = băm tính lại khớp, verify.linked = prev_hash bằng hash của dòng liền trước trong chuỗi của đơn vị.',
  permission: 'documents:read', effect: 'read', idempotency: 'none',
  input: z.object({ id: idSchema }), output: evidenceSchema,
  expose: { http: { method: 'GET', path: '/api/v1/evidence/:id' }, mcp: true, ai: 'read' },
  handler: async (ctx, input) => {
    const res = await sql<{
      id: string; created_at: Date; actor: string; actor_kind: string; actor_via: string | null; on_behalf_of: string | null; action: string; module_id: string | null;
      subject: string | null; object_type: string; object_id: string | null; request_id: string | null; idempotency_key: string | null; input_hash: string | null;
      result_ok: boolean; result_code: string | null; before_data: unknown; after_data: unknown; chain_seq: string | null; prev_hash: string | null; hash: string | null;
      recomputed: string; prev_actual: string | null;
    }>`
      SELECT a.*, audit_log_hash(a) AS recomputed,
             (SELECT p.hash FROM audit_logs p WHERE p.tenant_id = a.tenant_id AND p.chain_seq = a.chain_seq - 1) AS prev_actual
        FROM audit_logs a WHERE a.tenant_id = ${ctx.tenant.id} AND a.id = ${input.id}`.execute(ctx.data.tx);
    const x = res.rows[0];
    if (!x) throw Errors.notFound('bản ghi bằng chứng');
    const chained = x.chain_seq != null;
    return {
      id: String(x.id), at: new Date(x.created_at).toISOString(),
      actor: { kind: x.actor_kind, id: x.actor, via: x.actor_via, onBehalfOf: x.on_behalf_of },
      action: x.action, module: x.module_id, subject: x.subject, object: { type: x.object_type, id: x.object_id },
      requestId: x.request_id, idempotencyKey: x.idempotency_key, inputHash: x.input_hash,
      result: { ok: x.result_ok, code: x.result_code },
      changes: { before: x.before_data, after: x.after_data },
      chain: { seq: x.chain_seq == null ? null : String(x.chain_seq), prevHash: x.prev_hash, hash: x.hash },
      verify: chained
        ? { hashValid: x.recomputed === x.hash, linked: String(x.chain_seq) === '1' ? x.prev_hash === null : x.prev_hash === x.prev_actual }
        : { hashValid: null, linked: null },
    };
  },
});

/**
 * Finding codes reported by evidence seal verification: seal missing, file mismatch, database mismatch or broken day chain.
 * @bizcity-role CTR TRS
 */
export const SEAL_CODES = ['EVIDENCE_SEAL_MISSING', 'EVIDENCE_SEAL_FILE', 'EVIDENCE_SEAL_DB', 'EVIDENCE_SEAL_CHAIN'] as const;
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ngày dạng YYYY-MM-DD');

/**
 * Action `core.evidence.verify`: check daily evidence seals over a date range (default last 31 days) against files, the manifest chain and the database; returns counts, codes and dates only.
 * @bizcity-role TRS
 */
export const evidenceVerifyAction = defineAction({
  id: 'core.evidence.verify', title: 'Kiểm bản niêm phong bằng chứng theo ngày', tags: ['Bằng chứng'],
  description: 'So ba chiều cho từng ngày trong khoảng (mặc định 31 ngày tới hôm qua): tệp tự kiểm (băm dòng, nối dòng, băm tệp), manifest nối ngày, manifest ↔ CSDL. Chỉ trả số đếm, mã và ngày — không nội dung bằng chứng.',
  permission: 'conformance:run', effect: 'read', idempotency: 'none',
  input: z.object({ from: dateSchema.optional(), to: dateSchema.optional() }),
  output: z.object({
    from: z.string(), to: z.string(), days: z.number(), sealed: z.number(), rows: z.number(), ok: z.boolean(),
    counts: z.record(z.string(), z.number()),
    findings: z.array(z.object({ code: z.enum(SEAL_CODES), date: z.string(), detail: z.string() })).describe('Tối đa 100 dòng'),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/evidence/verify' }, mcp: true, ai: 'read' },
  handler: async (ctx, input) => {
    const today = vnToday();
    const to = input.to ?? addDays(today, -1);
    const from = input.from ?? addDays(to, -30);
    if (from > to) throw Errors.validation('from phải không sau to');
    if (Date.parse(to) - Date.parse(from) > (SEAL_MAX_DAYS - 1) * 86_400_000) throw Errors.validation(`Khoảng kiểm tối đa ${SEAL_MAX_DAYS} ngày`);
    const r = await verifySeals(ctx.data.tx, ctx.tenant.id, from, to, today);
    const counts = Object.fromEntries(SEAL_CODES.map((c) => [c, r.findings.filter((f) => f.code === c).length]));
    return { ...r, ok: r.findings.length === 0, counts, findings: r.findings.slice(0, 100) };
  },
});

/**
 * verify trước get: đường tĩnh /verify phải gắn trước /:id.
 * @bizcity-role TRS RNT
 */
export const EVIDENCE_ACTIONS: readonly AnyActionDef[] = [evidenceVerifyAction, evidenceGetAction] as AnyActionDef[];
