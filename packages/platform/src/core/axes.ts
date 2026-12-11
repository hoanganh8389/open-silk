// @bizcity-layer P master-data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — defineAxis: sổ khai TRỤC dữ liệu chủ (chủ 2026-12-01: "code tiếp defineAxis").
//   App / gói danh mục khai mỗi trục một lần: mã trục (xuyên suốt mọi bản cài), tên gợi ý, module, entityType (khoá của entity_links khi kích hoạt chuyển chủ),
//   tiền tố sự kiện (cổng OUTBOX_NOT_DRAINED), và hàm đọc bản ghi của trục ở bản cài này (id, mã, loại, tên) — để màn Chủ dữ liệu bước 3 chạy proposeMapping.
//   Lõi KHÔNG đoán trục ở bảng nào: không khai ⇒ màn vẫn dùng được get/list (dòng data_authority), nhưng không có records / entityType / tiền tố mặc định.
//   Lát này chỉ là sổ khai (không migration). Bảng bản sao sinh theo khuôn spine §3 (S004-DM-4b) làm sau.
import { AXIS_KEY_RE, type ChangeRow } from '@bizcity/contracts';
import type { Db } from '../db/client.js';

/**
 * Một bản ghi của trục, đủ để đề xuất ánh xạ (proposeMapping khớp theo (kind, code); `name` để người duyệt nhìn).
 * @bizcity-role CTR INT
 */
export interface AxisRecord { id: string; code: string; kind: string | null; name: string }
/**
 * One page of axis records with the opaque cursor for the next page (`null` when done).
 * @bizcity-role CTR INT
 */
export interface AxisPage { items: AxisRecord[]; nextCursor: string | null }

/**
 * Definition of a shared data axis (e.g. item, partner): code, label, owning module, entity type, event prefix and optional record reader/counter used for cross-install mapping.
 * @bizcity-role CTR INT
 */
export interface AxisDef {
  /** mã trục: chữ thường, số, _ (vd item, partner, org_unit) — xuyên suốt mọi bản cài và mọi lời gọi */
  axis: string;
  /** tên trục hiện cạnh mã (gợi ý cho người, không dùng để xác nhận) */
  label: string;
  /** module sở hữu dữ liệu của trục */
  module: string;
  /** entity_links.entity_type ghi lúc kích hoạt chuyển chủ */
  entityType: string;
  /** tiền tố loại sự kiện của trục (vd `catalog.item.`); null = trục không phát sự kiện — phải nói rõ */
  eventPrefix: string | null;
  /** đọc bản ghi của trục ở bản cài này, theo trang (cursor do hàm tự định nghĩa, lõi chỉ chuyền lại) */
  records?(tx: Db, tenantId: string, page: { cursor: string | null; limit: number }): Promise<AxisPage>;
  /** đếm bản ghi (màn danh sách trục) */
  count?(tx: Db, tenantId: string): Promise<number>;
  // [2026-12-03 12:07 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL — bản cài này là chủ ⇒ phục vụ digest / feed cho bản chiếu (core/sync/pull.ts; dựng nhanh bằng tableAxisServe)
  serve?: AxisServe;
}

/**
 * Phía chủ của trục: digest để đối chiếu, feed theo con trỏ. `version` = epoch ms của updated_at ở chủ.
 * @bizcity-role CTR INT
 */
export interface AxisServe {
  // [2026-12-04 10:23 AM Johnny Chu - Chu Hoàng Anh] SYNC-BUCKETS — §5c: digest của MỘT vùng (`bucket` 1–3 hex) + mã băm từng vùng (tuỳ chọn; thiếu ⇒ đường /digest/buckets trả 404)
  digest(tx: Db, tenantId: string, opts?: { bucket?: string }): Promise<{ id: string; version: number; deleted: boolean }[]>;
  /** Mã băm từng vùng (BIZCITY-SYNC §5c), tính trong CSDL. Có hàm này mới phục vụ /digest/buckets và /digest?bucket=. */
  buckets?(tx: Db, tenantId: string, bits: 4 | 8 | 12): Promise<{ bucket: string; count: number; hash: string }[]>;
  changes(tx: Db, tenantId: string, page: { since: string | null; limit: number }): Promise<{ rows: ChangeRow[]; cursor: string; hasMore: boolean }>;
}

const EVENT_PREFIX_RE = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*\.$/;
// entityType là khoá entity_links ⇒ cùng quy tắc với assertKey của master-data (AXIS_KEY_RE) — L-102: activate từng nhận dấu chấm rồi hỏng giữa giao dịch
const ENTITY_TYPE_RE = AXIS_KEY_RE;
const MODULE_RE = /^[a-z][a-z0-9_.-]{0,62}$/;
const axes = new Map<string, AxisDef>();

/**
 * Khai một trục. Khai lại CÙNG đối tượng ⇒ vô hại; khai trục trùng mã bằng đối tượng khác ⇒ lỗi lúc nạp (hai module cùng nhận một trục).
 * @bizcity-role INT
 */
export function defineAxis<T extends AxisDef>(def: T): T {
  const bad: string[] = [];
  if (!AXIS_KEY_RE.test(def.axis)) bad.push(`mã trục "${def.axis}" phải dạng chữ thường, số, _ (≤ 40 ký tự)`);
  if (!def.label?.trim()) bad.push('thiếu label (tên gợi ý)');
  if (!MODULE_RE.test(def.module ?? '')) bad.push(`module "${def.module}" sai khuôn`);
  if (!ENTITY_TYPE_RE.test(def.entityType ?? '')) bad.push(`entityType "${def.entityType}" sai khuôn`);
  if (def.eventPrefix !== null && !EVENT_PREFIX_RE.test(def.eventPrefix ?? '')) bad.push(`eventPrefix "${def.eventPrefix}" phải dạng <module>.<thực-thể>. hoặc null`);
  if (bad.length) throw new Error(`defineAxis ${def.axis}: ${bad.join('; ')}`);
  const cur = axes.get(def.axis);
  if (cur && cur !== def) throw new Error(`defineAxis ${def.axis}: trục đã do module ${cur.module} khai — một trục một chủ khai`);
  axes.set(def.axis, def);
  return def;
}
/**
 * Return the registered `AxisDef` for an axis code, or `undefined`.
 * @bizcity-role INT
 */
export const getAxis = (axis: string): AxisDef | undefined => axes.get(axis);
/**
 * Return all registered axes sorted by axis code.
 * @bizcity-role INT
 */
export const listAxes = (): AxisDef[] => [...axes.values()].sort((a, b) => a.axis.localeCompare(b.axis));

/**
 * Giới hạn một trang bản ghi: khớp trần cặp ánh xạ của activate.
 * @bizcity-role INT
 */
export const AXIS_RECORDS_MAX = 10_000;
const RECORD_FIELD = { id: /^.{1,64}$/s, code: /^.{1,64}$/s };

/**
 * Đọc một trang bản ghi qua hàm của trục; kiểm khuôn từng dòng (hàm của app trả sai ⇒ lỗi rõ, không trả bừa cho màn).
 * @bizcity-role INT GRD
 */
export async function axisRecords(tx: Db, tenantId: string, axis: string, page: { cursor: string | null; limit: number }): Promise<AxisPage | null> {
  const def = axes.get(axis);
  if (!def?.records) return null;
  const limit = Math.min(Math.max(Math.trunc(page.limit), 1), AXIS_RECORDS_MAX);
  const r = await def.records(tx, tenantId, { cursor: page.cursor, limit });
  if (r.items.length > limit) throw new Error(`defineAxis ${axis}: records trả ${r.items.length} dòng, quá giới hạn ${limit}`);
  r.items.forEach((x, i) => {
    if (!RECORD_FIELD.id.test(String(x.id ?? '')) || !RECORD_FIELD.code.test(String(x.code ?? '')) || typeof x.name !== 'string' || (x.kind !== null && typeof x.kind !== 'string')) {
      throw new Error(`defineAxis ${axis}: records dòng ${i + 1} sai khuôn { id, code, kind | null, name }`);
    }
  });
  return { items: r.items.map((x) => ({ id: String(x.id), code: String(x.code), kind: x.kind, name: x.name })), nextCursor: r.nextCursor };
}
