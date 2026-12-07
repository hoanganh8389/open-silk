// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — phần THUẦN của i18n web-shell (không React): makeT + bộ chuỗi mặc định tiếng Việt.
//   Module thuần (model, field-kinds, extension-model, saved-views-model, action-client) nhận `t` qua tham số, mặc định `shellT` (tiếng Việt) ⇒
//   lời gọi cũ và test cũ ra đúng câu như trước. Web-shell không import @bizcity/platform: khuôn tham số `{tên}` chép theo core/i18n.ts.
import { SHELL_MESSAGES, SHELL_NS } from './shell-messages.js';

export type ShellLocale = 'vi' | 'en';
export const SHELL_LOCALES: readonly ShellLocale[] = ['vi', 'en'];
export const isShellLocale = (x: unknown): x is ShellLocale => x === 'vi' || x === 'en';

/** Hàm dịch: `t('khoá')` (vùng tên `shell`) hoặc `t('vùng:khoá')` (vùng tên nạp từ máy chủ). */
export type ShellT = (key: string, params?: Record<string, string | number>) => string;
/** ngôn ngữ ⇒ vùng tên ⇒ khoá ⇒ chuỗi. */
export type ShellCatalogs = Partial<Record<string, Record<string, Record<string, string>>>>;

/** Bộ chuỗi có sẵn trong gói (không cần máy chủ). */
export const SHELL_CATALOGS: ShellCatalogs = { vi: { [SHELL_NS]: SHELL_MESSAGES.vi }, en: { [SHELL_NS]: SHELL_MESSAGES.en } };

const PARAM_RE = /\{([a-zA-Z_][a-zA-Z0-9_]*)\}/g;

// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — makeT: chuỗi theo ngôn ngữ ⇒ lùi về tiếng Việt ⇒ lùi về chính khoá; tham số thiếu giữ `{tên}`
export function makeT(locale: string, catalogs: ShellCatalogs = SHELL_CATALOGS): ShellT {
  return (id, p = {}) => {
    const i = id.indexOf(':');
    const ns = i > 0 ? id.slice(0, i) : SHELL_NS;
    const key = i > 0 ? id.slice(i + 1) : id;
    const raw = catalogs[locale]?.[ns]?.[key] ?? catalogs.vi?.[ns]?.[key] ?? id;
    return raw.replace(PARAM_RE, (m, name: string) => (p[name] === undefined ? m : String(p[name])));
  };
}

/** Hàm dịch tiếng Việt mặc định (không có provider / module thuần). */
export const shellT: ShellT = makeT('vi');
