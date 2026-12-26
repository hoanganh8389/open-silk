// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] S006-I2-1 — Bàn soi (ADR-0006): đọc ra qua action — REST + MCP, quyền devtools:read, chỉ trace của đơn vị người gọi
/**
 * ĐỌC RA của Bàn soi (PHASE-006 · 10 §7). Hai action chỉ đọc bộ đệm trong bộ nhớ (collector.ts), không chạm CSDL nghiệp vụ.
 *
 *   core.inspect.traces   GET /api/v1/system/inspect/traces            trace gần nhất của đơn vị người gọi (tắt ⇒ enabled=false, rỗng)
 *   core.inspect.trace    GET /api/v1/system/inspect/traces/:traceId   một trace: cây span, câu SQL, nhóm theo dấu vân / nơi gọi
 *
 * Quyền `devtools:read` (có sẵn, mức rủi ro cao) — cùng quyền với Bàn điều tra; không thêm quyền mới.
 * Luôn lọc theo đơn vị của người gọi: trace của đơn vị khác hoặc không có đơn vị (việc nền) ⇒ không thấy / không tìm thấy.
 * Bàn soi tắt ⇒ core.inspect.trace báo NOT_READY (mã có sẵn, không thêm mã lỗi). Trace của chính hai action này bị ẩn.
 * App gắn khi muốn: `mountActions(app, [...INSPECTOR_ACTIONS])` — lõi không tự mở đường.
 */
import { z } from 'zod';
import { sql, type Transaction } from 'kysely';
import type { Database } from '../db/types.js';
import { defineAction, type ActionContext, type AnyActionDef } from '../core/actions.js';
import { Errors } from '../core/errors.js';
import { getInspectorTrace, inspectorEnabled, inspectorStats, listInspectorTraces } from './collector.js';
// [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — cờ lấy mẫu
import { armSampling, disarmSampling, SAMPLE_MAX_MINUTES, SAMPLE_MAX_RATE } from './collector.js';
import { env } from '../config/env.js';
// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — số đếm lớp cache chung
import { listCaches } from '../cache/cache.js';
// [2026-11-29 08:04 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — gói truy vết
import { BUILD_VERSION } from '../core/version.js';
import { writeAudit } from '../core/audit.js';
import { buildTracePack, scanTracePack } from './pack.js';
// [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — ô Môi trường của thanh Bàn soi (mockup #i1)
import { readAbout } from '../core/about.js';

const TRACE_ID = z.string().regex(/^[0-9a-f]{32}$/, 'traceId là 32 ký tự hex');

const NOT_ENABLED = 'Bàn soi đang tắt (INSPECTOR). Bật ở máy phát triển: đặt INSPECTOR=dev rồi khởi động lại; bản thật không bật được chế độ này.';

/**
 * Action `core.inspect.traces` listing up to 50 recent requests captured by the in-process inspector, with its enabled state and mode.
 * @bizcity-role TRS
 */
export const inspectTracesAction = defineAction({
  id: 'core.inspect.traces', title: 'Bàn soi: yêu cầu gần đây', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  input: z.object({ limit: z.coerce.number().int().min(1).max(50).default(20) }),
  output: z.object({
    enabled: z.boolean(),
    // [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — báo chế độ và cờ lấy mẫu (màn hiện "đang lấy mẫu 5 % tới 22:10")
    mode: z.enum(['dev', 'sampled']).optional(),
    sampling: z.object({ rate: z.number(), until: z.number() }).nullable().optional(),
    // [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — Môi trường: lõi, app, module đã cài, migration cuối, đơn vị (che)
    env: z.object({ openSilk: z.string(), app: z.string().nullable(), modules: z.array(z.object({ key: z.string(), version: z.string() })), lastMigration: z.string().nullable(), tenant: z.string() }).optional(),
    sinkErrors: z.number(),
    traces: z.array(z.record(z.string(), z.unknown())),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/system/inspect/traces' }, mcp: true, ai: 'read' },
  async handler(ctx, { limit }) {
    const stats = inspectorStats();
    if (!stats.enabled) return { enabled: false, sinkErrors: stats.sinkErrors, traces: [] };
    const traces = listInspectorTraces({ tenantId: ctx.tenant.id }).slice(0, limit);
    return { enabled: true, mode: stats.mode, sampling: stats.sampling, sinkErrors: stats.sinkErrors, env: await readEnv(ctx), traces: traces as unknown as Record<string, unknown>[] };
  },
});

// [2026-11-30 06:14 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 — Môi trường cho ô #i1: chỉ phiên bản + tên, không dữ liệu nghiệp vụ; đơn vị che còn 2 ký tự cuối.
//   Bảng chưa có (CSDL dựng dở) ⇒ trường đó rỗng / null, không làm hỏng danh sách lượt.
let aboutCache: ReturnType<typeof readAbout> | undefined;
/**
 * Mask a tenant id for display, keeping only its last two characters (e.g. `t-•••42`).
 * @bizcity-role GRD TRS
 */
export const maskTenant = (id: string): string => (id.length > 2 ? `t-•••${id.slice(-2)}` : 't-•••');
async function readEnv(ctx: ActionContext): Promise<{ openSilk: string; app: string | null; modules: { key: string; version: string }[]; lastMigration: string | null; tenant: string }> {
  aboutCache ??= readAbout();
  const tx = ctx.data.tx;
  // câu lỗi trong giao dịch Postgres làm hỏng cả giao dịch ⇒ kiểm bảng có + được quyền đọc trước, không dùng catch
  const has = (await sql<{ m: boolean; s: boolean }>`SELECT coalesce(has_table_privilege(to_regclass('module_registry'), 'SELECT'), false) AS m, coalesce(has_table_privilege(to_regclass('schema_migrations'), 'SELECT'), false) AS s`.execute(tx)).rows[0];
  const modules = has?.m ? (await sql<{ key: string; version: string }>`SELECT key, version FROM module_registry ORDER BY key LIMIT 50`.execute(tx)).rows : [];
  const lastMigration = has?.s ? (await sql<{ name: string | null }>`SELECT max(name) AS name FROM schema_migrations`.execute(tx)).rows[0]?.name ?? null : null;
  return { openSilk: aboutCache.openSilk.version, app: aboutCache.app ? `${aboutCache.app.id} ${aboutCache.app.version}` : null, modules, lastMigration, tenant: maskTenant(String(ctx.tenant.id)) };
}

/**
 * Action `core.inspect.trace` (`GET /api/v1/system/inspect/traces/:traceId`) returning the captured spans of one request; throws if the inspector is disabled.
 * @bizcity-role TRS
 */
export const inspectTraceAction = defineAction({
  id: 'core.inspect.trace', title: 'Bàn soi: một yêu cầu', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  input: z.object({ traceId: TRACE_ID }),
  output: z.record(z.string(), z.unknown()),
  expose: { http: { method: 'GET', path: '/api/v1/system/inspect/traces/:traceId' }, mcp: true, ai: 'read' },
  async handler(ctx, { traceId }) {
    if (!inspectorEnabled()) throw Errors.notReady(NOT_ENABLED);
    const t = getInspectorTrace(traceId, { tenantId: ctx.tenant.id });
    if (!t) throw Errors.notFound(`trace ${traceId} trong Bàn soi (đã quá hạn giữ, thuộc đơn vị khác, hoặc chưa có)`);
    return t as unknown as Record<string, unknown>;
  },
});

// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — số đếm từng vùng tên của lớp cache chung (cả tiến trình, chỉ số đếm — không khoá, không giá trị, không đơn vị). Bàn soi tắt ⇒ enabled=false, rỗng.
/**
 * Action `core.inspect.caches` (`GET /api/v1/system/inspect/caches`) reporting the shared cache layer per tenant or per process.
 * @bizcity-role TRS
 */
export const inspectCachesAction = defineAction({
  id: 'core.inspect.caches', title: 'Bàn soi: lớp cache chung', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  // [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 — mặc định CHỈ số đếm của đơn vị người gọi; `view: 'process'` (cả tiến trình, mọi đơn vị) qua cổng Vận hành như core.inspect.sample
  input: z.object({ view: z.enum(['tenant', 'process']).default('tenant') }),
  output: z.object({ enabled: z.boolean(), view: z.enum(['tenant', 'process']).optional(), caches: z.array(z.record(z.string(), z.unknown())) }),
  expose: { http: { method: 'GET', path: '/api/v1/system/inspect/caches' }, mcp: true, ai: 'read' },
  async handler(ctx, { view }) {
    if (!inspectorEnabled()) return { enabled: false, caches: [] };
    if (view === 'process') await opsGate(ctx);
    const caches = view === 'process' ? listCaches() : listCaches({ tenantId: ctx.tenant.id });
    return { enabled: true, view, caches: caches as unknown as Record<string, unknown>[] };
  },
});

// [2026-11-29 06:53 PM Johnny Chu - Chu Hoàng Anh] S006-I4-1 — từ trace ⇒ sự kiện đã đẩy (event_outbox theo trace_parent) + bằng chứng (audit_logs theo trace_id). Chỉ đọc thứ lõi đã lưu, không thêm bảng; không trả data / before / after.
const cut = (s: string | null, n = 200): string | null => (s === null ? null : s.length > n ? s.slice(0, n) + '…' : s);

/**
 * Action `core.inspect.links` returning the outbox events and audit evidence recorded for one trace id.
 * @bizcity-role TRS
 */
export const inspectLinksAction = defineAction({
  id: 'core.inspect.links', title: 'Bàn soi: sự kiện và bằng chứng của một yêu cầu', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  input: z.object({ traceId: TRACE_ID }),
  output: z.object({
    events: z.array(z.record(z.string(), z.unknown())),
    audit: z.array(z.record(z.string(), z.unknown())),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/system/inspect/traces/:traceId/links' }, mcp: true, ai: 'read' },
  async handler(ctx, { traceId }) {
    if (!inspectorEnabled()) throw Errors.notReady(NOT_ENABLED);
    return readLinks(ctx.data.tx, ctx.tenant.id, traceId);
  },
});

// [2026-11-29 08:04 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — phần đọc của core.inspect.links tách ra để core.inspect.pack dùng lại
async function readLinks(tx: Transaction<Database>, tenantId: string, traceId: string): Promise<{ events: Record<string, unknown>[]; audit: Record<string, unknown>[] }> {
  {
    // traceparent = 00-<traceId>-<spanId>-<cờ>; lọc theo đơn vị người gọi (cả ở truy vấn lẫn RLS)
    const ev = await sql<{ id: string; type: string; subject: string; occurred_at: Date; consumer: string | null; status: string | null; attempts: number | null; last_error: string | null }>`
      SELECT o.id::text, o.type, o.subject, o.occurred_at, d.consumer, d.status, d.attempts, d.last_error
        FROM event_outbox o LEFT JOIN event_deliveries d ON d.event_id = o.id AND d.tenant_id = o.tenant_id
       WHERE o.tenant_id = ${tenantId}::bigint AND o.trace_parent LIKE ${'00-' + traceId + '-%'}
       ORDER BY o.seq, d.consumer LIMIT 200`.execute(tx);
    const byEvent = new Map<string, Record<string, unknown>>();
    for (const r of ev.rows) {
      const e = byEvent.get(r.id) ?? { id: r.id, type: r.type, subject: r.subject, occurredAt: r.occurred_at, deliveries: [] as unknown[] };
      if (r.consumer) (e.deliveries as unknown[]).push({ consumer: r.consumer, status: r.status, attempts: r.attempts, lastError: cut(r.last_error) });
      byEvent.set(r.id, e);
    }
    const au = await sql<{ id: string; action: string; object_type: string; object_id: string | null; result_ok: boolean; result_code: string | null; created_at: Date }>`
      SELECT id::text, action, object_type, object_id, result_ok, result_code, created_at
        FROM audit_logs WHERE tenant_id = ${tenantId}::bigint AND trace_id = ${traceId}
       ORDER BY id LIMIT 200`.execute(tx);
    return {
      events: [...byEvent.values()],
      audit: au.rows.map((r) => ({ id: r.id, action: r.action, objectType: r.object_type, objectId: r.object_id, ok: r.result_ok, code: r.result_code, at: r.created_at })),
    };
  }
}

// [2026-11-29 08:07 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — gói truy vết bizcity_trace_pack@1 (TP-1…7): một tệp JSON tái hiện được lỗi, không dữ liệu khách
/**
 * Action `core.inspect.pack` (`GET /api/v1/system/inspect/traces/:traceId/pack`) exporting a trace pack for one request; throws if the inspector is disabled.
 * @bizcity-role TRS
 */
export const inspectPackAction = defineAction({
  id: 'core.inspect.pack', title: 'Bàn soi: xuất gói truy vết', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  input: z.object({ traceId: TRACE_ID }),
  output: z.record(z.string(), z.unknown()),
  expose: { http: { method: 'GET', path: '/api/v1/system/inspect/traces/:traceId/pack' }, mcp: true, ai: 'read' },
  async handler(ctx, { traceId }) {
    if (!inspectorEnabled()) throw Errors.notReady(NOT_ENABLED); // TP-6
    const d = getInspectorTrace(traceId, { tenantId: ctx.tenant.id }); // TP-5: chỉ trace của đơn vị người gọi
    if (!d) throw Errors.notFound(`trace ${traceId} trong Bàn soi (đã quá hạn giữ, thuộc đơn vị khác, hoặc chưa có)`);
    const tx = ctx.data.tx;
    const mods = await sql<{ key: string; version: string }>`SELECT key, version FROM module_registry WHERE status <> 'disabled' ORDER BY key`.execute(tx);
    const mig = await sql<{ name: string | null }>`SELECT max(name) AS name FROM schema_migrations`.execute(tx);
    const links = await readLinks(tx, ctx.tenant.id, traceId);
    const pack = buildTracePack(d, {
      version: BUILD_VERSION.version,
      modules: mods.rows.map((m) => ({ id: m.key, version: m.version })),
      lastMigration: mig.rows[0]?.name ?? null,
      events: links.events.map((e) => ({
        type: String(e.type), subject: String(e.subject),
        deliveries: (e.deliveries as { consumer: string; status: string | null; attempts: number | null }[]).map((x) => ({ consumer: x.consumer, status: x.status, attempts: x.attempts })),
      })),
    });
    // TP-7: gói tự quét — trúng ⇒ không xuất (lỗi kỹ thuật, không kèm đoạn khớp)
    const found = scanTracePack(pack);
    if (found.length) throw new Error(`core.inspect.pack: gói có dấu hiệu dữ liệu nhạy cảm (${found.join(', ')}) — không xuất`);
    // TP-5: một dòng bằng chứng "đã xuất gói"
    await writeAudit(tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, action: 'core.inspect.pack', objectType: 'trace', objectId: traceId });
    return pack as unknown as Record<string, unknown>;
  },
});

// [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — đặt / gỡ cờ lấy mẫu ở bản chạy thật (ADR-0006 sửa đổi 1)
/**
 * Cờ tác động CẢ TIẾN TRÌNH (mọi đơn vị) ⇒ chỉ qua cổng Vận hành như Bàn điều tra (Q019-2): DEVTOOLS_OPS=true + người gọi là chủ đơn vị
 * + bản cài có đúng một đơn vị. Là action ghi ⇒ runAction tự ghi bằng chứng mỗi lần bật / tắt (ai, lúc nào, tỷ lệ, bao lâu).
 * Dữ liệu thu được vẫn chỉ đọc được theo đơn vị người gọi (core.inspect.traces), không câu, không nơi gọi.
 */
async function opsGate(ctx: ActionContext): Promise<void> {
  if (env.DEVTOOLS_OPS !== 'true') throw Errors.forbidden('Chế độ Vận hành chưa bật (DEVTOOLS_OPS=true) — chỉ người vận hành bản cài đặt được cờ lấy mẫu');
  if (ctx.legacyAuth.role !== 'owner') throw Errors.forbidden('Chỉ chủ đơn vị đặt được cờ lấy mẫu');
  const r = await sql<{ n: string }>`SELECT count(*)::text AS n FROM tenants`.execute(ctx.data.tx);
  if (Number(r.rows[0]?.n ?? 0) !== 1) throw Errors.forbidden('Bản cài có nhiều đơn vị — cờ lấy mẫu chưa mở (chờ vai trò vận hành liên đơn vị, Q018-6)');
}

/**
 * Action `core.inspect.sample` (`POST /api/v1/system/inspect/sample`) arming or disarming time-limited trace sampling; requires the inspector in `sampled` mode.
 * @bizcity-role TRS
 */
// [2026-12-26 05:26 PM Johnny Chu - Chu Hoàng Anh] LANES 970(1) — action ghi dùng quyền ghi devtools:write (trước đây mượn devtools:read).
export const inspectSampleAction = defineAction({
  id: 'core.inspect.sample', title: 'Bàn soi: đặt / gỡ cờ lấy mẫu', permission: 'devtools:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({
    off: z.boolean().optional(),
    rate: z.number().gt(0).max(SAMPLE_MAX_RATE).optional(),
    minutes: z.number().int().min(1).max(SAMPLE_MAX_MINUTES).optional(),
  }),
  output: z.object({ mode: z.enum(['dev', 'sampled']), sampling: z.object({ rate: z.number(), until: z.number() }).nullable() }),
  expose: { http: { method: 'POST', path: '/api/v1/system/inspect/sample' }, mcp: false },
  async handler(ctx, input) {
    const s = inspectorStats();
    if (!s.enabled || s.mode !== 'sampled') throw Errors.notReady('Bàn soi không ở chế độ lấy mẫu. Đặt INSPECTOR=sampled rồi khởi động lại.');
    await opsGate(ctx);
    if (input.off) disarmSampling();
    else {
      if (input.rate === undefined || input.minutes === undefined) throw Errors.validation('Cần tỷ lệ (rate) và số phút (minutes), hoặc off: true');
      armSampling({ rate: input.rate, minutes: input.minutes, by: ctx.actor.id });
    }
    const after = inspectorStats();
    return { mode: after.mode, sampling: after.sampling };
  },
});

/**
 * Inspector actions an app may mount: recent traces, one trace, caches, linked events and evidence, trace pack export and sampling control.
 * @bizcity-role TRS
 */
export const INSPECTOR_ACTIONS: readonly AnyActionDef[] = [inspectTracesAction, inspectTraceAction, inspectCachesAction, inspectLinksAction, inspectPackAction, inspectSampleAction];
