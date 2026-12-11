// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — sổ kiểu trường của renderer: một chỗ quyết hiện / nhập / kiểm cho mỗi `kind`; số và tiền là CHUỖI thập phân (R-MONEY)
/**
 * Sổ kiểu trường (field kind registry) của web-shell. Renderer (ListScreen / FormSheet / DetailScreen) và `validateForm` đều đi qua đây —
 * thêm kiểu mới (vd `ref` khi lõi có, S005-F1-2) là THÊM một dòng sổ, không sửa renderer.
 *
 * Số / tiền (`number`, `money`): máy chủ HIỆN gửi số JSON (≤ 15 chữ số có nghĩa, vượt thì máy chủ báo lỗi); đổi sang chuỗi thập phân là ADR-0009 chưa chốt — nhận cả hai.
 * // [2026-11-30 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — sửa chú thích theo đính chính của lane T
 * Web-shell KHÔNG đổi sang số thực
 * (`Number` / `parseFloat` làm sai số lớn và số lẻ). Hiện: nhóm nghìn kiểu Việt bằng thao tác chuỗi. Kiểm: cùng luật `checkDecimal` của lõi
 * (chỉ chữ số, dấu trừ, MỘT dấu chấm; ≤ 15 chữ số có nghĩa; `scale` chữ số lẻ; "1.000" với tiền không có lẻ ⇒ gợi ý bỏ dấu ngăn nghìn);
 * so `min` / `max` bằng số nguyên lớn. Máy chủ vẫn kiểm lại — đây chỉ để báo sớm, không phải cổng kiểm.
 */
import type { FieldMeta } from './model.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — câu báo / chữ "Có·Không" qua khoá `shell`: display / check nhận `t` tuỳ chọn (mặc định tiếng Việt)
import { shellT, type ShellT } from './i18n-core.js';

/**
 * Maximum number of digits accepted in a decimal field (15), matching `DECIMAL_MAX_DIGITS` of `@bizcity/contracts`.
 * @bizcity-role CTR FND
 */
export const DECIMAL_MAX_DIGITS = 15; // khớp @bizcity/contracts DECIMAL_MAX_DIGITS
const DEC_RE = /^-?\d+(\.\d+)?$/; // khớp @bizcity/contracts

/**
 * Giá trị số từ máy chủ / ô nhập ⇒ chuỗi thập phân, hoặc null nếu không phải số thập phân hợp lệ. Số JSON có số mũ ⇒ null (đã mất chính xác).
 * @bizcity-role FND
 */
export function decimalText(v: unknown): string | null {
  if (typeof v === 'number') { if (!Number.isFinite(v)) return null; const s = String(v); return /e/i.test(s) ? null : s; }
  if (typeof v !== 'string') return null;
  const s = v.trim();
  return DEC_RE.test(s) ? s : null;
}

/**
 * "1234567.5" ⇒ "1.234.567,5" (nhóm nghìn kiểu Việt), bằng thao tác chuỗi. `scale` cho trước ⇒ đệm số 0 tới đủ chữ số lẻ.
 * @bizcity-role FND UIX
 */
export function fmtDecimal(v: unknown, scale?: number): string {
  const t = decimalText(v);
  if (t === null) return v == null ? '' : String(v);
  const neg = t.startsWith('-');
  const [i0, f0 = ''] = t.replace('-', '').split('.');
  const i = i0!.replace(/^0+(?=\d)/, '');
  const f = scale !== undefined && f0.length < scale ? f0.padEnd(scale, '0') : f0;
  const grouped = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${neg && /[1-9]/.test(i + f) ? '-' : ''}${grouped}${f ? `,${f}` : ''}`;
}

/**
 * So hai chuỗi thập phân bằng số nguyên lớn: -1 · 0 · 1.
 * @bizcity-role FND
 */
export function compareDecimal(a: string, b: string): -1 | 0 | 1 {
  const n = Math.max((a.split('.')[1] ?? '').length, (b.split('.')[1] ?? '').length);
  const big = (s: string): bigint => {
    const neg = s.startsWith('-');
    const [i, f = ''] = s.replace('-', '').split('.');
    const v = BigInt(i! + f.padEnd(n, '0'));
    return neg ? -v : v;
  };
  const x = big(a), y = big(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * Kiểm một ô số / tiền theo luật lõi. Trả câu lỗi có "Cách sửa", hoặc null.
 * @bizcity-role GRD FND
 */
export function checkDecimalField(v: unknown, f: Pick<FieldMeta, 'label' | 'kind' | 'min' | 'max' | 'scale'>, t: ShellT = shellT): string | null {
  const raw = typeof v === 'number' ? (Number.isFinite(v) ? String(v) : 'NaN') : String(v ?? '').trim();
  if (!DEC_RE.test(raw) || /e/i.test(raw)) return t('kind.not_number', { label: f.label });
  const scale = f.scale; // chưa có scale từ máy chủ ⇒ không đoán (tiền tệ có thể có lẻ); máy chủ kiểm lại
  const frac = raw.split('.')[1] ?? '';
  if (scale !== undefined && frac.length > scale) {
    const thousands = /^-?\d{1,3}(\.\d{3})+$/.test(raw) ? t('kind.thousands_hint') : '';
    return scale === 0 ? t('kind.no_fraction', { label: f.label, thousands }) : t('kind.max_scale', { label: f.label, scale, thousands });
  }
  const [ip, fp = ''] = raw.replace('-', '').split('.');
  const digits = (/^0+$/.test(ip!) ? 0 : ip!.replace(/^0+/, '').length) + fp.replace(/0+$/, '').length;
  if (digits > DECIMAL_MAX_DIGITS) return t('kind.too_many_digits', { label: f.label, max: DECIMAL_MAX_DIGITS });
  if (f.min !== undefined && compareDecimal(raw, String(f.min)) < 0) return t('kind.min', { label: f.label, min: f.min });
  if (f.max !== undefined && compareDecimal(raw, String(f.max)) > 0) return t('kind.max', { label: f.label, max: f.max });
  return null;
}

// [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — ô chọn tham chiếu
/**
 * Input control a field kind renders: `text`, `decimal`, `date`, `checkbox`, `select` or `ref`.
 * @bizcity-role CTR UIX
 */
export type InputKind = 'text' | 'decimal' | 'date' | 'checkbox' | 'select' | 'ref';
/**
 * Definition of a field kind: `display` formatter, `input` control kind and optional `check` validator for non-empty values returning an error message or `null`.
 * @bizcity-role CTR UIX
 */
export interface FieldKindDef {
  /** Hiện giá trị (bảng, chi tiết). */
  display(v: unknown, f?: Partial<FieldMeta>, t?: ShellT): string;
  /** Loại ô nhập renderer vẽ. */
  input: InputKind;
  /** Kiểm một giá trị KHÔNG rỗng (rỗng / bắt buộc do validateForm lo). Trả câu lỗi có "Cách sửa", hoặc null. `t`: hàm dịch (mặc định tiếng Việt). */
  check?(v: unknown, f: FieldMeta, t?: ShellT): string | null;
}

const text: FieldKindDef = {
  display: (v) => (v == null ? '' : String(v)),
  input: 'text',
  check: (v, f, t = shellT) => (f.max !== undefined && String(v).trim().length > f.max ? t('kind.text_too_long', { label: f.label, max: f.max }) : null),
};
const decimal: FieldKindDef = { display: (v, f) => (v == null ? '' : fmtDecimal(v, f?.scale)), input: 'decimal', check: (v, f, t = shellT) => checkDecimalField(v, f, t) };

const kinds = new Map<string, FieldKindDef>([
  ['text', text],
  ['code', text],
  ['number', decimal],
  ['money', decimal],
  ['bool', { display: (v, _f, t = shellT) => (v == null ? '' : v ? t('common.yes') : t('common.no')), input: 'checkbox' }],
  ['enum', { display: (v) => (v == null ? '' : String(v)), input: 'select', check: (v, f, t = shellT) => (f.values?.includes(String(v)) ? null : t('kind.enum_invalid', { label: f.label, value: String(v) })) }],
  // [2026-11-30 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — mã bản ghi đích; nhãn do ô / màn đọc qua ref.get
  ['ref', { display: (v) => (v == null ? '' : String(v)), input: 'ref', check: (v, f, t = shellT) => (typeof v === 'string' && v.trim() ? null : t('kind.ref_missing', { label: f.label })) }],
  // [2026-11-30 08:33 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAPL-31 — ngày hiện dd/mm/yyyy (giá trị đi dây vẫn YYYY-MM-DD)
  // [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1 — thời điểm (cột datetime của lõi: archived_at, giờ chứng từ): hiện giờ máy người xem HH:MM dd/mm/yyyy; chuỗi lạ giữ nguyên
  ['datetime', { display: (v) => { if (v == null || v === '') return ''; const d = new Date(String(v)); if (Number.isNaN(d.getTime())) return String(v); const p = (x: number) => String(x).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`; }, input: 'text' }],
  // [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-3 — trạng thái chứng từ: mã; nhãn do màn lấy từ detail.document.states (ListScreen)
  ['status', { display: (v) => (v == null ? '' : String(v)), input: 'text' }],
  ['date', { display: (v) => { const s = v == null ? '' : String(v); const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); return m ? `${m[3]}/${m[2]}/${m[1]}` : s; }, input: 'date', check: (v, f, t = shellT) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? null : t('kind.date_invalid', { label: f.label })) }],
]);

/**
 * Kiểu đã biết; kiểu lạ ⇒ hiện như chữ (không vỡ màn khi lõi thêm kiểu trước web-shell).
 * @bizcity-role UIX
 */
export function fieldKind(kind: string | undefined): FieldKindDef {
  return kinds.get(kind ?? '') ?? text;
}
/**
 * Return the names of all registered field kinds.
 * @bizcity-role UIX
 */
export const knownFieldKinds = (): string[] => [...kinds.keys()];
/**
 * Thêm kiểu trường (vd `ref`). Trùng tên kiểu đã có ⇒ lỗi (không ghi đè ngầm kiểu của lõi).
 * @bizcity-role UIX CTR
 */
export function registerFieldKind(kind: string, def: FieldKindDef): void {
  if (!/^[a-z][a-z0-9-]*$/.test(kind)) throw new Error(`Tên kiểu trường "${kind}" sai khuôn`);
  if (kinds.has(kind)) throw new Error(`Kiểu trường "${kind}" đã có — không ghi đè`);
  kinds.set(kind, def);
}
