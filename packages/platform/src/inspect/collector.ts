// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I1-3 — Bàn soi (ADR-0006): bộ thu trong tiến trình — span đã lọc + câu SQL, bộ đệm vòng có trần, gom trùng / nghi N+1 / chậm
/**
 * BỘ THU của Bàn soi (PHASE-006 · 10 §1–§5). CHỈ QUAN SÁT, CHỈ TRONG BỘ NHỚ: không bảng, không tệp, không gửi đi đâu.
 *
 *   enableInspector(giới hạn?)   bắt đầu nghe span (addLocalSpanSink) + câu SQL. Tự bật khi INSPECTOR=dev (env.ts cấm ở bản thật).
 *   disableInspector()           gỡ chỗ nghe, xoá bộ đệm.
 *   inspectDbQuery(sql, ms, lỗi) db/client.ts gọi sau mỗi câu (log của Kysely). Tắt ⇒ trả về ngay. Chỉ thu câu có span đang ghi.
 *   listInspectorTraces / getInspectorTrace   đọc ra (action core.inspect.* ở S006-I2 dùng); lọc theo đơn vị.
 *
 * Trần (InspectorLimits) giữ bộ nhớ có hạn: số trace, span / trace, câu / trace, tuổi trace. Vượt ⇒ bỏ và đếm (dropped).
 * Nhãn trùng / nghi N+1 / chậm là "nghi vấn để xem", không phải lỗi, không chặn gì.
 * Câu có thể kèm text đã chuẩn hoá (không giá trị) và nơi gọi; KHÔNG BAO GIỜ kèm tham số. Trace của chính core.inspect.* không hiện.
 */
import { env } from '../config/env.js';
import { addLocalSpanSink, currentSpanId, currentTraceId, localSpanSinkErrors, sqlTarget, type LocalSpan } from '../core/tracing.js';
import { callerOf, fingerprintSql, isControlSql, normalizeSql } from './sql.js';
// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — khối Cache: băm khoá (không giữ khoá thật)
import { createHash } from 'node:crypto';

/**
 * Bounds and thresholds of the request inspector: max traces / spans / SQL / cache entries, retention, slow-query time and duplicate / N+1 detection counts.
 * @bizcity-role CTR TRS
 */
export interface InspectorLimits {
  maxTraces: number;
  maxSpans: number;
  maxSql: number;
  /** Lần đọc đệm tối đa mỗi trace (S006-I7-1). */
  maxCache: number;
  maxAgeMs: number;
  slowMs: number;
  /** Cùng dấu vân trong cùng span action từ bấy nhiêu lần ⇒ "trùng". */
  duplicateMin: number;
  /** Cùng dấu vân + cùng nơi gọi trong cùng span action từ bấy nhiêu lần ⇒ "nghi N+1". */
  n1Min: number;
}

/**
 * Default inspector limits: 50 traces, 500 spans, 300 SQL and cache entries per trace, 15-minute retention, 100 ms slow threshold, duplicate 3, N+1 5.
 * @bizcity-role TRS
 */
export const DEFAULT_INSPECTOR_LIMITS: Readonly<InspectorLimits> = Object.freeze({
  maxTraces: 50, maxSpans: 500, maxSql: 300, maxCache: 300, maxAgeMs: 15 * 60_000, slowMs: 100, duplicateMin: 3, n1Min: 5,
});

/**
 * One SQL query recorded in a trace: span, fingerprint, operation, table, normalized text (empty in sampled mode), caller, duration, failure flag and offset.
 * @bizcity-role CTR TRS
 */
export interface SqlEntry {
  spanId?: string;
  fingerprint: string;
  op: string;
  table?: string;
  /** Câu đã chuẩn hoá (không giá trị). Chế độ sampled: chuỗi rỗng (không giữ câu). */
  text: string;
  caller?: string;
  durationMs: number;
  failed: boolean;
  atMs: number;
}

// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — một lần đọc lớp cache chung trong yêu cầu
/**
 * One shared-cache read recorded in a trace: span, cache name, result (`hit` / `miss` / `stale` / `error`), load time and a short hash of the scoped key.
 * @bizcity-role CTR TRS
 */
export interface CacheEntry {
  spanId?: string;
  /** Vùng tên (defineCache name). */
  cache: string;
  result: 'hit' | 'miss' | 'stale' | 'error';
  /** Thời gian nạp (trượt / cũ / lỗi); trúng ⇒ 0. */
  loadMs: number;
  /** 8 hex đầu của SHA-256 khoá đã ghép phạm vi — thấy được "cùng khoá", không thấy khoá. */
  keyHash: string;
}

/**
 * Per-cache totals in a trace: hits, misses, stale reads, errors, load time and number of distinct keys.
 * @bizcity-role CTR TRS
 */
export interface CacheGroup {
  cache: string;
  hits: number;
  misses: number;
  stale: number;
  errors: number;
  loadMs: number;
  /** Số khoá khác nhau (theo băm). */
  keys: number;
}

interface TraceBuf {
  traceId: string;
  createdMs: number;
  spans: LocalSpan[];
  sql: SqlEntry[];
  cache: CacheEntry[];
  dropped: { spans: number; sql: number; cache: number };
  hidden: boolean;
}

/**
 * Diagnostic flag on a SQL group: `duplicate`, `n1` (suspected N+1), `slow` or `failed`.
 * @bizcity-role CTR TRS
 */
export type SqlFlag = 'duplicate' | 'n1' | 'slow' | 'failed';

/**
 * SQL queries of a trace grouped by fingerprint within an action span: count, total and max time, callers and diagnostic flags.
 * @bizcity-role CTR TRS
 */
export interface SqlGroup {
  fingerprint: string;
  op: string;
  table?: string;
  text: string;
  /** Span action chứa các câu này (tên span), không có ⇒ ngoài action. */
  action?: string;
  count: number;
  totalMs: number;
  maxMs: number;
  callers: { caller: string; count: number }[];
  flags: SqlFlag[];
}

/**
 * Summary of a captured trace: id, tenant, root span, start, duration, span and SQL counts, SQL time, error and rejection counts and related totals.
 * @bizcity-role CTR TRS
 */
export interface TraceSummary {
  traceId: string;
  tenantId?: string;
  root: string;
  startedAt: string;
  durationMs: number;
  spanCount: number;
  sqlCount: number;
  sqlMs: number;
  /** Span lỗi kỹ thuật (bizcity.outcome = error hoặc trạng thái ERROR). */
  errors: number;
  /** Span từ chối đúng luật (bizcity.outcome = rejected) — không phải sự cố. */
  rejected: number;
  duplicateGroups: number;
  n1Groups: number;
  slowSql: number;
  /** Lần đọc đệm và số lần trúng (S006-I7-1). */
  cacheReads: number;
  cacheHits: number;
  dropped: { spans: number; sql: number; cache: number };
}

/**
 * Full inspector view of one trace: its summary plus spans, SQL entries and groups, cache reads and groups, and action blocks.
 * @bizcity-role CTR TRS
 */
export interface TraceDetail extends TraceSummary {
  spans: LocalSpan[];
  sql: SqlEntry[];
  groups: SqlGroup[];
  cache: CacheEntry[];
  cacheGroups: CacheGroup[];
  // [2026-11-29 08:37 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 — khối action / quyền trên cây span
  actions: ActionBlock[];
}

/**
 * Một action trong trace (S006-I2-3): đọc từ thuộc tính span `action <id>` đã có (runAction gắn), không thêm thuộc tính.
 * `authz` suy từ kết quả: UNAUTHORIZED ⇒ chưa đăng nhập; FORBIDDEN ⇒ bị từ chối; chạy tới cuối hoặc lỗi khác ⇒ đã qua cửa quyền.
 * Quyền cụ thể action đòi (vd `documents:write`) chưa có trên span — yêu cầu lane R (LANES §9.4), không tự thêm vào actions.ts.
 * @bizcity-role CTR TRS
 */
export interface ActionBlock {
  spanId: string;
  /** Span action cha (action gọi action), không có ⇒ action gốc. */
  parentAction?: string;
  action: string;
  module?: string;
  effect?: string;
  dryRun: boolean;
  outcome: string;
  code?: string;
  authz: 'allowed' | 'denied' | 'unauthenticated';
  /** Chống gửi trùng: 'new' = lần đầu, 'replayed' = trả lại kết quả cũ; không có ⇒ action đọc / không có khoá. */
  idempotency?: string;
  via?: string;
  startMs: number;
  durationMs: number;
  /** SQL và đệm thuộc riêng action này (không tính action con). */
  sql: { count: number; ms: number };
  cache: { reads: number; hits: number };
  /** Tên bước ctx.trace.step bên trong. */
  steps: string[];
}

/**
 * Filter for inspector reads; with `tenantId` only that tenant's traces are visible, without it all traces are.
 * @bizcity-role CTR TRS GRD
 */
export interface TraceFilter {
  /** Có giá trị ⇒ chỉ trace của đúng đơn vị này (trace không có đơn vị bị ẩn). Bỏ trống ⇒ mọi trace (chỉ mã nội bộ). */
  tenantId?: string;
}

let limits: InspectorLimits = { ...DEFAULT_INSPECTOR_LIMITS };
// [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — chế độ lấy mẫu cho bản chạy thật (ADR-0006 sửa đổi 1): không câu, không nơi gọi; chỉ thu khi người vận hành "đặt cờ" có hạn giờ
/**
 * 'dev' = thu mọi trace, có câu + nơi gọi (cấm ở bản thật). 'sampled' = chỉ thu khi có cờ còn hạn, theo tỷ lệ, không câu, không nơi gọi.
 * @bizcity-role CTR TRS
 */
export type InspectorMode = 'dev' | 'sampled';
/**
 * Trần của cờ lấy mẫu: tối đa 60 phút, tối đa 20 % yêu cầu.
 * @bizcity-role TRS GRD
 */
export const SAMPLE_MAX_MINUTES = 60;
/**
 * Maximum sampling rate (0.2, i.e. 20 % of requests) accepted by `armSampling`.
 * @bizcity-role TRS GRD
 */
export const SAMPLE_MAX_RATE = 0.2;
/**
 * Active sampling flag: sampled fraction of requests, expiry time (epoch ms) and who armed it.
 * @bizcity-role CTR TRS
 */
export interface SamplingFlag { rate: number; until: number; by: string }
let mode: InspectorMode = 'dev';
let sampling: SamplingFlag | null = null;
let unsubscribe: (() => void) | null = null;
const traces = new Map<string, TraceBuf>();

/**
 * Return whether the request inspector is currently capturing spans.
 * @bizcity-role TRS
 */
export function inspectorEnabled(): boolean {
  return unsubscribe !== null;
}

/**
 * Enable the request inspector with the given limits and mode (`dev` by default), subscribing to local spans if not already subscribed.
 * @bizcity-role TRS
 */
export function enableInspector(opts: Partial<InspectorLimits> & { mode?: InspectorMode } = {}): void {
  const { mode: m, ...lim } = opts;
  limits = { ...DEFAULT_INSPECTOR_LIMITS, ...lim };
  mode = m ?? 'dev';
  if (!unsubscribe) unsubscribe = addLocalSpanSink(onSpan);
}

/**
 * Stop capturing spans, drop all buffered traces and reset mode and sampling.
 * @bizcity-role TRS
 */
export function disableInspector(): void {
  unsubscribe?.();
  unsubscribe = null;
  traces.clear();
  mode = 'dev';
  sampling = null;
}

// [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — đặt / gỡ cờ lấy mẫu (chỉ ở chế độ sampled). Trả cờ đã đặt; tham số ngoài trần ⇒ ném.
/**
 * Arm sampled capture for a rate and number of minutes; throws unless the inspector is enabled in `sampled` mode and the values are within the caps.
 * @bizcity-role TRS
 */
export function armSampling(o: { rate: number; minutes: number; by: string }, now = Date.now()): SamplingFlag {
  if (!unsubscribe || mode !== 'sampled') throw new Error('Bàn soi không ở chế độ lấy mẫu (INSPECTOR=sampled)');
  if (!(o.rate > 0 && o.rate <= SAMPLE_MAX_RATE)) throw new Error(`Tỷ lệ phải trong (0, ${SAMPLE_MAX_RATE}]`);
  if (!(Number.isInteger(o.minutes) && o.minutes >= 1 && o.minutes <= SAMPLE_MAX_MINUTES)) throw new Error(`Thời gian phải là 1 … ${SAMPLE_MAX_MINUTES} phút`);
  sampling = { rate: o.rate, until: now + o.minutes * 60_000, by: o.by };
  return { ...sampling };
}
/**
 * Clear the sampling flag so sampled mode captures nothing.
 * @bizcity-role TRS
 */
export function disarmSampling(): void {
  sampling = null;
}
/**
 * Cờ còn hạn (hết hạn ⇒ null, tự gỡ).
 * @bizcity-role TRS
 */
export function samplingFlag(now = Date.now()): SamplingFlag | null {
  if (sampling && now >= sampling.until) sampling = null;
  return sampling ? { ...sampling } : null;
}
/** Trace này có được thu không. Theo traceId (cùng một trace: mọi span / câu cùng quyết định). */
function takes(traceId: string): boolean {
  if (mode === 'dev') return true;
  const f = samplingFlag();
  if (!f) return false;
  return parseInt(traceId.slice(0, 8), 16) / 0x1_0000_0000 < f.rate;
}

/**
 * Xoá bộ đệm, vẫn bật.
 * @bizcity-role TRS
 */
export function clearInspector(): void {
  traces.clear();
}

/**
 * Số đếm cho màn (không dữ liệu): bao nhiêu trace đang giữ, chỗ nghe lỗi bao nhiêu lần.
 * @bizcity-role TRS
 */
export function inspectorStats(): { enabled: boolean; mode: InspectorMode; sampling: Omit<SamplingFlag, 'by'> | null; traces: number; sinkErrors: number; limits: InspectorLimits } {
  const f = samplingFlag();
  return { enabled: inspectorEnabled(), mode, sampling: f ? { rate: f.rate, until: f.until } : null, traces: traces.size, sinkErrors: localSpanSinkErrors(), limits: { ...limits } };
}

function bufFor(traceId: string, now: number): TraceBuf {
  let b = traces.get(traceId);
  if (b) return b;
  for (const [k, old] of traces) {
    if (now - old.createdMs > limits.maxAgeMs) traces.delete(k);
    else break; // Map giữ thứ tự thêm ⇒ cũ nhất ở đầu
  }
  b = { traceId, createdMs: now, spans: [], sql: [], cache: [], dropped: { spans: 0, sql: 0, cache: 0 }, hidden: false };
  traces.set(traceId, b);
  while (traces.size > limits.maxTraces) traces.delete(traces.keys().next().value!);
  return b;
}

function onSpan(span: LocalSpan): void {
  if (!takes(span.traceId)) return;
  const b = bufFor(span.traceId, Date.now());
  if (String(span.attributes['bizcity.action.id'] ?? '').startsWith('core.inspect.')) b.hidden = true;
  if (b.spans.length >= limits.maxSpans) b.dropped.spans++;
  else b.spans.push(span);
}

/**
 * Gọi từ log của Kysely (db/client.ts) sau mỗi câu. Tắt / ngoài span / câu điều khiển ⇒ không làm gì. Không bao giờ ném.
 * @bizcity-role TRS
 */
export function inspectDbQuery(sqlText: string, durationMs: number, failed: boolean): void {
  if (!unsubscribe) return;
  try {
    const traceId = currentTraceId();
    if (!traceId || isControlSql(sqlText) || !takes(traceId)) return;
    const b = bufFor(traceId, Date.now());
    if (b.sql.length >= limits.maxSql) { b.dropped.sql++; return; }
    const norm = normalizeSql(sqlText);
    const { op, table } = sqlTarget(sqlText);
    const spanId = currentSpanId();
    // [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — chế độ sampled: không giữ câu, không lấy stack (chỉ dấu vân + loại + bảng + thời gian)
    const dev = mode === 'dev';
    const caller = dev ? callerOf() : undefined;
    b.sql.push({
      ...(spanId ? { spanId } : {}), fingerprint: fingerprintSql(norm), op, ...(table ? { table } : {}), text: dev ? norm : '',
      ...(caller ? { caller } : {}), durationMs, failed, atMs: Date.now(),
    });
  } catch {
    // nuot-loi: hỏng Bàn soi không làm hỏng câu SQL của nghiệp vụ (ADR-0006 §2.7)
  }
}

const tenantOf = (b: TraceBuf): string | undefined => {
  for (const s of b.spans) {
    const t = s.attributes['bizcity.tenant'];
    if (t !== undefined) return String(t);
  }
  return undefined;
};

function visible(b: TraceBuf, f: TraceFilter): boolean {
  if (b.hidden || (b.spans.length === 0 && b.sql.length === 0 && b.cache.length === 0)) return false;
  return f.tenantId === undefined || tenantOf(b) === f.tenantId;
}

function groupsOf(b: TraceBuf): SqlGroup[] {
  const byId = new Map(b.spans.map((s) => [s.spanId, s]));
  const actionOf = (spanId?: string): LocalSpan | undefined => {
    let cur = spanId ? byId.get(spanId) : undefined;
    for (let i = 0; cur && i < 64; i++) {
      if (cur.name.startsWith('action ')) return cur;
      cur = cur.parentSpanId ? byId.get(cur.parentSpanId) : undefined;
    }
    return undefined;
  };
  const groups = new Map<string, SqlGroup & { callerMap: Map<string, number> }>();
  for (const q of b.sql) {
    const act = actionOf(q.spanId);
    const key = `${act?.spanId ?? '-'}|${q.fingerprint}`;
    let g = groups.get(key);
    if (!g) {
      g = { fingerprint: q.fingerprint, op: q.op, ...(q.table ? { table: q.table } : {}), text: q.text, ...(act ? { action: act.name } : {}),
        count: 0, totalMs: 0, maxMs: 0, callers: [], flags: [], callerMap: new Map() };
      groups.set(key, g);
    }
    g.count++;
    g.totalMs += q.durationMs;
    g.maxMs = Math.max(g.maxMs, q.durationMs);
    if (q.failed && !g.flags.includes('failed')) g.flags.push('failed');
    const c = q.caller ?? '(không rõ)';
    g.callerMap.set(c, (g.callerMap.get(c) ?? 0) + 1);
  }
  return [...groups.values()].map(({ callerMap, ...g }) => {
    g.callers = [...callerMap].map(([caller, count]) => ({ caller, count })).sort((x, y) => y.count - x.count);
    if (g.count >= limits.duplicateMin) g.flags.push('duplicate');
    if (g.callers.some((c) => c.caller !== '(không rõ)' && c.count >= limits.n1Min)) g.flags.push('n1');
    if (g.maxMs >= limits.slowMs) g.flags.push('slow');
    return g;
  }).sort((x, y) => y.count - x.count || y.totalMs - x.totalMs);
}

// [2026-11-29 08:37 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 — mỗi span action ⇒ một khối; SQL / đệm / bước tính theo action gần nhất phía trên (như groupsOf)
function actionsOf(b: TraceBuf): ActionBlock[] {
  const byId = new Map(b.spans.map((s) => [s.spanId, s]));
  const nearest = (spanId: string | undefined, skipSelf = false): LocalSpan | undefined => {
    let cur = spanId ? byId.get(spanId) : undefined;
    if (skipSelf && cur) cur = cur.parentSpanId ? byId.get(cur.parentSpanId) : undefined;
    for (let i = 0; cur && i < 64; i++) {
      if (cur.name.startsWith('action ')) return cur;
      cur = cur.parentSpanId ? byId.get(cur.parentSpanId) : undefined;
    }
    return undefined;
  };
  const out = new Map<string, ActionBlock>();
  for (const s of b.spans) {
    if (!s.name.startsWith('action ')) continue;
    const a = s.attributes;
    const code = typeof a['bizcity.error.code'] === 'string' ? a['bizcity.error.code'] : undefined;
    const parent = nearest(s.spanId, true);
    out.set(s.spanId, {
      spanId: s.spanId, ...(parent ? { parentAction: String(parent.attributes['bizcity.action.id'] ?? parent.name.slice(7)) } : {}),
      action: String(a['bizcity.action.id'] ?? s.name.slice(7)),
      ...(a['bizcity.module'] !== undefined ? { module: String(a['bizcity.module']) } : {}),
      ...(a['bizcity.action.effect'] !== undefined ? { effect: String(a['bizcity.action.effect']) } : {}),
      dryRun: a['bizcity.dry_run'] === true,
      outcome: String(a['bizcity.outcome'] ?? (s.error ? 'error' : 'ok')),
      ...(code ? { code } : {}),
      authz: code === 'UNAUTHORIZED' ? 'unauthenticated' : code === 'FORBIDDEN' ? 'denied' : 'allowed',
      ...(a['bizcity.idempotency'] !== undefined ? { idempotency: String(a['bizcity.idempotency']) } : {}),
      ...(a['bizcity.mcp.via'] !== undefined ? { via: String(a['bizcity.mcp.via']) } : {}),
      startMs: s.startMs, durationMs: s.durationMs, sql: { count: 0, ms: 0 }, cache: { reads: 0, hits: 0 }, steps: [],
    });
  }
  for (const q of b.sql) { const blk = out.get(nearest(q.spanId)?.spanId ?? ''); if (blk) { blk.sql.count++; blk.sql.ms += q.durationMs; } }
  for (const c of b.cache) { const blk = out.get(nearest(c.spanId)?.spanId ?? ''); if (blk) { blk.cache.reads++; if (c.result === 'hit') blk.cache.hits++; } }
  for (const s of b.spans) {
    if (typeof s.attributes['bizcity.step'] !== 'string') continue;
    const blk = out.get(nearest(s.spanId)?.spanId ?? '');
    if (blk) blk.steps.push(String(s.attributes['bizcity.step']));
  }
  return [...out.values()].sort((x, y) => x.startMs - y.startMs);
}

function summarize(b: TraceBuf, groups: SqlGroup[]): TraceSummary {
  const ids = new Set(b.spans.map((s) => s.spanId));
  const roots = b.spans.filter((s) => !s.parentSpanId || !ids.has(s.parentSpanId)).sort((x, y) => x.startMs - y.startMs);
  const start = b.spans.length ? Math.min(...b.spans.map((s) => s.startMs)) : b.createdMs;
  const end = b.spans.length ? Math.max(...b.spans.map((s) => s.startMs + s.durationMs)) : b.createdMs;
  const tenantId = tenantOf(b);
  return {
    traceId: b.traceId, ...(tenantId ? { tenantId } : {}),
    root: roots[0]?.name ?? '(chưa có span)',
    startedAt: new Date(start).toISOString(),
    durationMs: Math.round((roots.length === 1 ? roots[0]!.durationMs : end - start) * 1000) / 1000,
    spanCount: b.spans.length,
    sqlCount: b.sql.length,
    sqlMs: Math.round(b.sql.reduce((n, q) => n + q.durationMs, 0) * 1000) / 1000,
    errors: b.spans.filter((s) => s.error || s.attributes['bizcity.outcome'] === 'error').length,
    rejected: b.spans.filter((s) => s.attributes['bizcity.outcome'] === 'rejected').length,
    duplicateGroups: groups.filter((g) => g.flags.includes('duplicate')).length,
    n1Groups: groups.filter((g) => g.flags.includes('n1')).length,
    slowSql: b.sql.filter((q) => q.durationMs >= limits.slowMs).length,
    cacheReads: b.cache.length,
    cacheHits: b.cache.filter((c) => c.result === 'hit').length,
    dropped: { ...b.dropped },
  };
}

// [2026-11-29 04:11 PM Johnny Chu - Chu Hoàng Anh] S006-I7-1 — gom lần đọc đệm theo vùng tên
function cacheGroupsOf(b: TraceBuf): CacheGroup[] {
  const m = new Map<string, CacheGroup & { keySet: Set<string> }>();
  for (const c of b.cache) {
    let g = m.get(c.cache);
    if (!g) { g = { cache: c.cache, hits: 0, misses: 0, stale: 0, errors: 0, loadMs: 0, keys: 0, keySet: new Set() }; m.set(c.cache, g); }
    if (c.result === 'hit') g.hits++; else if (c.result === 'miss') g.misses++; else if (c.result === 'stale') g.stale++; else g.errors++;
    g.loadMs += c.loadMs;
    g.keySet.add(c.keyHash);
  }
  return [...m.values()].map(({ keySet, ...g }) => ({ ...g, keys: keySet.size, loadMs: Math.round(g.loadMs * 1000) / 1000 }))
    .sort((x, y) => y.misses + y.stale - (x.misses + x.stale));
}

/**
 * Gọi từ lớp cache chung (cache/cache.ts) sau mỗi lần đọc. Tắt / ngoài span ⇒ không làm gì. Không bao giờ ném. Khoá chỉ giữ dạng băm.
 * @bizcity-role TRS
 */
export function inspectCacheRead(cache: string, result: CacheEntry['result'], loadMs: number, fullKey: string): void {
  if (!unsubscribe) return;
  try {
    const traceId = currentTraceId();
    if (!traceId || !takes(traceId)) return;
    const b = bufFor(traceId, Date.now());
    if (b.cache.length >= limits.maxCache) { b.dropped.cache++; return; }
    const spanId = currentSpanId();
    b.cache.push({ ...(spanId ? { spanId } : {}), cache, result, loadMs, keyHash: createHash('sha256').update(fullKey).digest('hex').slice(0, 8) });
  } catch {
    // nuot-loi: hỏng Bàn soi không làm hỏng lần đọc đệm (ADR-0006 §2.7)
  }
}

/**
 * Trace gần nhất trước.
 * @bizcity-role TRS
 */
export function listInspectorTraces(filter: TraceFilter = {}): TraceSummary[] {
  const out: TraceSummary[] = [];
  for (const b of [...traces.values()].reverse()) if (visible(b, filter)) out.push(summarize(b, groupsOf(b)));
  return out;
}

/**
 * Return the full detail of a buffered trace visible under the filter, or `undefined`.
 * @bizcity-role TRS
 */
export function getInspectorTrace(traceId: string, filter: TraceFilter = {}): TraceDetail | undefined {
  const b = traces.get(traceId);
  if (!b || !visible(b, filter)) return undefined;
  const groups = groupsOf(b);
  return { ...summarize(b, groups), spans: [...b.spans].sort((x, y) => x.startMs - y.startMs), sql: [...b.sql], groups, cache: [...b.cache], cacheGroups: cacheGroupsOf(b), actions: actionsOf(b) };
}

// Bật theo cấu hình (env.ts đã cấm 'dev' ở bản thật). Không cần app gọi gì thêm.
// [2026-12-01 08:50 PM Johnny Chu - Chu Hoàng Anh] S006-I5 Q-I5-3 — ngưỡng "câu trùng" lấy từ INSPECTOR_DUP_MIN (mặc định 3); trước: 2, cứng
// [2026-12-10 09:11 PM Johnny Chu - Chu Hoàng Anh] L-182 — env sai ⇒ bỏ qua bước bật (env nạp lười; điểm vào gọi assertEnv() và báo UAR_CONFIG_MISSING), không ném lúc import
try {
  if (env.INSPECTOR === 'dev') enableInspector({ duplicateMin: env.INSPECTOR_DUP_MIN });
  // [2026-11-29 09:30 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — bản chạy thật: bật chế độ lấy mẫu nhưng KHÔNG thu gì cho tới khi người vận hành đặt cờ (core.inspect.sample)
  else if (env.INSPECTOR === 'sampled') enableInspector({ mode: 'sampled', duplicateMin: env.INSPECTOR_DUP_MIN });
} catch (e) { if (!(e instanceof Error && e.name === 'EnvError')) throw e; } // nuot-loi: cấu hình sai được báo ở assertEnv() của điểm vào
