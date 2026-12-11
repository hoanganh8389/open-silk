// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — "📌 Ghim bên trái" cho ngăn "Tất cả bộ lọc" (mockup f16, chủ duyệt 2026-11-28).
//   Ghim là tuỳ chọn hiển thị của MÁY này (như độ rộng cột của DataGrid), không phải vị trí ⇒ không lên URL (R-ROUTE vẫn đúng: F5 về đúng bộ lọc từ URL).
//   Kho bị chặn (chế độ riêng tư, chính sách) ⇒ chỉ nhớ trong trang, không lỗi.
/**
 * `localStorage` key (`bizcity.filters.pinned`) remembering whether the filter panel is pinned on this device.
 * @bizcity-role CTR UIX
 */
export const FILTER_PIN_KEY = 'bizcity.filters.pinned';
type Store = Pick<Storage, 'getItem' | 'setItem'> | null | undefined;
const local = (): Store => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/**
 * Ngăn bộ lọc có đang ghim bên trái trên máy này không.
 * @bizcity-role UIX DAT
 */
export function readFilterPinned(store: Store = local()): boolean {
  try { return store?.getItem(FILTER_PIN_KEY) === '1'; } catch { return false; } // nuot-loi: kho bị chặn ⇒ coi như chưa ghim
}
/**
 * Ghi lựa chọn ghim của máy này.
 * @bizcity-role UIX DAT
 */
export function saveFilterPinned(pinned: boolean, store: Store = local()): void {
  try { store?.setItem(FILTER_PIN_KEY, pinned ? '1' : '0'); } catch { /* nuot-loi: kho bị chặn ⇒ chỉ nhớ trong trang */ }
}
/**
 * Màn đủ rộng để ghim (điện thoại ≤ 640 px: không ghim, "＋ Thêm lọc" mở sheet như cũ).
 * @bizcity-role CTR UIX
 */
export const PIN_MEDIA = '(min-width: 641px)';
/**
 * Return whether the screen is wide enough (`PIN_MEDIA`) to pin the filter panel; `false` when `matchMedia` is unavailable.
 * @bizcity-role UIX
 */
export function canPin(mm: ((q: string) => { matches: boolean }) | undefined = typeof matchMedia === 'undefined' ? undefined : matchMedia): boolean {
  return mm ? mm(PIN_MEDIA).matches : false;
}
