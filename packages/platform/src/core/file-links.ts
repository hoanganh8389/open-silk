// @bizcity-layer P documents
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:48 PM Johnny Chu - Chu Hoàng Anh] KHUNG-FILE-1 — đường dẫn ký tải tệp đính kèm (đánh giá độ trưởng thành 2026-12-02: Storage ký, chủ duyệt làm).
/**
 * ĐƯỜNG DẪN KÝ CHO TỆP — người có quyền xin một đường dẫn ngắn hạn; ai cầm đường dẫn đều tải được tới khi hết hạn (gửi qua chat, nhúng ảnh…),
 * không cần phiên đăng nhập. Không bảng mới: vé tự mang thông tin + chữ ký.
 *
 *   core.files.link   POST /api/v1/files/link   (documents:read) { attachmentId, ttlSec?, inline? } ⇒ { url, expiresAt } — mỗi lần cấp một dòng nhật ký
 *   mountFileLinks(app)                         GET  /api/v1/files/dl?t=<vé> (công khai; vé ở query vì tham số đường dẫn của Fastify trần 100 ký tự): kiểm chữ ký (thời gian hằng) + hạn ⇒ đọc tệp trong ĐÚNG đơn vị / site
 *                                               của vé (documents.readAttachment: kiểm băm) ⇒ trả tệp. Tệp đã gỡ ⇒ 404 dù vé còn hạn.
 * Vé = base64url(JSON { v, t: đơn vị, a: tệp, e: hạn (giây), d: 'a' | 'i', s?: site }) + "." + HMAC-SHA256(khoá dẫn xuất, phần đầu).
 * Khoá dẫn xuất từ JWT_SECRET với nhãn riêng (cùng cách bí mật webhook): đổi JWT_SECRET ⇒ mọi vé cũ hết hiệu lực. Không giữ vé, không thu hồi
 * từng vé (hạn tối đa 1 giờ thay cho thu hồi). Header trả về: nosniff, CSP sandbox, Content-Disposition chuẩn RFC 6266 / 5987, cache private ≤ hạn.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { env } from '../config/env.js';
import { db, type Db } from '../db/client.js';
import { withSite } from '../db/site.js';
import { defineAction, type AnyActionDef } from './actions.js';
import { writeAudit } from './audit.js';
import { documents } from './documents.js';
import { Errors } from './errors.js';
import { currentRequest, withRequestContext } from './request-context.js';

/**
 * Default lifetime of a signed file download link, in seconds (300).
 * @bizcity-role GRD
 */
export const FILE_LINK_TTL_DEFAULT = 300;
/** Giây hiện tại (số nguyên) — chia nguyên bằng BigInt, không làm tròn kiểu số thực. */
const nowSec = (): number => Number(BigInt(Date.now()) / 1000n);
/**
 * Maximum lifetime of a signed file download link, in seconds (3600).
 * @bizcity-role GRD
 */
export const FILE_LINK_TTL_MAX = 3600;
const key = () => createHmac('sha256', env.JWT_SECRET).update('bizcity.file.link.v1').digest();
interface Ticket { v: 1; t: string; a: string; e: number; d: 'a' | 'i'; s?: string }

/**
 * Sign a file download ticket: base64url JSON body plus an HMAC-SHA256 signature keyed from `JWT_SECRET`, joined by a dot.
 * @bizcity-role GRD
 */
export function signFileTicket(t: Omit<Ticket, 'v'>): string {
  const body = Buffer.from(JSON.stringify({ v: 1, ...t })).toString('base64url');
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url')}`;
}
/**
 * Reason a file download ticket is rejected: `FILE_LINK_INVALID` (bad format or signature) or `FILE_LINK_EXPIRED`.
 * @bizcity-role CTR GRD
 */
export type TicketProblem = 'FILE_LINK_INVALID' | 'FILE_LINK_EXPIRED';
/**
 * Kiểm vé: chữ ký (thời gian hằng) rồi hạn. Không bao giờ giải nội dung trước khi chữ ký đúng.
 * @bizcity-role GRD
 */
export function verifyFileTicket(token: string, now = nowSec()): { ok: true; ticket: Ticket } | { ok: false; why: TicketProblem } {
  const m = /^([A-Za-z0-9_-]{10,1024})\.([A-Za-z0-9_-]{43})$/.exec(token);
  if (!m) return { ok: false, why: 'FILE_LINK_INVALID' };
  const want = createHmac('sha256', key()).update(m[1]!).digest();
  const got = Buffer.from(m[2]!, 'base64url');
  if (got.length !== want.length || !timingSafeEqual(got, want)) return { ok: false, why: 'FILE_LINK_INVALID' };
  let t: Ticket;
  try { t = JSON.parse(Buffer.from(m[1]!, 'base64url').toString('utf8')) as Ticket; } catch { return { ok: false, why: 'FILE_LINK_INVALID' }; }
  if (t?.v !== 1 || typeof t.t !== 'string' || typeof t.a !== 'string' || typeof t.e !== 'number') return { ok: false, why: 'FILE_LINK_INVALID' };
  if (t.e < now) return { ok: false, why: 'FILE_LINK_EXPIRED' };
  return { ok: true, ticket: t };
}

/** Kiểu nội dung được phép mở trong trình duyệt; còn lại tải về dạng nhị phân (chống tệp HTML / SVG chạy mã). */
const INLINE_SAFE = /^(image\/(png|jpeg|gif|webp)|application\/pdf|text\/plain)$/;
const disposition = (kind: 'attachment' | 'inline', name: string) => {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
  return `${kind}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`;
};

// [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — tệp RIÊNG của một người (tệp xuất nền, docRef `bizcity.export:<người>`): chỉ chính người đó xin được đường dẫn.
/**
 * Loại tệp riêng theo người: docRef phải đúng `bizcity.export:<người gọi>`, người khác ⇒ NOT_FOUND (không lộ là có tệp).
 * @bizcity-role GRD
 */
export const PERSONAL_ATTACHMENT_KINDS: readonly string[] = ['list-export'];
/**
 * Return the `bizcity.export:<actor>` doc reference that marks an attachment as private to that actor.
 * @bizcity-role GRD
 */
export const personalDocRef = (actor: string): string => `bizcity.export:${actor}`;

/**
 * Cấp đường dẫn ký cho một tệp đã kiểm quyền (ghi một dòng nhật ký). Dùng chung cho core.files.link và core.exports.link.
 * @bizcity-role GRD DAT
 */
export async function mintFileLink(tx: Db, a: { tenantId: string; actor: string; attachment: { id: unknown; file_name: unknown; content_type: unknown }; ttlSec?: number | undefined; inline?: boolean | undefined }) {
  const r = a.attachment;
  const asInline = !!a.inline && INLINE_SAFE.test(String(r.content_type ?? ''));
  const exp = nowSec() + (a.ttlSec ?? FILE_LINK_TTL_DEFAULT);
  const site = currentRequest()?.siteId;
  const token = signFileTicket({ t: a.tenantId, a: String(r.id), e: exp, d: asInline ? 'i' : 'a', ...(site ? { s: site } : {}) });
  await writeAudit(tx, { tenantId: a.tenantId, actor: a.actor, action: 'file.link', objectType: 'attachment', objectId: String(r.id), after: { expiresAt: exp, inline: asInline } });
  return { url: `/api/v1/files/dl?t=${token}`, expiresAt: new Date(exp * 1000).toISOString(), fileName: String(r.file_name), inline: asInline };
}

/**
 * Action `core.files.link` (POST /api/v1/files/link): check access to an attachment and return a short-lived signed download URL, file name and expiry.
 * @bizcity-role DAT GRD
 */
export const filesLinkAction = defineAction({
  id: 'core.files.link', title: 'Tệp: đường dẫn ký để tải', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ attachmentId: z.string().regex(/^\d{1,19}$/), ttlSec: z.coerce.number().int().min(30).max(FILE_LINK_TTL_MAX).optional(), inline: z.coerce.boolean().optional() }),
  output: z.object({ url: z.string(), expiresAt: z.string(), fileName: z.string(), inline: z.boolean() }),
  expose: { http: { method: 'POST', path: '/api/v1/files/link' }, mcp: false, ai: 'deny' },
  async handler(ctx, { attachmentId, ttlSec, inline }) {
    const tx = ctx.data.tx as Db;
    const r = await tx.selectFrom('document_attachments').select(['id', 'file_name', 'content_type', 'kind', 'doc_ref']).where('tenant_id', '=', ctx.tenant.id)
      .where('id', '=', attachmentId as never).where('archived_at', 'is', null).executeTakeFirst();
    if (!r) throw Errors.notFound('tệp đính kèm');
    // [2026-12-05 12:24 PM Johnny Chu - Chu Hoàng Anh] LIST-EXPORT-NEN — tệp riêng của người khác ⇒ như không có
    if (PERSONAL_ATTACHMENT_KINDS.includes(String(r.kind)) && r.doc_ref !== personalDocRef(ctx.actor.id)) throw Errors.notFound('tệp đính kèm');
    return mintFileLink(tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, attachment: r, ttlSec, inline });
  },
});
/**
 * File actions an app mounts: currently only `filesLinkAction` (`core.files.link`).
 * @bizcity-role DAT RNT
 */
export const FILE_ACTIONS: readonly AnyActionDef[] = [filesLinkAction] as AnyActionDef[];

const HTTP_OF: Record<TicketProblem, number> = { FILE_LINK_INVALID: 403, FILE_LINK_EXPIRED: 410 };

/**
 * Gắn `GET /api/v1/files/dl?t=<vé>` (công khai — xác thực bằng vé ký).
 * @bizcity-role DAT RNT
 */
export async function mountFileLinks(app: FastifyInstance): Promise<void> {
  app.get<{ Querystring: { t?: string } }>('/api/v1/files/dl', { config: { public: true } }, async (req, reply) => {
    const v = verifyFileTicket(typeof req.query.t === 'string' ? req.query.t : '');
    if (!v.ok) return reply.status(HTTP_OF[v.why]).send({ ok: false, error: { code: v.why === 'FILE_LINK_EXPIRED' ? 'GONE' : 'FORBIDDEN', message: v.why === 'FILE_LINK_EXPIRED' ? 'Đường dẫn tải đã hết hạn — xin đường dẫn mới' : 'Đường dẫn tải không hợp lệ', details: { reason: v.why } } });
    const t = v.ticket;
    const run = () => withRequestContext({ requestId: String(req.id), correlationId: String(req.id), tenantId: t.t, ...(t.s ? { siteId: t.s } : {}) }, () => db.transaction().execute(async (trx) => {
      const live = await trx.selectFrom('document_attachments').select('id').where('tenant_id', '=', t.t).where('id', '=', t.a as never).where('archived_at', 'is', null).executeTakeFirst();
      if (!live) return null;
      const f = await documents.readAttachment(trx, t.t, t.a);
      await writeAudit(trx, { tenantId: t.t, actor: 'file-link', action: 'file.download', objectType: 'attachment', objectId: t.a, after: { bytes: f.data.length } });
      return f;
    }));
    let f: Awaited<ReturnType<typeof run>>;
    try { f = await (t.s ? withSite(t.s, run) : run()); }
    // nuot-loi: tệp mất trên ổ / băm lệch / site không còn ⇒ người tải chỉ thấy 404 (không lộ lý do nội bộ); lỗi đã có ở nhật ký yêu cầu
    catch (err) { req.log.warn({ err, evt: 'bizcity.file.link.read_failed', attachment: t.a }, 'Không đọc được tệp theo đường dẫn ký'); f = null; }
    if (!f) return reply.status(404).send({ ok: false, error: { code: 'NOT_FOUND', message: 'Không tìm thấy tệp (đã gỡ hoặc không còn trên ổ)', details: { reason: 'FILE_NOT_FOUND' } } });
    const type = t.d === 'i' && INLINE_SAFE.test(String(f.contentType ?? '')) ? String(f.contentType) : 'application/octet-stream';
    return reply
      .header('content-type', type)
      .header('content-disposition', disposition(t.d === 'i' && type !== 'application/octet-stream' ? 'inline' : 'attachment', f.fileName))
      .header('x-content-type-options', 'nosniff')
      .header('content-security-policy', "sandbox; default-src 'none'")
      .header('cache-control', `private, max-age=${Math.max(0, Math.min(t.e - nowSec(), FILE_LINK_TTL_MAX))}`)
      .header('referrer-policy', 'no-referrer')
      .send(f.data);
  });
}
