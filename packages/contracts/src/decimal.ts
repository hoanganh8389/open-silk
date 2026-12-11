// @bizcity-layer P contracts
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] R-MONEY — kiểm số thập phân vào / ra: không nhận âm thầm ô trống, hex, số mũ, Infinity, quá số lẻ, quá độ chính xác của số JSON.
/**
 * SỐ THẬP PHÂN QUA JSON (tiền, số lượng, số đo).
 *
 * Hợp đồng hiện hành (money.ts): tiền đi qua JSON là **number**. Number của JSON (IEEE-754 double) giữ đúng tối đa
 * 15 chữ số có nghĩa — vượt mức đó là sai âm thầm (`99999999999999.99` thành `…98`). Hàm ở đây giữ hợp đồng number
 * nhưng **từ chối** thay vì làm sai:
 *
 *   checkDecimal(v, { scale })   đầu vào từ người dùng / tệp nhập / REST: chỉ nhận number hữu hạn hoặc chuỗi thập phân
 *                                 thuần (`-?\d+(\.\d+)?`, cho phép khoảng trắng hai đầu); từ chối ô trống, `true`, hex,
 *                                 số mũ, `Infinity`, dấu phẩy, quá `scale` chữ số lẻ, quá 15 chữ số có nghĩa.
 *   decimalFromDb(text)          đầu ra từ cột numeric (pg trả chuỗi): đổi sang number chỉ khi không mất chính xác;
 *                                 mất ⇒ ném lỗi (fail closed), không trả số sai.
 *
 * Vector dùng chung TS / PHP / SQL: `packages/contracts/vectors/decimal.vectors.json`.
 */

/**
 * Số chữ số có nghĩa tối đa một number JSON giữ đúng khi đi vòng thập phân → double → thập phân.
 * @bizcity-role CTR FND
 */
export const DECIMAL_MAX_DIGITS = 15;
/**
 * Số chữ số lẻ mặc định của tiền: cột numeric(18,2) (money.ts).
 * @bizcity-role CTR FND
 */
export const MONEY_SCALE = 2;

const DEC_RE = /^-?\d+(\.\d+)?$/;

/**
 * Why a decimal string was rejected: empty, bad format, too many decimal places, or too many digits.
 * @bizcity-role CTR FND
 */
export type DecimalReason = 'empty' | 'format' | 'scale' | 'precision';
/**
 * Result of checking a decimal string: the value and normalised text, or the reason and message when invalid.
 * @bizcity-role CTR FND
 */
export type DecimalCheck =
  | { ok: true; value: number; text: string }
  | { ok: false; reason: DecimalReason; message: string };

/**
 * Chuỗi thập phân thuần ⇒ dạng chuẩn: bỏ số 0 đầu, số 0 cuối phần lẻ, "-0" ⇒ "0".
 * @bizcity-role FND
 */
export function normalizeDecimal(s: string): string {
  const neg = s.startsWith('-');
  const [i0, f0 = ''] = (neg ? s.slice(1) : s).split('.');
  const int = i0!.replace(/^0+(?=\d)/, '');
  const frac = f0.replace(/0+$/, '');
  const body = frac ? `${int}.${frac}` : int;
  return neg && body !== '0' ? `-${body}` : body;
}

const fail = (reason: DecimalReason, message: string): DecimalCheck => ({ ok: false, reason, message });

/**
 * Kiểm một giá trị số thập phân từ đầu vào. `scale` = số chữ số lẻ tối đa (bỏ trống = không giới hạn ngoài độ chính xác).
 * `maxDigits` = trần chữ số có nghĩa (mặc định 15 = số JSON giữ đúng); phép tính bằng số nguyên lớn (bất biến tiền) truyền trần cao hơn.
 * @bizcity-role FND
 */
export function checkDecimal(input: unknown, opts: { scale?: number; maxDigits?: number } = {}): DecimalCheck {
  let raw: string;
  if (typeof input === 'number') {
    if (!Number.isFinite(input)) return fail('format', 'Không phải số hữu hạn');
    raw = String(input);
    if (/e/i.test(raw)) return fail('precision', `Vượt ${DECIMAL_MAX_DIGITS} chữ số có nghĩa`);
  } else if (typeof input === 'string') {
    raw = input.trim();
    if (raw === '') return fail('empty', 'Chưa nhập số');
  } else if (input === null || input === undefined) {
    return fail('empty', 'Chưa nhập số');
  } else {
    return fail('format', 'Không phải số');
  }
  if (!DEC_RE.test(raw)) return fail('format', `"${raw.slice(0, 40)}" không phải số thập phân (chỉ chữ số, dấu trừ, một dấu chấm)`);
  // [2026-11-29 10:50 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-13 — đếm chữ số lẻ NHƯ NGƯỜI DÙNG GÕ (trước khi bỏ số 0 cuối): "1.000" với tiền không còn lọt thành 1
  // (cách viết Việt thường là một nghìn — không đoán, báo kèm gợi ý bỏ dấu chấm ngăn nghìn).
  const rawFrac = raw.split('.')[1] ?? '';
  if (opts.scale !== undefined && rawFrac.length > opts.scale) {
    const thousands = /^-?\d{1,3}(\.\d{3})+$/.test(raw) ? ' — nếu đây là số có dấu chấm ngăn nghìn, bỏ các dấu chấm (1.000.000 ⇒ 1000000)' : '';
    return fail('scale', (opts.scale === 0 ? 'Không được có phần lẻ' : `Tối đa ${opts.scale} chữ số sau dấu chấm`) + thousands);
  }
  const text = normalizeDecimal(raw);
  const [intPart, frac = ''] = text.replace('-', '').split('.');
  const max = opts.maxDigits ?? DECIMAL_MAX_DIGITS;
  const digits = (intPart === '0' ? 0 : intPart!.length) + frac.length;
  if (digits > max) return fail('precision', `Vượt ${max} chữ số có nghĩa`);
  return { ok: true, value: Number(text), text };
}

/**
 * Giá trị đọc từ cột numeric (chuỗi của pg, hoặc number) ⇒ number, chỉ khi không mất chính xác.
 * Mất chính xác ⇒ ném lỗi: trả số sai còn tệ hơn báo lỗi. `null` / `undefined` giữ nguyên.
 * @bizcity-role FND
 */
export function decimalFromDb(v: unknown): number | null | undefined {
  if (v === null || v === undefined) return v;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) throw new RangeError('Giá trị số không hữu hạn');
    return v;
  }
  const s = String(v).trim();
  if (!DEC_RE.test(s)) throw new RangeError(`Giá trị số từ CSDL không đọc được: "${s.slice(0, 40)}"`);
  const text = normalizeDecimal(s);
  const n = Number(text);
  if (normalizeDecimal(String(n)) !== text) throw new RangeError(`Giá trị ${text} vượt độ chính xác của số JSON (${DECIMAL_MAX_DIGITS} chữ số có nghĩa)`);
  return n;
}
