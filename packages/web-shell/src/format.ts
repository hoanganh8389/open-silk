// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a — định dạng hiển thị chuyển từ open-ketoan `lib/format` về lõi:
//   tiền / đơn giá / số lượng / số theo locale, ngày dd/mm/yyyy và ngày giờ theo MÚI GIỜ của đơn vị (mặc định Asia/Ho_Chi_Minh), đọc số người dùng gõ.
//   Thuần (không React, không mạng). Hành vi giữ đúng bản open-ketoan (NT-BH-098) để app đổi import không đổi kết quả.

/**
 * Locale + múi giờ hiển thị. Mặc định như open-ketoan: vi-VN, giờ Việt Nam.
 * @bizcity-role CTR FND
 */
export interface FormatOptions { locale?: string; timeZone?: string }
const DEF_LOCALE = 'vi-VN';

// [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — mã ngôn ngữ giao diện ⇒ locale Intl cho số / tiền (Q-I18N-3: số theo ngôn ngữ; Q-I18N-2: ngày luôn dd/MM/yyyy) (đóng góp)
/**
 * Map a UI language code (`vi`, `en`, or a full BCP-47 tag) to the Intl locale used for numbers and money.
 * `vi` ⇒ `vi-VN` (1.234.567,5), `en` ⇒ `en-US` (1,234,567.5); a full tag passes through; anything else ⇒ `vi-VN`.
 * @bizcity-role FND UIX
 */
export function intlLocale(lang: string | null | undefined): string {
  if (lang === 'en') return 'en-US';
  if (lang === 'vi' || !lang) return DEF_LOCALE;
  return /^[a-z]{2,3}-[A-Z]{2}$/.test(lang) ? lang : DEF_LOCALE;
}
const DEF_TZ = 'Asia/Ho_Chi_Minh';

// [2026-12-10 08:56 PM Johnny Chu - Chu Hoàng Anh] L-120 (DK-080 D11) — miễn: chỉ giữ đối tượng Intl.NumberFormat theo locale + số lẻ, không đọc dữ liệu
const cache = new Map<string, Intl.NumberFormat>(); // kiem-dem: miễn — Intl.NumberFormat theo locale + số chữ số lẻ, tính từ mã
function nf(locale: string, max: number): Intl.NumberFormat {
  const k = `${locale}|${max}`;
  let f = cache.get(k);
  if (!f) { f = new Intl.NumberFormat(locale, { maximumFractionDigits: max }); cache.set(k, f); }
  return f;
}
const bad = (v: number | null | undefined): v is null | undefined => v === null || v === undefined || Number.isNaN(v);

/**
 * Thành tiền: 1234567 ⇒ "1.234.567" (tròn đồng; `decimals` ⇒ 2 số lẻ). 0 ⇒ "" khi blankZero.
 * @bizcity-role FND UIX
 */
export function money(v: number | null | undefined, opts: { blankZero?: boolean; decimals?: boolean } & FormatOptions = {}): string {
  if (bad(v)) return '';
  if (v === 0 && opts.blankZero) return '';
  return nf(opts.locale ?? DEF_LOCALE, opts.decimals ? 2 : 0).format(v);
}
/**
 * Đơn giá: giữ tới 4 số lẻ — 506018.52 ⇒ "506.018,52".
 * @bizcity-role FND UIX
 */
export function price(v: number | null | undefined, opts: { blankZero?: boolean } & FormatOptions = {}): string {
  if (bad(v)) return '';
  if (v === 0 && opts.blankZero) return '';
  return nf(opts.locale ?? DEF_LOCALE, 4).format(v);
}
/**
 * Số lượng: tới 3 số lẻ.
 * @bizcity-role FND UIX
 */
export const qty = (v: number | null | undefined, o: FormatOptions = {}): string => (bad(v) ? '' : nf(o.locale ?? DEF_LOCALE, 3).format(v));
/**
 * Số đếm theo locale (không giới hạn số lẻ của Intl mặc định = 3).
 * @bizcity-role FND UIX
 */
export const num = (v: number | null | undefined, o: FormatOptions = {}): string => (bad(v) ? '' : v.toLocaleString(o.locale ?? DEF_LOCALE));

// [2026-12-14 11:07 PM Johnny Chu - Chu Hoàng Anh] VFER-013 — dấu thập phân lấy từ chính Intl đang dùng để hiện số, nên đọc và hiện không lệch nhau
const dotDecimal = new Map<string, boolean>(); // kiem-dem: miễn — dấu thập phân của locale, tính từ mã
function isDotDecimal(locale: string): boolean {
  let v = dotDecimal.get(locale);
  if (v === undefined) { v = nf(locale, 1).format(1.5).includes('.'); dotDecimal.set(locale, v); }
  return v;
}

/**
 * Đọc số người dùng gõ / dán kiểu Việt Nam: chấm hàng nghìn, phẩy thập phân ("506.018,52").
 * Không có phẩy: "506.019" (nhóm 3 chữ số) là hàng nghìn, "506018.52" (dán từ Excel) là thập phân. Trống ⇒ null.
 * `format.locale` có dấu chấm thập phân (en-US…) ⇒ cùng luật với hai dấu đổi vai: "506,018.52". Không truyền ⇒ kiểu Việt Nam.
 * @bizcity-role FND
 */
export function parseNum(s: string, decimals = 4, format: FormatOptions = {}): number | null {
  let t = String(s).replace(/[\s ]/g, '').replace(/[^\d.,-]/g, '');
  if (format.locale && isDotDecimal(format.locale)) t = t.replace(/[.,]/g, (c) => (c === '.' ? ',' : '.'));
  if (t === '' || t === '-') return null;
  if (t.includes(',')) {
    t = t.replace(/\./g, '');
    const i = t.lastIndexOf(',');
    t = `${t.slice(0, i).replace(/,/g, '')}.${t.slice(i + 1)}`;
  } else {
    const parts = t.split('.');
    if (parts.length > 1 && !(parts.length === 2 && parts[1]!.length !== 3)) t = parts.join('');
  }
  const n = Number(t);
  if (!Number.isFinite(n)) return null;
  const k = 10 ** decimals;
  return Math.round(n * k) / k;
}

/**
 * Phần ngày giờ theo múi giờ hiển thị.
 * @bizcity-role CTR FND
 */
export interface LocalParts { y: number; m: number; d: number; hh: number; mi: number; hasTime: boolean }
const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
/** Có giờ nhưng không ghi múi (giờ đã là giờ địa phương): lấy đúng chữ số, không đổi múi. */
const ISO_NO_ZONE = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?$/;
const pad2 = (n: number) => String(n).padStart(2, '0');
const dtf = new Map<string, Intl.DateTimeFormat>();

/**
 * `YYYY-MM-DD` giữ nguyên ngày; thời điểm có múi (`…Z`, `…+07:00`) hoặc Date đổi về múi giờ hiển thị; không đọc được ⇒ null.
 * @bizcity-role FND
 */
export function localParts(v: string | Date | number | null | undefined, o: FormatOptions = {}): LocalParts | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') {
    const s = v.trim();
    const a = ISO_DAY.exec(s);
    if (a) return { y: +a[1]!, m: +a[2]!, d: +a[3]!, hh: 0, mi: 0, hasTime: false };
    const b = ISO_NO_ZONE.exec(s);
    if (b) return { y: +b[1]!, m: +b[2]!, d: +b[3]!, hh: +b[4]!, mi: +b[5]!, hasTime: true };
    if (!/^\d{4}-\d{2}-\d{2}T/.test(s)) return null;
  }
  const t = v instanceof Date ? v.getTime() : new Date(v).getTime();
  if (!Number.isFinite(t)) return null;
  const tz = o.timeZone ?? DEF_TZ;
  let f = dtf.get(tz);
  if (!f) { f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }); dtf.set(tz, f); }
  const p = Object.fromEntries(f.formatToParts(new Date(t)).map((x) => [x.type, x.value]));
  return { y: +p.year!, m: +p.month!, d: +p.day!, hh: +p.hour! % 24, mi: +p.minute!, hasTime: true };
}

/**
 * "2026-10-05" ⇒ "05/10/2026"; thời điểm có múi lấy ngày theo múi giờ hiển thị. Không phải ngày ⇒ giữ nguyên chữ.
 * @bizcity-role FND UIX
 */
export function date(v: string | Date | null | undefined, o: FormatOptions = {}): string {
  if (!v) return '';
  const p = localParts(v, o);
  return p ? `${pad2(p.d)}/${pad2(p.m)}/${p.y}` : String(v);
}
/**
 * Thời điểm ⇒ "dd/mm/yyyy HH:mm" (24 giờ, không giây); chỉ có ngày ⇒ "dd/mm/yyyy".
 * @bizcity-role FND UIX
 */
export function dateTime(v: string | Date | null | undefined, o: FormatOptions = {}): string {
  if (!v) return '';
  const p = localParts(v, o);
  if (!p) return String(v);
  const day = `${pad2(p.d)}/${pad2(p.m)}/${p.y}`;
  return p.hasTime ? `${day} ${pad2(p.hh)}:${pad2(p.mi)}` : day;
}
/**
 * Giá trị ô ngày cho tệp xuất (Excel ghi Date theo UTC ⇒ dựng từ phần giờ địa phương để Excel hiện đúng). Không phải ngày ⇒ null.
 * @bizcity-role FND
 */
export function excelDate(v: string | Date | number | null | undefined, withTime = false, o: FormatOptions = {}): Date | null {
  const p = localParts(v, o);
  if (!p) return null;
  return new Date(Date.UTC(p.y, p.m - 1, p.d, withTime ? p.hh : 0, withTime ? p.mi : 0));
}
