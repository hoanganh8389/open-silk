// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 11:36 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn "Tình trạng nền tảng" (mockup web-shell f5, chủ duyệt 2026-11-28): đọc scoreboard ERP-12 × app (docs/scoreboard/scoreboard.json,
//   sinh bởi tools/scoreboard.mjs) và tính số cho thẻ. Hàm thuần, không gọi máy chủ: app đưa dữ liệu vào màn (PlatformStatus).

/**
 * Mức 0 chưa có · 1 mới tài liệu · 2 có một phần · 3 có mã + test ở app · 4 ở open-core, có test, app đang dùng.
 * @bizcity-role CTR DEV
 */
export const SCORE_LEVELS = [0, 1, 2, 3, 4] as const;
/**
 * Scoreboard row for one platform primitive: id, optional ERP name, name, maturity level per app, evidence per app and gap note.
 * @bizcity-role CTR DEV
 */
export interface ScorePrimitive { id: string; erp?: string; name: string; levels: Record<string, number>; evidence?: Record<string, string>; gap?: string }
/**
 * Primitive maturity scoreboard: version, measurement time, app list, primitives and top gaps.
 * @bizcity-role CTR DEV
 */
export interface Scoreboard { version?: string; measuredAt?: string; apps: string[]; primitives: ScorePrimitive[]; topGaps: string[] }
/**
 * Result of `parseScoreboard`: `{ ok: true, board }` or `{ ok: false, reason }`.
 * @bizcity-role CTR DEV
 */
export type ScoreboardParse = { ok: true; board: Scoreboard } | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;

/**
 * Kiểm hình dạng tệp scoreboard; sai ⇒ lý do chỉ đúng chỗ (mục nào, app nào) để sửa tệp rồi chạy lại tools/scoreboard.mjs.
 * @bizcity-role TRS GRD UIX
 */
export function parseScoreboard(v: unknown): ScoreboardParse {
  if (!isObj(v)) return { ok: false, reason: 'tệp không phải đối tượng JSON' };
  const apps = v.apps;
  if (!Array.isArray(apps) || !apps.length || !apps.every(text)) return { ok: false, reason: '"apps" phải là danh sách tên app (chuỗi, ít nhất một)' };
  if (new Set(apps).size !== apps.length) return { ok: false, reason: '"apps" có tên trùng' };
  if (!Array.isArray(v.primitives)) return { ok: false, reason: '"primitives" phải là danh sách' };
  const primitives: ScorePrimitive[] = [];
  for (const [i, p] of v.primitives.entries()) {
    if (!isObj(p) || !text(p.id) || !text(p.name)) return { ok: false, reason: `mục thứ ${i + 1} thiếu "id" hoặc "name"` };
    if (!isObj(p.levels)) return { ok: false, reason: `${p.id}: thiếu "levels"` };
    for (const a of apps) {
      const lv = p.levels[a];
      if (!Number.isInteger(lv) || (lv as number) < 0 || (lv as number) > 4) return { ok: false, reason: `${p.id}: mức của ${a} phải là số nguyên 0–4` };
    }
    primitives.push({ id: p.id, name: p.name, levels: p.levels as Record<string, number>, ...(text(p.erp) ? { erp: p.erp } : {}),
      ...(isObj(p.evidence) ? { evidence: Object.fromEntries(Object.entries(p.evidence).filter(([, x]) => text(x))) as Record<string, string> } : {}),
      ...(text(p.gap) ? { gap: p.gap } : {}) });
  }
  const topGaps = Array.isArray(v.topGaps) ? v.topGaps.filter(text) : [];
  return { ok: true, board: { apps, primitives, topGaps, ...(text(v.version) ? { version: v.version } : {}), ...(text(v.measuredAt) ? { measuredAt: v.measuredAt } : {}) } };
}

/**
 * Mức trung bình của một app trên thang 4, ra phần trăm làm tròn (thẻ "N% — mức trung bình / 4"). Không có mục ⇒ 0.
 * @bizcity-role TRS UIX
 */
export function appPercent(board: Scoreboard, app: string): number {
  if (!board.primitives.length) return 0;
  const sum = board.primitives.reduce((s, p) => s + (p.levels[app] ?? 0), 0);
  return Math.round((sum / (board.primitives.length * 4)) * 100);
}
