// @bizcity-layer P testing
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — baseline nợ đã biết (bánh cóc), chuyển từ open-ketoan tests/conformance/lib/baseline.mjs
/**
 * Baseline = danh sách nợ đã biết. Cơ chế "bánh cóc":
 *  - phát hiện có trong baseline  → known (nợ, không làm đỏ)
 *  - phát hiện mới                → new (đỏ, trừ check enforce=info)
 *  - mục baseline không còn thấy  → fixed (nhắc cập nhật baseline để bánh cóc chặt lại)
 * Dấu vân tay không chứa số dòng, nên thêm / bớt dòng phía trên không làm đổi.
 */
import type { Baseline, BaselineDebt, Finding, JudgedCheck } from './types.js';

/**
 * Contract id of a check baseline file: `bizcity_check_baseline@1`.
 * @bizcity-role TST CTR
 */
export const BASELINE_CONTRACT = 'bizcity_check_baseline@1';
const NOTE = 'Nợ đã biết. Chỉ được BỚT khi đã sửa (chạy cập nhật baseline). Thêm nợ mới cần người duyệt và trường "why"/"ref".';

/**
 * Dấu vân tay của một phát hiện: `<check>|<tệp>|<key hoặc message chuẩn hoá>` (không số dòng, không dấu thời gian).
 * @bizcity-role TST
 */
export function fingerprint(checkId: string, f: Finding): string {
  const what = f.key ?? String(f.message).replace(/\s+/g, ' ').replace(/\d{4}-\d{2}-\d{2}T[\d:.]+Z?/g, '').trim();
  return `${checkId}|${f.file ?? '-'}|${what}`;
}

/**
 * Gắn `fp` + `known` cho từng phát hiện; trả các mục baseline không còn thấy.
 * @bizcity-role TST
 */
export function applyBaseline(checkId: string, findings: Finding[], baseline: Baseline | null | undefined): { fixed: string[] } {
  const allowed = new Map((baseline?.checks?.[checkId]?.debts ?? []).map((d) => [d.fp, d] as const));
  const seen = new Set<string>();
  for (const f of findings) {
    f.fp = fingerprint(checkId, f);
    f.known = allowed.has(f.fp);
    seen.add(f.fp);
  }
  return { fixed: [...allowed.keys()].filter((fp) => !seen.has(fp)) };
}

/**
 * Dựng baseline mới từ kết quả: giữ ghi chú (`why`, `ref`) của mục cũ. Chỉ lane selfcheck, check bắt buộc, có phát hiện.
 * @bizcity-role TST
 */
export function buildBaseline(results: JudgedCheck[], previous: Baseline | null | undefined, today = new Date().toISOString().slice(0, 10)): Baseline {
  const checks: Baseline['checks'] = {};
  const prevChecks = previous?.checks ?? {};
  for (const r of results.filter(holdsDebt)) checks[r.id] = { title: r.title, ...notesOf(prevChecks[r.id]), debts: debtsOf(r, prevChecks[r.id]?.debts ?? []) };
  return { contract: BASELINE_CONTRACT, note: previous?.note ?? NOTE, updatedAt: today, checks };
}

// [2026-12-11 06:09 PM Johnny Chu - Chu Hoàng Anh] S046-6 / T09 — tách hàm cho dưới ngưỡng độ phức tạp (lean code), không đổi hành vi
/** Ghi chú người duyệt (`why` / `ref`) của một mục cũ, nếu có. */
function notesOf(o: { why?: string; ref?: string } | undefined): { why?: string; ref?: string } {
  return { ...(o?.why ? { why: o.why } : {}), ...(o?.ref ? { ref: o.ref } : {}) };
}

/** Check nào được ghi nợ: lane selfcheck, bắt buộc (không info / planned), có phát hiện. */
function holdsDebt(r: JudgedCheck): boolean {
  return r.lane === 'selfcheck' && r.enforce !== 'info' && r.enforce !== 'planned' && r.findings.length > 0;
}

/** Nợ của một check từ phát hiện hiện tại, giữ `why` / `ref` của mục cũ cùng dấu vân tay. */
function debtsOf(r: JudgedCheck, oldDebts: BaselineDebt[]): BaselineDebt[] {
  const old = new Map(oldDebts.map((d) => [d.fp, d] as const));
  return r.findings.map((f): BaselineDebt => {
    const fp = f.fp ?? fingerprint(r.id, f);
    return { fp, file: f.file ?? null, message: f.message, ...notesOf(old.get(fp)) };
  });
}

/**
 * Các nợ có trong `next` mà `previous` chưa có (bánh cóc: không được tăng nếu không cho phép).
 * @bizcity-role TST
 */
export function addedDebts(previous: Baseline | null | undefined, next: Baseline): Array<{ check: string; fp: string }> {
  const out: Array<{ check: string; fp: string }> = [];
  for (const [id, c] of Object.entries(next.checks)) {
    const had = new Set((previous?.checks?.[id]?.debts ?? []).map((d) => d.fp));
    for (const d of c.debts) if (!had.has(d.fp)) out.push({ check: id, fp: d.fp });
  }
  return out;
}

/**
 * Tổng số nợ trong một baseline (0 khi chưa có).
 * @bizcity-role TST
 */
export function countDebts(b: Baseline | null | undefined): number {
  return Object.values(b?.checks ?? {}).reduce((a, c) => a + c.debts.length, 0);
}
