// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — @nhắc trong ghi chú ⇒ thông báo cho người được nhắc (PHASE-005 · 75). Tệp riêng, chỉ phụ thuộc core/notify,
// để ghi chú của thực thể (entity.ts) và của chứng từ (document-screen.ts) cùng dùng mà không import vòng.
import type { Kysely } from 'kysely';
import { sendNotification } from '../core/notify.js';

const MENTION_RE = /@user:(\d{1,18})\b/g;

/**
 * Đường dẫn màn của một bản ghi: golden.nhom-khach:5 ⇒ /app/golden/nhom-khach/5.
 * @bizcity-role UIX FND
 */
export const refLink = (ref: string): string => `/app/${ref.replace('.', '/').replace(':', '/')}`;

/**
 * Người được @nhắc trong câu (`@user:12`), không trùng, bỏ chính người viết.
 * @bizcity-role UIX
 */
export function mentionsIn(body: string, author?: string): string[] {
  const ids = [...body.matchAll(MENTION_RE)].map((m) => m[1]!);
  return [...new Set(ids)].filter((id) => `user:${id}` !== author);
}

// [2026-11-29 03:13 PM Johnny Chu - Chu Hoàng Anh] S005-F7-2 — chỉ người dùng đang hoạt động của CÙNG đơn vị (users.tenant_id) mới nhận; id lạ bỏ qua, không văng khoá ngoại.
/**
 * Trong các id, những id là người dùng đang hoạt động của đơn vị.
 * @bizcity-role DAT GRD
 */
export async function activeUsers(tx: unknown, tenantId: string, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await (tx as Kysely<any>).selectFrom('users').select('id').where('tenant_id', '=', tenantId).where('is_active', '=', true).where('id', 'in', ids).execute();
  return new Set(rows.map((r) => String(r.id)));
}

/**
 * Báo những người được @nhắc (cùng giao dịch). Trả số thông báo mới.
 * @bizcity-role UIX EVT
 */
export async function notifyMentions(tx: unknown, tenantId: string, ref: string, body: string, author: string, label: string): Promise<number> {
  let n = 0;
  const ids = mentionsIn(body, author);
  const ok = await activeUsers(tx, tenantId, ids);
  for (const id of ids.filter((x) => ok.has(x))) {
    const sent = await sendNotification(tx as never, tenantId, 'core.mention', {
      to: { userId: id }, title: `${author} nhắc bạn ở ${label}`, body: body.slice(0, 200), link: refLink(ref),
      dedupeKey: `mention:${ref}:${id}:${body.length}:${body.slice(0, 40)}`,
    });
    if (sent) n++;
  }
  return n;
}
