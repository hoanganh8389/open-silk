// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:00 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5b — mô hình thuần của "sửa vai riêng" ở màn Vai & quyền (mockup u5, R-CONFIG-MATRIX):
//   bấm ô Cho / Cấm chỉ ĐÁNH DẤU (không ghi); ô khoá luôn có lý do đọc được (vai hệ thống, đã ngừng, đã có từ vai gốc, vai chỉ Cấm, Cấm theo mẫu *);
//   lưu một lần: thêm / gỡ luật + đổi tên, kèm phiên bản đang xem (lõi: VERSION_STALE) và lý do; tóm tắt trước → sau cho hộp xác nhận. Không React.
import type { ShellT } from './i18n-core.js';
import { problemOf, reasonProblem, type LockProblem } from './lock-model.js';
import type { MatrixRow, RoleDetail, RoleRule } from './roles-model.js';

/**
 * Column of the role permission matrix: `'allow'` or `'deny'`.
 * @bizcity-role CTR GRD
 */
export type EditCol = 'allow' | 'deny';
/**
 * Trạng thái MUỐN của một quyền (chỉ ghi những quyền khác hiện tại).
 * @bizcity-role CTR GRD
 */
export type MatrixEdits = Record<string, Partial<Record<EditCol, boolean>>>;

/**
 * Luật đích danh đang áp cho quyền (Cho / Cấm đúng khoá, không phải mẫu *).
 * @bizcity-role GRD
 */
export function exactRule(rules: readonly RoleRule[], key: string, col: EditCol): RoleRule | undefined {
  return rules.find((r) => r.effect === col && r.permission === key);
}
/**
 * Giá trị hiện tại của ô (theo luật đích danh; Cấm theo mẫu * không tính — ô đó khoá).
 * @bizcity-role GRD UIX
 */
export const currentOf = (rules: readonly RoleRule[], key: string, col: EditCol): boolean => !!exactRule(rules, key, col);
/**
 * Giá trị hiển thị của ô: muốn (nếu đã đánh dấu) hoặc hiện tại.
 * @bizcity-role GRD UIX
 */
export const valueOf = (edits: MatrixEdits, rules: readonly RoleRule[], key: string, col: EditCol): boolean => edits[key]?.[col] ?? currentOf(rules, key, col);

/**
 * Vai này sửa được ở đây không; không ⇒ khoá chữ lý do.
 * @bizcity-role GRD UIX
 */
export function roleLock(d: Pick<RoleDetail, 'type' | 'isActive' | 'key'>): string | null {
  return d.type !== 'tenant' ? (d.key === 'owner' ? 'roles.lock_owner' : 'roles.lock_system') : !d.isActive ? 'roles.lock_archived' : null;
}
/**
 * Ô khoá ⇒ khoá chữ lý do (+ tham số); null ⇒ bấm được.
 * @bizcity-role GRD UIX
 */
export function cellLock(d: Pick<RoleDetail, 'type' | 'isActive' | 'key' | 'kind' | 'rules'>, row: MatrixRow, col: EditCol): { why: string; rule?: string } | null {
  const r = roleLock(d);
  if (r) return { why: r };
  if (col === 'allow') {
    if (d.kind === 'restriction') return { why: 'roles.lock_restriction' };
    if (row.from === 'base' && !exactRule(d.rules, row.key, 'allow')) return { why: 'roles.lock_from_base' };
    return null;
  }
  if (row.deniedBy && row.deniedBy !== row.key && !exactRule(d.rules, row.key, 'deny')) return { why: 'roles.lock_pattern', rule: row.deniedBy };
  return null;
}
/**
 * Bấm một ô: đảo giá trị hiển thị; về đúng hiện tại ⇒ bỏ đánh dấu.
 * @bizcity-role UIX GRD
 */
export function toggleCell(edits: MatrixEdits, rules: readonly RoleRule[], key: string, col: EditCol): MatrixEdits {
  const next = !valueOf(edits, rules, key, col);
  const cur = currentOf(rules, key, col);
  const e = { ...(edits[key] ?? {}) };
  if (next === cur) delete e[col]; else e[col] = next;
  const out = { ...edits };
  if (Object.keys(e).length) out[key] = e; else delete out[key];
  return out;
}
/**
 * Số thay đổi (mỗi ô một; đổi tên tính một).
 * @bizcity-role UIX
 */
export const changeCount = (edits: MatrixEdits, labelChanged = false): number =>
  Object.values(edits).reduce((n, e) => n + Object.keys(e).length, 0) + (labelChanged ? 1 : 0);

/**
 * One pending permission change for the confirm dialog: permission key and label, risk level, column and target value.
 * @bizcity-role CTR GRD UIX
 */
export interface ChangeLine { key: string; label: string; risk: 'low' | 'high'; col: EditCol; to: boolean }
/**
 * Dòng trước → sau cho hộp xác nhận (theo thứ tự sổ quyền; rủi ro cao đánh dấu).
 * @bizcity-role GRD UIX
 */
export function changeLines(d: Pick<RoleDetail, 'permissions'>, edits: MatrixEdits): ChangeLine[] {
  const out: ChangeLine[] = [];
  for (const p of d.permissions) for (const col of ['allow', 'deny'] as const) {
    const to = edits[p.key]?.[col];
    if (to !== undefined) out.push({ key: p.key, label: p.label, risk: p.risk, col, to });
  }
  return out;
}

/**
 * Ô sai của hộp lưu: tên 1–120, lý do 3–200 (ghi cùng mỗi luật gỡ + bằng chứng).
 * @bizcity-role GRD UIX
 */
export function saveProblems(label: string, reason: string): Record<string, string> {
  const p: Record<string, string> = {};
  const n = label.trim().length;
  if (n < 1 || n > 120) p.label = 'roles.err_label';
  const r = reasonProblem(reason);
  if (r) p.reason = r;
  return p;
}
/**
 * Đầu vào core.roles.update: thêm luật bật, gỡ luật tắt (đúng ruleId), đổi tên nếu khác, phiên bản đang xem.
 * @bizcity-role GRD
 */
export function updateInput(d: Pick<RoleDetail, 'key' | 'version' | 'label' | 'rules'>, edits: MatrixEdits, label: string, reason: string): Record<string, unknown> {
  const addRules: { permission: string; effect: EditCol }[] = [];
  const removeRules: { ruleId: string; reason: string }[] = [];
  const why = reason.trim();
  for (const [key, e] of Object.entries(edits)) for (const col of ['allow', 'deny'] as const) {
    if (e[col] === undefined) continue;
    const rule = exactRule(d.rules, key, col);
    if (e[col] && !rule) addRules.push({ permission: key, effect: col });
    if (!e[col] && rule) removeRules.push({ ruleId: rule.id, reason: why });
  }
  const name = label.trim();
  return {
    key: d.key, ...(d.version ? { version: d.version } : {}), ...(name && name !== d.label ? { label: name } : {}),
    ...(addRules.length ? { addRules } : {}), ...(removeRules.length ? { removeRules } : {}), reason: why,
  };
}
/**
 * Lưu (tách khỏi React). Thành công ⇒ vai mới (lõi trả RoleDetail); vai đã đổi ở nơi khác ⇒ fix reload.
 * @bizcity-role GRD DAT
 */
export async function runSave(call: (id: string, input: Record<string, unknown>) => Promise<any>, input: Record<string, unknown>, t: ShellT):
  Promise<{ ok: true; role: unknown } | { ok: false; problem: LockProblem & { reload?: boolean } }> {
  try { return { ok: true, role: await call('core.roles.update', input) }; }
  catch (e) { const p = problemOf(e, t, 'roleedit'); return { ok: false, problem: p.reason === 'VERSION_STALE' ? { ...p, reload: true } : p }; }
}
