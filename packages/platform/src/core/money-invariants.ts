// @bizcity-layer P documents
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 10:47 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 — bất biến tiền kiểm ngay khi ghi; lỗi truy được tới chứng từ / dòng / trường, lệch bao nhiêu, sửa thế nào (docs/R-MONEY.md §3b).
/**
 * BẤT BIẾN TIỀN (R-MONEY-11, docs/R-MONEY.md §3b).
 *
 *   assertLinesTotal(doc, total, lines)    Σ dòng = tổng chứng từ
 *   assertBalanced(doc, entries)           Σ Nợ = Σ Có
 *   assertAllocation(doc, total, parts)    Σ phần phân bổ = tổng gốc
 *
 * Tính CHÍNH XÁC bằng số nguyên lớn (đơn vị nhỏ nhất của tiền), không bằng số thực. Sai ⇒ ném AppError, `details` đủ để người dùng
 * tìm đúng chỗ và sửa: rule · docRef / docNo / link · line · field · expected / actual / diff (chuỗi thập phân chính xác) · remedy
 * (bizcity_remedy@1). requestId / traceId do lớp HTTP gắn vào mọi phản hồi lỗi. Nhiều dòng sai ⇒ báo từng dòng.
 */
import { checkDecimal, type Remedy } from '@bizcity/contracts';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';

// [2026-11-29 11:33 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-11 §3b luật 3 — nguồn dòng tiền của từng loại chứng từ (bảng dòng là của app): để đối soát chứng từ ĐÃ ghi
/**
 * Trả thành tiền các dòng của từng chứng từ (theo tiền của chứng từ). Chứng từ không có trong Map = không có dòng để kiểm.
 * @bizcity-role CTR GRD
 */
export type DocumentLinesProvider = (tx: Db, tenantId: string, docRefs: readonly string[]) => Promise<Map<string, MoneyLine[]>>;
const lineProviders = new Map<string, DocumentLinesProvider>();
/**
 * App khai nguồn dòng cho một loại chứng từ (`<module>.<loại>`). Một loại một nguồn; khai lại cùng hàm thì bỏ qua.
 * @bizcity-role GRD RNT
 */
export function registerDocumentLines(type: string, provider: DocumentLinesProvider): void {
  const cur = lineProviders.get(type);
  if (cur && cur !== provider) throw new Error(`Loại chứng từ ${type} đã có nguồn dòng`);
  lineProviders.set(type, provider);
}
/**
 * Return the `DocumentLinesProvider` registered for a document type (`<module>.<type>`), or `undefined`.
 * @bizcity-role GRD
 */
export const documentLinesProvider = (type: string): DocumentLinesProvider | undefined => lineProviders.get(type);

/**
 * Chứng từ đang kiểm: mã ổn định + số người đọc được + nhãn loại.
 * @bizcity-role CTR GRD
 */
export interface DocTarget { docRef?: string; docNo?: string; label?: string; link?: string }
/**
 * Money line checked by the money invariants: key, optional index and amount as number or decimal string.
 * @bizcity-role CTR GRD
 */
export interface MoneyLine { key: string; index?: number; amount: number | string }
/**
 * Ledger line checked by `assertBalanced`: key, optional index, and debit/credit amounts as number or decimal string.
 * @bizcity-role CTR GRD
 */
export interface LedgerLine { key: string; index?: number; debit?: number | string; credit?: number | string }

/**
 * Identifier of a violated money invariant: line amount, lines total, debit equals credit, or allocation sum.
 * @bizcity-role CTR GRD
 */
export type MoneyRule = 'R-MONEY-11.line-amount' | 'R-MONEY-11.lines-total' | 'R-MONEY-11.debit-credit' | 'R-MONEY-11.allocation';

/**
 * Đường mở chứng từ trên màn hình: `<module>.<loại>:<khoá>` ⇒ `/app/<module>/<loại>/<khoá>` (cùng khuôn refLink của thực thể).
 * @bizcity-role UIX FND
 */
export const docLink = (docRef: string): string => `/app/${docRef.replace('.', '/').replace(':', '/')}`;

const where = (doc: DocTarget) => {
  const name = [doc.label, doc.docNo ?? doc.docRef].filter(Boolean).join(' ');
  return name || 'Chứng từ';
};
const target = (doc: DocTarget) => {
  const link = doc.link ?? (doc.docRef ? docLink(doc.docRef) : undefined);
  return { ...(doc.docRef ? { docRef: doc.docRef } : {}), ...(doc.docNo ? { docNo: doc.docNo } : {}), ...(link ? { link } : {}) };
};

/** Chuỗi thập phân ⇒ số nguyên đơn vị nhỏ nhất (vd 1250000.5 với scale 2 ⇒ 125000050n). */
function toUnits(text: string, scale: number): bigint {
  const neg = text.startsWith('-');
  const [i, f = ''] = (neg ? text.slice(1) : text).split('.');
  const u = BigInt(i! + f.padEnd(scale, '0'));
  return neg ? -u : u;
}
/**
 * Số nguyên đơn vị nhỏ nhất ⇒ chuỗi thập phân đủ `scale` chữ số lẻ (vd 125000050n, 2 ⇒ "1250000.50").
 * @bizcity-role FND
 */
export function fromUnits(u: bigint, scale: number): string {
  const neg = u < 0n; const s = (neg ? -u : u).toString().padStart(scale + 1, '0');
  const body = scale ? `${s.slice(0, -scale)}.${s.slice(-scale)}` : s;
  return neg ? `-${body}` : body;
}
/** Chuỗi thập phân ⇒ cách viết tiền Việt cho câu báo: 1250000.5 ⇒ "1.250.000,5". */
const vi = (text: string) => {
  const neg = text.startsWith('-'); const [i, f] = (neg ? text.slice(1) : text).split('.');
  const g = i!.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const frac = f?.replace(/0+$/, '');
  return `${neg ? '-' : ''}${g}${frac ? `,${frac}` : ''}`;
};

const remedyFor = (doc: DocTarget, rule: MoneyRule): Remedy => {
  const open = `Mở ${where(doc)}${doc.docRef || doc.link ? ` (${doc.link ?? docLink(doc.docRef!)})` : ''}`;
  switch (rule) {
    case 'R-MONEY-11.line-amount':
      return { owner: 'creator', steps: [{ text: open, role: 'creator' }, { text: 'Sửa số tiền ở các dòng được nêu: chỉ chữ số, một dấu chấm, đúng số chữ số lẻ của loại tiền', role: 'creator' }, { text: 'Lưu lại — lõi kiểm lại khi lưu' }], verify: { code: rule } };
    case 'R-MONEY-11.lines-total':
      return { owner: 'creator', steps: [{ text: open, role: 'creator' }, { text: 'Xem lại thành tiền từng dòng, rồi sửa dòng sai hoặc sửa tổng chứng từ cho đúng', role: 'creator' }, { text: 'Lưu lại — lõi kiểm lại khi lưu' }], verify: { code: rule }, forbid: ['Không sửa tổng chứng từ cho khớp khi chưa xem lại từng dòng', 'Không thêm dòng "điều chỉnh" để che chênh lệch không rõ nguồn'] };
    case 'R-MONEY-11.debit-credit':
      return { owner: 'accountant', steps: [{ text: open, role: 'accountant' }, { text: 'Đối chiếu từng dòng Nợ / Có với nghiệp vụ, sửa dòng sai số tiền hoặc sai bên', role: 'accountant' }, { text: 'Lưu lại — lõi kiểm lại khi lưu' }], verify: { code: rule }, forbid: ['Không thêm dòng chênh lệch vào một tài khoản bất kỳ để cân'] };
    case 'R-MONEY-11.allocation':
      return { owner: 'creator', steps: [{ text: open, role: 'creator' }, { text: 'Chia lại bằng hàm phân bổ chung (allocate) thay vì làm tròn từng phần', role: 'creator' }, { text: 'Lưu lại — lõi kiểm lại khi lưu' }], verify: { code: rule } };
  }
};

/** Đọc một số tiền; sai ⇒ một mục lỗi theo dòng (không ném ngay, để báo đủ mọi dòng sai). */
function read(v: unknown, scale: number, line: { key: string; index?: number }, field: string, bad: unknown[]): bigint | null {
  const c = checkDecimal(v, { scale, maxDigits: 38 }); // tính bằng số nguyên lớn: trần là cột numeric, không phải số JSON
  if (!c.ok) { bad.push({ line, field, actual: v === undefined ? null : String(v), message: c.message }); return null; }
  return toUnits(c.text, scale);
}

function throwLineAmounts(doc: DocTarget, scale: number, bad: unknown[]): void {
  if (!bad.length) return;
  const rule: MoneyRule = 'R-MONEY-11.line-amount';
  throw Errors.validation(`${where(doc)}: ${bad.length} dòng có số tiền không hợp lệ`, { rule, ...target(doc), scale, lines: bad, remedy: remedyFor(doc, rule) });
}

/**
 * Σ dòng = tổng chứng từ (R-MONEY-11.lines-total). `scale` = số chữ số lẻ của loại tiền (`currencyDigits`).
 * Sai ⇒ VALIDATION_ERROR, câu báo nêu số chứng từ + hai số tiền + độ lệch; `details.lines` liệt kê từng dòng để người dùng dò.
 * @bizcity-role GRD
 */
export function assertLinesTotal(doc: DocTarget, total: number | string, lines: readonly MoneyLine[], opts: { scale?: number; field?: string; lineField?: string } = {}): void {
  const scale = opts.scale ?? 2; const field = opts.field ?? 'total'; const lineField = opts.lineField ?? 'amount';
  const bad: unknown[] = [];
  const t = read(total, scale, { key: '(tổng)' }, field, bad);
  const units = lines.map((l) => read(l.amount, scale, { key: l.key, ...(l.index !== undefined ? { index: l.index } : {}) }, lineField, bad));
  throwLineAmounts(doc, scale, bad);
  const sum = units.reduce<bigint>((s, u) => s + u!, 0n);
  if (sum === t) return;
  const rule: MoneyRule = 'R-MONEY-11.lines-total';
  const expected = fromUnits(t!, scale), actual = fromUnits(sum, scale), diff = fromUnits(sum - t!, scale);
  throw Errors.validation(`${where(doc)}: tổng các dòng ${vi(actual)}, tổng chứng từ ${vi(expected)} — lệch ${vi(diff)}`, {
    rule, ...target(doc), field, expected, actual, diff, scale,
    lines: lines.map((l, i) => ({ key: l.key, ...(l.index !== undefined ? { index: l.index } : {}), amount: fromUnits(units[i]!, scale) })),
    remedy: remedyFor(doc, rule),
  });
}

/**
 * Σ Nợ = Σ Có (R-MONEY-11.debit-credit) ⇒ UNBALANCED_ENTRY. Dòng có cả Nợ lẫn Có khác 0, hoặc âm, cũng bị báo theo dòng.
 * @bizcity-role GRD FIN
 */
export function assertBalanced(doc: DocTarget, entries: readonly LedgerLine[], opts: { scale?: number } = {}): void {
  const scale = opts.scale ?? 2;
  const bad: unknown[] = [];
  let dr = 0n, cr = 0n;
  for (const e of entries) {
    const line = { key: e.key, ...(e.index !== undefined ? { index: e.index } : {}) };
    const d = read(e.debit ?? 0, scale, line, 'debit', bad), c = read(e.credit ?? 0, scale, line, 'credit', bad);
    if (d === null || c === null) continue;
    if (d < 0n || c < 0n) bad.push({ line, field: d < 0n ? 'debit' : 'credit', actual: fromUnits(d < 0n ? d : c, scale), message: 'Số tiền Nợ / Có không được âm' });
    else if (d !== 0n && c !== 0n) bad.push({ line, field: 'debit', actual: `${fromUnits(d, scale)} / ${fromUnits(c, scale)}`, message: 'Một dòng chỉ ghi một bên: Nợ hoặc Có' });
    dr += d; cr += c;
  }
  throwLineAmounts(doc, scale, bad);
  if (dr === cr) return;
  const rule: MoneyRule = 'R-MONEY-11.debit-credit';
  const debit = fromUnits(dr, scale), credit = fromUnits(cr, scale), diff = fromUnits(dr - cr, scale);
  throw Errors.unbalanced(`${where(doc)}: tổng Nợ ${vi(debit)}, tổng Có ${vi(credit)} — lệch ${vi(diff)}`, {
    rule, ...target(doc), field: 'debit', expected: credit, actual: debit, diff, scale, remedy: remedyFor(doc, rule),
  });
}

/**
 * Σ phần phân bổ = tổng gốc (R-MONEY-11.allocation).
 * @bizcity-role GRD
 */
export function assertAllocation(doc: DocTarget, total: number | string, parts: readonly MoneyLine[], opts: { scale?: number; field?: string } = {}): void {
  const scale = opts.scale ?? 2; const field = opts.field ?? 'amount';
  const bad: unknown[] = [];
  const t = read(total, scale, { key: '(tổng gốc)' }, field, bad);
  const units = parts.map((p) => read(p.amount, scale, { key: p.key, ...(p.index !== undefined ? { index: p.index } : {}) }, field, bad));
  throwLineAmounts(doc, scale, bad);
  const sum = units.reduce<bigint>((s, u) => s + u!, 0n);
  if (sum === t) return;
  const rule: MoneyRule = 'R-MONEY-11.allocation';
  const expected = fromUnits(t!, scale), actual = fromUnits(sum, scale), diff = fromUnits(sum - t!, scale);
  throw Errors.validation(`${where(doc)}: tổng các phần phân bổ ${vi(actual)}, tổng gốc ${vi(expected)} — lệch ${vi(diff)}`, {
    rule, ...target(doc), field, expected, actual, diff, scale,
    parts: parts.map((p, i) => ({ key: p.key, ...(p.index !== undefined ? { index: p.index } : {}), amount: fromUnits(units[i]!, scale) })),
    remedy: remedyFor(doc, rule),
  });
}
