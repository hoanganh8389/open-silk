// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 10:45 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4a — hình trên dây của MỘT bước vòng đời vật phẩm (PHASE-005 · 32, chủ chốt Q-UIF-9…13 ngày 2026-12-05) + số thập phân chính xác để bảo toàn số lượng.
//   Thuần: không CSDL, không registry. Kiểm bước theo loại đã đăng ký là `validateItemStep` ở @bizcity/platform/core/item-step.
import { z } from 'zod';
import { SPINE_DOC_REF_RE, qtySchema, ulidSchema } from './spine.js';
import { itemTypeKeySchema } from './item-lifecycle.js';

const DEC_RE = /^-?[0-9]{1,14}(\.[0-9]{1,4})?$/;
const idKey = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
const code = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_./:-]+$/, 'chỉ chữ, số, . _ / : -');
const docRef = z.string().regex(SPINE_DOC_REF_RE, 'doc_ref: <module>.<loại>:<id>');

/**
 * Số lượng dương: chuỗi thập phân (spine `qtySchema`), > 0 — đảo bằng bước có `link = reverses`, không dùng số âm (PHASE-005 · 32 §5 bước 1).
 * @bizcity-role CTR DOC
 */
// zod chạy refine cả khi khuôn đã sai ⇒ không được ném: khuôn sai do `qtySchema` báo, ở đây chỉ báo "phải > 0" khi chuỗi đã đúng khuôn
export const stepQtySchema = qtySchema.refine((v) => !DEC_RE.test(v) || qtyCmp(v, '0') > 0, 'số lượng phải > 0');

/**
 * Định danh bản ghi của một bước (chuẩn bizcity_item_lifecycle@1 §2b). `tenant`, `type_version`, `doc_ref` là NGẦM (từ ngữ cảnh / trường khác của bước).
 * @bizcity-role CTR DOC
 */
export const itemStepKeysSchema = z.object({
  item_id: ulidSchema,
  qty: stepQtySchema,
  uom: z.string().regex(/^\S{1,20}$/u, 'ĐVT 1–20 ký tự, không khoảng trắng'),
  purpose: code,
  location: code.optional(),
  acceptance_ref: code.optional(),
  lot: code.optional(),
  serial: code.optional(),
  holder: code.optional(),
  asset_id: code.optional(),
  production_order: code.optional(),
}).strict();
/**
 * Keys that identify an item in a lifecycle step, as parsed by `itemStepKeysSchema`.
 * @bizcity-role CTR DOC
 */
export type ItemStepKeys = z.infer<typeof itemStepKeysSchema>;

/**
 * Khoá theo dõi mà `tracking` của mặt hàng có thể đòi.
 * @bizcity-role CTR DOC
 */
export const ITEM_STEP_TRACKING_KEY = { lot: 'lot', serial: 'serial', asset: 'asset_id' } as const;

/**
 * Một bước vòng đời. KHÔNG có trường tiền / giá trị / tài khoản (UIF-R07): định khoản là của open-ketoan.
 * `requireState` (Q-UIF-9): lớp nghiệp vụ quyết định độ chặt — true ⇒ thiếu cổng ITEM_STATE là lỗi; vắng / false ⇒ `stateVerified:false`.
 * `snapshot` (Q-UIF-13): nội dung app SẮP ghi, để chụp phiên bản; hình tự do (lõi không đọc bảng của app).
 * @bizcity-role CTR DOC
 */
export const itemStepInputSchema = z.object({
  typeKey: itemTypeKeySchema,
  typeVersion: z.number().int().min(1),
  transition: idKey,
  fromState: idKey,
  doc: docRef,
  prev: docRef.optional(),
  keys: itemStepKeysSchema,
  tracking: z.array(z.enum(['lot', 'serial', 'asset'])).refine((a) => new Set(a).size === a.length, 'theo dõi trùng').optional(),
  requireState: z.boolean().optional(),
  snapshot: z.unknown().optional(),
}).strict();
/**
 * Input for recording an item lifecycle step, as parsed by `itemStepInputSchema`.
 * @bizcity-role CTR DOC
 */
export type ItemStepInput = z.infer<typeof itemStepInputSchema>;

/**
 * Một vấn đề của bước: `code` là mã lỗi lõi (VALIDATION_ERROR | NOT_FOUND | CONFLICT | FORBIDDEN), `reason` ổn định để app / UI hiện hướng sửa.
 * @bizcity-role CTR DOC
 */
export interface ItemStepIssue { code: 'VALIDATION_ERROR' | 'NOT_FOUND' | 'CONFLICT' | 'FORBIDDEN'; reason: string; message: string; field?: string }

/* ── số thập phân chính xác (≤ 14 chữ số nguyên, ≤ 4 lẻ — khuôn qtySchema); không dùng Number ── */
const SCALE = 4;
function toScaled(v: string): bigint {
  if (!DEC_RE.test(v)) throw new Error(`số lượng sai khuôn: ${v}`);
  const neg = v.startsWith('-');
  const [i, f = ''] = (neg ? v.slice(1) : v).split('.');
  const n = BigInt(i! + f.padEnd(SCALE, '0'));
  return neg ? -n : n;
}
/**
 * So sánh hai số thập phân chính xác: -1 | 0 | 1.
 * @bizcity-role DOC
 */
export function qtyCmp(a: string, b: string): -1 | 0 | 1 { const x = toScaled(a), y = toScaled(b); return x < y ? -1 : x > y ? 1 : 0; }
/**
 * Cộng chính xác (chuỗi, bỏ số 0 lẻ thừa).
 * @bizcity-role DOC
 */
export function qtyAdd(a: string, b: string): string { return fromScaled(toScaled(a) + toScaled(b)); }
function fromScaled(n: bigint): string {
  const neg = n < 0n; const abs = (neg ? -n : n).toString().padStart(SCALE + 1, '0');
  const i = abs.slice(0, -SCALE); const f = abs.slice(-SCALE).replace(/0+$/, '');
  return `${neg ? '-' : ''}${i}${f ? '.' + f : ''}`;
}
/**
 * Bảo toàn số lượng (UIF-AT06): Σ `parts` phải bằng đúng `total`. Trả `{ ok, sum, diff }` (diff = total − sum); không ném lỗi — app / `recordItemStep` quyết.
 * Dùng khi một dòng mua nhiều đơn vị tách thành nhiều thẻ / serial.
 * @bizcity-role DOC
 */
export function assertQtyConserved(total: string, parts: readonly string[]): { ok: boolean; sum: string; diff: string } {
  const sum = parts.reduce((s, p) => s + toScaled(p), 0n);
  const diff = toScaled(total) - sum;
  return { ok: diff === 0n, sum: fromScaled(sum), diff: fromScaled(diff) };
}

/**
 * Q-UIF-11: một sự kiện / chứng từ / bước, `items` ≤ 200; vượt ⇒ tách lô. Con số 200 CHƯA đo kích thước thật — đo ở 4b rồi chốt.
 * @bizcity-role CTR DOC
 */
export const ITEM_STEP_EVENT_MAX_ITEMS = 200;
/**
 * Split items into batches no larger than the per-event limit (`ITEM_STEP_EVENT_MAX_ITEMS` by default).
 * @bizcity-role DOC
 */
export function splitItemStepBatches<T>(items: readonly T[], size = ITEM_STEP_EVENT_MAX_ITEMS): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error('kích thước lô ≥ 1');
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}
/**
 * `dedupeKey` của sự kiện bước: gửi lại không phát trùng (PHASE-005 · 32 §7). `batch` = số thứ tự lô khi tách.
 * @bizcity-role DOC
 */
export function itemStepDedupeKey(doc: string, transition: string, batch = 0): string {
  if (!SPINE_DOC_REF_RE.test(doc)) throw new Error(`doc_ref sai khuôn: ${doc}`);
  if (!/^[a-z][a-z0-9_]{1,39}$/.test(transition)) throw new Error(`transition sai khuôn: ${transition}`);
  if (!Number.isInteger(batch) || batch < 0) throw new Error('số lô ≥ 0');
  return `item-step:${doc}:${transition}:${batch}`;
}
