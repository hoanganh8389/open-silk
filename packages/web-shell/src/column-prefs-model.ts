// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 — cột ẩn của danh sách lưu theo NGƯỜI (PHASE-005 · 42, chủ chốt 2026-12-04: "lưu theo người, user_meta, như bộ lọc đã lưu").
//   Giá trị của khoá tuỳ chọn cá nhân (kiểu json, app khai bằng registerUserMetaKeys) là bản đồ theo mã màn: { "<mã màn>": ["<cột ẩn>", "!<cột ẩn sẵn đã bật>"] }
//   (cùng cách ghi với GridPrefs.hidden của DataGrid). Độ rộng cột vẫn nhớ theo máy. Hàm thuần, không gọi máy chủ.

/**
 * Số mục tối đa mỗi màn (đủ cho bảng rất nhiều cột; chặn giá trị phình).
 * @bizcity-role CTR UIX
 */
export const COLUMN_PREFS_MAX = 200;
const isMap = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const clean = (v: unknown): string[] | undefined =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 200))].slice(0, COLUMN_PREFS_MAX) : undefined;

/**
 * Cột ẩn đã lưu cho một màn; chưa lưu (hoặc giá trị hỏng) ⇒ undefined (bảng dùng lựa chọn của máy).
 * @bizcity-role UIX
 */
export function hiddenColumnsOf(value: unknown, screen: string): string[] | undefined {
  return isMap(value) ? clean(value[screen]) : undefined; // thuộc tính kế thừa (toString…) không phải mảng ⇒ undefined
}
/**
 * Giá trị mới sau khi đổi cột ẩn của một màn; giữ các màn khác (bỏ mục hỏng). Rỗng ⇒ vẫn ghi [] (người đã chọn hiện hết).
 * @bizcity-role UIX
 */
export function withHiddenColumns(value: unknown, screen: string, hidden: readonly string[]): Record<string, string[]> {
  return { ...withoutHiddenColumns(value, screen), [screen]: clean([...hidden]) ?? [] };
}
/**
 * Đặt lại (nút "Đặt lại" của bảng): bỏ mục của màn ⇒ về mặc định của màn.
 * @bizcity-role UIX
 */
export function withoutHiddenColumns(value: unknown, screen: string): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (isMap(value)) for (const [k, v] of Object.entries(value)) { const c = clean(v); if (c && k !== screen) out[k] = c; }
  return out;
}
/**
 * Giá trị ghi lên máy chủ khi bảng báo đổi: null = Đặt lại (bỏ mục của màn), mảng = cột ẩn mới.
 * @bizcity-role UIX
 */
export function nextColumnsValue(value: unknown, screen: string, next: readonly string[] | null): Record<string, string[]> {
  return next === null ? withoutHiddenColumns(value, screen) : withHiddenColumns(value, screen, next);
}

// [2026-12-09 10:54 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột (doc 43 §4) — cột gửi khi xuất + kiểm lõi đã làm theo chưa (A2, A9).
/**
 * Cột gửi kèm xuất: cột đã khai trừ cột đang ẩn, theo thứ tự khai. Không ẩn cột nào (hoặc ẩn hết) ⇒ undefined: không gửi `columns`, tệp như cũ (A2, A3).
 * @bizcity-role UIX
 */
export function exportColumns(declared: readonly string[], hidden: readonly string[]): string[] | undefined {
  const off = new Set(hidden); // "!cột" (cột ẩn sẵn đã bật) không trùng tên cột nào ⇒ tự là cột hiện
  const on = declared.filter((c) => !off.has(c));
  return on.length === declared.length || on.length === 0 ? undefined : on;
}
/**
 * Lõi đã xuất đúng các cột đã gửi chưa: kết quả phải có `columns` trùng từng cột, đúng thứ tự (A9). Không gửi ⇒ luôn đúng.
 * @bizcity-role UIX TRS
 */
export function exportColumnsHonored(sent: readonly string[] | undefined, result: unknown): boolean {
  if (!sent) return true;
  const got = (result as { columns?: unknown } | null)?.columns;
  return Array.isArray(got) && got.length === sent.length && got.every((c, i) => c === sent[i]);
}
/**
 * Thêm `columns` (phẩy) vào input của action xuất khi có cột chọn; không có ⇒ giữ nguyên input.
 * @bizcity-role UIX
 */
export function withExportColumns<T extends Record<string, unknown>>(input: T, cols: readonly string[] | undefined): T & { columns?: string } {
  return cols ? { ...input, columns: cols.join(',') } : input;
}
// [2026-12-09 10:56 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — lõi chưa có A1 TỪ CHỐI khoá lạ (parseListQuery: VALIDATION_ERROR, details.field "columns"; đo qua HTTP 2026-12-09)
//   ⇒ thử lại MỘT lần không có columns, tệp có đủ cột, màn báo. Lỗi khác ⇒ ném nguyên.
/**
 * Lỗi lõi nói về tham số `columns` (lõi chưa hỗ trợ, hoặc cột lạ).
 * @bizcity-role UIX ADP
 */
export function isColumnsRejected(e: unknown): boolean {
  const x = e as { code?: unknown; details?: { field?: unknown } } | null;
  return x?.code === 'VALIDATION_ERROR' && x.details?.field === 'columns';
}
/**
 * Gọi action xuất với cột đang hiện; `allColumns` = tệp KHÔNG theo cột đã chọn (lõi từ chối hoặc không xác nhận — A9).
 * @bizcity-role DAT UIX
 */
export async function runExport(call: (action: string, input: Record<string, unknown>) => Promise<unknown>, action: string, input: Record<string, unknown>, cols: readonly string[] | undefined): Promise<{ result: unknown; allColumns: boolean }> {
  try {
    const result = await call(action, withExportColumns(input, cols));
    return { result, allColumns: !exportColumnsHonored(cols, result) };
  } catch (e) {
    if (!cols || !isColumnsRejected(e)) throw e;
    return { result: await call(action, input), allColumns: true };
  }
}
