// @bizcity-layer P observability
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 08:03 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — gói truy vết bizcity_trace_pack@1 (bizcity-platform BIZCITY-TRACE-PACK-v1, 0.1.0-draft): dựng · cắt theo trần · tự quét
/**
 * Gói truy vết: một tệp JSON đủ để người khác tái hiện một lỗi mà không cần quyền vào hệ thống và không thấy dữ liệu của khách.
 *
 *   buildTracePack(detail, meta)   hàm thuần: TraceDetail của Bàn soi ⇒ gói (TP-1…4)
 *   scanTracePack(pack)            TP-7: tìm số điện thoại / email / token / đường dẫn tuyệt đối trong chính gói; trả danh sách phát hiện
 *
 * Nguồn đã sạch từ trước: SQL đã chuẩn hoá (không giá trị) ở collector, thuộc tính span qua danh sách cho phép ở tracing.
 * Ở đây vẫn lọc lại (TP-3) và quét lại (TP-7) — gói rời tiến trình, nên không tin một lớp duy nhất.
 */
import { ERROR_REMEDY } from '@bizcity/contracts';
import { allowedAttributes } from '../core/tracing.js';
import type { TraceDetail } from './collector.js';

/**
 * Schema identifier (`bizcity_trace_pack@1`) of an exported trace pack.
 * @bizcity-role CTR TRS
 */
export const TRACE_PACK_SCHEMA = 'bizcity_trace_pack@1';
/**
 * TP-4: trần kích thước gói (byte của JSON).
 * @bizcity-role TRS GRD
 */
export const TRACE_PACK_MAX_BYTES = 512 * 1024;

/**
 * Metadata supplied to `buildTracePack`: core version, module versions, last migration, related outbox events with deliveries and an optional clock.
 * @bizcity-role CTR TRS
 */
export interface TracePackMeta {
  version: string;
  modules: { id: string; version: string }[];
  lastMigration: string | null;
  events?: { type: string; subject: string; deliveries: { consumer: string; status: string | null; attempts: number | null }[] }[];
  now?: () => Date;
}

/**
 * Span in a trace pack: span and parent ids, name, kind, start offset and duration (ms), error flag and allow-listed attributes.
 * @bizcity-role CTR TRS
 */
export interface TracePackSpan {
  spanId: string;
  parentSpanId?: string;
  name: string;
  kind: string;
  startMs: number;
  durationMs: number;
  error: boolean;
  attributes: Record<string, string | number | boolean>;
}

/**
 * Exported trace pack for one request: schema, generation time, trace id, core and module versions, summary metrics, filtered spans, errors and related events.
 * @bizcity-role CTR TRS
 */
export interface TracePack {
  schema: typeof TRACE_PACK_SCHEMA;
  generatedAt: string;
  traceId: string;
  core: { version: string; modules: { id: string; version: string }[]; lastMigration: string | null };
  summary: { root: string; durationMs: number; spanCount: number; sqlCount: number; sqlMs: number; errors: number };
  spans: TracePackSpan[];
  sql: { fingerprint: string; op: string; table?: string; text: string; callers: { caller: string; count: number }[]; count: number; totalMs: number; flags: string[] }[];
  errors: { code: string; span: string; remedy?: unknown }[];
  events: NonNullable<TracePackMeta['events']>;
  truncated: false | { spans: number; sql: number };
}

/** TP-2: chỉ "tệp:dòng" tương đối; dạng tuyệt đối (ổ đĩa, /home, /Users, file://) ⇒ ba đoạn cuối. */
function relPath(p: string): string {
  if (/^(file:\/\/|[A-Za-z]:[\\/]|\/)/.test(p)) return p.replace(/^file:\/\//, '').split(/[\\/]/).slice(-3).join('/');
  return p.replace(/\\/g, '/');
}

/** Số đo làm tròn 3 chữ số: gọn hơn, và không để chuỗi số dài lẫn với mẫu số điện thoại của TP-7. */
const r3 = (n: number) => Math.round(n * 1000) / 1000;
const bytes = (o: unknown) => Buffer.byteLength(JSON.stringify(o), 'utf8');

/**
 * Build a `TracePack` from captured trace detail and metadata, keeping only allow-listed span attributes and computing summary, errors and SQL totals.
 * @bizcity-role TRS
 */
export function buildTracePack(d: TraceDetail, meta: TracePackMeta): TracePack {
  const spans: TracePackSpan[] = d.spans.map((s) => ({
    spanId: s.spanId, ...(s.parentSpanId ? { parentSpanId: s.parentSpanId } : {}), name: s.name, kind: s.kind,
    startMs: r3(s.startMs), durationMs: r3(s.durationMs), error: s.error,
    attributes: allowedAttributes(s.attributes) as Record<string, string | number | boolean>, // TP-3
  }));
  const errors: TracePack['errors'] = [];
  for (const s of spans) {
    const code = s.attributes['bizcity.error.code'];
    if (typeof code === 'string') errors.push({ code, span: s.name, ...(ERROR_REMEDY[code as keyof typeof ERROR_REMEDY] ? { remedy: ERROR_REMEDY[code as keyof typeof ERROR_REMEDY] } : {}) });
  }
  const pack: TracePack = {
    schema: TRACE_PACK_SCHEMA,
    generatedAt: (meta.now?.() ?? new Date()).toISOString(),
    traceId: d.traceId,
    core: { version: meta.version, modules: meta.modules, lastMigration: meta.lastMigration },
    summary: { root: d.root, durationMs: r3(d.durationMs), spanCount: d.spanCount, sqlCount: d.sqlCount, sqlMs: r3(d.sqlMs), errors: d.errors },
    spans,
    sql: d.groups.map((g) => ({
      fingerprint: g.fingerprint, op: g.op, ...(g.table ? { table: g.table } : {}), text: g.text,
      callers: g.callers.map((c) => ({ caller: relPath(c.caller), count: c.count })), count: g.count, totalMs: r3(g.totalMs), flags: [...g.flags],
    })),
    errors,
    events: meta.events ?? [],
    truncated: false,
  };
  return fitTracePack(pack);
}

/**
 * TP-4: quá trần ⇒ bỏ span sâu nhất trước (giữ span lỗi và gốc), rồi bớt nhóm SQL ít thời gian nhất; ghi số phần đã cắt.
 * @bizcity-role TRS
 */
export function fitTracePack(pack: TracePack, max = TRACE_PACK_MAX_BYTES): TracePack {
  if (bytes(pack) <= max) return pack;
  const parent = new Map(pack.spans.map((s) => [s.spanId, s.parentSpanId]));
  const depth = (id: string) => { let n = 0; for (let p = parent.get(id); p && n < 1_000; p = parent.get(p)) n++; return n; };
  const spans = [...pack.spans].sort((a, b) => depth(b.spanId) - depth(a.spanId));
  const sql = [...pack.sql].sort((a, b) => a.totalMs - b.totalMs);
  const cut = { spans: 0, sql: 0 };
  let out: TracePack = pack;
  while (bytes(out) > max) {
    const i = spans.findIndex((s) => !s.error && s.parentSpanId);
    if (i >= 0) { spans.splice(i, 1); cut.spans++; }
    else if (sql.length) { sql.shift(); cut.sql++; }
    else break;
    const keepS = new Set(spans.map((s) => s.spanId));
    const keepQ = new Set(sql.map((q) => q.fingerprint));
    out = { ...pack, spans: pack.spans.filter((s) => keepS.has(s.spanId)), sql: pack.sql.filter((q) => keepQ.has(q.fingerprint)), truncated: { ...cut } };
  }
  return out;
}

const SCAN: { kind: string; re: RegExp }[] = [
  { kind: 'email', re: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/ },
  { kind: 'phone', re: /(?<![0-9a-f])(?:\+?84|0)(?:[\s.-]?\d){8,10}(?![0-9a-f])/i },
  { kind: 'token', re: /\b(?:Bearer\s+[A-Za-z0-9._~+/-]{12,}|eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}|sk-[A-Za-z0-9]{16,}|gh[pousr]_[A-Za-z0-9]{20,})/ },
  { kind: 'abs-path', re: /(?:^|["\s(])(?:[A-Za-z]:\\|\/(?:home|Users|root|var|opt|srv)\/)/m },
];

// [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 — rủi ro chặn nhầm: chỉ quét GIÁ TRỊ CHỮ (số đo, số đếm là số ⇒ không bao giờ là SĐT / email)
/** Mọi giá trị chữ trong gói (cả tên khoá của thuộc tính), mỗi giá trị một dòng. */
function strings(v: unknown, out: string[] = []): string[] {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const x of v) strings(x, out);
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) { out.push(k); strings(x, out); }
  return out;
}

/**
 * TP-7: quét chính gói. Trả các loại phát hiện (không trả đoạn khớp — tránh lặp lại dữ liệu).
 * Đây là LƯỚI THỨ HAI. Lớp chặn chính là cấu trúc: gói chỉ chứa trường của danh sách cho phép (TP-3) và câu SQL đã chuẩn hoá
 * (giá trị ⇒ `?`), nên tên người, nội dung chứng từ không có đường vào. Regex không bắt được tên người — và không cần phải bắt.
 * @bizcity-role TRS GRD
 */
export function scanTracePack(pack: TracePack): string[] {
  const text = strings(pack).join('\n');
  return SCAN.filter((s) => s.re.test(text)).map((s) => s.kind);
}
