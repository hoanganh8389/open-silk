// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn của danh sách lưu theo NGƯỜI (PHASE-005 · 42, chủ chốt 2026-12-04: "lưu theo người, user_meta, như bộ lọc đã lưu").
//   Giá trị của khoá tuỳ chọn cá nhân (kiểu json, app khai bằng registerUserMetaKeys) là bản đồ theo mã màn: { "<mã màn>": ["<cột ẩn>", "!<cột ẩn sẵn đã bật>"] }
//   (cùng cách ghi với GridPrefs.hidden của DataGrid). Độ rộng cột vẫn nhớ theo máy. Hàm thuần, không gọi máy chủ.

/** Số mục tối đa mỗi màn (đủ cho bảng rất nhiều cột; chặn giá trị phình). */
export const COLUMN_PREFS_MAX = 200;
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const clean = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200))].slice(0, COLUMN_PREFS_MAX) : undefined;

/** Cột ẩn đã lưu cho một màn; chưa lưu (hoặc giá trị hỏng) ⇒ undefined (bảng dùng lựa chọn của máy). */
export function hiddenColumnsOf(value: unknown, screen: string): string[] | undefined {
  return isMap(value) ? clean(value[screen]) : undefined; // thuộc tính kế thừa (toString…) không phải mảng ⇒ undefined
}
/** Giá trị mới sau khi đổi cột ẩn của một màn; giữ các màn khác (bỏ mục hỏng). Rỗng ⇒ vẫn ghi [] (người đã chọn hiện hết). */
export function withHiddenColumns(value: unknown, screen: string, hidden: readonly string[]): Record<string, string[]> {
  return { ...withoutHiddenColumns(value, screen), [screen]: clean([...hidden]) ?? [] };
}
/** Đặt lại (nút "Đặt lại" của bảng): bỏ mục của màn ⇒ về mặc định của màn. */
export function withoutHiddenColumns(value: unknown, screen: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (isMap(value)) for (const [k, v] of Object.entries(value)) { const c = clean(v); if (c && k !== screen) out[k] = c; }
  return out;
}
/** Giá trị ghi lên máy chủ khi bảng báo đổi: null = Đặt lại (bỏ mục của màn), mảng = cột ẩn mới. */
export function nextColumnsValue(value: unknown, screen: string, next: readonly string[] | null): Record<string, string[]> {
  return next === null ? withoutHiddenColumns(value, screen) : withHiddenColumns(value, screen, next);
}
