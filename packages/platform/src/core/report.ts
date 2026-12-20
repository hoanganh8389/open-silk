// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:43 PM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-1 — khung báo cáo ở lõi theo PHASE-005 · 85 (S005-F9-1 phần lõi; chủ duyệt làm 2026-12-02).
/**
 * KHUNG BÁO CÁO — Core KHÔNG tính số nghiệp vụ (Q-P5-12, R-CORE-8): app khai `source` (truy vấn của app, chạy trong giao dịch đã gắn đơn vị / RLS,
 * nhận phạm vi chi nhánh của vai); lõi áp quyền, nhóm theo chiều, tổng hợp đúng số thập phân (BigInt, không Number — R-MONEY), drill-down,
 * xuất CSV, ghi vết từng lần chạy (lineage: báo cáo, tham số, lúc, người, số dòng, băm truy vấn, mã lần chạy).
 *
 *   defineReport({ key, label, permission, params, source, dimensions, measures, labels?, drill? })
 *     ⇒ { run, export, def }:  `<key>.run`    GET  /api/v1/reports/<key>          (permission)   { runId, columns, rows, totals, … }
 *                               `<key>.export` GET  /api/v1/reports/<key>/export   (permission)   ?format=csv | xlsx | html, cùng tham số + bằng chứng
 *   core.reports.list  GET /api/v1/reports    (đăng nhập) báo cáo người xem có quyền chạy.
 * [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — xlsx: ô số thật (> 15 chữ số có nghĩa ⇒ chữ, không làm tròn); html: trang in A4, PDF = in từ trình duyệt.
 * Chưa có: PDF dựng sẵn ở máy chủ (cần nhúng phông tiếng Việt — chờ chủ chọn), mẫu in riêng từng báo cáo, chạy nền + chuông, đệm kết quả, biểu đồ.
 */
import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import type { Permission } from './auth.js';
import { writeAudit } from './audit.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { xlsxWorkbook } from './xlsx.js';

/**
 * Aggregation operator for a report measure: `sum`, `count`, `min` or `max`.
 * @bizcity-role CTR DAT
 */
export type Measure = 'sum' | 'count' | 'min' | 'max';
/**
 * Số đo: viết ngắn `'sum'` (gộp chính cột cùng tên) hoặc `{ op, of }` (gộp cột `of` — vd tổng và lớn nhất của cùng một cột).
 * @bizcity-role CTR DAT
 */
export type MeasureDef = Measure | { op: Measure; of: string };
const opOf = (m: MeasureDef): Measure => (typeof m === 'string' ? m : m.op);
const colOf = (name: string, m: MeasureDef): string => (typeof m === 'string' ? name : m.of);
/**
 * One report row, keyed by column name.
 * @bizcity-role CTR DAT
 */
export type ReportRow = Record<string, unknown>;
/**
 * Context passed to a report `source`: transaction, tenant id and the caller's `branchScope`, which the source must apply (null unrestricted, empty sees nothing).
 * @bizcity-role CTR GRD
 */
export interface ReportSourceCtx { tx: Db; tenantId: string; /** Chi nhánh của vai (null = không giới hạn; [] = không thấy gì) — app PHẢI áp vào truy vấn. */ branchScope: readonly string[] | null }
/**
 * Declarative report definition: `<module>.<name>` key, label, permission, zod params, row `source`, dimensions, measures, labels, drill-downs and source row cap.
 * @bizcity-role CTR DAT
 */
export interface ReportDef<P extends z.ZodObject = z.ZodObject> {
  /** `<module>.<tên>` */
  key: string;
  label: string;
  permission: Permission;
  params: P;
  source(ctx: ReportSourceCtx, params: z.infer<P>): Promise<ReportRow[]>;
  /** Cột nhóm được (chữ / mã / ngày). */
  dimensions: string[];
  /** Cột số và cách gộp. `sum` / `min` / `max` nhận số nguyên hoặc chuỗi thập phân; `count` đếm dòng. */
  measures: Record<string, MeasureDef>;
  labels?: Record<string, string>;
  // [2026-12-20 09:19 PM Johnny Chu - Chu Hoàng Anh] L1-06 — số đo người xem không có quyền thì không tính, không hiện, không vào tệp
  /** Permission needed to see a measure; without it the measure is left out of columns, rows, totals and exports. */
  measurePermissions?: Record<string, Permission>;
  /** Nhấp một ô chiều ⇒ màn danh sách nguồn đã lọc sẵn. */
  drill?: Record<string, (row: ReportRow) => { screen: string; filter: Record<string, unknown> } | null>;
  /** Trần số dòng nguồn (mặc định 100 000) — quá thì báo lỗi rõ thay vì làm treo máy. */
  maxSourceRows?: number;
}

// ── số thập phân chính xác (BigInt theo số chữ số lẻ lớn nhất) ────────────────────────
const DEC_RE = /^-?\d{1,30}(\.\d{1,12})?$/;
interface Dec { int: bigint; scale: number }
function toDec(v: unknown, where: string): Dec | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'bigint') return { int: v, scale: 0 };
  if (typeof v === 'number') {
    if (!Number.isSafeInteger(v)) throw new Error(`${where}: số có phần lẻ phải là chuỗi thập phân (R-MONEY), nhận ${v}`);
    return { int: BigInt(v), scale: 0 };
  }
  const s = String(v).trim();
  if (!DEC_RE.test(s)) throw new Error(`${where}: "${s.slice(0, 40)}" không phải số thập phân`);
  const [i, f = ''] = s.replace('-', '').split('.');
  const mag = BigInt(i! + f);
  return { int: s.startsWith('-') ? -mag : mag, scale: f.length };
}
const rescale = (d: Dec, scale: number): bigint => d.int * 10n ** BigInt(scale - d.scale);
function decToString(d: Dec): string {
  const neg = d.int < 0n; const s = (neg ? -d.int : d.int).toString().padStart(d.scale + 1, '0');
  const out = d.scale ? `${s.slice(0, -d.scale)}.${s.slice(-d.scale)}` : s;
  return neg ? `-${out}` : out;
}
function fold(op: Measure, acc: Dec | null, v: Dec): Dec {
  if (!acc) return v;
  const sc = Math.max(acc.scale, v.scale); const a = rescale(acc, sc); const b = rescale(v, sc);
  if (op === 'sum') return { int: a + b, scale: sc };
  if (op === 'min') return { int: a < b ? a : b, scale: sc };
  return { int: a > b ? a : b, scale: sc };
}
/**
 * Gộp các dòng theo `groupBy` (thứ tự ổn định theo khoá nhóm). Hàm thuần — test trực tiếp.
 * @bizcity-role DAT FND
 */
export function aggregate(rows: readonly ReportRow[], groupBy: readonly string[], measures: Record<string, MeasureDef>): { rows: ReportRow[]; totals: ReportRow } {
  const groups = new Map<string, { dims: ReportRow; acc: Record<string, Dec | null>; n: number }>();
  const total: Record<string, Dec | null> = {}; let totalN = 0;
  rows.forEach((r, idx) => {
    const k = JSON.stringify(groupBy.map((d) => r[d] ?? null));
    let g = groups.get(k);
    if (!g) { g = { dims: Object.fromEntries(groupBy.map((d) => [d, r[d] ?? null])), acc: {}, n: 0 }; groups.set(k, g); }
    g.n++; totalN++;
    for (const [m, md] of Object.entries(measures)) {
      const op = opOf(md);
      if (op === 'count') continue;
      const v = toDec(r[colOf(m, md)], `dòng ${idx + 1}, cột ${colOf(m, md)}`);
      if (v === null) continue;
      g.acc[m] = fold(op, g.acc[m] ?? null, v); total[m] = fold(op, total[m] ?? null, v);
    }
  });
  const out = (acc: Record<string, Dec | null>, n: number) => Object.fromEntries(Object.entries(measures).map(([m, md]) => [m, opOf(md) === 'count' ? n : acc[m] ? decToString(acc[m]!) : null]));
  const sorted = [...groups.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, g]) => ({ ...g.dims, ...out(g.acc, g.n) }));
  return { rows: sorted, totals: out(total, totalN) };
}

const KEY_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*)+$/; // khớp mã action <module>.<tên>.run (không gạch dưới)
const COL_RE = /^[a-z][a-z0-9_]{0,39}$/;
const reports = new Map<string, ReportDef>();
/**
 * Return every registered `ReportDef`, sorted by key.
 * @bizcity-role DAT
 */
export const listReportDefs = (): ReportDef[] => [...reports.values()].sort((a, b) => a.key.localeCompare(b.key));

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s; // chặn công thức khi mở bằng bảng tính
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

// [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — dạng xuất + trang in
/**
 * Supported report export formats: `csv`, `xlsx` and printable `html`.
 * @bizcity-role CTR DAT
 */
export const REPORT_EXPORT_FORMATS = ['csv', 'xlsx', 'html'] as const;
/**
 * One of the export formats in `REPORT_EXPORT_FORMATS`.
 * @bizcity-role CTR DAT
 */
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];
const esc = (v: unknown) => (v === null || v === undefined ? '' : String(v)).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/**
 * Trang HTML tự đủ để in khổ A4 (trình duyệt: In ⇒ Lưu dạng PDF). Không script, không tài nguyên ngoài; mọi giá trị đã thoát.
 * @bizcity-role UIX
 */
export function reportPrintHtml(a: { title: string; columns: readonly { field: string; label: string; kind: 'dimension' | 'measure' }[]; rows: readonly ReportRow[]; totals: readonly unknown[];
  params: Record<string, unknown>; groupBy: readonly string[]; runId: string; at: string }): string {
  const num = (c: { kind: string }) => (c.kind === 'measure' ? ' class="so"' : '');
  const params = Object.entries(a.params).filter(([, v]) => v !== undefined && v !== '').map(([k, v]) => `${esc(k)} = ${esc(typeof v === 'object' ? JSON.stringify(v) : v)}`).join(' · ');
  return `<!doctype html>\n<html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(a.title)}</title>
<style>@page{size:A4;margin:12mm}body{font-family:"Segoe UI",Roboto,Arial,sans-serif;font-size:11pt;color:#111;margin:0}h1{font-size:15pt;margin:0 0 4px}
.meta{color:#555;font-size:9pt;margin-bottom:10px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #bbb;padding:4px 6px;vertical-align:top}
th{background:#f2f2f2;text-align:left}td.so,th.so{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}tfoot td{font-weight:600;background:#fafafa}
thead{display:table-header-group}tr{break-inside:avoid}</style></head><body>
<h1>${esc(a.title)}</h1>
<div class="meta">Nhóm theo: ${esc(a.groupBy.join(', ') || '(không)')}${params ? ` · Tham số: ${params}` : ''} · Lập lúc ${esc(a.at)} · Mã lần chạy ${esc(a.runId)}</div>
<table><thead><tr>${a.columns.map((c) => `<th${num(c)}>${esc(c.label)}</th>`).join('')}</tr></thead>
<tbody>${a.rows.map((r) => `<tr>${a.columns.map((c) => `<td${num(c)}>${esc(r[c.field])}</td>`).join('')}</tr>`).join('\n')}</tbody>
<tfoot><tr>${a.columns.map((c, i) => `<td${num(c)}>${esc(a.totals[i])}</td>`).join('')}</tr></tfoot></table>
</body></html>\n`;
}

/**
 * Validate and register a `ReportDef`, returning `run` and `export` actions that load source rows, group by dimensions with exact decimal measures and audit each run; throws on an invalid definition.
 * @bizcity-role DAT RNT
 */
export function defineReport<P extends z.ZodObject>(def: ReportDef<P>): { run: AnyActionDef; export: AnyActionDef; def: ReportDef<P> } {
  const bad: string[] = [];
  // [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — groupBy / format là tham số của lõi
  for (const k of ['groupBy', 'format']) if (k in (def.params.shape ?? {})) bad.push(`tham số "${k}" do lõi dùng (nhóm theo / dạng xuất) — đặt tên khác`);
  if (!KEY_RE.test(def.key)) bad.push(`key "${def.key}" phải dạng <module>.<tên> (chữ thường, số, -; không gạch dưới)`);
  if (!def.label?.trim()) bad.push('thiếu label');
  const cols = [...def.dimensions, ...Object.keys(def.measures)];
  for (const c of cols) if (!COL_RE.test(c)) bad.push(`cột "${c}" sai khuôn (chữ thường, số, _)`);
  if (new Set(cols).size !== cols.length) bad.push('một cột vừa là chiều vừa là số đo');
  for (const [m, md] of Object.entries(def.measures)) {
    if (!['sum', 'count', 'min', 'max'].includes(opOf(md))) bad.push(`số đo ${m}: "${opOf(md)}" không hỗ trợ`);
    if (typeof md !== 'string' && !COL_RE.test(md.of)) bad.push(`số đo ${m}: of "${md.of}" sai khuôn`);
  }
  for (const d of Object.keys(def.drill ?? {})) if (!def.dimensions.includes(d)) bad.push(`drill "${d}" không phải chiều`);
  for (const m of Object.keys(def.measurePermissions ?? {})) if (!Object.hasOwn(def.measures, m)) bad.push(`measurePermissions "${m}" không phải số đo`);
  if (bad.length) throw new Error(`defineReport ${def.key}: ${bad.join('; ')}`);
  if (reports.has(def.key) && reports.get(def.key) !== def) throw new Error(`Báo cáo ${def.key} khai hai lần`);
  reports.set(def.key, def as unknown as ReportDef);

  const max = def.maxSourceRows ?? 100_000;
  const Input = def.params.extend({ groupBy: z.union([z.string(), z.array(z.string())]).optional() });
  const path = `/api/v1/reports/${def.key}`;
  async function compute(ctx: ActionContext, input: Record<string, unknown>) {
    const { groupBy: gb, ...p } = input as { groupBy?: string | string[] } & Record<string, unknown>;
    const groupBy = gb === undefined ? def.dimensions : (Array.isArray(gb) ? gb : gb.split(',')).filter(Boolean);
    for (const d of groupBy) if (!def.dimensions.includes(d)) throw Errors.validation(`"${d}" không phải chiều của báo cáo ${def.label}`, { field: 'groupBy' });
    const params = def.params.parse(p);
    const src = await def.source({ tx: ctx.data.tx as Db, tenantId: ctx.tenant.id, branchScope: ctx.branchScope }, params as z.infer<P>);
    if (src.length > max) throw Errors.validation(`Báo cáo ${def.label} có ${src.length} dòng nguồn, quá ${max}: thu hẹp tham số`, { field: 'params' });
    let agg: ReturnType<typeof aggregate>;
    const measures = Object.fromEntries(Object.entries(def.measures).filter(([m]) => { const need = def.measurePermissions?.[m]; return !need || ctx.can(need); })); // [2026-12-20 09:19 PM Johnny Chu - Chu Hoàng Anh] L1-06
    try { agg = aggregate(src, groupBy, measures); }
    catch (e) { throw Errors.validation(`Báo cáo ${def.label}: ${(e as Error).message}`); }
    const queryHash = `sha256:${createHash('sha256').update(JSON.stringify({ key: def.key, params, groupBy })).digest('hex').slice(0, 32)}`;
    const runId = randomUUID();
    // lineage: mỗi lần chạy một dòng nhật ký (không chép số liệu) — tệp xuất mang mã lần chạy
    await writeAudit(ctx.data.tx as Db, { tenantId: ctx.tenant.id, actor: ctx.actor.id, action: 'report.run', objectType: 'report', objectId: def.key,
      after: { runId, params, groupBy, rowCount: agg.rows.length, sourceRows: src.length, queryHash } });
    return { groupBy, params, agg, queryHash, runId, sourceRows: src.length, shown: new Set([...def.dimensions, ...Object.keys(measures)]) };
  }
  const columns = (shown: ReadonlySet<string>) => cols.filter((c) => shown.has(c)).map((c) => ({ field: c, label: def.labels?.[c] ?? c, kind: def.dimensions.includes(c) ? 'dimension' as const : 'measure' as const }));
  const run = defineAction({
    id: `${def.key}.run`, title: `Báo cáo: ${def.label}`, permission: def.permission, effect: 'read', idempotency: 'natural',
    input: Input as unknown as z.ZodObject,
    output: z.object({ report: z.string(), runId: z.string(), queryHash: z.string(), at: z.string(), groupBy: z.array(z.string()), params: z.record(z.string(), z.unknown()),
      columns: z.array(z.object({ field: z.string(), label: z.string(), kind: z.enum(['dimension', 'measure']) })),
      rows: z.array(z.record(z.string(), z.unknown())), totals: z.record(z.string(), z.unknown()), sourceRows: z.number() }),
    expose: { http: { method: 'GET', path }, mcp: true, ai: 'read' },
    async handler(ctx, input) {
      const r = await compute(ctx, input as Record<string, unknown>);
      const rows = r.agg.rows.map((row) => {
        const drill = Object.fromEntries(Object.entries(def.drill ?? {}).filter(([d]) => r.groupBy.includes(d)).map(([d, f]) => [d, f(row)]).filter(([, v]) => v));
        return Object.keys(drill).length ? { ...row, __drill: drill } : row;
      });
      return { report: def.key, runId: r.runId, queryHash: r.queryHash, at: new Date().toISOString(), groupBy: r.groupBy, params: r.params as Record<string, unknown>,
        columns: columns(r.shown).filter((c) => c.kind === 'measure' || r.groupBy.includes(c.field)), rows, totals: r.agg.totals, sourceRows: r.sourceRows };
    },
  });
  // [2026-12-03 12:20 AM Johnny Chu - Chu Hoàng Anh] KHUNG-REPORT-2 — xuất ba dạng: csv (mặc định, như cũ) · xlsx (ô số thật, base64) · html (trang in A4 ⇒ trình duyệt "Lưu PDF")
  const exp = defineAction({
    id: `${def.key}.export`, title: `Xuất báo cáo: ${def.label}`, permission: def.permission, effect: 'write', idempotency: 'natural', sideEffects: ['analysis'],
    input: Input.extend({ format: z.enum(REPORT_EXPORT_FORMATS).default('csv') }) as unknown as z.ZodObject,
    output: z.object({ format: z.enum(REPORT_EXPORT_FORMATS), filename: z.string(), contentType: z.string(), content: z.string(), encoding: z.enum(['utf8', 'base64']), runId: z.string(), rowCount: z.number() }),
    expose: { http: { method: 'GET', path: `${path}/export` }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'report', objectId: () => def.key },
    async handler(ctx, input) {
      const { format, ...rest } = input as { format: ReportExportFormat } & Record<string, unknown>;
      const r = await compute(ctx, rest);
      const cs = columns(r.shown).filter((c) => c.kind === 'measure' || r.groupBy.includes(c.field));
      const totalRow = cs.map((c, i) => (i === 0 && c.kind === 'dimension' ? 'Tổng' : c.kind === 'measure' ? r.agg.totals[c.field] : ''));
      ctx.evidence.note('runId', r.runId); ctx.evidence.note('queryHash', r.queryHash); ctx.evidence.note('rows', r.agg.rows.length); ctx.evidence.note('format', format);
      const stem = `${def.key}-${r.runId.slice(0, 8)}`;
      const base = { format, runId: r.runId, rowCount: r.agg.rows.length };
      if (format === 'xlsx') {
        const book = xlsxWorkbook({ sheet: def.label, columns: cs.map((c) => ({ label: c.label, kind: c.kind === 'measure' ? 'number' : 'text' })),
          rows: r.agg.rows.map((row) => cs.map((c) => row[c.field])), footer: totalRow });
        return { ...base, filename: `${stem}.xlsx`, contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', content: book.toString('base64'), encoding: 'base64' as const };
      }
      if (format === 'html') {
        return { ...base, filename: `${stem}.html`, contentType: 'text/html; charset=utf-8', encoding: 'utf8' as const,
          content: reportPrintHtml({ title: def.label, columns: cs, rows: r.agg.rows, totals: totalRow, params: r.params as Record<string, unknown>, groupBy: r.groupBy, runId: r.runId, at: new Date().toISOString() }) };
      }
      const lines = [cs.map((c) => csvCell(c.label)).join(','), ...r.agg.rows.map((row) => cs.map((c) => csvCell(row[c.field])).join(',')), totalRow.map(csvCell).join(',')];
      return { ...base, filename: `${stem}.csv`, contentType: 'text/csv; charset=utf-8', content: '﻿' + lines.join('\r\n') + '\r\n', encoding: 'utf8' as const };
    },
  });
  return { run, export: exp, def };
}

/**
 * Action `core.reports.list` (GET /api/v1/reports): list the registered reports the caller can run, with dimensions, measures and run path.
 * @bizcity-role DAT
 */
export const reportsListAction = defineAction({
  id: 'core.reports.list', title: 'Báo cáo được chạy', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ items: z.array(z.object({ key: z.string(), label: z.string(), dimensions: z.array(z.string()), measures: z.record(z.string(), z.string()), path: z.string() })) }),
  expose: { http: { method: 'GET', path: '/api/v1/reports' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    return { items: listReportDefs().filter((r) => ctx.can(r.permission)).map((r) => ({ key: r.key, label: r.label, dimensions: r.dimensions, measures: Object.fromEntries(Object.entries(r.measures).map(([m, md]) => [m, typeof md === 'string' ? md : `${md.op}(${md.of})`])), path: `/api/v1/reports/${r.key}` })) };
  },
});
/**
 * Report actions an app mounts: currently only `reportsListAction` (`core.reports.list`).
 * @bizcity-role DAT RNT
 */
export const REPORT_ACTIONS: readonly AnyActionDef[] = [reportsListAction] as AnyActionDef[];
