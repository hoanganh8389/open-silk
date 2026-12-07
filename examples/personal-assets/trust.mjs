// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 06:40 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — the app's own BUSINESS check for the Trust Center: do the two figures on the dashboard (asset count, total purchase price) equal what the individual records add up to?
//   The card figures come from the list action (`count=exact`, `sums=1`, summed by PostgreSQL). The check reads the same workspace's rows once more, adds the whole-đồng prices in integer arithmetic (BigInt) in the app
//   and compares. It is a real reconciliation of an aggregate with its parts, not a copy of the same query. Result text carries NO amounts and no asset names (R-DIAG-6).
//   Not an accounting check: scope.json puts accounting entries out of scope, so the app declares accounting "not applicable" (cards.mjs ACCOUNTING).
import { sql } from './deps.mjs';

export const TOTALS_CHECK = 'personal.totals-reconcile';
/** Above this many rows the check says "unknown" instead of reading them all in one request. */
export const MAX_ROWS = 20000;

/**
 * Pure comparison. `card` = what the dashboard shows ({ total, sum }); `rows` = purchase prices as text ('123', null for none).
 * Returns the result the Trust Center stores. Whole đồng only (scope.json): a price that is not a non-negative whole number is not summed — the check says "unknown", never a guess.
 */
export function reconcileTotals(card, rows) {
  if (rows.length > MAX_ROWS) return { outcome: 'unknown', reason: 'Quá nhiều tài sản để đối chiếu trong một lượt', nextAction: 'Đối chiếu theo kỳ hoặc theo nhóm tài sản' };
  let sum = 0n;
  for (const p of rows) {
    if (p == null) continue;
    if (!/^\d+$/.test(String(p))) return { outcome: 'unknown', reason: 'Có giá mua không phải số đồng nguyên không âm; không đối chiếu được', nextAction: 'Sửa giá mua của tài sản đó' };
    sum += BigInt(p);
  }
  // chuỗi chữ số: chính xác ở mọi độ dài; số JS: chỉ khi là số nguyên không âm an toàn (số JS lớn hơn đã mất độ chính xác ⇒ không coi là khớp)
  const cardSum = card.sum == null ? 0n
    : typeof card.sum === 'string' ? (/^\d+$/.test(card.sum) ? BigInt(card.sum) : null)
    : (Number.isSafeInteger(card.sum) && card.sum >= 0 ? BigInt(card.sum) : null);
  if (cardSum === null) return { outcome: 'fail', reason: 'Tổng hợp trên màn hình không phải số đồng nguyên', nextAction: 'Báo cho người phát triển' };
  const problems = [];
  if (Number(card.total) !== rows.length) problems.push('số tài sản');
  if (cardSum !== sum) problems.push('tổng giá mua');
  return problems.length
    ? { outcome: 'fail', reason: `Tổng hợp lệch tổng từng bản ghi: ${problems.join(', ')}`, nextAction: 'Báo cho người phát triển; không dùng con số này cho tới khi khớp' }
    : { outcome: 'pass' };
}

/** The Trust Center probe (registered by app.mjs via registerTrustProbes). Runs inside core.trust.summary's own workspace-scoped read-only transaction. */
export const totalsProbe = {
  id: TOTALS_CHECK,
  layer: 'business',
  label: 'Số tài sản và tổng giá mua khớp tổng từng bản ghi',
  source: 'personal.asset.list ↔ bảng tài sản',
  async run(ctx) {
    // exactly what the dashboard cards ask for
    const r = await ctx.actions.call('personal.asset.list', { 'f.archived_at.null': 'true', count: 'exact', sums: '1', limit: '1' });
    const meta = r?.meta ?? r?.data?.meta ?? {};
    // the parts: the same workspace's rows (row-level security applies to this transaction), archived ones left out as on the cards
    const rows = (await sql`SELECT purchase_price::text AS p FROM pa_assets WHERE archived_at IS NULL LIMIT ${MAX_ROWS + 1}`.execute(ctx.data.tx)).rows.map((x) => x.p);
    return reconcileTotals({ total: meta.total ?? 0, sum: meta.sums?.purchase_price ?? 0 }, rows);
  },
};
