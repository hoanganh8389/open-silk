// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 10:00 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1 app mỏng: nguồn quan sát của Bàn điều tra rút từ open-ketoan
//   (apps/api/src/modules/system/devtools.sources.ts, PHASE-019 W2–W5; phần địa chỉ khai ở cấu hình đơn vị: đóng góp của Nguyễn Văn Thủy, 2026-11-25).
//   Khác bản app: probe PromQL / bảng Grafana / câu gợi ý do app khai (setDevtoolsText, DevtoolsOptions.probes / dashboards); lõi giữ bộ trung tính.
/**
 * Nguồn quan sát của Bàn điều tra.
 *
 * - Địa chỉ đọc MỖI LẦN GỌI: địa chỉ khai ở cấu hình đơn vị (sourceOverrides, nạp bởi cong-cu.ts) rồi tới env DEVTOOLS_*_URL.
 *   Trống = nguồn "chưa bật" → NOT_READY { backend, reason: 'off' } (không 500 — công cụ quan sát là tuỳ chọn).
 *   Không trả lời trong 5 giây / lỗi mạng → reason 'down'; trả mã lạ → 'bad-response'.
 * - Gọi bằng fetch có sẵn, không thêm phụ thuộc.
 * - Truy vấn LogQL / TraceQL chỉ dựng từ mẫu cố định trong tệp này; giá trị chèn đã qua khuôn Zod ở action VÀ được thoát ký tự ở đây (hai lớp).
 * - Log: chỉ giữ trường trong danh sách cho phép; dòng không mang đúng đơn vị của phiên bị bỏ (lọc lần hai, không tin bộ lọc của Loki).
 */
import { env } from '../../config/env.js';
import { Errors } from '../errors.js';
import { devtoolsText } from './text.js';

/**
 * Observability backend the investigation desk can query: `tempo`, `loki`, `prometheus` or `alertmanager`.
 * @bizcity-role CTR TRS
 */
export type Backend = 'tempo' | 'loki' | 'prometheus' | 'alertmanager';
/**
 * Availability of an observability backend: `off` (not configured), `up` or `down`.
 * @bizcity-role CTR TRS
 */
export type SourceState = 'off' | 'up' | 'down';

const TIMEOUT_MS = 5_000;
const PING_TIMEOUT_MS = 2_000;

/**
 * Hard limits for investigation queries: 24 h log window, 200 log lines, 7-day trace window, 50 traces and 30 queries per minute per user.
 * @bizcity-role TRS GRD
 */
export const LIMITS = { logHours: 24, logLines: 200, traceDays: 7, traces: 50, perMinute: 30 } as const;

/**
 * Địa chỉ nguồn khai ở cấu hình đơn vị (máy chủ API gọi tới) — ưu tiên hơn biến môi trường DEVTOOLS_*_URL.
 * @bizcity-role TRS RNT
 */
export const sourceOverrides: Partial<Record<Backend, string>> = {};
function baseUrl(b: Backend): string {
  const raw = sourceOverrides[b] || { tempo: env.DEVTOOLS_TEMPO_URL, loki: env.DEVTOOLS_LOKI_URL, prometheus: env.DEVTOOLS_PROMETHEUS_URL, alertmanager: env.DEVTOOLS_ALERTMANAGER_URL }[b];
  return raw.trim().replace(/\/+$/, '');
}

const EXAMPLE: Record<Backend, string> = { tempo: 'tempo:3200', loki: 'loki:3100', prometheus: 'prometheus:9090', alertmanager: 'alertmanager:9093' };

/**
 * Build a `notReady` error explaining that an observability backend is not configured, down or returned a bad response.
 * @bizcity-role TRS
 */
export const unavailable = (backend: Backend, reason: 'off' | 'down' | 'bad-response') =>
  Errors.notReady(
    reason === 'off' ? devtoolsText().sourceOff(backend, `http://${EXAMPLE[backend]}`)
      : reason === 'down' ? devtoolsText().sourceDown(backend) : devtoolsText().sourceBad(backend),
    { backend, reason },
  );

/**
 * GET JSON từ một nguồn. 404 trả về cho người gọi quyết (trace không có); mã khác 2xx → bad-response.
 * @bizcity-role TRS INT
 */
export async function getJson(b: Backend, path: string, query: Record<string, string> = {}): Promise<{ status: number; body: unknown }> {
  const base = baseUrl(b);
  if (!base) throw unavailable(b, 'off');
  const url = new URL(base + path);
  for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
  let res: Response;
  try {
    res = await fetch(url, { headers: { accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw unavailable(b, 'down');
  }
  if (res.status === 404) return { status: 404, body: null };
  if (!res.ok) throw unavailable(b, 'bad-response');
  try {
    return { status: res.status, body: await res.json() };
  } catch {
    throw unavailable(b, 'bad-response');
  }
}

/**
 * Tình trạng một nguồn cho status: không ném lỗi. Tempo / Loki: hỏi đường nhẹ của API truy vấn, không hỏi /ready (đo bộ ghi, 503 từng lúc).
 * @bizcity-role TRS
 */
export async function ping(b: Backend): Promise<SourceState> {
  const base = baseUrl(b);
  if (!base) return 'off';
  const path = { tempo: '/api/echo', loki: '/loki/api/v1/status/buildinfo', prometheus: '/-/ready', alertmanager: '/-/ready' }[b];
  try {
    const res = await fetch(base + path, { signal: AbortSignal.timeout(PING_TIMEOUT_MS) });
    return res.ok ? 'up' : 'down';
  } catch {
    return 'down';
  }
}

/**
 * Chuỗi trong LogQL / TraceQL: đặt trong ngoặc kép, thoát \ và " (và xuống dòng). Khuôn Zod đã chặn trước — đây là lớp thứ hai.
 * @bizcity-role GRD FND
 */
export function quote(s: string): string {
  return `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r')}"`;
}

// ---------------------------------------------------------------- Loki ----

/**
 * Bộ lọc tuỳ chọn của màn Nhật ký — mọi giá trị đã qua khuôn Zod ở action.
 * @bizcity-role CTR TRS
 */
export interface LogFilter {
  level?: 'error' | 'warn' | 'info';
  errCode?: string;
  evt?: string;
  route?: string;
  traceId?: string;
}

/**
 * Mẫu LogQL đóng. `tenant` luôn do máy chủ gắn từ phiên.
 * @bizcity-role TRS
 */
export const LOGQL = {
  byRequest: (requestId: string, tenant: string) => `{service="api"} | reqId=${quote(requestId)} | json | tenant=${quote(tenant)}`,
  byTrace: (traceId: string, tenant: string) => `{service="api"} | traceId=${quote(traceId)} | json | tenant=${quote(tenant)}`,
  /** Nhật ký: nhãn `level` (promtail gắn) lọc ở bộ chọn luồng; còn lại lọc sau `| json`. Dòng không phải JSON bị bỏ (`__error__`). */
  list: (tenant: string, f: LogFilter) =>
    `{service="api"${f.level ? `, level=${quote(f.level)}` : ''}}` +
    (f.traceId ? ` | traceId=${quote(f.traceId)}` : '') +
    ` | json | __error__="" | tenant=${quote(tenant)}` +
    (f.errCode ? ` | errCode=${quote(f.errCode)}` : '') +
    (f.evt ? ` | evt=${quote(f.evt)}` : '') +
    (f.route ? ` | route=${quote(f.route)}` : ''),
  /** Số yêu cầu có mã lỗi trong khung, theo mã (truy vấn số đo, không trả dòng log). */
  errorsByCode: (tenant: string, range: string) =>
    `sum by (errCode) (count_over_time({service="api"} | json | __error__="" | tenant=${quote(tenant)} | errCode != "" [${range}]))`,
  /** Số dòng "xong yêu cầu" chậm hơn 1 giây trong khung. */
  slowRequests: (tenant: string, range: string) =>
    `sum(count_over_time({service="api"} | json | __error__="" | tenant=${quote(tenant)} | ms > 1000 [${range}]))`,
};

/**
 * Filtered log line returned to the investigation desk: time, level, message plus allowed extra fields.
 * @bizcity-role CTR TRS
 */
export interface LogLine {
  time: string;
  level: string;
  msg: string;
  [field: string]: unknown;
}

const LEVELS: Record<number, string> = { 10: 'trace', 20: 'debug', 30: 'info', 40: 'warn', 50: 'error', 60: 'fatal' };
/**
 * Trường log được trả. `err` xử lý riêng.
 * @bizcity-role TRS GRD
 */
export const LOG_FIELDS = ['reqId', 'traceId', 'route', 'method', 'status', 'ms', 'errCode', 'evt', 'module', 'action', 'docType', 'docKey', 'version'] as const;

/**
 * Một dòng log pino → dòng đã lọc; dòng không thuộc đơn vị (hoặc không phân tích được) → null.
 * @bizcity-role TRS GRD
 */
export function filterLogLine(raw: string, tenant: string, opts: { ops: boolean }): LogLine | null {
  let o: Record<string, unknown>;
  try {
    o = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
  if (o === null || typeof o !== 'object' || String(o.tenant ?? '') !== String(tenant)) return null;
  const line: LogLine = {
    time: typeof o.time === 'number' ? new Date(o.time).toISOString() : String(o.time ?? ''),
    level: typeof o.level === 'number' ? LEVELS[o.level] ?? String(o.level) : String(o.level ?? ''),
    msg: typeof o.msg === 'string' ? o.msg : '',
  };
  for (const k of LOG_FIELDS) {
    const v = o[k];
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') line[k] = v;
  }
  const err = o.err as Record<string, unknown> | undefined;
  if (err && typeof err === 'object') {
    // Chế độ Đơn vị chỉ thấy loại lỗi; thông điệp / ngăn xếp có thể chứa giá trị dữ liệu → chỉ chế độ Vận hành.
    line.err = {
      ...(typeof err.type === 'string' ? { type: err.type } : {}),
      ...(opts.ops && typeof err.message === 'string' ? { message: err.message } : {}),
      ...(opts.ops && typeof err.stack === 'string' ? { stack: err.stack } : {}),
    };
  }
  return line;
}

/**
 * Loki query_range theo mẫu → dòng đã lọc. Mặc định cũ trước; `newest: true` lấy N dòng MỚI NHẤT của khung và trả mới trước.
 * @bizcity-role TRS INT
 */
export async function queryLogs(query: string, tenant: string, range: { from: Date; to: Date }, opts: { ops: boolean; limit?: number; newest?: boolean }): Promise<LogLine[]> {
  const { body } = await getJson('loki', '/loki/api/v1/query_range', {
    query,
    start: String(BigInt(range.from.getTime()) * 1_000_000n),
    end: String(BigInt(range.to.getTime()) * 1_000_000n),
    limit: String(Math.min(opts.limit ?? LIMITS.logLines, LIMITS.logLines)),
    direction: opts.newest ? 'backward' : 'forward',
  });
  const result = ((body as { data?: { result?: unknown } } | null)?.data?.result ?? null) as { values?: [string, string][] }[] | null;
  if (!Array.isArray(result)) throw unavailable('loki', 'bad-response');
  const rows: { ns: bigint; line: LogLine }[] = [];
  for (const stream of result) {
    for (const v of Array.isArray(stream.values) ? stream.values : []) {
      const line = typeof v?.[1] === 'string' ? filterLogLine(v[1], tenant, opts) : null;
      if (line) rows.push({ ns: BigInt(String(v[0] ?? '0')), line });
    }
  }
  rows.sort((a, b) => (a.ns < b.ns ? -1 : a.ns > b.ns ? 1 : 0) * (opts.newest ? -1 : 1));
  return rows.slice(0, LIMITS.logLines).map((r) => r.line);
}

/**
 * Truy vấn số đo tức thời của Loki (vector) → [{ nhãn, giá trị }].
 * @bizcity-role TRS INT
 */
export async function queryLogMetric(query: string, at = new Date()): Promise<{ metric: Record<string, string>; value: number }[]> {
  const { body } = await getJson('loki', '/loki/api/v1/query', { query, time: String(BigInt(at.getTime()) * 1_000_000n) });
  const result = (body as { data?: { result?: unknown } } | null)?.data?.result;
  if (!Array.isArray(result)) throw unavailable('loki', 'bad-response');
  return (result as { metric?: Record<string, string>; value?: [number, string] }[]).map((r) => ({ metric: r.metric ?? {}, value: Number(r.value?.[1] ?? 0) }));
}

// --------------------------------------------------------------- Tempo ----

/**
 * Bộ lọc tìm trace — giá trị đã qua khuôn Zod ở action.
 * @bizcity-role CTR TRS
 */
export interface TraceFilter {
  outcome?: 'error' | 'rejected' | 'failed';
  module?: string;
  minDurationMs?: number;
}

/**
 * Mẫu TraceQL đóng: điều kiện đặt trên CÙNG một span mang `bizcity.tenant` (span HTTP sau xác thực, span action) — máy chủ gắn đơn vị.
 * `select` chỉ xin các thuộc tính cần hiện; kết quả vẫn lọc lại bằng TRACE_ATTRIBUTES.
 * @bizcity-role TRS GRD
 */
export function traceSearchQuery(tenant: string, f: TraceFilter): string {
  const cond = [`span.bizcity.tenant = ${quote(tenant)}`];
  if (f.outcome === 'failed') cond.push('span.bizcity.outcome != "ok"');
  else if (f.outcome) cond.push(`span.bizcity.outcome = ${quote(f.outcome)}`);
  if (f.module) cond.push(`span.bizcity.module = ${quote(f.module)}`);
  if (f.minDurationMs) cond.push(`duration > ${Math.trunc(f.minDurationMs)}ms`);
  return `{ ${cond.join(' && ')} } | select(span.bizcity.module, span.bizcity.action.id, span.bizcity.error.code, span.bizcity.outcome, span.http.route, span.http.response.status_code)`;
}

/**
 * Trace search hit: trace id, root span name, start time, duration and the merged, filtered attributes of matching spans.
 * @bizcity-role CTR TRS
 */
export interface TraceHit {
  traceId: string;
  rootName: string;
  startedAt: string;
  durationMs: number;
  /** Thuộc tính của span khớp (đã lọc) — gộp các span khớp của trace. */
  attributes: Record<string, string | number | boolean>;
}

type Attr = string | number | boolean;
type SearchSpan = { spanID?: string; name?: string; attributes?: { key: string; value: Record<string, unknown> }[] };

/** Span khớp của một trace trong kết quả /api/search: chỉ thuộc tính được phép, bỏ bizcity.tenant; cùng spanID (spanSet và spanSets) gộp một. */
function matchedSpans(t: Record<string, unknown>, allowed: ReadonlySet<string>): { name: string; attributes: Record<string, Attr> }[] {
  const sets = (Array.isArray(t.spanSets) ? t.spanSets : t.spanSet ? [t.spanSet] : []) as { spans?: SearchSpan[] }[];
  const seen = new Set<string>();
  const out: { name: string; attributes: Record<string, Attr> }[] = [];
  for (const set of sets) for (const sp of set.spans ?? []) {
    if (sp.spanID && seen.has(sp.spanID)) continue;
    if (sp.spanID) seen.add(sp.spanID);
    const attributes: Record<string, Attr> = {};
    for (const a of sp.attributes ?? []) {
      if (!allowed.has(a.key) || a.key === 'bizcity.tenant') continue;
      const v = a.value ?? {};
      const val = typeof v.stringValue === 'string' ? v.stringValue : v.intValue !== undefined ? Number(v.intValue) : typeof v.boolValue === 'boolean' ? v.boolValue : undefined;
      if (val !== undefined) attributes[a.key] = val;
    }
    out.push({ name: typeof sp.name === 'string' ? sp.name : '', attributes });
  }
  return out;
}

/**
 * Tempo /api/search → trace thô đã kiểm khuôn traceID. Hai mốc cùng làm tròn LÊN giây: khoảng giữ đúng bằng khung (7 ngày = 168 giờ);
 * làm tròn start xuống + end lên thành 168 giờ 1 giây thì Tempo trả 400 "exceeds 168h0m0s" (đo trên Tempo 2.6.1).
 */
async function search(query: string, range: { from: Date; to: Date }, limit: number, spss: number): Promise<Record<string, unknown>[]> {
  const { body } = await getJson('tempo', '/api/search', {
    q: query,
    start: String(Math.ceil(range.from.getTime() / 1000)),
    end: String(Math.ceil(range.to.getTime() / 1000)),
    limit: String(Math.min(limit, LIMITS.traces)),
    spss: String(spss),
  });
  const traces = (body as { traces?: unknown } | null)?.traces;
  if (!Array.isArray(traces)) throw unavailable('tempo', 'bad-response');
  return (traces as Record<string, unknown>[]).filter((t) => typeof t.traceID === 'string' && /^[0-9a-f]{1,32}$/i.test(t.traceID));
}

/** Phần chung của một trace tìm được. Tempo bỏ số 0 đầu của traceID → đệm trái đủ 32 ký tự. */
const hitHead = (t: Record<string, unknown>) => ({
  traceId: (t.traceID as string).toLowerCase().padStart(32, '0'),
  rootName: typeof t.rootTraceName === 'string' ? t.rootTraceName : '',
  startedAt: new Date(Number(BigInt(String(t.startTimeUnixNano ?? '0')) / 1_000_000n)).toISOString(),
  durationMs: typeof t.durationMs === 'number' ? t.durationMs : 0,
});

/**
 * Danh sách trace; thuộc tính của các span khớp gộp lại (span đầu thắng).
 * @bizcity-role TRS INT
 */
export async function searchTraces(query: string, range: { from: Date; to: Date }, limit: number, allowed: ReadonlySet<string>): Promise<TraceHit[]> {
  return (await search(query, range, limit, 3)).map((t) => {
    const attributes: Record<string, Attr> = {};
    for (const sp of matchedSpans(t, allowed)) for (const [k, v] of Object.entries(sp.attributes)) if (attributes[k] === undefined) attributes[k] = v;
    return { ...hitHead(t), attributes };
  });
}

/**
 * Trace search hit that lists each matching span with its filtered attributes instead of merged attributes.
 * @bizcity-role CTR TRS
 */
export interface SpanHit extends Omit<TraceHit, 'attributes'> {
  spans: { name: string; attributes: Record<string, Attr> }[];
}

/**
 * Mẫu TraceQL đóng cho Lỗi theo module: span có kết quả `outcome` là CON CHÁU của span mang đơn vị (`>>`: Tempo trả span vế phải, gồm cả
 * span step / db không mang bizcity.tenant), hợp (`||`) với chính span mang đơn vị (route không qua action chỉ có span HTTP).
 * @bizcity-role TRS GRD
 */
export function moduleErrorsQuery(tenant: string, outcome: 'error' | 'rejected'): string {
  const t = `span.bizcity.tenant = ${quote(tenant)}`;
  const o = `span.bizcity.outcome = ${quote(outcome)}`;
  return `({ ${t} } >> { ${o} }) || { ${t} && ${o} } | select(name, span.bizcity.module, span.bizcity.action.id, span.bizcity.step, span.bizcity.layer, span.bizcity.error.code)`;
}

/**
 * Trace kèm từng span khớp (≤ 10 span mỗi trace).
 * @bizcity-role TRS INT
 */
export async function searchSpans(query: string, range: { from: Date; to: Date }, limit: number, allowed: ReadonlySet<string>): Promise<SpanHit[]> {
  return (await search(query, range, limit, 10)).map((t) => ({ ...hitHead(t), spans: matchedSpans(t, allowed) }));
}

/**
 * Khung thời gian theo tên: Nhật ký ≤ 24 giờ, trace ≤ 7 ngày.
 * @bizcity-role TRS
 */
export const WINDOWS = { '1h': 3600_000, '6h': 6 * 3600_000, '24h': 24 * 3600_000, '7d': 7 * 24 * 3600_000 } as const;
/**
 * Named time window key for investigation queries: `1h`, `6h`, `24h` or `7d`.
 * @bizcity-role CTR TRS
 */
export type WindowKey = keyof typeof WINDOWS;
/**
 * Return the `{ from, to }` range covering the named window `w` and ending at `now`.
 * @bizcity-role FND TRS
 */
export const windowRange = (w: WindowKey, now = new Date()) => ({ from: new Date(now.getTime() - WINDOWS[w]), to: now });

/**
 * Khung thời gian tra log ≤ 24 giờ: có mốc `at` thì ±12 giờ quanh mốc, không thì 24 giờ gần nhất; không vượt hiện tại.
 * @bizcity-role TRS FND
 */
export function logWindow(at?: string, now = new Date()): { from: Date; to: Date } {
  const half = (LIMITS.logHours / 2) * 3600_000;
  if (at) {
    const t = new Date(at).getTime();
    const to = Math.min(t + half, now.getTime());
    return { from: new Date(to - 2 * half), to: new Date(to) };
  }
  return { from: new Date(now.getTime() - 2 * half), to: now };
}

// ------------------------------------------------- Vận hành ----

/**
 * Grafana dashboard reference (uid and title) used only to build links.
 * @bizcity-role CTR TRS
 */
export interface Dashboard {
  uid: string;
  title: string;
}

/**
 * Bảng Grafana dùng chung của bộ giám sát Bizcity — chỉ để dựng link, API không gọi Grafana. App thêm bảng nghiệp vụ qua DevtoolsOptions.dashboards.
 * @bizcity-role TRS
 */
export const CORE_DASHBOARDS: readonly Dashboard[] = [
  { uid: 'bizcity-tong-quan', title: '01 — Tổng quan' },
  { uid: 'bizcity-api', title: '02 — API theo route' },
  { uid: 'bizcity-postgresql', title: '03 — CSDL PostgreSQL' },
  { uid: 'bizcity-nhat-ky', title: '06 — Nhật ký & cảnh báo' },
  { uid: 'bizcity-su-kien', title: '07 — Đường sự kiện' },
  { uid: 'bizcity-don-vi', title: '08 — Đa đơn vị' },
];

/**
 * Health probe for operations mode: key, label, fixed PromQL expression, unit and warn/bad thresholds matching the alert of the same name.
 * @bizcity-role CTR TRS
 */
export interface HealthProbe {
  key: string;
  label: string;
  /** PromQL CỐ ĐỊNH — không nhận tham số; vế điều kiện của cảnh báo cùng tên trong alerts.yml. */
  expr: string;
  unit: 'bool' | 'ratio' | 'seconds' | 'count';
  /** Ngưỡng của cảnh báo: vượt `bad` → bad, vượt `warn` → warn. `bool`: 0 = bad. */
  warn?: number;
  bad?: number;
  alert: string;
  dashboard: string;
}

/**
 * Số đo sức khoẻ dùng chung (API, CSDL, đường sự kiện). App thêm số đo nghiệp vụ qua DevtoolsOptions.probes.
 * @bizcity-role TRS
 */
export const CORE_PROBES: readonly HealthProbe[] = [
  { key: 'api-up', label: 'API trả lời /metrics', expr: 'min(up{job="api"})', unit: 'bool', alert: 'ApiDown', dashboard: 'bizcity-tong-quan' },
  { key: 'error-rate', label: 'Tỉ lệ lỗi 5xx (5 phút)', expr: 'sum(rate(bizcity_http_requests_total{job="api", status=~"5.."}[5m])) / sum(rate(bizcity_http_requests_total{job="api"}[5m]))', unit: 'ratio', bad: 0.05, alert: 'HighErrorRate', dashboard: 'bizcity-api' },
  { key: 'p95', label: 'Thời gian phản hồi p95 (5 phút)', expr: 'histogram_quantile(0.95, sum by (le) (rate(bizcity_http_request_duration_seconds_bucket{job="api"}[5m])))', unit: 'seconds', warn: 1, alert: 'HighLatency', dashboard: 'bizcity-api' },
  { key: 'pg-up', label: 'PostgreSQL', expr: 'min(pg_up)', unit: 'bool', alert: 'PostgreSQLDown', dashboard: 'bizcity-postgresql' },
  { key: 'pool', label: 'Bão hoà pool kết nối', expr: 'max((max by (instance) (bizcity_db_pool_connections{job="api", state="total"}) - max by (instance) (bizcity_db_pool_connections{job="api", state="idle"})) / max by (instance) (bizcity_db_pool_max{job="api"}))', unit: 'ratio', warn: 0.8, alert: 'DbPoolSaturation', dashboard: 'bizcity-postgresql' },
  { key: 'outbox-dead', label: 'Việc giao sự kiện chết', expr: 'max(bizcity_outbox_deliveries{job="api", status="dead"})', unit: 'count', warn: 0, alert: 'OutboxDeadLetter', dashboard: 'bizcity-su-kien' },
  { key: 'outbox-age', label: 'Việc giao chờ lâu nhất', expr: 'max(bizcity_outbox_oldest_pending_seconds{job="api"})', unit: 'seconds', warn: 300, alert: 'OutboxBacklog', dashboard: 'bizcity-su-kien' },
];

/**
 * Mức của một số đo theo ngưỡng cảnh báo. Không có dữ liệu → 'none' (khác 0).
 * @bizcity-role TRS
 */
export function probeLevel(p: HealthProbe, value: number | null): 'ok' | 'warn' | 'bad' | 'none' {
  if (value === null || Number.isNaN(value)) return 'none';
  if (p.unit === 'bool') return value >= 1 ? 'ok' : 'bad';
  if (p.bad !== undefined && value > p.bad) return 'bad';
  if (p.warn !== undefined && value > p.warn) return 'warn';
  return 'ok';
}

/**
 * Prometheus /api/v1/query của một biểu thức cố định → một số (vector rỗng / NaN / Inf → null).
 * @bizcity-role TRS INT
 */
export async function queryProm(expr: string): Promise<number | null> {
  const { body } = await getJson('prometheus', '/api/v1/query', { query: expr });
  const data = (body as { status?: string; data?: { result?: { value?: [number, string] }[] } } | null);
  if (data?.status !== 'success' || !Array.isArray(data.data?.result)) throw unavailable('prometheus', 'bad-response');
  const v = data.data!.result![0]?.value?.[1];
  const n = v === undefined ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Active Alertmanager alert as shown in the investigation desk: name, severity, state, start time, summary and description.
 * @bizcity-role CTR TRS
 */
export interface AlertView {
  name: string;
  severity: string;
  state: string;
  startsAt: string;
  summary: string;
  description: string;
  /** Đường bảng Grafana trong chú thích của luật (`/d/<uid>`), null nếu không có. */
  dashboard: string | null;
}

/**
 * Alertmanager /api/v2/alerts → cảnh báo đang bật (không lấy nhãn nào ngoài alertname / severity).
 * @bizcity-role TRS INT
 */
export async function listAlerts(): Promise<AlertView[]> {
  const { body } = await getJson('alertmanager', '/api/v2/alerts', { active: 'true', silenced: 'false', inhibited: 'false' });
  if (!Array.isArray(body)) throw unavailable('alertmanager', 'bad-response');
  return (body as { labels?: Record<string, string>; annotations?: Record<string, string>; status?: { state?: string }; startsAt?: string }[])
    .filter((a) => typeof a.labels?.alertname === 'string')
    .map((a) => ({
      name: a.labels!.alertname!,
      severity: a.labels?.severity ?? '',
      state: a.status?.state ?? '',
      startsAt: a.startsAt ?? '',
      summary: a.annotations?.summary ?? '',
      description: a.annotations?.description ?? '',
      dashboard: /^\/d\/[a-z0-9-]+$/.test(a.annotations?.dashboard ?? '') ? a.annotations!.dashboard! : null,
    }))
    .sort((x, y) => (x.severity === 'critical' ? 0 : 1) - (y.severity === 'critical' ? 0 : 1) || x.startsAt.localeCompare(y.startsAt));
}

/**
 * Link Explore của Grafana 11 (khuôn `panes`) mở một trace trong nguồn Tempo (uid `tempo`). Grafana tự đăng nhập riêng; link mở tab mới, không nhúng.
 * @bizcity-role TRS
 */
export function grafanaTraceLink(base: string, traceId: string): string {
  const panes = { a: { datasource: 'tempo', queries: [{ refId: 'A', datasource: { type: 'tempo', uid: 'tempo' }, queryType: 'traceql', query: traceId }], range: { from: 'now-7d', to: 'now' } } };
  return `${base.replace(/\/+$/, '')}/explore?schemaVersion=1&orgId=1&panes=${encodeURIComponent(JSON.stringify(panes))}`;
}

// --------------------------------------------------------- giới hạn ----

const calls = new Map<string, number[]>();

/**
 * ≤ 30 truy vấn / phút / người. Bộ nhớ trong tiến trình — đủ cho một API; nhiều bản API thì mỗi bản đếm riêng.
 * @bizcity-role GRD
 */
export function takeQuota(actor: string, now = Date.now()): void {
  const recent = (calls.get(actor) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= LIMITS.perMinute) {
    calls.set(actor, recent);
    throw Errors.rateLimited(devtoolsText().rateLimited(LIMITS.perMinute));
  }
  recent.push(now);
  calls.set(actor, recent);
}

/**
 * Cho test: xoá bộ đếm.
 * @bizcity-role TST
 */
export function resetQuota(): void {
  calls.clear();
}
