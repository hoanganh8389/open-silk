// [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — "📌 Ghim bên trái" cho ngăn "Tất cả bộ lọc" (mockup f16, chủ duyệt 2026-11-28).
//   Ghim là tuỳ chọn hiển thị của MÁY này (như độ rộng cột của DataGrid), không phải vị trí ⇒ không lên URL (R-ROUTE vẫn đúng: F5 về đúng bộ lọc từ URL).
//   Kho bị chặn (chế độ riêng tư, chính sách) ⇒ chỉ nhớ trong trang, không lỗi.
export const FILTER_PIN_KEY = 'bizcity.filters.pinned';
type Store = Pick<Storage, 'getItem' | 'setItem'> | null | undefined;
const local = (): Store => { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } };
/** Ngăn bộ lọc có đang ghim bên trái trên máy này không. */
export function readFilterPinned(store: Store = local()): boolean {
  try { return store?.getItem(FILTER_PIN_KEY) === '1'; } catch { return false; } // nuot-loi: kho bị chặn ⇒ coi như chưa ghim
}
/** Ghi lựa chọn ghim của máy này. */
export function saveFilterPinned(pinned: boolean, store: Store = local()): void {
  try { store?.setItem(FILTER_PIN_KEY, pinned ? '1' : '0'); } catch { /* nuot-loi: kho bị chặn ⇒ chỉ nhớ trong trang */ }
}
/** Màn đủ rộng để ghim (điện thoại ≤ 640 px: không ghim, "＋ Thêm lọc" mở sheet như cũ). */
export const PIN_MEDIA = '(min-width: 641px)';
export function canPin(mm: ((q: string) => { matches: boolean }) | undefined = typeof matchMedia === 'undefined' ? undefined : matchMedia): boolean {
  return mm ? mm(PIN_MEDIA).matches : false;
}
