// @bizcity-layer P list
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — xuất danh sách lớn ở nền (R-STD-LIST-8; scoreboard P6 "xuất nền > 10 000 dòng"). Không bảng mới, không migration.
/**
 * XUẤT NỀN — danh sách quá 10 000 dòng (trần xuất chạy ngay) xuất ở nền, tới EXPORT_BG_MAX_ROWS (200 000) dòng csv / json / ndjson,
 * EXPORT_BG_MAX_ROWS_XLSX (100 000) dòng xlsx (trang tính dựng trọn trong bộ nhớ), tệp ≤ 64 MB (trần tệp tạm của kho tệp).
 *
 *   <module>.<thực thể>.export-start  POST <path>/export-jobs   (quyền XUẤT của danh sách, idempotency bắt buộc; core/list.ts sinh cùng export)
 *        { format, …bộ lọc như export } ⇒ { jobEventId, format, estimatedRows }. Kiểm ngay: dạng, bộ lọc (đếm theo đúng phạm vi + quyền người gọi),
 *        ước số dòng ≤ trần nền. Chụp lại quyền người gọi lúc bắt đầu (quyền xuất + quyền xem từng cột nhạy cảm) và phạm vi chi nhánh, rồi xếp việc
 *        `bizcity.platform.list-export` subject `export:<người>` ⇒ MỖI NGƯỜI MỘT VIỆC CHẠY, việc sau xếp hàng (outbox giữ thứ tự theo subject).
 *        Export chạy ngay quá 10 000 dòng vẫn từ chối (NOT_READY EXPORT_TOO_LARGE) nhưng kèm details.background = true + details.action = tên action này.
 *   core.exports.list   GET  /api/v1/exports          tệp xuất CỦA TÔI chưa hết hạn (mới → cũ, kèm hạn) + việc đang xếp hàng / đang chạy
 *   core.exports.link   POST /api/v1/exports/link     { attachmentId, ttlSec? } ⇒ đường dẫn ký tải tệp (core/file-links.ts) — chỉ tệp của chính người gọi
 *   core.files.link (chung) cũng từ chối tệp xuất của người khác (PERSONAL_ATTACHMENT_KINDS ⇒ NOT_FOUND).
 *   Mọi action trên: không mở cho trợ lý / MCP.
 *
 * Việc `bizcity.platform.list-export`: chạy lại đúng truy vấn của danh sách (listEngine.exportFile: cùng bộ lọc, phạm vi, che cột) bằng QUYỀN ĐÃ CHỤP,
 *   đọc theo trang 1 000 dòng (keyset), dựng tệp, lưu vào kho tệp của lõi (document_attachments, loại 'list-export' — tệp tạm, docRef
 *   `bizcity.export:<người>`), ghi một dòng nhật ký `list.export` (danh sách, dạng, số dòng, filterHash, mã tệp — không bao giờ dữ liệu dòng),
 *   chuông cho người xuất có link `/exports/<mã tệp>` (màn đổi link thành tải: gọi core.exports.link). Lỗi ⇒ chuông "không xong" kèm lý do, không thử lại.
 *   Giao lại khi việc đã xong (tệp mang mã việc) ⇒ không làm lại. Tệp trùng nội dung một tệp xuất chưa hết hạn của cùng người ⇒ dùng lại tệp đó (hạn tính từ lần đầu).
 *   Lịch `bizcity.platform.list-export-cleanup` (hằng ngày): tệp xuất quá EXPORT_KEEP_DAYS (7 ngày) ⇒ gỡ + xoá khỏi ổ (documents.removeTemporary).
 *
 * App bật: registerJobs(EXPORT_JOBS) lúc khởi động + mountActions(app, EXPORT_ACTIONS) (+ các action `<…>.export-start` sinh theo danh sách,
 *   thực thể đưa sẵn vào `actions.exportStart`). Chưa registerJobs ⇒ export-start báo NOT_READY (không xếp việc mà không ai chạy).
 */
import { sql } from 'kysely';
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { defineAction, type ActionContext, type AnyActionDef } from './actions.js';
import type { Permission } from './auth.js';
import { writeAudit } from './audit.js';
import { documents, MAX_TEMP_ATTACHMENT_BYTES } from './documents.js';
import { Errors } from './errors.js';
import { listSubscribers, type SubscriberContext } from './events.js';
import { mintFileLink, personalDocRef, FILE_LINK_TTL_MAX } from './file-links.js';
import { defineJob, defineSchedule } from './jobs.js';
import { formatListQuery, parseListQuery, type ListQuery } from './list-query.js';
// Chỉ dùng trong thân hàm (list.ts cũng import tệp này ⇒ không đọc giá trị của list.ts lúc nạp).
import { exportableList, exportBgMaxRows, exportFilterHash, listEngine, type ListDef, type ListExportFormat, type ListScope, type Viewer } from './list.js';

const MODULE = 'bizcity.platform';
/**
 * Loại tệp của tệp xuất nền trong document_attachments (tệp tạm, riêng theo người).
 * @bizcity-role DOC
 */
export const LIST_EXPORT_KIND = 'list-export';
/**
 * Giữ tệp xuất bao nhiêu ngày.
 * @bizcity-role POL
 */
export const EXPORT_KEEP_DAYS = 7;
/**
 * Cỡ trang đọc của việc xuất nền.
 * @bizcity-role DAT
 */
export const EXPORT_BG_PAGE = 1000;
// Viết lại tại chỗ (không lấy LIST_EXPORT_FORMATS của list.ts lúc nạp — vòng import).
const FORMATS = ['csv', 'json', 'ndjson', 'xlsx'] as const;
const MB = 1024 * 1024;

const JobInput = z.object({
  list: z.string().min(1).max(200),
  format: z.enum(FORMATS),
  query: z.string().max(20_000),
  actor: z.string().min(1).max(200),
  tenantCode: z.string().max(200),
  granted: z.array(z.string().max(200)).max(500),
  scope: z.record(z.string(), z.array(z.string().max(200)).max(5000).nullable()),
});
type JobData = z.infer<typeof JobInput>;

// ── việc nền ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/**
 * Background job `<module>.list-export` (2 attempts) that runs a queued list export into a file attachment and notifies the requester.
 * @bizcity-role RNT EVT
 */
export const listExportJob = defineJob<JobData>({
  id: `${MODULE}.list-export`, module: MODULE, label: 'Xuất danh sách ở nền', input: JobInput, retry: { maxAttempts: 2 },
  async handle(ctx, data, event) { await runExport(ctx, data, event.id); },
});

const userIdOf = (actor: string) => /^user:(\d{1,19})$/.exec(actor)?.[1];
/** Chuông cho người xuất (chỉ người dùng; khoá API không có chuông). Một mục / kết quả / việc (dedupeKey). */
async function bell(ctx: SubscriberContext, d: JobData, eventId: string, kind: 'done' | 'failed', title: string, attachmentId?: string): Promise<void> {
  const uid = userIdOf(d.actor);
  if (!uid) return;
  await ctx.notify.send({ to: { userId: uid }, title: title.slice(0, 200), link: attachmentId ? `/exports/${attachmentId}` : '/exports', dedupeKey: `export:${eventId}:${kind}` });
}

async function runExport(ctx: SubscriberContext, d: JobData, eventId: string): Promise<void> {
  const tenantId = ctx.tenantId;
  const ref = personalDocRef(d.actor);
  // giao lại (phát lại / tiến trình khác) khi việc đã xong ⇒ không làm lại
  const seen = await sql`SELECT 1 FROM document_attachments WHERE tenant_id = ${tenantId} AND doc_ref = ${ref} AND kind = ${LIST_EXPORT_KIND}
    AND note LIKE ${`%"job":"${eventId}"%`} LIMIT 1`.execute(ctx.tx);
  if (seen.rows.length) return;
  const def = exportableList(d.list);
  const label = (def?.label ?? d.list).toLowerCase();
  await sql`SAVEPOINT list_export`.execute(ctx.tx);
  try {
    if (!def?.exportPermission) throw Errors.notReady(`Danh sách ${d.list} không còn xuất được (chưa nạp / bỏ quyền xuất)`);
    // quyền ĐÃ CHỤP lúc bắt đầu (như nhập nền): người xem trong việc chỉ "có" đúng các quyền này
    const viewer: Viewer = { can: (p) => d.granted.includes(p) };
    if (!viewer.can(def.exportPermission)) throw Errors.forbidden(`Chưa có quyền xuất ${label}`);
    const format = d.format as ListExportFormat;
    const tooLarge = (max: number) => Errors.validation(
      `Danh sách có hơn ${max} dòng — quá trần xuất nền${format === 'xlsx' ? ' của xlsx (csv / ndjson xuất được tới 200000 dòng)' : ''}; thu hẹp bộ lọc`, { reason: 'EXPORT_TOO_LARGE', max, fix: 'filter' });
    const go = (tx: Db) => listEngine.exportFile(tx, tenantId, def, parseListQuery(d.query), d.scope as ListScope, viewer, format, { tenant: d.tenantCode, actor: d.actor },
      { maxRows: exportBgMaxRows(format), pageSize: EXPORT_BG_PAGE, tooLarge });
    const f = def.runAs ? await def.runAs(ctx.tx, go) : await go(ctx.tx);
    if (f.data.length > MAX_TEMP_ATTACHMENT_BYTES) {
      throw Errors.validation(`Tệp xuất vượt ${MAX_TEMP_ATTACHMENT_BYTES / MB} MB — thu hẹp bộ lọc${format !== 'csv' ? ' hoặc chọn csv (gọn hơn)' : ''}`, { reason: 'EXPORT_FILE_TOO_LARGE', bytes: f.data.length });
    }
    const note = JSON.stringify({ job: eventId, list: def.id, format, rows: f.rowCount, filterHash: f.filterHash, ...(f.masked?.length ? { masked: f.masked } : {}) });
    const att = await documents.attach(ctx.tx, tenantId, ref, { fileName: f.filename, contentType: f.contentType, data: f.data }, { kind: LIST_EXPORT_KIND, note, maxBytes: MAX_TEMP_ATTACHMENT_BYTES }, d.actor);
    // bằng chứng: danh sách, dạng, số dòng, băm bộ lọc, mã tệp — không dữ liệu dòng
    await writeAudit(ctx.tx, { tenantId, actor: d.actor, action: 'list.export', objectType: 'list', objectId: def.id, after: { format, rows: f.rowCount, filterHash: f.filterHash, attachmentId: att.id, background: true, job: eventId } });
    await sql`RELEASE SAVEPOINT list_export`.execute(ctx.tx);
    await bell(ctx, d, eventId, 'done', `Đã xuất ${f.rowCount} dòng ${label} (${format}) — bấm để tải`, att.id);
  } catch (e) {
    await sql`ROLLBACK TO SAVEPOINT list_export`.execute(ctx.tx);
    await sql`RELEASE SAVEPOINT list_export`.execute(ctx.tx);
    const known = typeof (e as { code?: unknown }).code === 'string' && /^[A-Z_]+$/.test((e as { code: string }).code);
    const msg = (known ? (e as Error).message : `Lỗi hệ thống khi xuất (${(e as Error)?.name ?? 'Error'}) — bấm xuất lại; còn lỗi thì báo quản trị`).slice(0, 300);
    await bell(ctx, d, eventId, 'failed', `Xuất ${label} không xong: ${msg}`);
  }
}

/**
 * Dọn hằng ngày: tệp xuất quá EXPORT_KEEP_DAYS ⇒ gỡ + xoá khỏi ổ.
 * @bizcity-role DAT RNT
 */
export const listExportCleanup = defineSchedule({
  id: `${MODULE}.list-export-cleanup`, module: MODULE, every: 'daily', label: 'Dọn tệp xuất nền quá hạn giữ (7 ngày)',
  async handle(ctx) {
    const old = (await sql<{ id: string }>`SELECT id::text FROM document_attachments WHERE tenant_id = ${ctx.tenantId} AND kind = ${LIST_EXPORT_KIND}
      AND archived_at IS NULL AND created_at < now() - make_interval(days => ${EXPORT_KEEP_DAYS}) ORDER BY id LIMIT 1000`.execute(ctx.tx)).rows;
    for (const a of old) await documents.removeTemporary(ctx.tx, ctx.tenantId, a.id, `system:${MODULE}.list-export-cleanup`);
  },
});

/**
 * Việc + lịch của xuất nền: app gọi registerJobs(EXPORT_JOBS) lúc khởi động.
 * @bizcity-role RNT EVT
 */
export const EXPORT_JOBS = [listExportJob, listExportCleanup] as const;

// ── bắt đầu (gọi từ <module>.<thực thể>.export-start, core/list.ts) ─────────────────────────────────────────────────────────
/**
 * Queue a background export of a list with the caller's filters, scope and permissions; throws if export jobs are not registered or the row count exceeds the format's cap.
 * @bizcity-role RNT GRD
 */
export async function startListExport(ctx: ActionContext, def: ListDef, format: ListExportFormat, query: ListQuery, scope: ListScope, viewer: Viewer): Promise<{ jobEventId: string; format: string; estimatedRows: number }> {
  if (!listSubscribers().some((s) => s.id === listExportJob.id)) throw Errors.notReady('Ứng dụng chưa bật xuất nền — gọi registerJobs(EXPORT_JOBS) lúc khởi động', { job: listExportJob.id });
  const tx = ctx.data.tx as Db;
  const tenantId = ctx.tenant.id;
  // đếm theo đúng bộ lọc + phạm vi + quyền của người gọi (bộ lọc sai ⇒ báo ngay, không xếp việc)
  const count = (t: Db) => listEngine.run(t, tenantId, def, { ...query, cursor: undefined, limit: 1, count: 'exact', sums: false }, scope, viewer);
  const estimatedRows = (def.runAs ? await def.runAs(tx, count) : await count(tx)).meta.total ?? 0;
  const max = exportBgMaxRows(format);
  if (estimatedRows > max) {
    throw Errors.validation(`Danh sách có ${estimatedRows} dòng — quá trần xuất nền ${max} dòng${format === 'xlsx' ? ' của xlsx (csv / ndjson tới 200000 dòng)' : ''}; thu hẹp bộ lọc`,
      { reason: 'EXPORT_TOO_LARGE', max, rows: estimatedRows, fix: 'filter' });
  }
  const t = await tx.selectFrom('tenants').select('code').where('id', '=', tenantId).executeTakeFirstOrThrow();
  const perms = [def.exportPermission, ...def.columns.map((c) => c.permission)].filter((p): p is Permission => !!p);
  const granted = [...new Set(perms)].filter((p) => ctx.can(p));
  const capturedScope: Record<string, string[] | null> = {};
  for (const [k, v] of Object.entries(scope)) capturedScope[k] = v ? [...v] : null;
  const data: JobData = {
    list: def.id, format, query: formatListQuery({ ...query, cursor: undefined, limit: undefined, sums: undefined, count: undefined }),
    actor: ctx.actor.id, tenantCode: t.code, granted, scope: capturedScope,
  };
  const eventId = await listExportJob.enqueue(tx, { tenantId, data, subject: `export:${ctx.actor.id}`, actor: { kind: ctx.actor.kind === 'apikey' ? 'apikey' : 'user', id: ctx.actor.id } });
  const filterHash = exportFilterHash(query);
  ctx.evidence.note('list', def.id); ctx.evidence.note('format', format); ctx.evidence.note('estimatedRows', estimatedRows); ctx.evidence.note('filterHash', filterHash); ctx.evidence.note('background', true);
  return { jobEventId: String(eventId), format, estimatedRows };
}

// ── tệp xuất của tôi ────────────────────────────────────────────────────────────────────────────────────────────────────────
const ExportFile = z.object({
  attachmentId: z.string(), fileName: z.string(), contentType: z.string(), sizeBytes: z.number(), list: z.string(), format: z.string(), rows: z.number(),
  filterHash: z.string(), masked: z.array(z.string()).optional(), createdAt: z.string(), expiresAt: z.string(),
});
const Pending = z.object({ jobEventId: z.string(), list: z.string(), format: z.string(), status: z.enum(['queued', 'retrying', 'dead']), queuedAt: z.string() });
const iso = (v: unknown) => (v instanceof Date ? v : new Date(String(v))).toISOString();
const noteOf = (s: string): Record<string, unknown> => { try { const o = JSON.parse(s); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };

/**
 * Action `core.exports.list` (GET /api/v1/exports): list the caller's background export files from the last `EXPORT_KEEP_DAYS` days plus pending export jobs.
 * @bizcity-role DAT
 */
export const exportsListAction = defineAction({
  id: 'core.exports.list', title: 'Tệp xuất ở nền của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ list: z.string().max(200).optional() }),
  output: z.object({ items: z.array(ExportFile), pending: z.array(Pending) }),
  expose: { http: { method: 'GET', path: '/api/v1/exports' }, mcp: false, ai: 'deny' },
  async handler(ctx, { list }) {
    const tx = ctx.data.tx as Db;
    const tenantId = ctx.tenant.id;
    const rows = (await sql<{ id: string; file_name: string; content_type: string; size_bytes: string; note: string; created_at: Date; expires_at: Date }>`
      SELECT id::text, file_name, content_type, size_bytes::text, note, created_at, created_at + make_interval(days => ${EXPORT_KEEP_DAYS}) AS expires_at
      FROM document_attachments WHERE tenant_id = ${tenantId} AND doc_ref = ${personalDocRef(ctx.actor.id)} AND kind = ${LIST_EXPORT_KIND}
        AND archived_at IS NULL AND created_at >= now() - make_interval(days => ${EXPORT_KEEP_DAYS}) ORDER BY id DESC LIMIT 50`.execute(tx)).rows;
    const items = rows.map((r) => {
      const n = noteOf(r.note);
      return {
        attachmentId: r.id, fileName: r.file_name, contentType: r.content_type, sizeBytes: Number(r.size_bytes), list: String(n.list ?? ''), format: String(n.format ?? ''),
        rows: Number(n.rows ?? 0), filterHash: String(n.filterHash ?? ''), ...(Array.isArray(n.masked) ? { masked: n.masked.map(String) } : {}),
        createdAt: iso(r.created_at), expiresAt: iso(r.expires_at),
      };
    }).filter((x) => !list || x.list === list);
    const pend = (await sql<{ id: string; data: Record<string, unknown>; occurred_at: Date; status: string; attempts: number }>`
      SELECT o.id::text, o.data, o.occurred_at, d.status, d.attempts FROM event_outbox o
        JOIN event_deliveries d ON d.tenant_id = o.tenant_id AND d.event_id = o.id AND d.consumer = ${listExportJob.id}
      WHERE o.tenant_id = ${tenantId} AND o.type = ${listExportJob.type} AND o.subject = ${`export:${ctx.actor.id}`} AND d.status IN ('pending', 'dead')
      ORDER BY o.seq DESC LIMIT 20`.execute(tx)).rows;
    const pending = pend.map((p) => ({
      jobEventId: p.id, list: String(p.data.list ?? ''), format: String(p.data.format ?? ''), queuedAt: iso(p.occurred_at),
      status: (p.status === 'dead' ? 'dead' : p.attempts > 0 ? 'retrying' : 'queued') as 'queued' | 'retrying' | 'dead',
    })).filter((x) => !list || x.list === list);
    return { items, pending };
  },
});

/**
 * Action `core.exports.link` (POST /api/v1/exports/link): mint a short-lived download link for one of the caller's own unexpired export files; otherwise not-found.
 * @bizcity-role DAT GRD
 */
export const exportsLinkAction = defineAction({
  id: 'core.exports.link', title: 'Đường dẫn tải tệp xuất của tôi', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ attachmentId: z.string().regex(/^\d{1,19}$/, 'mã tệp là số'), ttlSec: z.coerce.number().int().min(30).max(FILE_LINK_TTL_MAX).optional() }),
  output: z.object({ url: z.string(), expiresAt: z.string(), fileName: z.string(), inline: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/exports/link' }, mcp: false, ai: 'deny' },
  async handler(ctx, { attachmentId, ttlSec }) {
    const tx = ctx.data.tx as Db;
    // chỉ tệp xuất của CHÍNH người gọi, chưa gỡ, chưa hết hạn — khác ⇒ NOT_FOUND (không lộ là có tệp)
    const r = await sql<{ id: string; file_name: string; content_type: string }>`SELECT id::text, file_name, content_type FROM document_attachments
      WHERE tenant_id = ${ctx.tenant.id} AND id = ${attachmentId}::bigint AND doc_ref = ${personalDocRef(ctx.actor.id)} AND kind = ${LIST_EXPORT_KIND}
        AND archived_at IS NULL AND created_at >= now() - make_interval(days => ${EXPORT_KEEP_DAYS})`.execute(tx);
    const a = r.rows[0];
    if (!a) throw Errors.notFound(`tệp xuất ${attachmentId}`);
    return mintFileLink(tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, attachment: a, ttlSec });
  },
});

/**
 * Action theo tệp xuất: app gắn mountActions(app, EXPORT_ACTIONS).
 * @bizcity-role DAT RNT
 */
export const EXPORT_ACTIONS: readonly AnyActionDef[] = [exportsListAction, exportsLinkAction] as AnyActionDef[];
