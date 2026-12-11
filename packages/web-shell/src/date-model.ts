// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 12:58 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a — phần thuần của ô ngày / giờ / ngày giờ và kỳ xem của open-ketoan về lõi
//   (open-ketoan `lib/ngayNhap.ts` + `PERIOD_PRESETS` trong `lib/format.ts`): đọc chữ gõ dd/mm/yyyy · HH:mm (24 giờ), tự chèn dấu, kiểm min / max, lịch tháng,
//   kỳ chọn nhanh, câu kỳ. Lỗi trả MÃ + tham số (chữ đi qua i18n, khoá `date.*`); giờ máy và chỗ nhớ kỳ truyền vào được (test, app khác tiền tố).
/**
 * Giá trị trao đổi giữ đúng ô gốc của trình duyệt: ngày 'yyyy-mm-dd' · giờ 'HH:mm' · ngày giờ 'yyyy-mm-ddTHH:mm' · trống ''.
 * Hai mức đọc: `final = false` (đang gõ) chỉ nhận khi gõ đủ; `final = true` (rời ô / Enter) nhận cả dạng gọn (năm 2 chữ số, thiếu năm, '8', '830', '8h30').
 */

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad4 = (n: number) => String(n).padStart(4, '0');

/**
 * Kind of date input handled by the date model: `date`, `time` or `datetime-local`.
 * @bizcity-role CTR FND
 */
export type DateKind = 'date' | 'time' | 'datetime-local';
/**
 * Error codes for date, time and datetime input parsing and min / max checks.
 * @bizcity-role CTR FND
 */
export type DateErrorCode = 'date_format' | 'no_year' | 'year_4' | 'year_bad' | 'month_range' | 'day_range' | 'time_format' | 'hour_range' | 'minute_range' | 'datetime_format' | 'no_time' | 'min' | 'max';
/**
 * Date parse or limit error: a `DateErrorCode` plus optional message parameters.
 * @bizcity-role CTR FND
 */
export type DateError = { code: DateErrorCode; params?: Record<string, string | number> };
/**
 * Kết quả đọc chữ người gõ: giá trị ISO ('' = trống) hoặc lỗi (mã + tham số).
 * @bizcity-role CTR FND
 */
export type ParseResult = { ok: true; value: string } | ({ ok: false } & DateError);

/**
 * Return the number of days in month `m` (1-12) of year `y`.
 * @bizcity-role FND
 */
export const daysInMonth = (y: number, m: number): number => new Date(Date.UTC(y, m, 0)).getUTCDate();
/**
 * Format year, month and day numbers as a zero-padded `yyyy-mm-dd` string.
 * @bizcity-role FND
 */
export const isoDate = (y: number, m: number, d: number): string => `${pad4(y)}-${pad2(m)}-${pad2(d)}`;

/**
 * Ngày hôm nay 'yyyy-mm-dd' theo giờ máy (như ô gốc).
 * @bizcity-role FND
 */
export function todayIso(now: Date = new Date()): string {
  return isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());
}

/**
 * 'yyyy-mm-dd' hợp lệ ⇒ { y, m, d }; khác ⇒ null.
 * @bizcity-role FND
 */
export function splitIso(v: string | null | undefined): { y: number; m: number; d: number } | null {
  const a = /^(\d{4})-(\d{2})-(\d{2})/.exec(v ?? '');
  if (!a) return null;
  const y = +a[1]!, m = +a[2]!, d = +a[3]!;
  if (m < 1 || m > 12 || d < 1 || d > daysInMonth(y, m)) return null;
  return { y, m, d };
}

// ---------- viết (giá trị ⇒ chữ hiện) ----------

/**
 * 'yyyy-mm-dd' ⇒ 'dd/mm/yyyy'; trống ⇒ ''; không phải ngày ⇒ giữ nguyên chữ.
 * @bizcity-role FND UIX
 */
export function showDate(v: string | null | undefined): string {
  if (!v) return '';
  const p = splitIso(v);
  return p ? `${pad2(p.d)}/${pad2(p.m)}/${pad4(p.y)}` : String(v);
}
/**
 * 'HH:mm' / 'HH:mm:ss' ⇒ 'HH:mm'.
 * @bizcity-role FND UIX
 */
export function showTime(v: string | null | undefined): string {
  if (!v) return '';
  const a = /^(\d{2}):(\d{2})/.exec(v);
  return a ? `${a[1]}:${a[2]}` : String(v);
}
/**
 * 'yyyy-mm-ddTHH:mm' ⇒ 'dd/mm/yyyy HH:mm'.
 * @bizcity-role FND UIX
 */
export function showDateTime(v: string | null | undefined): string {
  if (!v) return '';
  const a = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})/.exec(v);
  if (a) return `${showDate(a[1])} ${a[2]}`;
  return splitIso(v) ? showDate(v) : String(v);
}
/**
 * Format an ISO value for display according to `kind`, using `showDate`, `showTime` or `showDateTime`.
 * @bizcity-role FND UIX
 */
export function showByKind(kind: DateKind, v: string | null | undefined): string {
  return kind === 'date' ? showDate(v) : kind === 'time' ? showTime(v) : showDateTime(v);
}

// ---------- đọc (chữ gõ ⇒ giá trị) ----------

const bad = (code: DateErrorCode, params?: DateError['params']): ParseResult => (params ? { ok: false, code, params } : { ok: false, code });

/**
 * '01/12/2026', '1/12/2026', '1-12-2026', '1.12.2026', '01122026', dán '2026-12-01'. `final`: thêm '1/12/26', '011226', '1/12', '0112' (năm của `today`).
 * @bizcity-role FND
 */
export function parseDate(text: string, opts: { final?: boolean; today?: string } = {}): ParseResult {
  const s = text.trim();
  if (s === '') return { ok: true, value: '' };
  let d: number, m: number, y: number;
  let yearText: string | undefined;
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s);
  const digits = /^\d+$/.test(s) ? s : null;
  const parts = /^(\d{1,2})[/.\- ](\d{1,2})(?:[/.\- ](\d{1,4}))?$/.exec(s);
  if (iso) {
    y = +iso[1]!; m = +iso[2]!; d = +iso[3]!; yearText = iso[1];
  } else if (digits && (digits.length === 8 || (opts.final && (digits.length === 6 || digits.length === 4)))) {
    d = +digits.slice(0, 2); m = +digits.slice(2, 4); yearText = digits.length > 4 ? digits.slice(4) : undefined; y = yearText ? +yearText : NaN;
  } else if (parts) {
    d = +parts[1]!; m = +parts[2]!; yearText = parts[3]; y = yearText ? +yearText : NaN;
  } else {
    return bad('date_format');
  }
  if (yearText === undefined) {
    if (!opts.final) return bad('no_year');
    y = +(opts.today ?? todayIso()).slice(0, 4);
  } else if (yearText.length === 2) {
    if (!opts.final) return bad('year_4');
    y = 2000 + y;
  } else if (yearText.length !== 4) {
    return bad('year_4');
  }
  if (y < 1000) return bad('year_bad');
  if (m < 1 || m > 12) return bad('month_range');
  const max = daysInMonth(y, m);
  if (d < 1 || d > max) return bad('day_range', { month: pad2(m), year: y, days: max });
  return { ok: true, value: isoDate(y, m, d) };
}

/**
 * Giờ 24 giờ: '08:30', '8:30', '0830', '8h30', '8h', '8.30'. `final`: thêm '8', '830'.
 * @bizcity-role FND
 */
export function parseTime(text: string, opts: { final?: boolean } = {}): ParseResult {
  const s = text.trim().toLowerCase();
  if (s === '') return { ok: true, value: '' };
  let h: number, mi: number;
  const parts = /^(\d{1,2})[:h.](\d{2})?$/.exec(s);
  if (parts && (parts[2] !== undefined || opts.final)) {
    h = +parts[1]!; mi = parts[2] !== undefined ? +parts[2] : 0;
  } else if (/^\d{4}$/.test(s)) {
    h = +s.slice(0, 2); mi = +s.slice(2);
  } else if (opts.final && /^\d{1,3}$/.test(s)) {
    h = s.length === 3 ? +s.slice(0, 1) : +s; mi = s.length === 3 ? +s.slice(1) : 0;
  } else {
    return bad('time_format');
  }
  if (h > 23) return bad('hour_range');
  if (mi > 59) return bad('minute_range');
  return { ok: true, value: `${pad2(h)}:${pad2(mi)}` };
}

/**
 * Ngày giờ 'dd/mm/yyyy HH:mm' (dán 'yyyy-mm-ddTHH:mm' cũng được). `final`: thiếu giờ ⇒ 00:00.
 * @bizcity-role FND
 */
export function parseDateTime(text: string, opts: { final?: boolean; today?: string } = {}): ParseResult {
  const s = text.trim();
  if (s === '') return { ok: true, value: '' };
  const joined = /^\d{12}$/.test(s) ? `${s.slice(0, 8)} ${s.slice(8)}` : s;
  const m = /^(\S+?)(?:[ T]+(\S+))?$/.exec(joined);
  if (!m) return bad('datetime_format');
  const day = parseDate(m[1]!, opts);
  if (!day.ok) return day;
  if (m[2] === undefined) {
    if (!opts.final) return bad('no_time');
    return { ok: true, value: `${day.value}T00:00` };
  }
  const time = parseTime(m[2], opts);
  if (!time.ok) return time;
  return { ok: true, value: `${day.value}T${time.value}` };
}

/**
 * Parse typed text as a date, time or datetime according to `kind`, dispatching to `parseDate`, `parseTime` or `parseDateTime`, and return a `ParseResult`.
 * @bizcity-role FND
 */
export function parseByKind(kind: DateKind, text: string, opts: { final?: boolean; today?: string } = {}): ParseResult {
  return kind === 'date' ? parseDate(text, opts) : kind === 'time' ? parseTime(text, opts) : parseDateTime(text, opts);
}

/**
 * Giới hạn min / max (so chuỗi ISO cùng khuôn, như ô gốc). Ngày giờ: min / max chỉ có ngày thì so phần ngày.
 * @bizcity-role FND GRD
 */
export function checkLimits(kind: DateKind, value: string, min?: string | number, max?: string | number): DateError | null {
  if (!value) return null;
  const lo = min === undefined || min === '' ? '' : String(min);
  const hi = max === undefined || max === '' ? '' : String(max);
  const cut = (a: string, b: string) => (kind === 'datetime-local' && b.length === 10 ? a.slice(0, 10) : a);
  if (lo && cut(value, lo) < lo) return { code: 'min', params: { v: showByKind(kind, lo) } };
  if (hi && cut(value, hi) > hi) return { code: 'max', params: { v: showByKind(kind, hi) } };
  return null;
}

// ---------- gõ (tự chèn dấu) ----------

/**
 * Tự chèn dấu khi gõ tới (không chèn khi xoá): '01' ⇒ '01/', gõ liền '01122026' ⇒ '01/12/2026'; giờ '0830' ⇒ '08:30'; ngày giờ đủ ngày thì thêm dấu cách.
 * @bizcity-role FND UIX
 */
export function autoInsert(kind: DateKind, before: string, after: string): string {
  const kept = (kind === 'time' ? after.replace(/[^\d:hH.]/g, '') : kind === 'date' ? after.replace(/[^\d/.\-]/g, '') : after.replace(/[^\d/.\-: T]/g, ''))
    .replace(/([/.\-:])[/.\-:]+/g, '$1').replace(/ {2,}/g, ' ');
  if (kept.length <= before.length) return kept;
  if (kind === 'date') return insertDate(kept);
  if (kind === 'time') return insertTime(kept);
  const i = kept.search(/[ T]/);
  if (i < 0) {
    if (/^\d{9,12}$/.test(kept)) return `${insertDate(kept.slice(0, 8))} ${insertTime(kept.slice(8))}`;
    const n = insertDate(kept);
    return /^\d{2}\/\d{2}\/\d{4}$/.test(n) ? `${n} ` : n;
  }
  return `${kept.slice(0, i)} ${insertTime(kept.slice(i + 1).replace(/^[ T]+/, ''))}`;
}
function insertDate(s: string): string {
  if (/^\d+$/.test(s)) {
    const d = s.slice(0, 8);
    if (d.length <= 1) return d;
    if (d.length === 2) return `${d}/`;
    if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}${d.length === 4 ? '/' : ''}`;
    return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
  }
  if (/^\d{1,2}[/.\-]\d{2}$/.test(s)) return `${s}${s.match(/[/.\-]/)![0]}`;
  return s.slice(0, 10);
}
function insertTime(s: string): string {
  if (/^\d+$/.test(s)) {
    const d = s.slice(0, 4);
    if (d.length === 2) return `${d}:`;
    if (d.length > 2) return `${d.slice(0, 2)}:${d.slice(2)}`;
    return d;
  }
  return s.slice(0, 5);
}

/**
 * Chữ đã gõ đủ hình — lúc này sai mới báo đỏ ngay khi đang gõ.
 * @bizcity-role FND UIX
 */
export function isComplete(kind: DateKind, text: string): boolean {
  const s = text.trim();
  const day = /^(\d{1,2}[/.\-]\d{1,2}[/.\-]\d{4}|\d{8})$/;
  const time = /^(\d{1,2}[:h.]\d{2}|\d{4})$/i;
  if (kind === 'date') return day.test(s);
  if (kind === 'time') return time.test(s);
  const [a = '', b = ''] = s.split(/[ T]+/);
  return day.test(a) && time.test(b);
}

// ---------- lịch tháng ----------

/**
 * 42 ô (6 tuần) của lịch tháng, tuần bắt đầu thứ Hai.
 * @bizcity-role FND UIX
 */
export function monthGrid(y: number, m: number): { iso: string; d: number; inMonth: boolean }[] {
  const first = new Date(Date.UTC(y, m - 1, 1));
  const back = (first.getUTCDay() + 6) % 7;
  const out: { iso: string; d: number; inMonth: boolean }[] = [];
  for (let i = 0; i < 42; i++) {
    const x = new Date(Date.UTC(y, m - 1, 1 - back + i));
    out.push({ iso: isoDate(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate()), d: x.getUTCDate(), inMonth: x.getUTCMonth() === m - 1 });
  }
  return out;
}
/**
 * Return the ISO date `n` days after (or before, if negative) `iso`, computed in UTC.
 * @bizcity-role FND
 */
export function addDays(iso: string, n: number): string {
  const p = splitIso(iso)!;
  const x = new Date(Date.UTC(p.y, p.m - 1, p.d + n));
  return isoDate(x.getUTCFullYear(), x.getUTCMonth() + 1, x.getUTCDate());
}
/**
 * Cộng tháng, giữ ngày (31/01 + 1 tháng ⇒ 28 / 29/02).
 * @bizcity-role FND
 */
export function addMonths(iso: string, n: number): string {
  const p = splitIso(iso)!;
  const t = p.y * 12 + (p.m - 1) + n;
  const y = Math.floor(t / 12), m = (t % 12) + 1;
  return isoDate(y, m, Math.min(p.d, daysInMonth(y, m)));
}
/**
 * Return true when the ISO date `iso` lies within the optional `min` / `max` bounds (compared on their first 10 characters).
 * @bizcity-role FND GRD
 */
export function inRange(iso: string, min?: string | number, max?: string | number): boolean {
  const lo = min ? String(min).slice(0, 10) : '';
  const hi = max ? String(max).slice(0, 10) : '';
  return (!lo || iso >= lo) && (!hi || iso <= hi);
}

// ---------- kỳ xem ----------

const local = (d: Date): string => isoDate(d.getFullYear(), d.getMonth() + 1, d.getDate());
const monthRange = (y: number, m: number, months = 1): [string, string] => [local(new Date(y, m, 1)), local(new Date(y, m + months, 0))];

/**
 * Các kỳ chọn nhanh (khoá chữ: `period.<key>`). Cùng bộ với open-ketoan `PERIOD_PRESETS`.
 * @bizcity-role FND UIX
 */
export const PERIOD_KEYS = ['today', 'yesterday', 'this-week', 'this-month', 'full-month', 'last-month', 'this-quarter', 'full-quarter', 'last-quarter', 'this-year', 'full-year', 'last-year'] as const;
/**
 * Quick period key, one of `PERIOD_KEYS` (e.g. `today`, `last-month`, `full-year`).
 * @bizcity-role CTR FND
 */
export type PeriodKey = typeof PERIOD_KEYS[number];
/**
 * Return the `[from, to]` ISO date range of a quick period key (today, this week, last month, full quarter, etc.) relative to `now`.
 * @bizcity-role FND
 */
export function periodRange(key: PeriodKey, now: Date = new Date()): [string, string] {
  const n = now; const today = local(n); const y = n.getFullYear(); const q = Math.floor(n.getMonth() / 3) * 3;
  switch (key) {
    case 'today': return [today, today];
    case 'yesterday': { const d = new Date(n); d.setDate(d.getDate() - 1); return [local(d), local(d)]; }
    case 'this-week': { const d = new Date(n); d.setDate(n.getDate() - ((n.getDay() + 6) % 7)); return [local(d), today]; }
    case 'this-month': return [local(new Date(y, n.getMonth(), 1)), today];
    case 'full-month': return monthRange(y, n.getMonth());
    case 'last-month': return monthRange(y, n.getMonth() - 1);
    case 'this-quarter': return [local(new Date(y, q, 1)), today];
    case 'full-quarter': return monthRange(y, q, 3);
    case 'last-quarter': return monthRange(y, q - 3, 3);
    case 'this-year': return [`${y}-01-01`, today];
    case 'full-year': return [`${y}-01-01`, `${y}-12-31`];
    case 'last-year': return [`${y - 1}-01-01`, `${y - 1}-12-31`];
  }
}
/**
 * Kỳ có sẵn khớp đúng khoảng ngày; không khớp ⇒ '' (Tuỳ chọn).
 * @bizcity-role FND UIX
 */
export function presetOf(from: string, to: string, now: Date = new Date()): PeriodKey | '' {
  return PERIOD_KEYS.find((k) => { const [a, b] = periodRange(k, now); return a === from && b === to; }) ?? '';
}
/**
 * Câu kỳ của sổ / báo cáo: tháng, quý, năm khi khớp trọn; khác ⇒ khoảng ngày. Trả MÃ để dịch: `period.text_*`.
 * @bizcity-role FND UIX
 */
export function periodText(from: string, to: string): { key: 'month' | 'quarter' | 'year' | 'range'; params: Record<string, string | number> } {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const last = new Date(ty!, tm!, 0).getDate();
  if (fd === 1 && td === last && fy === ty) {
    if (fm === tm) return { key: 'month', params: { month: fm!, year: fy! } };
    if (fm === 1 && tm === 12) return { key: 'year', params: { year: fy! } };
    if ((fm! - 1) % 3 === 0 && tm === fm! + 2) return { key: 'quarter', params: { quarter: (fm! + 2) / 3, year: fy! } };
  }
  return { key: 'range', params: { from: showDate(from), to: showDate(to) } };
}

/**
 * Kỳ người dùng chọn gần nhất trong phiên — mở báo cáo khác vẫn đúng kỳ đang xem. Chỗ nhớ + khoá truyền vào được (open-ketoan: 'ketoan.period').
 * @bizcity-role CTR DAT
 */
export interface PeriodStore { getItem(k: string): string | null; setItem(k: string, v: string): void }
const sessionStore = (): PeriodStore | null => { try { return typeof sessionStorage === 'undefined' ? null : sessionStorage; } catch { return null; } };
/**
 * Default session storage key under which the last chosen report period is remembered.
 * @bizcity-role FND DAT
 */
export const PERIOD_STORE_KEY = 'bizcity.period';
/**
 * Save the chosen `{ from, to }` period as JSON in session storage under `key`, ignoring storage errors.
 * @bizcity-role FND DAT
 */
export function rememberPeriod(from: string, to: string, store: PeriodStore | null = sessionStore(), key = PERIOD_STORE_KEY): void {
  try { store?.setItem(key, JSON.stringify({ from, to })); } catch { /* chế độ riêng tư: bỏ qua */ }
}
/**
 * Read the remembered `{ from, to }` period from session storage, returning null when missing, malformed or storage is unavailable.
 * @bizcity-role FND DAT
 */
export function recallPeriod(store: PeriodStore | null = sessionStore(), key = PERIOD_STORE_KEY): { from: string; to: string } | null {
  try {
    const v = JSON.parse(store?.getItem(key) ?? 'null');
    return v && /^\d{4}-\d{2}-\d{2}$/.test(v.from) && /^\d{4}-\d{2}-\d{2}$/.test(v.to) ? v : null;
  } catch { return null; }
}
