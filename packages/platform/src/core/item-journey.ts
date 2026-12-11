// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 01:00 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c2 — Q-UIF-15/16 (chủ duyệt 2026-12-06): mục có thêm `actor`, `stateVerified` (tuỳ chọn, không tiền); kết quả có `partial` (tuỳ chọn) do cổng báo "đã lọc theo chi nhánh" — lõi KHÔNG tự đoán.
// [2026-12-06 12:50 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c — HÀNH TRÌNH THEO MẶT HÀNG (PHASE-005 · 32 §9, chủ chốt Q-UIF-12 = C: tuỳ chọn, công bố trung thực). CHỈ ĐỌC.
//   Lõi không giữ bản sao hành trình (không bảng mới; sự kiện chỉ giữ 90 ngày): nguồn bền là DÒNG của app. App cấp cổng `ITEM_JOURNEY` (tuỳ chọn) đọc dòng của mình theo `item_id`;
//   lõi kiểm khuôn (không tiền / tài khoản lọt vào), gắn cờ `known` (chuyển có trong loại + phiên bản đã ghim không) và TRẢ `coverage` THẬT:
//     'by-item'   app có cổng — hành trình theo mặt hàng;
//     'docs-only' app KHÔNG cấp cổng — chỉ tra được theo chứng từ (core.trace.lookup), nói rõ chứ không giả vờ đầy đủ. Trust Engine không ghi "đạt" phần theo-mặt-hàng khi docs-only.
//   Chuỗi chứng từ từng mục: người dùng / UI gọi `core.trace.lookup` với `doc_ref` của mục (không gộp sẵn ở lõi để khỏi nhân N truy vấn).
//   Phạm vi chi nhánh người gọi được CHUYỂN cho cổng (`branchScope`): app phải lọc theo nó (như core.document.list).
import { z } from 'zod';
import { SPINE_DOC_REF_RE, itemTypeKeySchema, qtySchema, ulidSchema } from '@bizcity/contracts';
import { defineAction, type AnyActionDef } from './actions.js';
import { definePort, hasPort } from './ports.js';
import { getItemType, listItemProfiles } from './item-types.js';

const key = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
const code = z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9_./:-]+$/);

/**
 * Một mục hành trình do APP trả. `.strict()`: KHÔNG tiền / giá / tài khoản (UIF-R07) — khoá lạ làm cổng bị coi là hỏng.
 * @bizcity-role CTR GRD
 */
export const journeyEntrySchema = z.object({
  doc_ref: z.string().regex(SPINE_DOC_REF_RE),
  transition: key,
  from: key.optional(),
  to: key.optional(),
  qty: qtySchema,
  uom: z.string().regex(/^\S{1,20}$/u),
  at: z.string().datetime({ offset: true }),
  purpose: code.optional(),
  /** Q-UIF-15: ai thực hiện bước (mã người dùng của app, KHÔNG tên / liên hệ). */
  actor: code.optional(),
  /** Q-UIF-15: bước đã qua cổng ITEM_STATE (true) hay ghi không kiểm số lượng (false). Vắng = app không nói. */
  stateVerified: z.boolean().optional(),
  typeKey: itemTypeKeySchema.optional(),
  typeVersion: z.number().int().min(1).optional(),
  location: code.optional(), lot: code.optional(), serial: code.optional(), holder: code.optional(), asset_id: code.optional(),
}).strict();
/**
 * One item journey entry returned by the app, as inferred from the strict `journeyEntrySchema` (no money, price or account fields).
 * @bizcity-role CTR TRS
 */
export type JourneyEntry = z.infer<typeof journeyEntrySchema>;

/**
 * Page size limits for item journey queries: default 50, maximum 200 entries.
 * @bizcity-role CTR
 */
export const JOURNEY_PAGE = { default: 50, max: 200 } as const;
/**
 * Query passed to `ItemJourneyPort.byItem`: item id, cursor, page limit and the caller's `branchScope`, which the port must filter by (null means all branches).
 * @bizcity-role CTR GRD
 */
export interface ItemJourneyQuery { item_id: string; cursor?: string; limit: number; /** Chi nhánh người gọi được xem; null = mọi chi nhánh. Cổng PHẢI lọc theo đây. */ branchScope: readonly string[] | null }
/**
 * Cổng ITEM_JOURNEY — TUỲ CHỌN, do app cấp. Trả các mục cũ → mới (`at` tăng dần) của MỘT mặt hàng, tối đa `limit`; `nextCursor` null khi hết.
 * @bizcity-role CTR INT
 */
export interface ItemJourneyPort { byItem(q: ItemJourneyQuery): Promise<{ entries: unknown[]; nextCursor: string | null; /** Q-UIF-16: true khi app đã bỏ bớt mục vì `branchScope` (danh sách có thể thiếu). Vắng = app không nói. */ partial?: boolean }> }
/**
 * Optional port token `item.journey` an app provides (`ItemJourneyPort`) so `core.item.journey` can list lifecycle steps of one item.
 * @bizcity-role INT CTR
 */
export const ITEM_JOURNEY = definePort<ItemJourneyPort>('item.journey');

/**
 * Note returned with `docs-only` coverage when the app has not provided the `ITEM_JOURNEY` port, pointing to lookup by document reference instead.
 * @bizcity-role TRS
 */
export const NO_PORT_NOTE = 'App chưa cấp ITEM_JOURNEY: chỉ tra được theo chứng từ (core.trace.lookup với doc_ref), chưa có hành trình theo mặt hàng.';

/**
 * Chuyển `transition` có thuộc loại `typeKey` ở phiên bản `typeVersion` không (hồ sơ vàng đã hiện thực + chuyển thêm).
 * @bizcity-role DOC GRD
 */
export function transitionKnown(typeKey: string, typeVersion: number, transition: string): boolean {
  const t = getItemType(typeKey, typeVersion);
  if (!t) return false;
  const p = listItemProfiles().find((x) => x.id === t.profileId);
  return (t.def.transitions.includes(transition) && Boolean(p?.transitions.some((x) => x.id === transition))) || Boolean(t.def.extra_transitions?.some((x) => x.id === transition));
}

const ENTRY_OUT = journeyEntrySchema.extend({ known: z.boolean().nullable() });
const OUTPUT = z.object({
  item_id: z.string(),
  coverage: z.enum(['by-item', 'docs-only']),
  entries: z.array(ENTRY_OUT),
  nextCursor: z.string().nullable(),
  /** Chuyển nguyên từ cổng; vắng khi cổng không nói (lõi không suy từ branchScope). */
  partial: z.boolean().optional(),
  note: z.string().optional(),
});
/**
 * Result of `core.item.journey`: item id, coverage (`by-item` or `docs-only`), journey entries, next cursor, optional `partial` flag and note.
 * @bizcity-role CTR TRS
 */
export type ItemJourney = z.infer<typeof OUTPUT>;

/**
 * Action `core.item.journey`: return one item's lifecycle steps in time order via the optional `ITEM_JOURNEY` port, or `docs-only` coverage with a note when absent.
 * @bizcity-role TRS
 */
export const itemJourneyAction = defineAction({
  id: 'core.item.journey', title: 'Hành trình mặt hàng', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  description: 'Các bước vòng đời của MỘT mặt hàng theo thứ tự thời gian, đọc từ dòng của app qua cổng ITEM_JOURNEY (tuỳ chọn). Không có cổng ⇒ coverage "docs-only" kèm ghi chú: chỉ tra theo chứng từ (core.trace.lookup). Không tiền / tài khoản. Chỉ đọc.',
  input: z.object({
    item_id: ulidSchema,
    cursor: z.string().min(1).max(256).optional(),
    limit: z.coerce.number().int().min(1).max(JOURNEY_PAGE.max).optional(),
  }),
  output: OUTPUT,
  expose: { http: { method: 'GET', path: '/api/v1/item-journey' }, mcp: true, ai: 'read' },
  async handler(ctx, { item_id, cursor, limit }) {
    if (!hasPort(ITEM_JOURNEY)) return { item_id, coverage: 'docs-only' as const, entries: [], nextCursor: null, note: NO_PORT_NOTE };
    const lim = limit ?? JOURNEY_PAGE.default;
    const page = await ctx.port(ITEM_JOURNEY).byItem({ item_id, ...(cursor ? { cursor } : {}), limit: lim, branchScope: ctx.branchScope });
    const parsed = z.array(journeyEntrySchema).max(lim).safeParse(page?.entries);
    if (!parsed.success) throw new Error(`ITEM_JOURNEY trả dữ liệu sai khuôn (lỗi của app, không phải của người gọi): ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ')}`);
    const entries = [...parsed.data].sort((a, b) => Date.parse(a.at) - Date.parse(b.at) || a.doc_ref.localeCompare(b.doc_ref))
      .map((e) => ({ ...e, known: e.typeKey && e.typeVersion ? transitionKnown(e.typeKey, e.typeVersion, e.transition) : null }));
    return { item_id, coverage: 'by-item' as const, entries, nextCursor: page.nextCursor ?? null, ...(typeof page.partial === 'boolean' ? { partial: page.partial } : {}) };
  },
});

/**
 * Action hành trình — app gắn bằng `mountActions(app, ITEM_JOURNEY_ACTIONS)`; lõi không tự mở đường.
 * @bizcity-role TRS RNT
 */
export const ITEM_JOURNEY_ACTIONS: AnyActionDef[] = [itemJourneyAction] as AnyActionDef[];
