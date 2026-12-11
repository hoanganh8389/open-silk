// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-T-10 phần 1 — hợp đồng PHÍA NHẬN của bizcity_sync@1 (bizcity-platform BIZCITY-MASTER-DATA-v1 §3.1),
// viết thành hàm thuần + vector chung (vectors/sync.vectors.json) TRƯỚC sổ nhận / con trỏ / đối soát (phần 2–4). Một bản luật cho mọi bên nhận (TS, PHP, SQL).
//   changePageSchema  khuôn một trang feed: ChangeRow[] + meta { cursor, as_of, has_more } (+ owner tuỳ chọn — bizcity_master_data@1 1.2.0, chủ duyệt 2026-11-30)
//   decideApply       một dòng thay đổi ⇒ insert · update · tombstone · skip (STALE / DUPLICATE) · quarantine (lý do từ decideIncomingChange)
//   nextCursor        con trỏ chỉ tiến khi trang có dòng; trang rỗng giữ con trỏ cũ; hết khi has_more = false
//   diffDigest        so digest hai bên ⇒ thiếu · thừa · cũ hơn · mới hơn (bất thường), sắp xếp xác định
// Không hứa "đúng một lần": lặp / sai thứ tự được hấp thụ bằng version (đơn điệu theo dòng), không bằng thứ tự nhận.
import { z } from 'zod';
import { decideIncomingChange, type AuthorityView, type IncomingReason } from './identity-authority.js';

const isoDateTime = z.string().datetime({ offset: true });

/**
 * Một dòng thay đổi. `version` = epoch ms của `updated_at` ở bên phát (tăng theo dòng). `ref` = {code, as_of} cho trục khoá bằng mã (đề xuất thêm, ADR-0008 D2).
 * @bizcity-role CTR EVT
 */
export const changeRowSchema = z.object({
  id: z.string().min(1).max(64),
  version: z.number().int().nonnegative(),
  updated_at: isoDateTime,
  deleted: z.boolean(),
  data: z.record(z.string(), z.unknown()),
  ref: z.object({ code: z.string().min(1).max(64), as_of: z.string().date() }).strict().optional(),
}).strict();
/**
 * One changed row in a sync feed, as parsed by `changeRowSchema`.
 * @bizcity-role CTR EVT
 */
export type ChangeRow = z.infer<typeof changeRowSchema>;

/**
 * Meta trang. `cursor` bắt buộc, không rỗng (bên nhận chỉ chuyền lại, không tự dựng). `owner` = chủ + epoch của trục (đề xuất thêm).
 * @bizcity-role CTR EVT
 */
export const changePageSchema = z.object({
  data: z.array(changeRowSchema),
  meta: z.object({
    cursor: z.string().min(1).max(200),
    as_of: isoDateTime,
    has_more: z.boolean(),
    owner: z.object({ instance: z.string().min(1).max(120), epoch: z.number().int().positive() }).strict().optional(),
  }).strict(),
}).strict();
/**
 * One page of a sync change feed, as parsed by `changePageSchema`.
 * @bizcity-role CTR EVT
 */
export type ChangePage = z.infer<typeof changePageSchema>;

/**
 * Bản ghi bên nhận đang giữ cho một id (null/undefined = chưa từng thấy). `deleted` = đang giữ bia mộ.
 * @bizcity-role CTR EVT
 */
export interface LocalVersion { version: number; deleted: boolean }
/**
 * What the receiver does with an incoming change: insert, update, tombstone, skip or quarantine.
 * @bizcity-role CTR EVT
 */
export type ApplyAction = 'insert' | 'update' | 'tombstone' | 'skip' | 'quarantine';
/**
 * Why an incoming change was skipped or quarantined: stale, duplicate, or an authority reason.
 * @bizcity-role CTR EVT
 */
export type ApplyReason = 'STALE' | 'DUPLICATE' | IncomingReason;
/**
 * Decision for one incoming change: the action, the reason, and whether the owner could not be verified.
 * @bizcity-role CTR EVT
 */
export interface ApplyDecision { action: ApplyAction; reason?: ApplyReason; ownerUnverified?: boolean }

/**
 * Quyết định cho MỘT dòng:
 * 1. Cổng chủ: trang có `owner` ⇒ `decideIncomingChange` (sai ⇒ quarantine + lý do). Không có `owner` (bên phát chưa gửi) ⇒ chỉ nhận khi trục là
 *    bản chiếu; đánh dấu `ownerUnverified` để đối soát sau — không âm thầm coi là đã kiểm.
 * 2. Phiên bản: chưa có ⇒ insert (dòng đã xoá ⇒ tombstone, giữ để dòng cũ đến muộn không hồi sinh bản ghi); cũ hơn ⇒ skip STALE; bằng ⇒ skip DUPLICATE;
 *    mới hơn ⇒ update, hoặc tombstone nếu dòng là xoá.
 * @bizcity-role EVT
 */
export function decideApply(authority: AuthorityView | undefined, owner: ChangePage['meta']['owner'], local: LocalVersion | null | undefined, row: Pick<ChangeRow, 'version' | 'deleted'>): ApplyDecision {
  let ownerUnverified = false;
  if (owner) {
    const g = decideIncomingChange(authority, { fromInstance: owner.instance, epoch: owner.epoch });
    if (!g.accept) return { action: 'quarantine', reason: g.reason };
  } else {
    if (!authority || authority.state !== 'replica') return { action: 'quarantine', reason: 'NOT_REPLICA' };
    ownerUnverified = true;
  }
  const flag = ownerUnverified ? { ownerUnverified } : {};
  if (!local) return { action: row.deleted ? 'tombstone' : 'insert', ...flag };
  if (row.version < local.version) return { action: 'skip', reason: 'STALE', ...flag };
  if (row.version === local.version) return { action: 'skip', reason: 'DUPLICATE', ...flag };
  return { action: row.deleted ? 'tombstone' : 'update', ...flag };
}

/**
 * Con trỏ cho lượt kéo sau: trang có dòng ⇒ con trỏ của trang; trang rỗng ⇒ giữ con trỏ cũ (bên phát cũng trả lại đúng con trỏ đã gửi).
 * @bizcity-role EVT
 */
export function nextCursor(prev: string | null, page: Pick<ChangePage, 'data' | 'meta'>): { cursor: string | null; done: boolean } {
  return { cursor: page.data.length ? page.meta.cursor : prev ?? page.meta.cursor, done: !page.meta.has_more };
}

/**
 * One row of a sync digest: id, version and deleted flag.
 * @bizcity-role CTR EVT
 */
export interface DigestRow { id: string; version: number; deleted: boolean }
/**
 * Difference between the sender's and receiver's digests: rows missing, extra (deleted at the source) and stale on the receiver.
 * @bizcity-role CTR EVT
 */
export interface DigestDiff {
  /** bên phát có (chưa xoá), bên nhận không có ⇒ kéo lại */
  missing: string[];
  /** bên nhận có (chưa xoá), bên phát không còn (xoá vật lý) ⇒ đánh dấu đã xoá sau khi người duyệt */
  extra: string[];
  /** bên nhận cũ hơn ⇒ kéo lại */
  stale: string[];
  /** bên nhận MỚI hơn bên phát ⇒ bất thường (ghi ngoài luồng / đồng hồ lệch) ⇒ cách ly, không tự sửa */
  ahead: string[];
  /** cùng version nhưng khác trạng thái xoá ⇒ bất thường */
  deletedMismatch: string[];
}

/**
 * So digest (id, version, deleted) của bên nhận với bên phát. Kết quả sắp theo id để hai lần chạy ra giống nhau.
 * @bizcity-role EVT
 */
export function diffDigest(local: readonly DigestRow[], remote: readonly DigestRow[]): DigestDiff {
  const L = new Map(local.map((r) => [r.id, r]));
  const R = new Map(remote.map((r) => [r.id, r]));
  const out: DigestDiff = { missing: [], extra: [], stale: [], ahead: [], deletedMismatch: [] };
  for (const [id, r] of R) {
    const l = L.get(id);
    if (!l) { if (!r.deleted) out.missing.push(id); continue; }
    if (l.version < r.version) out.stale.push(id);
    else if (l.version > r.version) out.ahead.push(id);
    else if (l.deleted !== r.deleted) out.deletedMismatch.push(id);
  }
  for (const [id, l] of L) if (!R.has(id) && !l.deleted) out.extra.push(id);
  for (const k of Object.keys(out) as (keyof DigestDiff)[]) out[k].sort();
  return out;
}
