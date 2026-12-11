// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 · EL-AT-02 (ADR-0016 D5) — đọc báo cáo của reporter CÓ SẴN của node:test (không viết runner):
//   ① khối tổng kết mà reporter mặc định in ra stdout (spec: "ℹ tests N", tap: "# tests N") — không cần sửa lệnh, không tiêm NODE_OPTIONS
//      (tiêm reporter qua NODE_OPTIONS làm sập mọi công cụ con tự gọi node --test --test-reporter=tap, vd kiem-uif — đã thử thật);
//   ② JUnit khi lệnh tự ghi ra một tệp (--report-file): <!-- tests N --> pass / fail / cancelled / skipped / todo.
//   Báo cáo cụt hoặc tổng không khớp ⇒ null = KHÔNG đọc được (bên gọi ghi UNKNOWN, không bao giờ PASS). Ca quá giờ được node:test tính là `cancelled`.

/**
 * Test case counts read from a test report: total, passed, failed, skipped, todo and cancelled.
 * @bizcity-role TST CTR
 */
export interface CaseCounts {
  level: 'case';
  total: number;
  passed: number;
  failed: number;
  skipped: number;
  todo: number;
  cancelled: number;
}

const KEYS = ['tests', 'pass', 'fail', 'cancelled', 'skipped', 'todo'] as const;
type Raw = Partial<Record<(typeof KEYS)[number], number>>;

function toCounts(r: Raw): CaseCounts | null {
  const { tests, pass, fail, cancelled, skipped, todo } = r;
  if (tests === undefined || pass === undefined || fail === undefined || cancelled === undefined || skipped === undefined || todo === undefined) return null;
  if (pass + fail + skipped + todo + cancelled !== tests) return null;
  return { level: 'case', total: tests, passed: pass, failed: fail, skipped, todo, cancelled };
}

/**
 * Số ca từ JUnit của node:test. null = báo cáo không đọc được.
 * @bizcity-role TST
 */
export function parseNodeJunit(xml: string): CaseCounts | null {
  if (!/<testsuites[\s>]/.test(xml) || !/<\/testsuites>\s*$/.test(xml)) return null;
  const r: Raw = {};
  for (const k of KEYS) { const m = new RegExp(`<!-- ${k} (\\d+) -->`).exec(xml); if (m?.[1] !== undefined) r[k] = Number(m[1]); }
  return toCounts(r);
}

/**
 * Khối tổng kết node:test trong đầu ra (spec hoặc tap). Nhiều runner (nhiều lệnh node --test trong một chuỗi) ⇒ cộng lại.
 * `found: 0` = không có khối nào; `counts: null` khi found > 0 = có khối cụt / tổng sai ⇒ không đọc được.
 * @bizcity-role TST
 */
export function parseRunnerSummaries(text: string): { found: number; counts: CaseCounts | null } {
  const blocks: Raw[] = [];
  let cur: Raw | null = null;
  for (const line of text.split(/\r?\n/)) {
    const m = /^(?:ℹ|#) (tests|suites|pass|fail|cancelled|skipped|todo|duration_ms) (\d+(?:\.\d+)?)\s*$/.exec(line);
    if (!m) continue;
    const k = m[1] as string; const v = Number(m[2]);
    if (k === 'tests') { cur = { tests: v }; blocks.push(cur); continue; }
    if (cur && (KEYS as readonly string[]).includes(k)) cur[k as (typeof KEYS)[number]] = v;
    if (k === 'duration_ms') cur = null;
  }
  if (!blocks.length) return { found: 0, counts: null };
  const parts = blocks.map(toCounts);
  if (parts.some((p) => p === null)) return { found: blocks.length, counts: null };
  const sum: CaseCounts = { level: 'case', total: 0, passed: 0, failed: 0, skipped: 0, todo: 0, cancelled: 0 };
  for (const p of parts as CaseCounts[]) { sum.total += p.total; sum.passed += p.passed; sum.failed += p.failed; sum.skipped += p.skipped; sum.todo += p.todo; sum.cancelled += p.cancelled; }
  return { found: blocks.length, counts: sum };
}
