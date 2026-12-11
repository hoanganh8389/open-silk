// @bizcity-layer P contracts
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-10 12:12 AM Johnny Chu - Chu Hoàng Anh] DU-I5 — Item Serial (ADR-0017, bizcity_item_lifecycle@1 §2d): định danh TỪNG đơn vị vật lý,
//   bảng con của Item Master (một `item_id` — nhiều `seri_item_id`). Hàm thuần + kiểu; lõi ghi ở core/item-serials.ts.
//   Không có trường tiền / tài khoản / khấu hao (UIF-R07): hồ sơ tài chính của đơn vị là việc của app (open-ketoan `assets`).
import { z } from 'zod';
import { SPINE_DOC_REF_RE, ulidSchema } from './spine.js';

/**
 * `seri_item_id`: ULID 26 ký tự, cấp một lần, không đổi khi đổi mục đích / loại / kho / người giữ / mã thẻ.
 * @bizcity-role CTR DAT
 */
export const seriItemIdSchema = ulidSchema;

/**
 * Cách theo dõi của mặt hàng (khai ở app, theo chính sách): `unit` ⇒ mỗi đơn vị một `seri_item_id`; `lot_unit` = lô + từng chiếc.
 * @bizcity-role CTR DAT
 */
export const ITEM_TRACKING_MODES = ['none', 'lot', 'unit', 'lot_unit'] as const;
/**
 * How units of an item are tracked; one of `ITEM_TRACKING_MODES`.
 * @bizcity-role CTR DAT
 */
export type ItemTrackingMode = (typeof ITEM_TRACKING_MODES)[number];
/**
 * True when the tracking mode follows individual units (`unit` or `lot_unit`).
 * @bizcity-role DAT
 */
export const tracksUnits = (m: ItemTrackingMode): boolean => m === 'unit' || m === 'lot_unit';

/**
 * Khoá dòng chứng từ ổn định do app đặt (số dòng, id dòng…); không dùng `doc_ref` hay serial thay cho dòng.
 * @bizcity-role CTR DAT
 */
export const lineKeySchema = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_.:-]+$/, 'khoá dòng: chữ, số, . _ : -');
const docRefSchema = z.string().regex(SPINE_DOC_REF_RE, 'doc_ref dạng <module>.<loại>:<id>');
/**
 * Vùng duy nhất của số serial hãng: '' = trong một `item_id`; khác rỗng (vd `imei`, `vin`) = trong cả đơn vị, mọi mặt hàng.
 * @bizcity-role CTR DAT
 */
export const serialNsSchema = z.string().regex(/^$|^[a-z][a-z0-9_-]{0,31}$/, 'vùng serial: rỗng hoặc chữ thường, số, _ -');

/**
 * Nguồn phát sinh: chứng từ + dòng + thứ tự đơn vị trong dòng (1…qty). Gửi lại cùng nguồn ⇒ trả lại serial cũ, không sinh đôi.
 * @bizcity-role CTR DAT
 */
export const serialSourceSchema = z.object({
  doc_ref: docRefSchema,
  line_key: lineKeySchema,
  ordinal: z.number().int().min(1).max(100_000),
}).strict();
/**
 * Where a serial number came from, as parsed by `serialSourceSchema`.
 * @bizcity-role CTR DAT
 */
export type SerialSource = z.infer<typeof serialSourceSchema>;

/**
 * Đăng ký một đơn vị. `serial_no` = số hãng (IMEI, số khung…) nếu có — không bịa; `code` = mã tem / QR nội bộ, cố định.
 * @bizcity-role CTR DAT
 */
export const registerSerialInputSchema = z.object({
  item_id: ulidSchema,
  serial_no: z.string().trim().min(1).max(120).optional(),
  serial_ns: serialNsSchema.optional(),
  code: z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_./:-]+$/, 'mã tem: chữ, số, . _ / : -').optional(),
  source: serialSourceSchema.optional(),
  /** Chỉ cho chuyển dữ liệu cũ: giữ ID đã cấp (vd `assets.seri_item_id` của open-ketoan). Đường thường để lõi cấp. */
  seri_item_id: seriItemIdSchema.optional(),
}).strict();
/**
 * Input for registering serial numbers, as parsed by `registerSerialInputSchema`.
 * @bizcity-role CTR DAT
 */
export type RegisterSerialInput = z.infer<typeof registerSerialInputSchema>;

/**
 * Bản ghi đơn vị lõi trả ra.
 * @bizcity-role CTR DAT
 */
export interface ItemSerial {
  seriItemId: string;
  itemId: string | null;
  serialNo: string | null;
  serialNs: string;
  code: string | null;
  source: SerialSource | null;
  createdBy: string;
  createdAt: string;
}

/**
 * Một dòng truy vết đơn vị ↔ dòng chứng từ (bước vòng đời).
 * @bizcity-role CTR DAT
 */
export interface ItemSerialLine {
  seriItemId: string;
  itemId: string;
  docRef: string;
  lineKey: string;
  transition: string;
  fromState: string;
  toState: string;
  typeKey: string;
  typeVersion: number;
  createdBy: string;
  createdAt: string;
}

/**
 * Chuẩn hoá số serial hãng để so trùng: bỏ khoảng trắng / gạch nối / chấm, chữ hoa. Lưu nguyên bản ở `serial_no`, so bằng bản chuẩn hoá.
 * Rỗng sau chuẩn hoá ⇒ null (không có số hãng).
 * @bizcity-role DAT
 */
export function normalizeSerialNo(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const n = raw.normalize('NFKC').replace(/[\s\-_.\/]/gu, '').toUpperCase();
  return n || null;
}

/**
 * A problem with the units on a line of a unit-tracked item: quantity not whole, count mismatch, duplicate unit, or unit not tracked.
 * @bizcity-role CTR DAT
 */
export interface UnitTrackingIssue { reason: 'UNIT_QTY_NOT_INTEGER' | 'UNIT_COUNT_MISMATCH' | 'UNIT_DUPLICATE' | 'UNIT_NOT_TRACKED'; message: string; detail?: Record<string, unknown> }

/**
 * Kiểm một dòng theo chính sách theo dõi (thuần): `unit` / `lot_unit` ⇒ `qty` nguyên và đủ đúng `qty` mã riêng, không trùng;
 * `none` / `lot` ⇒ không được kèm mã từng chiếc (không sinh serial giả). `qty` là chuỗi thập phân ở đơn vị nhỏ nhất.
 * @bizcity-role DAT
 */
export function validateUnitTracking(mode: ItemTrackingMode, qty: string, serials: readonly string[]): UnitTrackingIssue[] {
  const out: UnitTrackingIssue[] = [];
  if (!tracksUnits(mode)) {
    if (serials.length) out.push({ reason: 'UNIT_NOT_TRACKED', message: `Mặt hàng theo dõi "${mode}" — không kèm mã từng chiếc (không sinh serial giả)`, detail: { mode, count: serials.length } });
    return out;
  }
  if (!/^\d{1,9}(\.0{1,4})?$/.test(qty)) {
    out.push({ reason: 'UNIT_QTY_NOT_INTEGER', message: `Quản lý từng chiếc cần số lượng nguyên, nhận ${qty}`, detail: { qty } });
    return out;
  }
  const n = Number(qty.split('.')[0]);
  const seen = new Set<string>();
  const dup = serials.filter((s) => (seen.has(s) ? true : (seen.add(s), false)));
  if (dup.length) out.push({ reason: 'UNIT_DUPLICATE', message: `Mã từng chiếc lặp trong dòng: ${[...new Set(dup)].join(', ')}`, detail: { duplicates: [...new Set(dup)] } });
  if (seen.size !== n) out.push({ reason: 'UNIT_COUNT_MISMATCH', message: `Dòng ${n} chiếc nhưng có ${seen.size} mã — cần đủ đúng ${n} mã riêng`, detail: { qty: n, count: seen.size } });
  return out;
}
