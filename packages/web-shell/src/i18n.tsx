// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — ngữ cảnh ngôn ngữ cho thành phần web-shell.
/**
 *   <I18nProvider call={call}>…</I18nProvider>      nạp `core.i18n.catalog` (GET /api/v1/i18n) MỘT lần; được ⇒ đổi ngôn ngữ + gộp bộ chuỗi máy chủ
 *                                                    (`t('ns:khoá')`); lỗi ⇒ giữ tiếng Việt, không báo lỗi (chữ giao diện không phải nơi làm người dùng lo).
 *   <I18nProvider locale="en">…</I18nProvider>      chọn ngôn ngữ ngay với bộ chuỗi có sẵn trong gói (render máy chủ / test).
 *   const { t, locale } = useT();                   dùng được KHÔNG cần provider (mặc định tiếng Việt) ⇒ màn cũ không đổi.
 * Ban đầu luôn là tiếng Việt có sẵn ⇒ màn không bao giờ trắng chữ trong lúc chờ máy chủ.
 */
import { createContext, createElement, useContext, useEffect, useMemo, useState, type ReactElement, type ReactNode } from 'react';
import { SHELL_MESSAGES, SHELL_NS } from './shell-messages.js';
import { isShellLocale, makeT, SHELL_CATALOGS, shellT, type ShellCatalogs, type ShellLocale, type ShellT } from './i18n-core.js';

export { makeT, shellT, isShellLocale, SHELL_CATALOGS, SHELL_LOCALES, type ShellT, type ShellLocale, type ShellCatalogs } from './i18n-core.js';

/** Bộ chuỗi đã chọn: ngôn ngữ + toàn bộ vùng tên. */
export interface ShellCatalogState { locale: ShellLocale; catalogs: ShellCatalogs }
type Call = (actionId: string, input: Record<string, unknown>) => Promise<any>;

const Ctx = createContext<{ locale: ShellLocale; t: ShellT }>({ locale: 'vi', t: shellT });

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — nạp bộ chuỗi máy chủ (hàm không React, test được); lỗi / phong bì lạ ⇒ null (giữ tiếng Việt)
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

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — I18nProvider: khởi đầu tiếng Việt; có `call` ⇒ hỏi máy chủ một lần
export function I18nProvider({ call, locale, initial, children }: { call?: Call; locale?: ShellLocale; initial?: ShellCatalogState; children?: ReactNode }): ReactElement {
  const [st, setSt] = useState<ShellCatalogState>(() => initial ?? { locale: isShellLocale(locale) ? locale : 'vi', catalogs: SHELL_CATALOGS });
  useEffect(() => {
    if (!call || initial) return;
    let live = true;
    void loadShellCatalog(call, locale).then((r) => { if (live && r) setSt(r); });
    return () => { live = false; };
  }, [locale]); // eslint-disable-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ locale: st.locale, t: makeT(st.locale, st.catalogs) }), [st]);
  return createElement(Ctx.Provider, { value }, children);
}

/** `{ t, locale }` của provider gần nhất; không có provider ⇒ tiếng Việt. */
export function useT(): { t: ShellT; locale: ShellLocale } {
  return useContext(Ctx);
}
