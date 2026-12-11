// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 09:51 PM Johnny Chu - Chu Hoàng Anh] S003-15a — mô hình thuần của "Lưu trữ / Khôi phục" trên màn thực thể (NC-007 §4, R-DEL): lõi đã có action `<key>.archive`
//   ({ id, restore }) cho thực thể lifecycle 'archive' và cột lọc `archived_at` (phép `null`); danh sách mặc định ẩn bản đã lưu trữ. Ở đây: nút nào hiện theo trạng thái
//   bản ghi, đầu vào gửi lõi, lỗi ⇒ câu riêng + cách sửa (vùng chữ `archive`), và phạm vi danh sách "Đang dùng / Đã lưu trữ" trên URL. Không React. Xoá hẳn (purge) chưa có ở lõi.
import type { ShellT } from './i18n-core.js';
import { problemOf, type LockProblem } from './lock-model.js';
import type { ActionMeta, ListState, ScreenMeta } from './model.js';

/**
 * Tham số URL của phạm vi "Đã lưu trữ": `archived_at` có giá trị (lõi: lọc trên cột này thì bỏ điều kiện mặc định "chưa lưu trữ").
 * @bizcity-role CTR UIX
 */
export const ARCHIVED_PARAM = 'f.archived_at.null';
/**
 * URL value paired with `ARCHIVED_PARAM` (`'false'`) that selects the archived scope of a list.
 * @bizcity-role CTR UIX
 */
export const ARCHIVED_VALUE = 'false';

/**
 * Action lưu trữ của màn (verb `archive`), không có ⇒ null.
 * @bizcity-role UIX DOC
 */
export const archiveActionOf = (meta: ScreenMeta): ActionMeta | null => meta.actions.find((a) => a.verb === 'archive') ?? null;

/**
 * Danh sách có phạm vi "Đang dùng / Đã lưu trữ" khi thực thể lưu trữ được (lõi gửi `list.archived`).
 * @bizcity-role UIX
 */
export const hasArchiveScope = (meta: ScreenMeta): boolean => meta.list?.archived === true;

/**
 * List scope of an archivable entity: `'active'` or `'archived'`.
 * @bizcity-role CTR UIX
 */
export type ArchiveScope = 'active' | 'archived';
/**
 * Return the archive scope (`'archived'` or `'active'`) of a list state from its `archived` flag.
 * @bizcity-role UIX
 */
export const scopeOf = (st: ListState): ArchiveScope => (st.archived ? 'archived' : 'active');
/**
 * Đổi phạm vi: về trang đầu, giữ tìm / lọc / sắp.
 * @bizcity-role UIX
 */
export function withScope(st: ListState, scope: ArchiveScope): ListState {
  const { archived: _drop, ...rest } = st;
  return { ...rest, cursor: '', ...(scope === 'archived' ? { archived: true } : {}) };
}

/**
 * Archive action verb: `'archive'` or `'restore'`.
 * @bizcity-role CTR DOC
 */
export type ArchiveVerb = 'archive' | 'restore';
/**
 * Nút ở đầu chi tiết: bản ghi đang dùng ⇒ "Lưu trữ…" (hỏi xác nhận); đã lưu trữ ⇒ "Khôi phục". Màn không có action ⇒ không nút.
 * @bizcity-role UIX DOC
 */
export const archiveVerbFor = (meta: ScreenMeta, row: Record<string, unknown> | null): ArchiveVerb | null =>
  !row || !archiveActionOf(meta) ? null : row.archived ? 'restore' : 'archive';

/**
 * Đầu vào `<key>.archive`.
 * @bizcity-role DOC
 */
export const archiveInput = (id: string, verb: ArchiveVerb): Record<string, unknown> => ({ id, restore: verb === 'restore' });

/**
 * Tên bản ghi để hiện trong câu xác nhận: mã, rồi tên, rồi id.
 * @bizcity-role UIX
 */
export const recordName = (row: Record<string, unknown> | null, id: string): string => String(row?.code ?? row?.name ?? id);

/**
 * Gửi lưu trữ / khôi phục (tách khỏi React — test bằng call giả). Thành công ⇒ cờ archived mới (lõi trả bản ghi).
 * @bizcity-role DOC DAT
 */
export async function runArchive(call: (id: string, input: Record<string, unknown>) => Promise<any>, actionId: string, id: string, verb: ArchiveVerb, t: ShellT):
  Promise<{ ok: true; archived: boolean } | { ok: false; problem: LockProblem }> {
  try {
    const r = await call(actionId, archiveInput(id, verb));
    return { ok: true, archived: typeof r?.archived === 'boolean' ? r.archived : verb === 'archive' };
  } catch (e) { return { ok: false, problem: problemOf(e, t, 'archive') }; }
}

// [2026-12-09 07:47 PM Johnny Chu - Chu Hoàng Anh] S003-15b — nút lưu trữ ở thanh thao tác hàng loạt: action verb `archive` ⇒ theo phạm vi đang xem (Đang dùng ⇒ lưu trữ,
//   Đã lưu trữ ⇒ khôi phục); action khác ⇒ null (giữ nút như cũ).
/**
 * Return the bulk-bar verb for an action: `null` unless its verb is `archive`, else `'restore'` in the archived scope and `'archive'` otherwise.
 * @bizcity-role UIX DOC
 */
export const bulkArchiveVerb = (action: Pick<ActionMeta, 'verb'>, st: ListState): ArchiveVerb | null =>
  action.verb !== 'archive' ? null : st.archived ? 'restore' : 'archive';
