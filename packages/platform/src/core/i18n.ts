// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:56 PM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-1 — nền đa ngôn ngữ ở lõi (đánh giá độ trưởng thành 2026-12-02: i18n mức 0; chủ duyệt làm).
/**
 * ĐA NGÔN NGỮ — nền cho app / web-shell; tiếng Việt là ngôn ngữ NGUỒN (bắt buộc), ngôn ngữ khác là bản dịch tuỳ chọn.
 *
 *   defineMessages(ns, { vi, en? })     khai bộ chuỗi của một vùng tên (`core`, `<module>`). Kiểm lúc khai: khoá đúng khuôn; bản dịch chỉ có khoá
 *                                        của bản tiếng Việt và dùng ĐÚNG bộ tham số `{tên}` như bản tiếng Việt (dịch sai tham số ⇒ lỗi ngay).
 *   t(locale, 'ns:khoá', params?)        chuỗi theo ngôn ngữ; thiếu bản dịch ⇒ tiếng Việt; thiếu cả hai ⇒ chính khoá (không vỡ màn). Tham số thiếu giữ `{tên}`.
 *   resolveLocale({ requested, user, tenant, acceptLanguage })   chọn ngôn ngữ: tham số ⇒ tuỳ chọn người (bizcity.ui.locale) ⇒ cài đặt đơn vị
 *                                        (bizcity.ui.locale) ⇒ Accept-Language ⇒ 'vi'. Chỉ nhận ngôn ngữ trong LOCALES.
 *   formatDecimal(locale, "1234567.5")   số / tiền bằng thao tác CHUỖI (không Number — R-MONEY): vi "1.234.567,5", en "1,234,567.5".
 *   formatDate(locale, "2026-12-02")     "02/12/2026" ở cả vi và en (Q-I18N-2: sổ sách Việt Nam, tránh nhầm MM/DD kiểu Mỹ).
 *   core.i18n.catalog  GET /api/v1/i18n?locale=&ns=   bộ chuỗi đã chọn ngôn ngữ (đã lùi về tiếng Việt cho khoá chưa dịch) để web-shell nạp.
 * Chưa làm ở bản này: chuyển chuỗi đang viết thẳng trong mã / thông báo lỗi sang khoá — làm dần theo màn.
 */
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import type { Db } from '../db/client.js';
import { getSetting, registerCoreSetting } from './settings.js';
import { registerUserMetaKeys } from './user-meta.js';

/**
 * Supported UI locales: `vi` (source language) and `en`.
 * @bizcity-role UIX CTR
 */
export const LOCALES = ['vi', 'en'] as const;
/**
 * Supported UI locale code, one of `LOCALES`.
 * @bizcity-role CTR UIX
 */
export type Locale = (typeof LOCALES)[number];
/**
 * Settings and user-meta key (`bizcity.ui.locale`) holding the preferred UI locale, defaulting to `vi`.
 * @bizcity-role UIX
 */
export const LOCALE_KEY = 'bizcity.ui.locale';
const isLocale = (x: unknown): x is Locale => typeof x === 'string' && (LOCALES as readonly string[]).includes(x);

registerCoreSetting({ key: LOCALE_KEY, owner: 'core', scopes: ['tenant'], storage: 'setting_values', default: '"vi"', class: 'C', permission: 'settings:write', valueType: `enum(${LOCALES.join('|')})`, label: 'Ngôn ngữ mặc định của đơn vị' });
registerUserMetaKeys('bizcity', [{ key: LOCALE_KEY, label: 'Ngôn ngữ', type: 'enum', values: [...LOCALES] }]);

type Catalog = Record<string, string>;
const NS_RE = /^[a-z][a-z0-9-]{0,39}$/;
const KEY_RE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const PARAM_RE = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;
const catalogs = new Map<string, Partial<Record<Locale, Catalog>>>();
const params = (s: string): string[] => [...new Set([...s.matchAll(PARAM_RE)].map((m) => m[1]!))].sort();

/**
 * Register a namespace's UI message catalog per locale; requires a Vietnamese catalog and throws if the namespace, locales or messages are invalid.
 * @bizcity-role UIX GRD
 */
export function defineMessages(ns: string, cat: { vi: Catalog } & Partial<Record<Locale, Catalog>>): void {
  const bad = messageErrors(ns, cat); // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — tách phần kiểm để defineModule kiểm trước khi đăng ký (đóng góp)
  if (bad.length) throw new Error(`defineMessages ${ns}: ${bad.join('; ')}`);
  const cur = catalogs.get(ns) ?? {};
  for (const loc of LOCALES) if (cat[loc]) cur[loc] = { ...(cur[loc] ?? {}), ...cat[loc] };
  catalogs.set(ns, cur);
}

/**
 * Problems with a message catalog (empty = valid): namespace shape, missing Vietnamese source, unsupported locale, bad key, empty text,
 * a translation key absent from Vietnamese, or translation params that differ from the Vietnamese source. Registers nothing.
 * @bizcity-role GRD UIX
 */
export function messageErrors(ns: string, cat: Partial<Record<Locale, Catalog>>): string[] {
  const bad: string[] = [];
  if (!NS_RE.test(ns)) bad.push(`vùng tên "${ns}" sai khuôn`);
  if (!cat.vi || typeof cat.vi !== 'object') bad.push('thiếu bản tiếng Việt (ngôn ngữ nguồn)');
  for (const [loc, msgs] of Object.entries(cat)) {
    if (!isLocale(loc)) { bad.push(`ngôn ngữ "${loc}" chưa hỗ trợ (${LOCALES.join(', ')})`); continue; }
    for (const [k, v] of Object.entries(msgs ?? {})) {
      if (!KEY_RE.test(k)) bad.push(`${loc}:${k} khoá sai khuôn`);
      if (typeof v !== 'string' || !v.trim()) bad.push(`${loc}:${k} rỗng`);
      if (loc !== 'vi') {
        const src = cat.vi?.[k];
        if (src === undefined) bad.push(`${loc}:${k} không có trong bản tiếng Việt`);
        else if (params(src).join(',') !== params(v).join(',')) bad.push(`${loc}:${k} tham số {${params(v).join(', ')}} khác bản tiếng Việt {${params(src).join(', ')}}`);
      }
    }
  }
  return bad;
}

/**
 * Translate a `<namespace>:<key>` message id for a locale, falling back to Vietnamese then to the id itself, and substitute `{param}` placeholders.
 * @bizcity-role UIX
 */
export function t(locale: Locale, id: string, p: Record<string, string | number> = {}): string {
  const i = id.indexOf(':');
  const ns = i > 0 ? id.slice(0, i) : ''; const key = i > 0 ? id.slice(i + 1) : id;
  const c = catalogs.get(ns);
  const raw = c?.[locale]?.[key] ?? c?.vi?.[key] ?? id;
  return raw.replace(PARAM_RE, (m, name: string) => (p[name] === undefined ? m : String(p[name])));
}

/**
 * Chọn ngôn ngữ (hàm thuần). `acceptLanguage` dạng chuẩn HTTP ("en-US,en;q=0.9,vi;q=0.8").
 * @bizcity-role UIX FND
 */
export function resolveLocale(a: { requested?: unknown; user?: unknown; tenant?: unknown; acceptLanguage?: string }): Locale {
  for (const x of [a.requested, a.user, a.tenant]) if (isLocale(x)) return x;
  const prefs = (a.acceptLanguage ?? '').split(',').map((s) => { const [tag, q] = s.trim().split(';q='); return { l: (tag ?? '').toLowerCase().split('-')[0]!, q: q ? Number(q) : 1 }; })
    .filter((x) => x.l && Number.isFinite(x.q)).sort((x, y) => y.q - x.q);
  for (const p of prefs) if (isLocale(p.l)) return p.l;
  return 'vi';
}

// [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — nhãn khai báo dịch được: `labelKey` dạng `<vùng tên>:<khoá>` cạnh `label` (Q-I18N-1) (đóng góp)
/**
 * True when `id` has the `<namespace>:<key>` shape used by `t()` and by `labelKey` on entity fields, entities, screens and menus.
 * @bizcity-role GRD UIX
 */
export function isMessageId(id: unknown): id is string {
  if (typeof id !== 'string') return false;
  const i = id.indexOf(':');
  return i > 0 && NS_RE.test(id.slice(0, i)) && KEY_RE.test(id.slice(i + 1));
}
/**
 * Label to show for `locale`: `vi` always gets the declared `label` (Vietnamese is the source, old apps unchanged);
 * another locale gets that locale's message for `labelKey` when the catalog has it, else the declared `label`.
 * @bizcity-role UIX
 */
export function translateLabel(locale: Locale, labelKey: string | undefined, label: string): string {
  if (!labelKey || locale === 'vi') return label;
  const i = labelKey.indexOf(':');
  return (i > 0 ? catalogs.get(labelKey.slice(0, i))?.[locale]?.[labelKey.slice(i + 1)] : undefined) ?? label;
}
/**
 * Locale of the caller of an action: the user's `bizcity.ui.locale`, then the tenant setting, then `vi` (same order as `core.i18n.catalog`).
 * A caller that is not a person (API key) or has no tenant skips that step.
 * @bizcity-role UIX
 */
export async function callerLocale(ctx: { userMeta: { get(key: string): Promise<unknown> }; data: { tx: unknown }; tenant?: { id: string } }, requested?: unknown): Promise<{ locale: Locale; source: 'requested' | 'user' | 'tenant' | 'default' }> {
  let user: unknown;
  try { user = await ctx.userMeta.get(LOCALE_KEY); } catch { user = undefined; } // nuot-loi: khoá API / phiên không phải người ⇒ không có tuỳ chọn cá nhân
  let tenant: unknown;
  if (ctx.tenant?.id) { const tr = await getSetting(ctx.data.tx as Db, ctx.tenant.id, LOCALE_KEY); tenant = tr.source === 'default' ? undefined : tr.value; } // chưa đặt ở đơn vị ⇒ mặc định quyết
  const locale = resolveLocale({ requested, user, tenant });
  const source = isLocale(requested) ? 'requested' : isLocale(user) ? 'user' : isLocale(tenant) ? 'tenant' : 'default';
  return { locale, source };
}

const DEC_RE = /^(-?)(\d+)(?:\.(\d+))?$/;
/**
 * Số thập phân (chuỗi hoặc số nguyên) ⇒ chữ theo ngôn ngữ. Không qua Number. Sai khuôn ⇒ trả nguyên chuỗi.
 * @bizcity-role FND UIX
 */
export function formatDecimal(locale: Locale, v: string | number | bigint): string {
  if (typeof v === 'number' && !Number.isSafeInteger(v)) throw new Error('formatDecimal: số có phần lẻ phải là chuỗi (R-MONEY)');
  const s = String(v).trim();
  const m = DEC_RE.exec(s);
  if (!m) return s;
  const [group, dec] = locale === 'vi' ? ['.', ','] : [',', '.'];
  const int = m[2]!.replace(/^0+(?=\d)/, '').replace(/\B(?=(\d{3})+(?!\d))/g, group);
  return `${m[1]}${int}${m[3] !== undefined ? dec + m[3] : ''}`;
}
/**
 * Ngày YYYY-MM-DD ⇒ DD/MM/YYYY ở mọi ngôn ngữ (Q-I18N-2). Sai khuôn ⇒ trả nguyên.
 * @bizcity-role FND UIX
 */
// [2026-12-19 12:30 AM Võ Hoàng] PHASE-008 VFER-017 — Q-I18N-2: en cũng DD/MM/YYYY như web-shell (trước: en giữ ISO); tham số locale giữ để không phá chữ ký (đóng góp)
export function formatDate(_locale: Locale, d: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d);
  if (!m) return d;
  return `${m[3]}/${m[2]}/${m[1]}`;
}

// Chuỗi dùng chung của khung giao diện (bốn trạng thái, nút cơ bản) — web-shell nạp qua core.i18n.catalog
defineMessages('core', {
  vi: { 'action.save': 'Lưu', 'action.cancel': 'Huỷ', 'action.delete': 'Xoá', 'action.retry': 'Thử lại', 'state.loading': 'Đang tải…', 'state.empty': 'Chưa có dữ liệu',
    'state.error': 'Có lỗi: {message}', 'state.forbidden': 'Bạn không có quyền xem mục này', 'list.more': 'Còn {count} dòng nữa' },
  en: { 'action.save': 'Save', 'action.cancel': 'Cancel', 'action.delete': 'Delete', 'action.retry': 'Retry', 'state.loading': 'Loading…', 'state.empty': 'No data yet',
    'state.error': 'Error: {message}', 'state.forbidden': 'You do not have permission to view this', 'list.more': '{count} more rows' },
});

// [2026-12-21 08:31 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — shared with `core.workspace.labels`
/**
 * Registered messages of a locale, by namespace; a key without a translation falls back to Vietnamese. `want` null = every namespace.
 * @bizcity-role UIX
 */
export function messagesOf(locale: Locale, want: ReadonlySet<string> | null): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const [name, c] of catalogs) if (!want || want.has(name)) out[name] = { ...(c.vi ?? {}), ...(c[locale] ?? {}) };
  return out;
}
/**
 * Action `core.i18n.catalog` (`GET /api/v1/i18n`) returning UI message catalogs for the resolved locale (requested, user, tenant or default) and namespaces.
 * @bizcity-role UIX
 */
export const i18nCatalogAction = defineAction({
  id: 'core.i18n.catalog', title: 'Bộ chuỗi giao diện theo ngôn ngữ', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ locale: z.enum(LOCALES).optional(), ns: z.union([z.string(), z.array(z.string())]).optional() }),
  output: z.object({ locale: z.enum(LOCALES), source: z.enum(['requested', 'user', 'tenant', 'default']), messages: z.record(z.string(), z.record(z.string(), z.string())) }),
  expose: { http: { method: 'GET', path: '/api/v1/i18n' }, mcp: false, ai: 'read' },
  async handler(ctx, { locale, ns }) {
    const { locale: chosen, source } = await callerLocale(ctx, locale); // [2026-12-19 12:20 AM Võ Hoàng] PHASE-008 VFER-014 — cùng một cách chọn ngôn ngữ với core.meta.* (đóng góp)
    const want = ns === undefined ? null : new Set(Array.isArray(ns) ? ns : ns.split(','));
    return { locale: chosen, source, messages: messagesOf(chosen, want) };
  },
});
/**
 * List of i18n actions to register with the runtime (currently `core.i18n.catalog`).
 * @bizcity-role UIX RNT
 */
export const I18N_ACTIONS: readonly AnyActionDef[] = [i18nCatalogAction] as AnyActionDef[];
