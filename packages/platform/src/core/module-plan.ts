// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-2 (PHASE-005 · 50 §4) — dời từ @bizcity/module-sdk/src/vong-doi.ts (S005-ML-1) xuống lõi để trình cài / bật
//   module của lõi (core/module-lifecycle.ts) dùng được; module-sdk xuất lại (một bản mã, chiều phụ thuộc module-sdk → platform giữ nguyên).
//   Không thêm phụ thuộc (R-PLAT-5): bộ so semver tối giản (^ ~ >= > <= < =, khoảng trắng = và, || = hoặc, * / x).

// ── semver tối giản ──────────────────────────────────────────────────────────────
type V = [number, number, number];
const parseV = (s: string): V | null => {
  const m = /^v?(\d+)(?:\.(\d+|x|\*))?(?:\.(\d+|x|\*))?(?:[-+].*)?$/.exec(s.trim());
  if (!m) return null;
  const n = (x: string | undefined) => (x === undefined || x === 'x' || x === '*' ? 0 : Number(x));
  return [n(m[1]), n(m[2]), n(m[3])];
};
const cmp = (a: V, b: V) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
const parts = (s: string) => (/^v?\d+(\.\d+|\.[x*])?(\.\d+|\.[x*])?/.exec(s.trim())?.[0].split('.').length ?? 0);

/** Một điều kiện → khoảng [min, max) (max null = vô hạn) hoặc null nếu sai khuôn. */
function bound(c: string): { min: V; max: V | null; incMax?: boolean; exact?: V } | null {
  const t = c.trim();
  if (t === '*' || t === 'x' || t === '') return { min: [0, 0, 0], max: null };
  const op = /^(\^|~|>=|<=|>|<|=)?\s*(.+)$/.exec(t);
  if (!op) return null;
  const v = parseV(op[2]!); if (!v) return null;
  const n = parts(op[2]!);
  switch (op[1]) {
    case '^': return { min: v, max: v[0] > 0 ? [v[0] + 1, 0, 0] : v[1] > 0 || n < 3 ? [0, v[1] + 1, 0] : [0, 0, v[2] + 1] };
    case '~': return { min: v, max: n >= 2 ? [v[0], v[1] + 1, 0] : [v[0] + 1, 0, 0] };
    case '>=': return { min: v, max: null };
    case '>': return { min: [v[0], v[1], v[2] + 1], max: null };
    case '<': return { min: [0, 0, 0], max: v };
    case '<=': return { min: [0, 0, 0], max: v, incMax: true };
    default: return n >= 3 ? { min: v, max: v, incMax: true, exact: v } : { min: v, max: n === 2 ? [v[0], v[1] + 1, 0] : [v[0] + 1, 0, 0] };
  }
}
/** Khoảng semver hợp lệ (mọi điều kiện đọc được). */
export const validRange = (range: string): boolean => range.split('||').every((alt) => alt.trim().split(/\s+/).every((c) => bound(c) !== null));
/** `version` thoả `range`? Sai khuôn ⇒ false. */
export function satisfies(version: string, range: string): boolean {
  const v = parseV(version); if (!v) return false;
  return range.split('||').some((alt) => alt.trim().split(/\s+/).every((c) => {
    const b = bound(c); if (!b) return false;
    return cmp(v, b.min) >= 0 && (b.max === null || (b.incMax ? cmp(v, b.max) <= 0 : cmp(v, b.max) < 0));
  }));
}

// ── khai báo ─────────────────────────────────────────────────────────────────────
/** Phụ thuộc của module: bản lõi + module khác theo khoá (không theo gói npm — PHASE-005 · 50 §4). */
export interface ModuleRequires { core?: string; modules?: Record<string, string> }

/** Ngữ cảnh hook vòng đời — runtime cài / bật module truyền vào (S005-ML-2). Hook phải IDEMPOTENT (chạy lại không hỏng). */
export interface LifecycleCtx { moduleKey: string; [k: string]: unknown }
export interface ModuleLifecycle {
  /** Một lần mỗi bản cài, sau migration của module. */
  onInstall?: (ctx: LifecycleCtx) => Promise<void> | void;
  /** Sau migration của bản mới. */
  onUpgrade?: (ctx: LifecycleCtx, v: { from: string; to: string }) => Promise<void> | void;
  /** Tạo dữ liệu mặc định cho tenant khi bật. */
  onEnable?: (ctx: LifecycleCtx, tenantId: string) => Promise<void> | void;
  /** Tắt cho tenant — KHÔNG xoá dữ liệu. */
  onDisable?: (ctx: LifecycleCtx, tenantId: string) => Promise<void> | void;
  // [2026-12-07 03:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 — gỡ mềm cả bản cài: chạy TRƯỚC khi ghi sổ; ném ⇒ sổ giữ nguyên, lần gỡ sau chạy lại (phải idempotent). KHÔNG xoá schema / dữ liệu.
  /** Gỡ module khỏi bản cài (gỡ mềm, giữ dữ liệu). Phải idempotent. */
  onUninstall?: (ctx: LifecycleCtx) => Promise<void> | void;
  /** Sức khoẻ — vào /ready và màn Tình trạng nền tảng. */
  health?: (ctx: LifecycleCtx) => Promise<{ ok: boolean; detail?: string }> | { ok: boolean; detail?: string };
}

/** Đủ để lập kế hoạch: khoá, phiên bản, phụ thuộc. ModuleDef (defineModule) thoả kiểu này. */
export interface PlannableModule { manifest: { key: string; version: string }; requires?: ModuleRequires }

/**
 * Thứ tự cài / nâng theo đồ thị phụ thuộc (phụ thuộc trước). Lỗi: module cần chưa có trong danh sách, phiên bản không thoả khoảng,
 * vòng phụ thuộc, khoá trùng. Có lỗi ⇒ `order` chỉ gồm các module không dính lỗi (theo đúng thứ tự).
 */
export function planModules<T extends PlannableModule>(mods: readonly T[]): { order: T[]; errors: string[] } {
  const errors: string[] = [];
  const by = new Map<string, T>();
  for (const m of mods) { if (by.has(m.manifest.key)) errors.push(`module "${m.manifest.key}" khai hai lần`); by.set(m.manifest.key, m); }
  const bad = new Set<string>();
  for (const m of by.values()) for (const [dep, range] of Object.entries(m.requires?.modules ?? {})) {
    const d = by.get(dep);
    if (!d) { errors.push(`${m.manifest.key} cần module "${dep}" (${range}) nhưng chưa có`); bad.add(m.manifest.key); }
    else if (!satisfies(d.manifest.version, range)) { errors.push(`${m.manifest.key} cần ${dep} ${range}, đang có ${d.manifest.version}`); bad.add(m.manifest.key); }
  }
  const order: T[] = []; const state = new Map<string, 'dang' | 'xong'>();
  const visit = (k: string, path: string[]): boolean => {
    if (state.get(k) === 'xong') return !bad.has(k);
    if (state.get(k) === 'dang') { const cyc = [...path.slice(path.indexOf(k)), k]; errors.push(`vòng phụ thuộc: ${cyc.join(' → ')}`); for (const c of cyc) bad.add(c); return false; }
    state.set(k, 'dang');
    let ok = !bad.has(k);
    for (const dep of Object.keys(by.get(k)?.requires?.modules ?? {})) if (by.has(dep) && !visit(dep, [...path, k])) ok = false;
    state.set(k, 'xong');
    if (!ok) bad.add(k); else order.push(by.get(k)!);
    return ok;
  };
  for (const k of [...by.keys()].sort()) visit(k, []);
  return { order, errors };
}

/** Tắt module `key` có làm hỏng module đang bật nào không (đặc tả 50 §4: chặn, nêu tên). Trả danh sách module đang bật cần `key`. */
export const dependentsOf = (key: string, enabled: readonly PlannableModule[]): string[] =>
  enabled.filter((m) => m.manifest.key !== key && Object.keys(m.requires?.modules ?? {}).includes(key)).map((m) => m.manifest.key).sort();
