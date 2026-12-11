// @bizcity-layer P entity
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 10:55 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 nhập nền — nhập tệp lớn ở nền (mockup n7, chủ duyệt 2026-12-03; Q-N-1…Q-N-5, docs/ui/NHAP-TU-TEP.md).
/**
 * NHẬP NỀN — tệp tới 200 000 dòng · 50 MB · 200 cột (Q-N-5). ≤ 5 000 dòng vẫn đi đường chạy ngay `<entity>.import` (không đổi).
 *
 *   <entity>.import-start  POST <path>/import-jobs   (quyền ghi của thực thể) { file, fileName?, mapping?, autoWrite = true } ⇒ việc nhập.
 *                          Kiểm ngay: đọc được tệp, trần nền, ghép cột, đủ cột bắt buộc (thiếu ⇒ details.headers), quyền cột nhạy cảm.
 *                          Lưu tệp vào kho tệp của lõi (document_attachments, loại 'import-upload', docRef bizcity.import-job:<id>),
 *                          ghi một dòng import_jobs (0020), xếp việc `bizcity.platform.import-file` subject `import:<người>` ⇒ MỖI NGƯỜI MỘT
 *                          VIỆC CHẠY, việc sau xếp hàng (outbox giữ thứ tự theo subject). Nhớ cách ghép cột (bizcity.import.mappings, Q-N-1).
 *   core.imports.get       GET  /api/v1/imports/:id          việc của tôi + 100 lỗi đầu
 *   core.imports.list      GET  /api/v1/imports              50 việc gần nhất của tôi (chưa hết hạn)
 *   core.imports.errors    GET  /api/v1/imports/:id/errors   danh sách lỗi .csv (≤ 1 000 lỗi đầu; error_count là tổng)
 *   core.imports.cancel    POST /api/v1/imports/:id/cancel   huỷ khi đang xếp hàng / đang chạy thử / chờ ghi; tệp xoá ngay
 *   core.imports.write     POST /api/v1/imports/:id/write    autoWrite = false: chạy thử xong không lỗi ⇒ người bấm "Ghi" (kiểm lại rồi ghi)
 *   Mọi action trên: chỉ việc của CHÍNH người gọi (khác người ⇒ NOT_FOUND), không mở cho trợ lý / MCP.
 *
 * Việc `bizcity.platform.import-file` (một lượt giao = một giao dịch của dispatcher):
 *   queued → checking (giao dịch ngắn riêng) → kiểm mọi dòng bằng ĐÚNG bộ kiểm của đường chạy ngay (EntityImporter.check), tiến độ ghi
 *   bằng giao dịch ngắn riêng sau mỗi 1 000 dòng (đọc được trong lúc chạy; thấy "cancelled" ⇒ dừng) →
 *     có lỗi ⇒ checked + danh sách lỗi, KHÔNG ghi dòng nào (Q-N-2) · không lỗi + autoWrite ⇒ writing → ghi MỌI dòng trong giao dịch của
 *     lượt giao (theo lô) ⇒ done cùng commit: có lỗi giữa chừng / tiến trình chết ⇒ không dòng nào được ghi, chạy lại không nhân đôi ·
 *     không lỗi + autoWrite = false ⇒ checked (chờ "Ghi").
 *   Lỗi bất ngờ ⇒ ROLLBACK TO SAVEPOINT (bỏ mọi dòng đã ghi) ⇒ failed + chuông, không thử lại (người nhập bấm lại).
 *   Xong (done / failed / checked có lỗi / cancelled) ⇒ xoá tệp khỏi ổ (documents.removeTemporary), giữ dòng + lỗi tới expires_at (7 ngày).
 *   Giao lại (phát lại / tiến trình khác) khi việc đã xong ⇒ không làm gì. Chuông cho người nhập: có lỗi · chờ ghi · đã ghi · lỗi.
 *   Việc chạy bằng các quyền phụ người nhập có LÚC BẮT ĐẦU (cột granted).
 *   Lịch `bizcity.platform.import-cleanup` (hằng ngày) xoá việc quá expires_at (và tệp nếu còn).
 *
 * App bật: registerJobs(IMPORT_JOBS) lúc khởi động + mountActions(app, IMPORT_ACTIONS). Chưa registerJobs ⇒ import-start báo NOT_READY
 * (không xếp việc mà không ai chạy).
 */
import { sql, type RawBuilder } from 'kysely';
import { z } from 'zod';
import { db, type Db } from '../db/client.js';
import { defineAction, type ActionContext, type AnyActionDef } from '../core/actions.js';
import type { Permission } from '../core/auth.js';
import { documents } from '../core/documents.js';
import { Errors } from '../core/errors.js';
import { emitEvent, listSubscribers, type SubscriberContext } from '../core/events.js';
import { defineJob, defineSchedule } from '../core/jobs.js';
import { parseCsv, readXlsx, SheetReadError, SHEET_BG_MAX_BYTES, SHEET_BG_MAX_ROWS, SHEET_MAX_COLS, type SheetFormat } from '../core/sheet-read.js';
import { rememberImportMapping } from '../core/user-meta.js';
import { getEntity, type EntityImporter, type ImportError } from './entity.js';

const MODULE = 'bizcity.platform';
/**
 * Trần nhập nền (Q-N-5): dòng dữ liệu, byte, cột.
 * @bizcity-role GRD
 */
export const IMPORT_MAX_ROWS = SHEET_BG_MAX_ROWS - 1;
/**
 * Maximum file size in bytes for a background import (same as the background sheet reader limit).
 * @bizcity-role GRD
 */
export const IMPORT_MAX_BYTES = SHEET_BG_MAX_BYTES;
/**
 * Maximum number of columns in a background import file (same as the sheet reader limit).
 * @bizcity-role GRD
 */
export const IMPORT_MAX_COLS = SHEET_MAX_COLS;
/**
 * Số lỗi đầu được giữ để xem / tải (error_count vẫn là tổng).
 * @bizcity-role DAT
 */
export const IMPORT_ERRORS_KEPT = 1000;
/**
 * Giữ kết quả + danh sách lỗi bao nhiêu ngày sau khi xong (Q-N-5).
 * @bizcity-role DAT
 */
export const IMPORT_KEEP_DAYS = 7;
const STATUSES = ['queued', 'checking', 'checked', 'writing', 'done', 'failed', 'cancelled'] as const;
type Status = (typeof STATUSES)[number];
const LIMITS = { maxRows: SHEET_BG_MAX_ROWS, maxBytes: SHEET_BG_MAX_BYTES };

const ErrRow = z.object({ row: z.number(), field: z.string(), message: z.string() });
/**
 * Zod schema of a background import job: id, entity, file name and format, status, write flags, column mapping, progress and error counts, message and timestamps.
 * @bizcity-role CTR DAT
 */
export const ImportJobSchema = z.object({
  id: z.string(), entity: z.string(), fileName: z.string(), format: z.enum(['csv', 'xlsx']), status: z.enum(STATUSES),
  autoWrite: z.boolean(), writeRequested: z.boolean(), mapping: z.record(z.string(), z.string()),
  total: z.number(), checked: z.number(), written: z.number(), errorCount: z.number(), errorsTruncated: z.boolean(), message: z.string(),
  createdAt: z.string(), updatedAt: z.string(), finishedAt: z.string().nullable(), expiresAt: z.string().nullable(),
});
/**
 * Background import job as returned by the API, inferred from `ImportJobSchema`.
 * @bizcity-role CTR DAT
 */
export type ImportJob = z.infer<typeof ImportJobSchema>;

interface JobRow {
  id: string; entity_key: string; created_by: string; file_name: string; file_format: SheetFormat; attachment_id: string | null;
  mapping: Record<string, string>; granted: string[]; auto_write: boolean; write_requested: boolean; status: Status;
  total: number; checked: number; written: number; error_count: number; errors: ImportError[]; message: string;
  created_at: Date; updated_at: Date; finished_at: Date | null; expires_at: Date | null;
}
const iso = (d: Date | string | null) => (d === null ? null : new Date(d).toISOString());
const toJob = (r: JobRow): ImportJob => ({
  id: String(r.id), entity: r.entity_key, fileName: r.file_name, format: r.file_format, status: r.status, autoWrite: r.auto_write,
  writeRequested: r.write_requested, mapping: r.mapping ?? {}, total: r.total, checked: r.checked, written: r.written, errorCount: r.error_count,
  errorsTruncated: r.error_count > (r.errors?.length ?? 0), message: r.message, createdAt: iso(r.created_at)!, updatedAt: iso(r.updated_at)!,
  finishedAt: iso(r.finished_at), expiresAt: iso(r.expires_at),
});
const KEEP = sql`now() + make_interval(days => ${IMPORT_KEEP_DAYS})`;

/**
 * Lỗi đọc tệp ⇒ VALIDATION có lý do; quá trần ⇒ câu chỉ cách sửa (tách tệp); quá cỡ chạy ngay mà còn dưới trần nền ⇒ background = true.
 * @bizcity-role GRD
 */
export function sheetError(e: SheetReadError, startAction: string, o: { tooLargeForSync?: boolean } = {}) {
  if (o.tooLargeForSync && e.reason === 'too_large') {
    return Errors.validation(`${e.message} chạy ngay — nhập ở nền (${startAction}), tối đa ${IMPORT_MAX_BYTES / 1024 / 1024} MB`, { field: 'file', reason: 'too_large', background: true, action: startAction });
  }
  if (e.reason === 'too_many_rows' || e.reason === 'too_large' || e.reason === 'too_many_cols') {
    return Errors.validation(`${e.message} — tách thành nhiều tệp nhỏ hơn rồi nhập từng tệp`, { field: 'file', reason: e.reason, fix: 'split' });
  }
  return Errors.validation(e.message, { field: 'file', reason: e.reason });
}
/** Đọc nội dung tệp (byte) theo trần nhập nền. */
function readUpload(format: SheetFormat, data: Buffer): string[][] {
  if (format === 'xlsx') return readXlsx(data, LIMITS);
  if (data.length > IMPORT_MAX_BYTES) throw new SheetReadError('too_large', `Tệp quá ${IMPORT_MAX_BYTES / 1024 / 1024} MB`);
  return parseCsv(data.toString('utf8'), LIMITS);
}

const SELECT = sql`SELECT id::text, entity_key, created_by, file_name, file_format, attachment_id::text, mapping, granted, auto_write, write_requested, status,
  total, checked, written, error_count, errors, message, created_at, updated_at, finished_at, expires_at FROM import_jobs`;
const RETURNING = sql`RETURNING id::text, entity_key, created_by, file_name, file_format, attachment_id::text, mapping, granted, auto_write, write_requested, status,
  total, checked, written, error_count, errors, message, created_at, updated_at, finished_at, expires_at`;
async function jobRow(tx: Db, tenantId: string, id: string): Promise<JobRow | undefined> {
  return (await sql<JobRow>`${SELECT} WHERE tenant_id = ${tenantId} AND id = ${id}::bigint`.execute(tx)).rows[0];
}
/** Giao dịch ngắn riêng (tiến độ, nhận việc): commit ngay, đọc được từ lời gọi khác trong lúc việc còn chạy. */
const short = <T>(fn: (trx: Db) => Promise<T>): Promise<T> => db.transaction().execute(fn);
const CANCELLED = new Error('import cancelled');

// ── việc nền ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
const JobInput = z.object({ jobId: z.string().regex(/^\d{1,19}$/), phase: z.enum(['check', 'write']) });
/**
 * Background job `<module>.import-file` that runs the check or write phase of an import job, retried up to 3 times.
 * @bizcity-role RNT DAT
 */
export const importJob = defineJob<z.infer<typeof JobInput>>({
  id: `${MODULE}.import-file`, module: MODULE, label: 'Nhập tệp ở nền', input: JobInput, retry: { maxAttempts: 3 },
  async handle(ctx, { jobId, phase }) { await runImport(ctx, jobId, phase); },
});

async function runImport(ctx: SubscriberContext, jobId: string, phase: 'check' | 'write'): Promise<void> {
  const tenantId = ctx.tenantId;
  const job = await jobRow(ctx.tx, tenantId, jobId);
  if (!job) return;
  // việc đã xong / đã huỷ / đang chờ "Ghi" (giao lại, phát lại) ⇒ không làm gì. checking / writing = lượt trước chết giữa chừng ⇒ làm lại.
  const resumable: Status[] = phase === 'check' ? ['queued', 'checking', 'writing'] : ['checked', 'checking', 'writing'];
  if (!resumable.includes(job.status)) return;
  if (phase === 'write' && job.status === 'checked' && (!job.write_requested || job.error_count > 0)) return;
  const claimed = await short((trx) => sql`UPDATE import_jobs SET status = 'checking', checked = 0, written = 0, updated_at = now()
     WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status = ${job.status}`.execute(trx));
  if (!Number(claimed.numAffectedRows ?? 0)) return; // vừa bị huỷ
  const ent = getEntity(job.entity_key);
  const can = (p: Permission) => job.granted.includes(p);
  const label = ent?.label ?? job.entity_key;
  const progress = async (set: RawBuilder<unknown>, status: Status) => {
    const r = await short((trx) => sql`UPDATE import_jobs SET ${set}, updated_at = now() WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status = ${status}`.execute(trx));
    if (!Number(r.numAffectedRows ?? 0)) throw CANCELLED;
  };
  await sql`SAVEPOINT import_job`.execute(ctx.tx);
  try {
    if (!ent?.importer) throw Errors.notReady(`Thực thể ${job.entity_key} không còn nhập được (chưa nạp / không có ghi sinh ra)`);
    if (!job.attachment_id) throw Errors.notFound('tệp đã tải lên');
    const file = await documents.readAttachment(ctx.tx, tenantId, job.attachment_id);
    let rows: string[][];
    try { rows = readUpload(job.file_format, file.data); }
    catch (e) { if (e instanceof SheetReadError) throw sheetError(e, `${job.entity_key}.import-start`); throw e; }
    const plan = ent.importer.plan(rows[0] ?? [], job.mapping, can);
    const { good, errors, total } = await ent.importer.check(ctx.tx, tenantId, rows, plan, can, (last) => progress(sql`checked = ${last}`, 'checking'));
    if (errors.length) {
      const r = await sql`UPDATE import_jobs SET status = 'checked', checked = ${rows.length - 1}, error_count = ${errors.length}, errors = ${JSON.stringify(errors.slice(0, IMPORT_ERRORS_KEPT))}::jsonb,
          message = ${`${errors.length} lỗi trên ${total} dòng — chưa ghi dòng nào`}, finished_at = now(), expires_at = ${KEEP}, updated_at = now()
        WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status = 'checking'`.execute(ctx.tx);
      await sql`RELEASE SAVEPOINT import_job`.execute(ctx.tx);
      await dropFile(ctx, job);
      if (Number(r.numAffectedRows ?? 0)) await bell(ctx, job, 'errors', `Nhập ${label.toLowerCase()}: chạy thử xong, ${errors.length} lỗi — chưa ghi dòng nào`, 'Tải danh sách lỗi, sửa trong tệp rồi nhập lại.');
      return;
    }
    if (!job.auto_write && phase === 'check') {
      await sql`UPDATE import_jobs SET status = 'checked', checked = ${rows.length - 1}, error_count = 0, errors = '[]'::jsonb,
          message = ${`${good.length} dòng hợp lệ — bấm "Ghi" để ghi`}, expires_at = ${KEEP}, updated_at = now()
        WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status = 'checking'`.execute(ctx.tx);
      await sql`RELEASE SAVEPOINT import_job`.execute(ctx.tx);
      await bell(ctx, job, 'ready', `Nhập ${label.toLowerCase()}: chạy thử xong, ${good.length} dòng hợp lệ — bấm "Ghi" để ghi`);
      return;
    }
    await progress(sql`status = 'writing', checked = ${rows.length - 1}, written = 0`, 'checking');
    // ghi MỌI dòng trong giao dịch của lượt giao: một lỗi / tiến trình chết ⇒ không dòng nào được ghi (Q-N-2), chạy lại không nhân đôi
    await ent.importer.insert(ctx.tx, tenantId, job.created_by, good, (n) => progress(sql`written = ${n}`, 'writing'));
    const [mod] = job.entity_key.split('.') as [string];
    await emitEvent(ctx.tx, { tenantId, type: `${job.entity_key}.imported`, subject: `${job.entity_key}:*`, source: mod, actor: { kind: job.created_by.startsWith('apikey:') ? 'apikey' : 'user', id: job.created_by }, data: { count: good.length, jobId } });
    const done = await sql`UPDATE import_jobs SET status = 'done', written = ${good.length}, error_count = 0, errors = '[]'::jsonb, message = ${`Đã ghi ${good.length} dòng`},
        finished_at = now(), expires_at = ${KEEP}, updated_at = now()
      WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status = 'writing'`.execute(ctx.tx);
    if (!Number(done.numAffectedRows ?? 0)) throw CANCELLED; // ai đó đổi trạng thái giữa chừng ⇒ không ghi gì
    await sql`RELEASE SAVEPOINT import_job`.execute(ctx.tx);
    await dropFile(ctx, job);
    await bell(ctx, job, 'done', `Đã nhập ${good.length} ${label.toLowerCase()}`);
  } catch (e) {
    await sql`ROLLBACK TO SAVEPOINT import_job`.execute(ctx.tx);
    await sql`RELEASE SAVEPOINT import_job`.execute(ctx.tx);
    if (e === CANCELLED) { await dropFile(ctx, job); return; }
    const known = typeof (e as { code?: unknown }).code === 'string' && /^[A-Z_]+$/.test((e as { code: string }).code);
    const msg = (known ? (e as Error).message : `Lỗi hệ thống khi nhập (${(e as Error)?.name ?? 'Error'}) — bấm nhập lại; còn lỗi thì báo quản trị`).slice(0, 500);
    const r = await sql`UPDATE import_jobs SET status = 'failed', written = 0, message = ${msg}, finished_at = now(), expires_at = ${KEEP}, updated_at = now()
      WHERE tenant_id = ${tenantId} AND id = ${jobId}::bigint AND status IN ('checking', 'writing')`.execute(ctx.tx);
    await dropFile(ctx, job);
    if (Number(r.numAffectedRows ?? 0)) await bell(ctx, job, 'failed', `Nhập ${label.toLowerCase()} không xong: ${msg}`);
  }
}

async function dropFile(ctx: { tx: Db; tenantId: string }, job: Pick<JobRow, 'attachment_id'>): Promise<void> {
  if (job.attachment_id) await documents.removeTemporary(ctx.tx, ctx.tenantId, job.attachment_id, `system:${MODULE}.import-file`);
}
const userIdOf = (actor: string) => /^user:(\d{1,19})$/.exec(actor)?.[1];
/** Chuông cho người nhập (chỉ người dùng; khoá API không có chuông). Một mục / trạng thái / việc (dedupeKey). */
async function bell(ctx: SubscriberContext, job: JobRow, kind: 'errors' | 'ready' | 'done' | 'failed', title: string, body?: string): Promise<void> {
  const uid = userIdOf(job.created_by);
  if (!uid) return;
  await ctx.notify.send({ to: { userId: uid }, title: title.slice(0, 200), ...(body ? { body } : {}), link: `/imports/${job.id}`, dedupeKey: `import:${job.id}:${kind}` });
}

/**
 * Dọn hằng ngày: việc quá expires_at ⇒ xoá tệp (nếu còn) + xoá dòng.
 * @bizcity-role DAT RNT
 */
export const importCleanup = defineSchedule({
  id: `${MODULE}.import-cleanup`, module: MODULE, every: 'daily', label: 'Dọn việc nhập quá hạn giữ (7 ngày)',
  async handle(ctx) {
    const old = (await sql<{ id: string; attachment_id: string | null }>`SELECT id::text, attachment_id::text FROM import_jobs
      WHERE tenant_id = ${ctx.tenantId} AND expires_at < now() ORDER BY id LIMIT 1000`.execute(ctx.tx)).rows;
    for (const j of old) await dropFile(ctx, j);
    if (old.length) await sql`DELETE FROM import_jobs WHERE tenant_id = ${ctx.tenantId} AND id = ANY(${old.map((j) => j.id)}::bigint[])`.execute(ctx.tx);
  },
});

/**
 * Việc + lịch của nhập nền: app gọi registerJobs(IMPORT_JOBS) lúc khởi động.
 * @bizcity-role RNT
 */
export const IMPORT_JOBS = [importJob, importCleanup] as const;

// ── bắt đầu (gọi từ <entity>.import-start) ────────────────────────────────────────────────────────────────────────────────
/**
 * Create a background import job from an uploaded CSV/XLSX file for an entity and enqueue its check phase. Throws if background import jobs are not registered or the file is invalid or too large.
 * @bizcity-role DAT RNT
 */
export async function startImportJob(
  ctx: ActionContext, ent: { key: string; label: string; importer: EntityImporter },
  i: { file: { format: SheetFormat; content: string }; fileName?: string | undefined; mapping?: Record<string, string> | undefined; autoWrite: boolean },
): Promise<ImportJob> {
  if (!listSubscribers().some((s) => s.id === importJob.id)) throw Errors.notReady('Ứng dụng chưa bật nhập nền — gọi registerJobs(IMPORT_JOBS) lúc khởi động', { job: importJob.id });
  const data = i.file.format === 'csv' ? Buffer.from(i.file.content, 'utf8') : Buffer.from(i.file.content, 'base64');
  let rows: string[][];
  try { rows = readUpload(i.file.format, data); }
  catch (e) { if (e instanceof SheetReadError) throw sheetError(e, `${ent.key}.import-start`); throw e; }
  if (rows.length < 2) throw Errors.validation('Tệp không có dòng dữ liệu nào dưới dòng tiêu đề', { field: 'file' });
  const plan = ent.importer.plan(rows[0]!, i.mapping, ctx.can);
  const granted = ent.importer.neededPermissions(plan).filter((p) => ctx.can(p));
  const tx = ctx.data.tx as Db;
  const tenantId = ctx.tenant.id;
  const fileName = i.fileName ?? `nhap-${ent.key.split('.').join('-')}.${i.file.format}`;
  const row = (await sql<{ id: string }>`INSERT INTO import_jobs (tenant_id, entity_key, created_by, file_name, file_format, mapping, granted, auto_write, total)
    VALUES (${tenantId}, ${ent.key}, ${ctx.actor.id}, ${fileName}, ${i.file.format}, ${JSON.stringify(i.mapping ?? {})}::jsonb, ${JSON.stringify(granted)}::jsonb, ${i.autoWrite}, ${rows.length - 1})
    RETURNING id::text`.execute(tx)).rows[0]!;
  const att = await documents.attach(tx, tenantId, `bizcity.import-job:${row.id}`, {
    fileName, contentType: i.file.format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', data,
  }, { kind: 'import-upload', note: ent.key, maxBytes: IMPORT_MAX_BYTES }, ctx.actor.id);
  const eventId = await importJob.enqueue(tx, {
    tenantId, data: { jobId: row.id, phase: 'check' }, key: `${row.id}:check`, subject: `import:${ctx.actor.id}`,
    actor: { kind: ctx.actor.kind === 'apikey' ? 'apikey' : 'user', id: ctx.actor.id },
  });
  const job = (await sql<JobRow>`UPDATE import_jobs SET attachment_id = ${att.id}::bigint, event_id = ${eventId}::uuid WHERE tenant_id = ${tenantId} AND id = ${row.id}::bigint ${RETURNING}`.execute(tx)).rows[0]!;
  // Q-N-1 trong SAVEPOINT (ctx.data.item): nhớ không được thì bỏ qua, việc nhập vẫn xếp
  if (ctx.actor.kind === 'user') await ctx.data.item(() => rememberImportMapping(ctx.userMeta, ent.key, i.mapping));
  return toJob(job);
}

// ── action theo việc (chỉ việc của chính người gọi) ─────────────────────────────────────────────────────────────────────────
const Id = z.object({ id: z.string().regex(/^\d{1,19}$/, 'mã việc nhập là số') });
async function mine(ctx: ActionContext, id: string): Promise<JobRow> {
  const r = await jobRow(ctx.data.tx as Db, ctx.tenant.id, id);
  if (!r || r.created_by !== ctx.actor.id) throw Errors.notFound(`việc nhập ${id}`);
  return r;
}
const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? '' : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s; // chặn công thức khi mở bằng bảng tính (như report.ts)
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Action `core.imports.get` (`GET /api/v1/imports/:id`) returning one of the caller's import jobs with its first 100 errors.
 * @bizcity-role DAT
 */
export const importsGetAction = defineAction({
  id: 'core.imports.get', title: 'Việc nhập ở nền', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: Id, output: ImportJobSchema.extend({ errors: z.array(ErrRow) }),
  expose: { http: { method: 'GET', path: '/api/v1/imports/:id' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) { const r = await mine(ctx, id); return { ...toJob(r), errors: (r.errors ?? []).slice(0, 100) }; },
});
/**
 * Action `core.imports.list` (`GET /api/v1/imports`) listing the caller's 50 most recent unexpired import jobs, optionally filtered by entity.
 * @bizcity-role DAT
 */
export const importsListAction = defineAction({
  id: 'core.imports.list', title: 'Việc nhập ở nền của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ entity: z.string().max(80).optional() }), output: z.object({ items: z.array(ImportJobSchema) }),
  expose: { http: { method: 'GET', path: '/api/v1/imports' }, mcp: false, ai: 'deny' },
  async handler(ctx, { entity }) {
    const rows = (await sql<JobRow>`${SELECT} WHERE tenant_id = ${ctx.tenant.id} AND created_by = ${ctx.actor.id}
      AND (expires_at IS NULL OR expires_at > now()) AND (${entity ?? null}::text IS NULL OR entity_key = ${entity ?? null}) ORDER BY id DESC LIMIT 50`.execute(ctx.data.tx as Db)).rows;
    return { items: rows.map(toJob) };
  },
});
/**
 * Action `core.imports.errors` (`GET /api/v1/imports/:id/errors`) returning the kept errors of the caller's import job as a downloadable CSV, with count and truncation flag.
 * @bizcity-role DAT
 */
export const importsErrorsAction = defineAction({
  id: 'core.imports.errors', title: 'Danh sách lỗi của việc nhập (.csv)', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: Id, output: z.object({ filename: z.string(), contentType: z.string(), content: z.string(), encoding: z.literal('utf8'), count: z.number(), truncated: z.boolean() }),
  expose: { http: { method: 'GET', path: '/api/v1/imports/:id/errors' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) {
    const r = await mine(ctx, id);
    const errs = r.errors ?? [];
    const lines = [['Dòng', 'Trường', 'Lỗi'].join(','), ...errs.map((e) => [e.row, e.field, e.message].map(csvCell).join(','))];
    const truncated = r.error_count > errs.length;
    if (truncated) lines.push(['', '', `… còn ${r.error_count - errs.length} lỗi nữa (chỉ giữ ${IMPORT_ERRORS_KEPT} lỗi đầu) — sửa các lỗi trên rồi chạy thử lại`].map(csvCell).join(','));
    return { filename: `loi-nhap-${r.id}.csv`, contentType: 'text/csv; charset=utf-8', content: '﻿' + lines.join('\r\n') + '\r\n', encoding: 'utf8' as const, count: r.error_count, truncated };
  },
});
/**
 * Action `core.imports.cancel` (`POST /api/v1/imports/:id/cancel`) cancelling the caller's import job unless it is already writing or finished.
 * @bizcity-role DAT
 */
export const importsCancelAction = defineAction({
  id: 'core.imports.cancel', title: 'Huỷ việc nhập ở nền', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: Id, output: ImportJobSchema, expose: { http: { method: 'POST', path: '/api/v1/imports/:id/cancel' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) {
    const cur = await mine(ctx, id);
    if (cur.status === 'cancelled') return toJob(cur);
    // đang ghi / đã xong ⇒ không huỷ (ghi là một giao dịch: hoặc ghi hết hoặc không dòng nào)
    const r = (await sql<JobRow>`UPDATE import_jobs SET status = 'cancelled', message = 'Đã huỷ', finished_at = now(), expires_at = ${KEEP}, updated_at = now()
      WHERE tenant_id = ${ctx.tenant.id} AND id = ${id}::bigint AND status IN ('queued', 'checking', 'checked') ${RETURNING}`.execute(ctx.data.tx as Db)).rows[0];
    if (!r) throw Errors.conflict(`Việc nhập ${id} ${cur.status === 'writing' ? 'đang ghi' : 'đã xong'} — không huỷ được`, { status: cur.status });
    await dropFile({ tx: ctx.data.tx as Db, tenantId: ctx.tenant.id }, r);
    return toJob(r);
  },
});
/**
 * Action `core.imports.write` (`POST /api/v1/imports/:id/write`) requesting the write phase of a checked import job; requires the entity's write permission.
 * @bizcity-role DAT GRD
 */
export const importsWriteAction = defineAction({
  id: 'core.imports.write', title: 'Ghi việc nhập đã chạy thử', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['documents'],
  input: Id, output: ImportJobSchema, expose: { http: { method: 'POST', path: '/api/v1/imports/:id/write' }, mcp: false, ai: 'deny' },
  async handler(ctx, { id }) {
    const cur = await mine(ctx, id);
    const ent = getEntity(cur.entity_key);
    if (!ent?.permissions.write || !ctx.can(ent.permissions.write)) throw Errors.forbidden(`Chưa có quyền ghi ${ent?.label.toLowerCase() ?? cur.entity_key}`);
    if (cur.status === 'checked' && cur.write_requested) return toJob(cur); // bấm lặp
    if (cur.status !== 'checked' || cur.error_count > 0) {
      throw Errors.conflict(cur.status === 'checked' ? `Việc nhập ${id} còn ${cur.error_count} lỗi — sửa tệp rồi nhập lại` : `Việc nhập ${id} chưa chạy thử xong (đang ${cur.status})`, { status: cur.status });
    }
    const r = (await sql<JobRow>`UPDATE import_jobs SET write_requested = true, message = 'Đang chờ ghi', updated_at = now()
      WHERE tenant_id = ${ctx.tenant.id} AND id = ${id}::bigint AND status = 'checked' AND error_count = 0 AND NOT write_requested ${RETURNING}`.execute(ctx.data.tx as Db)).rows[0];
    if (!r) throw Errors.conflict(`Việc nhập ${id} vừa đổi trạng thái — tải lại`);
    await importJob.enqueue(ctx.data.tx as Db, {
      tenantId: ctx.tenant.id, data: { jobId: id, phase: 'write' }, key: `${id}:write`, subject: `import:${ctx.actor.id}`,
      actor: { kind: ctx.actor.kind === 'apikey' ? 'apikey' : 'user', id: ctx.actor.id },
    });
    return toJob(r);
  },
});

/**
 * Action theo việc nhập: app gắn mountActions(app, IMPORT_ACTIONS).
 * @bizcity-role RNT DAT
 */
export const IMPORT_ACTIONS: readonly AnyActionDef[] = [importsListAction, importsGetAction, importsErrorsAction, importsCancelAction, importsWriteAction] as AnyActionDef[];
