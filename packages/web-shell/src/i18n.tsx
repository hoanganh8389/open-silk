// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — ngữ cảnh ngôn ngữ cho thành phần web-shell.
/**
 *   <I18nProvider call={call}>…</I18nProvider>      nạp `core.i18n.catalog` (GET /api/v1/i18n) MỘT lần; được ⇒ đổi ngôn ngữ + gộp bộ chuỗi máy chủ
 *                                                    (`t('ns:khoá')`); lỗi ⇒ giữ tiếng Việt, không báo lỗi (chữ giao diện không phải nơi làm người dùng lo).
 *   <I18nProvider locale="en">…</I18nProvider>      chọn ngôn ngữ ngay với bộ chuỗi có sẵn trong gói (render máy chủ / test).
 *   const { t, locale } = useT();                   dùng được KHÔNG cần provider (mặc định tiếng Việt) ⇒ màn cũ không đổi.
 * Ban đầu luôn là tiếng Việt có sẵn ⇒ màn không bao giờ trắng chữ trong lúc chờ máy chủ.
 */
import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactElement, type ReactNode } from 'react';
import { SHELL_MESSAGES, SHELL_NS } from './shell-messages.js';
import { intlLocale, type FormatOptions } from './format.js';
import { isShellLocale, makeT, SHELL_CATALOGS, SHELL_LOCALES, shellT, type ShellCatalogs, type ShellLocale, type ShellT } from './i18n-core.js';

export { makeT, shellT, isShellLocale, SHELL_CATALOGS, SHELL_LOCALES, type ShellT, type ShellLocale, type ShellCatalogs } from './i18n-core.js';

/**
 * Bộ chuỗi đã chọn: ngôn ngữ + toàn bộ vùng tên.
 * @bizcity-role CTR UIX
 */
export interface ShellCatalogState { locale: ShellLocale; catalogs: ShellCatalogs }
type Call = (actionId: string, input: Record<string, unknown>) => Promise<any>;

const Ctx = createContext<{ locale: ShellLocale; t: ShellT }>({ locale: 'vi', t: shellT });
// [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — múi giờ của đơn vị theo ngữ cảnh (FormatProvider); locale số lấy từ ngôn ngữ của I18nProvider (đóng góp)
const TzCtx = createContext<string | undefined>(undefined);
// Có I18nProvider bên ngoài hay không: không có ⇒ useFormat trả {} (màn cũ y như trước)
const HasI18n = createContext(false);
// [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 — đổi ngôn ngữ ngay trên màn: hàm đổi của provider gần nhất; không có provider ⇒ không làm gì (đóng góp)
const SetLocaleCtx = createContext<(next: ShellLocale) => Promise<void>>(async () => undefined);
/** Khoá tuỳ chọn cá nhân lưu ngôn ngữ (cùng khoá `LOCALE_KEY` của lõi, `core.me.meta.set`). */
const LOCALE_KEY = 'bizcity.ui.locale';

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — nạp bộ chuỗi máy chủ (hàm không React, test được); lỗi / phong bì lạ ⇒ null (giữ tiếng Việt)
/**
 * Fetch message catalogs via `core.i18n.catalog` and merge them over the built-in shell strings, returning null when the call fails or the response is invalid.
 * @bizcity-role UIX DAT
 */
export async function loadShellCatalog(call: Call, locale?: ShellLocale): Promise<ShellCatalogState | null> {
  let r: any;
  try { r = await call('core.i18n.catalog', locale ? { locale } : {}); } catch { return null; } // nuot-loi: không nạp được bộ chuỗi ⇒ giữ tiếng Việt có sẵn
  const d = r && typeof r === 'object' && 'messages' in r ? r : r?.data;
  if (!d || !isShellLocale(d.locale) || !d.messages || typeof d.messages !== 'object') return null;
  const server = d.messages as Record<string, Record<string, string>>;
  const loc: ShellLocale = d.locale;
  const local = SHELL_MESSAGES[loc];
  const catalogs: ShellCatalogs = {
    ...SHELL_CATALOGS,
    [loc]: { ...server, [SHELL_NS]: { ...local, ...(server[SHELL_NS] ?? {}) } },
  };
  return { locale: loc, catalogs };
}

// [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 — lưu lựa chọn của người rồi nạp bộ chuỗi của ngôn ngữ mới (hàm không React, test được) (đóng góp)
/**
 * Switch the UI language: store it as the caller's personal preference (`core.me.meta.set` with key `bizcity.ui.locale`),
 * then load that language's catalogs via `loadShellCatalog`. Not saved (API key, offline) still switches; returns null when the
 * catalog cannot be loaded, so the caller keeps the built-in strings. An unknown language returns null without calling anything.
 * @bizcity-role UIX DAT
 */
export async function switchLocale(call: Call, next: ShellLocale): Promise<ShellCatalogState | null> {
  if (!isShellLocale(next)) return null;
  try { await call('core.me.meta.set', { key: LOCALE_KEY, value: next }); } catch { /* nuot-loi: không lưu được tuỳ chọn (khoá API, mất mạng) ⇒ vẫn đổi trên màn này */ }
  return loadShellCatalog(call, next);
}

/**
 * Set `<html lang>` to the UI language (screen readers, hyphenation, browser translation); does nothing without a document.
 * @bizcity-role UIX
 */
export function applyHtmlLang(locale: ShellLocale, doc: { documentElement?: { lang: string } } | undefined = typeof document === 'undefined' ? undefined : document): void {
  if (doc?.documentElement) doc.documentElement.lang = locale;
}

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — I18nProvider: khởi đầu tiếng Việt; có `call` ⇒ hỏi máy chủ một lần
/**
 * React provider that supplies `{ t, locale }` to `useT` (and the number locale to `useFormat`), starting from built-in catalogs and loading the server catalog via `core.i18n.catalog` when `call` is given.
 * @bizcity-role UIX
 */
export function I18nProvider({ call, locale, initial, children }: { call?: Call; locale?: ShellLocale; initial?: ShellCatalogState; children?: ReactNode }): ReactElement {
  const [st, setSt] = useState<ShellCatalogState>(() => initial ?? { locale: isShellLocale(locale) ? locale : 'vi', catalogs: SHELL_CATALOGS });
  useEffect(() => {
    if (!call || initial) return;
    let live = true;
    void loadShellCatalog(call, locale).then((r) => { if (live && r) setSt(r); });
    return () => { live = false; };
  }, [locale]); // eslint-disable-line react-hooks/exhaustive-deps
  // [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 — setLocale: đổi ngay bằng bộ chuỗi có sẵn, rồi lưu + nạp bộ chuỗi máy chủ; lần đổi sau thắng lần trước; <html lang> theo ngôn ngữ (đóng góp)
  const seq = useRef(0);
  const setLocale = useCallback(async (next: ShellLocale) => {
    if (!isShellLocale(next)) return;
    const mine = ++seq.current;
    setSt((s) => ({ locale: next, catalogs: s.catalogs }));
    const r = call ? await switchLocale(call, next) : null;
    if (r && mine === seq.current) setSt(r);
  }, [call]);
  useEffect(() => applyHtmlLang(st.locale), [st.locale]);
  const value = useMemo(() => ({ locale: st.locale, t: makeT(st.locale, st.catalogs) }), [st]);
  return createElement(Ctx.Provider, { value }, createElement(SetLocaleCtx.Provider, { value: setLocale }, createElement(HasI18n.Provider, { value: true }, children)));
}

/**
 * `{ t, locale }` của provider gần nhất; không có provider ⇒ tiếng Việt.
 * @bizcity-role UIX
 */
export function useT(): { t: ShellT; locale: ShellLocale } {
  return useContext(Ctx);
}

// [2026-12-19 02:07 AM Võ Hoàng] PHASE-008 VFER-015 — useLocale + LocaleSwitch: đổi ngôn ngữ không tải lại trang (đóng góp)
/**
 * Current UI language and `setLocale` of the nearest `I18nProvider`: switches at once, saves the personal preference and loads
 * the server catalog. Without a provider: Vietnamese and a no-op `setLocale`.
 * @bizcity-role UIX
 */
export function useLocale(): { locale: ShellLocale; setLocale: (next: ShellLocale) => Promise<void> } {
  const { locale } = useContext(Ctx);
  const setLocale = useContext(SetLocaleCtx);
  return useMemo(() => ({ locale, setLocale }), [locale, setLocale]);
}

/**
 * Language picker (`<select>`) bound to `useLocale`; each option shows the language's own name (`shell:locale.<code>`).
 * @bizcity-role UIX
 */
export function LocaleSwitch({ className }: { className?: string }): ReactElement {
  const { t } = useT();
  const { locale, setLocale } = useLocale();
  return createElement('select', {
    className: ['bz-locale-switch', className].filter(Boolean).join(' '), value: locale, 'aria-label': t('locale.label'),
    onChange: (e: { target: { value: string } }) => { if (isShellLocale(e.target.value)) void setLocale(e.target.value); },
  }, SHELL_LOCALES.map((l) => createElement('option', { key: l, value: l, lang: l }, t(`locale.${l}`))));
}

// [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — useFormat: locale số theo ngôn ngữ đang chọn; `own` (prop `format` của thành phần) đè lên ngữ cảnh (đóng góp)
/**
 * Format options for the nearest `I18nProvider`: number locale from the chosen UI language and the unit time zone.
 * A component's own `format` prop (`own`) wins field by field; with no provider and no `own` ⇒ `{}` (vi-VN, Asia/Ho_Chi_Minh).
 * Dates keep dd/MM/yyyy in every language; only numbers and money follow the language.
 * @bizcity-role UIX FND
 */
export function useFormat(own?: FormatOptions): FormatOptions {
  const { locale } = useContext(Ctx);
  const has = useContext(HasI18n);
  const timeZone = useContext(TzCtx);
  return useMemo(() => {
    const ctx: FormatOptions = { ...(has ? { locale: intlLocale(locale) } : {}), ...(timeZone ? { timeZone } : {}) };
    return own ? { ...ctx, ...own } : ctx;
  }, [has, locale, timeZone, own?.locale, own?.timeZone]); // eslint-disable-line react-hooks/exhaustive-deps
}

// [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — FormatProvider: múi giờ hiển thị của đơn vị cho mọi thành phần bên trong (đóng góp)
/**
 * Supplies the unit time zone (e.g. `Asia/Ho_Chi_Minh`) to `useFormat` for every component inside; the number locale still comes from `I18nProvider`.
 * @bizcity-role UIX FND
 */
export function FormatProvider({ timeZone, children }: { timeZone?: string; children?: ReactNode }): ReactElement {
  return createElement(TzCtx.Provider, { value: timeZone }, children);
}
