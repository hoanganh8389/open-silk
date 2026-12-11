// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-03 10:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-024 — B2a (S024-4 / 6): bizcity_item_master@1 — định danh bất biến, mã có phiên bản, phân loại theo ngày, kết quả tra mã (Item Resolver)
/**
 * ITEM MASTER (bizcity_item_master@1, ADR-0017, R-ITEM). Một mặt hàng = một `item_id` (ULID) bất biến; mã hàng là CÁCH TRA, có phiên bản
 * và ngày hiệu lực; phân loại hạch toán đổi theo ngày. Dòng chứng từ / sổ giữ `item_id`; mã chỉ là ảnh chụp tại ngày.
 *
 *   items                 item_id, tên, đơn vị gốc, trạng thái (draft | active | retired), thuộc tính
 *   item_codes            (kind, code, valid_from, valid_to) → item_id — chỉ thêm, UPDATE duy nhất là đóng valid_to
 *   item_classification   (valid_from, valid_to) → loại, nhóm hạch toán, thuế, theo dõi; kind null = chưa phân loại (R-ITEM-8)
 *
 * B2a: chạy SONG SONG với products (trigger đồng bộ, chưa ai đọc ngoài Item Resolver). Hợp đồng nhập / xuất cho plugin (itemId,
 * barcode trên dòng hàng của bizcity_ledger_intake) và action core.item.* thêm ở các bước sau (S024-4 phần còn lại, S024-11).
 */

/**
 * Loại mã. `external:<nguồn>` = mã của hệ thống ngoài (vd external:pos-mini).
 * @bizcity-role CTR DAT
 */
export type ItemCodeKind = 'sku' | 'barcode' | 'alias' | `external:${string}`;
/**
 * Pattern of an item code kind: `sku`, `barcode`, `alias` or `external:<system>`.
 * @bizcity-role CTR DAT
 */
export const ITEM_CODE_KIND_RE = /^(sku|barcode|alias|external:[a-z0-9_.-]{1,32})$/;

/**
 * Kinds of item: goods, material, finished product, service, tool, asset, gift, packaging or other.
 * @bizcity-role CTR DAT
 */
export const ITEM_KINDS = ['goods', 'material', 'finished', 'service', 'tool', 'asset', 'gift', 'packaging', 'other'] as const;
/**
 * One of `ITEM_KINDS`.
 * @bizcity-role CTR DAT
 */
export type ItemKind = (typeof ITEM_KINDS)[number];
/**
 * Vietnamese display label of each item kind.
 * @bizcity-role CTR DAT
 */
export const ITEM_KIND_LABEL: Record<ItemKind, string> = {
  goods: 'Hàng hoá', material: 'Nguyên vật liệu', finished: 'Thành phẩm', service: 'Dịch vụ', tool: 'Công cụ dụng cụ', asset: 'Tài sản',
  gift: 'Hàng tặng / khuyến mại', packaging: 'Bao bì', other: 'Khác',
};

/**
 * Status of an item: draft, active or retired.
 * @bizcity-role CTR DAT
 */
export type ItemStatus = 'draft' | 'active' | 'retired';

// [2026-11-29 04:08 PM Johnny Chu - Chu Hoàng Anh] ADR-0008 — khuôn ULID DUY NHẤT của mọi gói: ký tự đầu 0–7 (48 bit thời gian, đặc tả ULID); trước đây nhận cả 8–Z (tràn 48 bit). Vector: vectors/ulid.vectors.json
/**
 * ULID Crockford base32, 26 ký tự, viết hoa, ký tự đầu 0–7 (D024-1, ADR-0008).
 * @bizcity-role CTR DAT
 */
export const ULID_RE = /^[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
/**
 * True when the value is an item id (a ULID string).
 * @bizcity-role DAT
 */
export const isItemId = (v: unknown): v is string => typeof v === 'string' && ULID_RE.test(v);

/**
 * Cách tra một mặt hàng. Thứ tự thử: itemId → sku → barcode → external.
 * @bizcity-role CTR DAT
 */
export interface ItemRef {
  itemId?: string;
  sku?: string;
  barcode?: string;
  external?: { source: string; code: string };
}

/**
 * One code of an item: its kind, value and validity range.
 * @bizcity-role CTR DAT
 */
export interface ItemCodeInfo { kind: ItemCodeKind; code: string; validFrom: string; validTo: string | null }

/**
 * The classification of an item for a date range: kind, posting group, and output and input tax codes.
 * @bizcity-role CTR DAT
 */
export interface ItemClassificationInfo {
  validFrom: string;
  validTo: string | null;
  kind: ItemKind | null;
  postingGroupCode: string | null;
  taxOutCode: string | null;
  taxInCode: string | null;
  exciseRate: number | null;
  track: string[];
}

/**
 * An item resolved from a reference: id, name, base unit, status, the code used and the classification valid on the date.
 * @bizcity-role CTR DAT
 */
export interface ResolvedItem {
  itemId: string;
  name: string;
  unitBase: string;
  status: ItemStatus;
  /** Mã đã dùng để tra (hoặc mã sku hiệu lực tại ngày khi tra bằng itemId). */
  code: ItemCodeInfo;
  /** Phân loại hiệu lực tại ngày; null = chưa có bản nào. */
  classification: ItemClassificationInfo | null;
  /** Chưa phân loại (không có bản, hoặc kind null) — R-ITEM-8: không được định khoản lặng lẽ bằng nhóm mặc định. */
  unclassified: boolean;
  /** Đơn vị tính → hệ số quy đổi về đơn vị gốc (đơn vị gốc = 1). */
  units: Record<string, number>;
  /** Có khi mã tra là bí danh (mặt hàng đã gộp mã, D024-8). */
  alias?: { fromCode: string };
}

/**
 * Tra không ra:
 *   IN-ITEM-001  mã chưa có trong danh mục
 *   IN-ITEM-002  mã có nhưng KHÔNG có hiệu lực tại ngày (đã đóng hoặc chưa bắt đầu) — `detail` nêu các khoảng hiệu lực
 *   IN-ITEM-008  itemId không thuộc đơn vị / không có
 * (Mã IN-ITEM-002 / 008 khai vào thư viện mã khi tích hợp tiền kiểm — S024-7.)
 * @bizcity-role CTR DAT
 */
export type ResolveFailureCode = 'IN-ITEM-001' | 'IN-ITEM-002' | 'IN-ITEM-008';
/**
 * Failed item resolution: the failure code, a detail and the reference that was asked for.
 * @bizcity-role CTR DAT
 */
export interface ResolveFailure { ok: false; code: ResolveFailureCode; detail: string; ref: ItemRef }
/**
 * Result of resolving an item reference: the resolved item, or `ResolveFailure`.
 * @bizcity-role CTR DAT
 */
export type ResolveResult = ({ ok: true } & ResolvedItem) | ResolveFailure;
