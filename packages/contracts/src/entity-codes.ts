// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-08 06:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — S029-19 đợt 1: thuộc tính có hiệu lực (tên, MST, địa chỉ) kèm phiên bản — EntityAttributesInfo, EntityResolved.attributes
// [2026-11-08 01:49 PM Johnny Chu - Chu Hoàng Anh] PHASE-026 — S026-4 (D026-3): kiểu của entity_codes và resolveEntity — mã có phiên bản cho đối tượng / chi nhánh / kho
// [2026-11-08 05:05 PM Johnny Chu - Chu Hoàng Anh] PHASE-026 — S026-4: đổi số migration 0083 → 0085 khi gộp main (0083 thuộc S030-48, 0084 thuộc PHASE-031 W2c — so-tiep-theo kiem)
/**
 * MÃ THỰC THỂ (entity_codes, 0085). Đối tượng, chi nhánh, kho giữ bảng riêng với `id` bất biến; mã là thứ đổi được và có hiệu lực theo
 * ngày. `resolveEntity(type, ref, asOf)` trả định danh và mã hiện hành tại ngày — chứng từ cũ ghi bằng mã cũ vẫn tra ra đúng thực thể.
 * Chỉ ĐỌC. Mã lỗi viết thẳng ở đây (không phải mã chẩn đoán của cửa nạp): người gọi quyết định xử lý.
 */

/**
 * Loại thực thể có mã phiên bản (đợt này; đơn vị tính và lý do để đợt sau).
 * @bizcity-role CTR DAT
 */
export const ENTITY_TYPES = ['partner', 'branch', 'warehouse'] as const;
/**
 * Type of master-data entity whose codes are versioned; one of `ENTITY_TYPES`.
 * @bizcity-role CTR DAT
 */
export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * Loại mã: code (mã chính) · alias (bí danh) · external:<nguồn> (mã của hệ thống ngoài).
 * @bizcity-role CTR DAT
 */
export type EntityCodeKind = 'code' | 'alias' | `external:${string}`;

/**
 * Tham chiếu một thực thể: theo định danh (`id`) hoặc theo mã (`code`, mặc định mã chính + bí danh).
 * @bizcity-role CTR DAT
 */
export interface EntityRef {
  id?: string;
  code?: string;
  /** Mã của hệ thống ngoài: tra theo `external:<source>`. */
  external?: { source: string; code: string };
}

/**
 * One code of an entity: its kind, value and validity range.
 * @bizcity-role CTR DAT
 */
export interface EntityCodeInfo { kind: EntityCodeKind; code: string; validFrom: string; validTo: string | null }

/**
 * Bản thuộc tính có hiệu lực của một thực thể tại một ngày (entity_attributes, 0087). NGUỒN SỰ THẬT của tên / MST / địa chỉ tại ngày đó.
 * `attributeId` là định danh bản — cùng giá trị với `partner_attr_id` ghi trên dòng sổ; `version` và `validFrom` cho biết phiên bản nào.
 * @bizcity-role CTR DAT
 */
export interface EntityAttributesInfo {
  attributeId: string;
  version: number;
  name: string;
  taxCode: string | null;
  address: string | null;
  validFrom: string;
  validTo: string | null;
}

/**
 * Why an entity reference could not be resolved: not found, code not valid on that date, or empty reference.
 * @bizcity-role CTR DAT
 */
export type EntityResolveFailureCode =
  /** Không có mã nào như vậy trong danh mục, hoặc id không thuộc đơn vị. */
  | 'ENTITY_NOT_FOUND'
  /** Có mã nhưng không hiệu lực vào ngày hỏi (kèm các khoảng hiệu lực). */
  | 'ENTITY_CODE_NOT_VALID_AT_DATE'
  /** Tham chiếu rỗng: không có id, mã hay mã ngoài để tra. */
  | 'ENTITY_REF_EMPTY';

/**
 * Failed entity resolution: the failure code, a detail and the reference that was asked for.
 * @bizcity-role CTR DAT
 */
export interface EntityResolveFailure { ok: false; code: EntityResolveFailureCode; detail: string; ref: EntityRef }

/**
 * Successful entity resolution: the stable entity id and the code valid on the requested date.
 * @bizcity-role CTR DAT
 */
export interface EntityResolved {
  ok: true;
  type: EntityType;
  /** Định danh bất biến (id của bảng thực thể). */
  entityId: string;
  /** Mã chính hiệu lực tại ngày hỏi (hoặc mã gần nhất nếu thực thể đã bị xoá / đóng mã trước ngày đó). */
  code: EntityCodeInfo | null;
  /** Mã được tra đi qua bí danh / mã ngoài thì ghi mã đã gửi ở đây. */
  matched?: EntityCodeInfo;
  /** Tên / MST / địa chỉ và phiên bản hiệu lực tại ngày hỏi; null nếu thực thể chưa có bản nào (không bịa). */
  attributes: EntityAttributesInfo | null;
}

/**
 * Result of resolving an entity reference: `EntityResolved` or `EntityResolveFailure`.
 * @bizcity-role CTR DAT
 */
export type EntityResolveResult = EntityResolved | EntityResolveFailure;
