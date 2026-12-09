// [2026-12-09 08:17 PM Johnny Chu - Chu Hoàng Anh] S003-15c — ô "Kỳ" trong sheet "Tất cả bộ lọc" (mockup f16, chủ duyệt 2026-11-28):
//   chọn một kỳ đặt sẵn ⇒ điền "Từ ngày / Đến ngày" của bộ lọc ngày (kiểu `date`, phép `between`). Phần thuần: không đọc đồng hồ,
//   "hôm nay" do người gọi đưa vào (giờ máy người dùng). Tuần bắt đầu thứ Hai; quý theo năm dương lịch.
/** Mã kỳ đặt sẵn, theo thứ tự hiện trong ô chọn. `custom` = người dùng tự gõ ngày. */
export const PERIODS = ['today', 'yesterday', 'this_week', 'last_7', 'mtd', 'last_month', 'qtd', 'last_quarter', 'ytd', 'last_year'] as const;
export type Period = (typeof PERIODS)[number];
export type PeriodOrCustom = Period | 'custom';

const pad = (n: number): string => String(n).padStart(2, '0');
/** Ngày lịch theo giờ máy, dạng YYYY-MM-DD (như ô `<input type="date">`). */
export const isoDay = (d: Date): string => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (y: number, m: number, d: number): Date => new Date(y, m, d);

/** Khoảng ngày của một kỳ, tính từ "hôm nay" (gồm cả hai đầu). */
export function periodRange(p: Period, today: Date): { from: string; to: string } {
  const y = today.getFullYear(), m = today.getMonth(), d = today.getDate();
  const t = isoDay(today);
  const q = Math.floor(m / 3) * 3;
  switch (p) {
    case 'today': return { from: t, to: t };
    case 'yesterday': { const x = isoDay(day(y, m, d - 1)); return { from: x, to: x }; }
    case 'this_week': return { from: isoDay(day(y, m, d - ((today.getDay() + 6) % 7))), to: t };
    case 'last_7': return { from: isoDay(day(y, m, d - 6)), to: t };
    case 'mtd': return { from: isoDay(day(y, m, 1)), to: t };
    case 'last_month': return { from: isoDay(day(y, m - 1, 1)), to: isoDay(day(y, m, 0)) };
    case 'qtd': return { from: isoDay(day(y, q, 1)), to: t };
    case 'last_quarter': return { from: isoDay(day(y, q - 3, 1)), to: isoDay(day(y, q, 0)) };
    case 'ytd': return { from: isoDay(day(y, 0, 1)), to: t };
    case 'last_year': return { from: isoDay(day(y - 1, 0, 1)), to: isoDay(day(y - 1, 11, 31)) };
  }
}

/** Giá trị nháp `from..to` của một kỳ. */
export const periodValue = (p: Period, today: Date): string => { const r = periodRange(p, today); return `${r.from}..${r.to}`; };

/** Nhận ra kỳ từ giá trị nháp đang có: khớp đúng một kỳ ⇒ mã kỳ (kỳ đứng trước thắng khi trùng, vd hôm nay = đầu tuần);
 *  rỗng ⇒ ''; còn lại ⇒ 'custom'. */
export function periodOf(value: string, today: Date): PeriodOrCustom | '' {
  const v = value.trim();
  if (!v || v === '..') return '';
  return PERIODS.find((p) => periodValue(p, today) === v) ?? 'custom';
}

/** Ô "Kỳ" chỉ có ở bộ lọc kiểu ngày (`date`) đang so "trong khoảng". Kiểu `datetime` không có: "đến ngày" sẽ cắt mất ngày cuối. */
export const hasPeriod = (r: { type: string; op: string }): boolean => r.type === 'date' && r.op === 'between';

/** Người dùng đổi ô "Kỳ": mã kỳ ⇒ giá trị `from..to`; "— Kỳ —" ⇒ '' (bỏ lọc ngày); "Tuỳ chọn" hoặc mã lạ ⇒ null (giữ ngày đang gõ). */
export function periodPick(choice: string, today: Date): string | null {
  if (choice === '') return '';
  return (PERIODS as readonly string[]).includes(choice) ? periodValue(choice as Period, today) : null;
}
