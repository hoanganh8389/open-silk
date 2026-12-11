// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 11:57 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — màn "Cài đặt chung" (mockup f9, chủ duyệt 2026-11-28) vẽ từ sổ cài đặt: phần THUẦN.
//   Lõi: core.settings.values (khoá có valueType, không bí mật) ⇒ { key, label, group, class, scopes, valueType, value, source, canWrite, basis, usedBy };
//   core.settings.get { key } ⇒ giá trị hiệu lực cho NGƯỜI ĐANG XEM (bậc cá nhân). Bậc nền của lõi: user → branch → tenant (app khai thêm bậc riêng).
//   f9 vẽ thêm "Bản cài" / "Chuỗi (site)": sổ cài đặt của lõi chưa có hai bậc này ⇒ màn không hiện (không giả).
// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — hàm dịch của web-shell (khoá `shell`, mặc định tiếng Việt)
import { shellT, type ShellT } from './i18n-core.js';

/**
 * Where a setting value comes from: a stored version (scope, scope id, valid-from date, version), `'legacy'` or `'default'`.
 * @bizcity-role CTR POL
 */
export type SettingSource = { scope: string; scopeId: string; validFrom: string; version: number } | 'legacy' | 'default';
/**
 * Legal or policy basis of a setting value: document, optional article / clause / point, URL and effective date.
 * @bizcity-role CTR POL
 */
export interface SettingBasis { doc: string; article?: string; clause?: string; point?: string; url?: string; effectiveFrom?: string }
/**
 * Setting as listed by the core: key, label, group, owner, class A/B/C, allowed scopes, value type, default, permission, basis, usages, current value, source and `canWrite`.
 * @bizcity-role CTR POL UIX
 */
export interface SettingItem {
  key: string; label: string; group: string; owner: string; class: 'A' | 'B' | 'C' | null; scopes: string[]; valueType: string;
  default: string | null; permission: string | null; basis: SettingBasis | null; usedBy: { kind: string; ref: string }[];
  value: unknown; source: SettingSource; canWrite: boolean;
}
/**
 * Bậc đang xem (f9 "Đang xem ở bậc").
 * @bizcity-role CTR UIX
 */
export type SettingView = 'tenant' | 'branch' | 'user';

// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — mọi chữ người dùng thấy của phần thuần đi qua khoá `shell` (settings.*):
//   mỗi hàm nhận `t` tuỳ chọn ở CUỐI, mặc định `shellT` (tiếng Việt) ⇒ lời gọi cũ và test cũ ra đúng câu cũ. Mã khoá, mã quyền, chữ của máy chủ giữ nguyên.

const SCOPES = new Set(['tenant', 'branch', 'user']);
const scopeName = (s: string, t: ShellT) => (SCOPES.has(s) ? t(`settings.scope.${s}`) : s);

/**
 * Giá trị ⇒ chữ người đọc, theo valueType của sổ (cùng bộ kiểu checkSettingValue của lõi).
 * @bizcity-role UIX
 */
export function settingValueText(valueType: string, v: unknown, t: ShellT = shellT): string {
  if (v === null || v === undefined) return '—';
  if (valueType === 'boolean') return v === true ? t('settings.value.on') : v === false ? t('settings.value.off') : String(v);
  if (valueType === 'string') return typeof v === 'string' ? (v.length ? v : t('settings.value.empty')) : String(v);
  if (valueType === 'saved-views') {
    if (typeof v !== 'object') return String(v);
    const screens = Object.values(v as Record<string, { views?: unknown[] }>);
    const n = screens.reduce((a, s) => a + (Array.isArray(s?.views) ? s.views.length : 0), 0);
    return n ? t('settings.value.views', { count: n, screens: screens.length }) : t('settings.value.views_none');
  }
  if (valueType === 'string[]' || /^enum\[\]\(/.test(valueType)) {
    if (!Array.isArray(v)) return String(v);
    if (!v.length) return t('settings.value.empty');
    const s = v.map(String); return s.length > 4 ? `${s.slice(0, 4).join(', ')} … (+${s.length - 4})` : s.join(', ');
  }
  if (/^integer/.test(valueType) && typeof v === 'number') return v.toLocaleString('vi-VN');
  return typeof v === 'object' ? JSON.stringify(v) : String(v);
}

/**
 * Nguồn của giá trị (f9: "đặt ở chuỗi", "kế thừa từ bản cài", "mặc định"). Xem ở bậc hẹp hơn mà giá trị đến từ bậc rộng ⇒ "kế thừa từ …".
 * @bizcity-role UIX
 */
export function settingSourceLabel(source: SettingSource, view: SettingView = 'tenant', t: ShellT = shellT): string {
  if (source === 'default') return t('settings.source.default');
  if (source === 'legacy') return t('settings.source.legacy');
  const at = t(source.scope === view ? 'settings.source.set_at' : 'settings.source.inherited', { scope: scopeName(source.scope, t) });
  return t('settings.source.version', { at, version: source.version, from: source.validFrom ? t('settings.source.from', { date: dmy(source.validFrom) }) : '' });
}
const dmy = (iso: string) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso); return m ? `${m[3]}/${m[2]}/${m[1]}` : iso; };

/**
 * Dòng phụ dưới nhãn (f9: "bizcity.core.currency · lớp A · chỉ bậc bản cài", "· có căn cứ pháp lý", "· từng cửa hàng ghi đè").
 * @bizcity-role UIX
 */
export function settingNote(i: Pick<SettingItem, 'key' | 'class' | 'scopes' | 'basis'>, t: ShellT = shellT): string {
  const narrower = i.scopes.filter((s) => s !== 'tenant');
  const parts = [i.key, i.class ? t('settings.note.class', { cls: i.class }) : null,
    narrower.length ? t('settings.note.override', { scopes: narrower.map((s) => scopeName(s, t)).join(' / ') }) : t('settings.note.tenant_only'),
    i.basis ? t('settings.note.basis') : null];
  return parts.filter(Boolean).join(' · ');
}

// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — nhãn nhóm quen thuộc là khoá settings.group.*; nhóm lạ giữ nguyên mã nhóm
const GROUPS = new Set(['core', 'ui', 'list', 'sync', 'ketoan', 'pos', 'cake']);
/**
 * Nhóm theo miền của khoá (lõi trả `group`), giữ thứ tự khoá; nhãn nhóm quen thuộc, nhóm lạ giữ nguyên.
 * @bizcity-role UIX
 */
export function groupSettings(items: SettingItem[], t: ShellT = shellT): { group: string; label: string; items: SettingItem[] }[] {
  const out: { group: string; label: string; items: SettingItem[] }[] = [];
  for (const i of items) {
    let g = out.find((x) => x.group === i.group);
    if (!g) { g = { group: i.group, label: GROUPS.has(i.group) ? t(`settings.group.${i.group}`) : i.group, items: [] }; out.push(g); }
    g.items.push(i);
  }
  return out;
}

// [2026-12-03 12:21 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 — sheet "Sửa cài đặt" + "Lịch sử" (mockup s1…s4, chủ duyệt 2026-12-03 cùng Q-S-1…3 theo đề xuất):
//   ô theo valueType (cùng bộ kiểu checkSettingValue của lõi), luật theo lớp (A: lý do + căn cứ + gõ lại mã khoá; B: lý do; C: tự do), ngày hiệu lực
//   (tương lai được — "sắp hiệu lực"; quá khứ ⇒ lõi đòi lý do), câu lỗi theo mã lõi; lịch sử đánh dấu "đang áp" / "sắp hiệu lực".
/**
 * Input control for editing a setting by value type: bool, enum, multi-enum, int with bounds, string, string list, or read-only with a reason.
 * @bizcity-role CTR UIX
 */
export type SettingInput =
  | { kind: 'bool' } | { kind: 'enum'; options: string[] } | { kind: 'enum[]'; options: string[] }
  | { kind: 'int'; min: number | null; max: number | null } | { kind: 'string' } | { kind: 'string[]' } | { kind: 'readonly'; why: string };

/**
 * Ô nhập theo valueType. Kiểu không sửa được bằng ô đơn (saved-views, kiểu lạ) ⇒ readonly kèm lý do.
 * @bizcity-role UIX
 */
// [2026-12-03 08:12 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-3 — lý do chỉ đọc, câu lỗi ô, lỗi sheet, lỗi ghi / đọc qua khoá settings.* (`t` tuỳ chọn ở cuối)
export function settingInput(valueType: string, t: ShellT = shellT): SettingInput {
  if (valueType === 'boolean') return { kind: 'bool' };
  if (valueType === 'string') return { kind: 'string' };
  if (valueType === 'string[]') return { kind: 'string[]' };
  const en = /^enum(\[\])?\(([^)]+)\)$/.exec(valueType);
  if (en) return { kind: en[1] ? 'enum[]' : 'enum', options: en[2]!.split('|') };
  const int = /^integer(?:\[(-?\d+)\.\.(-?\d+)\])?$/.exec(valueType);
  if (int) return { kind: 'int', min: int[1] !== undefined ? Number(int[1]) : null, max: int[2] !== undefined ? Number(int[2]) : null };
  if (valueType === 'saved-views') return { kind: 'readonly', why: t('settings.input.views_readonly') };
  return { kind: 'readonly', why: t('settings.input.type_readonly', { type: valueType }) };
}

/**
 * Chữ người gõ ⇒ giá trị gửi lõi, hoặc câu lỗi (kiểm trước, lõi vẫn kiểm lại). `raw` là chuỗi (ô chữ / số), mảng chuỗi (nhiều giá trị), hay boolean.
 * @bizcity-role GRD UIX
 */
export function parseSettingInput(valueType: string, raw: unknown, t: ShellT = shellT): { value: unknown } | { error: string } {
  const inp = settingInput(valueType, t);
  switch (inp.kind) {
    case 'bool': return typeof raw === 'boolean' ? { value: raw } : { error: t('settings.parse.bool') };
    case 'enum': return typeof raw === 'string' && inp.options.includes(raw) ? { value: raw } : { error: t('settings.parse.enum', { options: inp.options.join(', ') }) };
    case 'enum[]': { const a = Array.isArray(raw) ? raw.map(String) : [];
      return a.every((x) => inp.options.includes(x)) && new Set(a).size === a.length ? { value: a } : { error: t('settings.parse.enum_multi', { options: inp.options.join(', ') }) }; }
    case 'int': { const s = String(raw ?? '').trim().replace(/[.\s]/g, '');
      if (!/^-?\d+$/.test(s)) return { error: t('settings.parse.int') };
      const n = Number(s);
      if ((inp.min !== null && n < inp.min) || (inp.max !== null && n > inp.max)) return { error: t('settings.parse.int_range', { min: String(inp.min), max: String(inp.max) }) };
      return { value: n }; }
    case 'string': { const s = String(raw ?? ''); return s.length <= 2000 ? { value: s } : { error: t('settings.parse.string_max', { max: 2000 }) }; }
    case 'string[]': { const a = (Array.isArray(raw) ? raw.map(String) : String(raw ?? '').split(/\r?\n/)).map((x) => x.trim()).filter(Boolean);
      return a.length <= 200 ? { value: a } : { error: t('settings.parse.lines_max', { max: 200 }) }; }
    default: return { error: inp.why };
  }
}

/**
 * Luật theo lớp (Q-S-1, Q-S-2 chủ chốt): A ⇒ lý do + căn cứ + gõ lại mã khoá; B ⇒ lý do; C ⇒ không bắt buộc. Hiệu lực lùi về trước hôm nay ⇒ lõi đòi lý do ở mọi lớp.
 * @bizcity-role POL GRD
 */
export function editRules(cls: SettingItem['class'], validFrom: string, today: string): { reasonRequired: boolean; basisRequired: boolean; confirmKey: boolean } {
  return { reasonRequired: cls === 'A' || cls === 'B' || validFrom < today, basisRequired: cls === 'A', confirmKey: cls === 'A' };
}

/**
 * Draft of the edit-setting sheet: raw input value, valid-from date, reason and basis fields (doc, article, clause, URL).
 * @bizcity-role CTR UIX
 */
export interface EditDraft { raw: unknown; validFrom: string; reason: string; basis: { doc: string; article: string; clause: string; url: string } }
/**
 * Kiểm cả sheet trước khi gửi ⇒ lỗi theo ô (rỗng = được gửi).
 * @bizcity-role GRD UIX
 */
export function editProblems(item: Pick<SettingItem, 'valueType' | 'class'>, d: EditDraft, today: string, t: ShellT = shellT): Record<string, string> {
  const out: Record<string, string> = {};
  const v = parseSettingInput(item.valueType, d.raw, t); if ('error' in v) out.value = v.error;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.validFrom)) out.validFrom = t('settings.problem.valid_from');
  const r = editRules(item.class, d.validFrom, today);
  if (r.reasonRequired && d.reason.trim().length < 3) out.reason = item.class === 'A' || item.class === 'B' ? t('settings.problem.reason_class', { cls: item.class }) : t('settings.problem.reason_past');
  if (d.reason.length > 500) out.reason = t('settings.problem.reason_max', { max: 500 });
  if (r.basisRequired && !d.basis.doc.trim()) out.basis = t('settings.problem.basis');
  return out;
}

/**
 * Đầu vào core.settings.set từ bản nháp đã kiểm (bậc đơn vị — chi nhánh chờ danh sách chi nhánh).
 * @bizcity-role UIX DAT
 */
export function editInput(key: string, item: Pick<SettingItem, 'valueType'>, d: EditDraft): Record<string, unknown> {
  const v = parseSettingInput(item.valueType, d.raw) as { value: unknown };
  const b = d.basis;
  const basis = b.doc.trim() ? { doc: b.doc.trim(), ...(b.article.trim() ? { article: b.article.trim() } : {}), ...(b.clause.trim() ? { clause: b.clause.trim() } : {}), ...(b.url.trim() ? { url: b.url.trim() } : {}) } : undefined;
  return { key, value: v.value, scope: 'tenant', validFrom: d.validFrom, ...(d.reason.trim() ? { reason: d.reason.trim() } : {}), ...(basis ? { basis } : {}) };
}

/**
 * Lỗi ghi ⇒ câu trong sheet (R-ERROR-UX: câu + cách sửa + mã).
 * @bizcity-role UIX TRS
 */
export function setError(e: unknown, t: ShellT = shellT): { field?: string; message: string } {
  const x = (e ?? {}) as { code?: string; message?: string; requestId?: string; details?: { field?: string } };
  const ma = `${x.code ?? t('settings.set.unknown_code')}${x.requestId ? ` · ${x.requestId}` : ''}`;
  if (x.code === 'PERIOD_LOCKED') return { field: 'validFrom', message: t('settings.set.with_code', { message: x.message ?? t('settings.set.period_locked'), code: ma }) };
  if (x.code === 'FORBIDDEN') return { message: t('settings.set.forbidden_fix', { message: x.message ?? t('settings.set.forbidden'), code: ma }) };
  return { ...(x.details?.field ? { field: x.details.field } : {}), message: t('settings.set.with_code', { message: x.message ?? t('settings.set.failed'), code: ma }) };
}

/**
 * One stored version of a setting from `core.settings.history`: scope, scope id, value, valid-from date, version number, reason, basis, author and time.
 * @bizcity-role CTR POL
 */
export interface SettingVersion { scope: string; scopeId: string; value: unknown; validFrom: string; version: number; reason: string | null; basis: SettingBasis | null; by: string; at: string }
/**
 * Lịch sử (core.settings.history) ⇒ dòng mới nhất trước, đánh dấu "đang áp" (bản hiệu lực ≤ hôm nay mới nhất của từng phạm vi) và "sắp hiệu lực".
 * @bizcity-role UIX POL
 */
export function historyRows(items: SettingVersion[], today: string): (SettingVersion & { mark: 'current' | 'upcoming' | null })[] {
  const sorted = [...items].sort((a, b) => (b.validFrom.localeCompare(a.validFrom)) || (b.version - a.version));
  const cur = new Set<string>();
  return sorted.map((v) => {
    const sc = `${v.scope}:${v.scopeId}`;
    if (v.validFrom > today) return { ...v, mark: 'upcoming' as const };
    if (!cur.has(sc)) { cur.add(sc); return { ...v, mark: 'current' as const }; }
    return { ...v, mark: null };
  });
}
/**
 * Căn cứ ⇒ một dòng ngắn ("TT 99/2025 · Đ4 · K1").
 * @bizcity-role UIX
 */
export const basisText = (b: SettingBasis | null | undefined) => !b ? '—' : [b.doc, b.article ? `Đ${b.article.replace(/^Điều\s*/i, '')}` : null, b.clause ? `K${b.clause.replace(/^Khoản\s*/i, '')}` : null].filter(Boolean).join(' · ');
/**
 * Hôm nay theo giờ Việt Nam (YYYY-MM-DD) — cùng mốc settingsToday của lõi.
 * @bizcity-role FND
 */
export const vnToday = (now = Date.now()) => new Date(now + 7 * 3600_000).toISOString().slice(0, 10);

/**
 * Lỗi đọc ⇒ câu + gợi ý (R-ERROR-UX).
 * @bizcity-role UIX TRS
 */
export function settingsError(e: unknown, t: ShellT = shellT): { message: string; hint?: string; code: string; requestId?: string } {
  const x = (e ?? {}) as { code?: string; message?: string; requestId?: string };
  const rid = x.requestId ? { requestId: x.requestId } : {};
  if (x.code === 'FORBIDDEN') return { message: t('settings.err.forbidden'), hint: t('settings.err.forbidden_hint'), code: 'FORBIDDEN', ...rid };
  if (x.code === 'NOT_FOUND' || x.code === 'UNKNOWN_ACTION') return { message: t('settings.err.not_mounted'), hint: t('settings.err.not_mounted_hint'), code: x.code };
  return { message: x.message ?? t('settings.err.read_failed'), code: x.code ?? 'INTERNAL_ERROR', ...rid };
}
