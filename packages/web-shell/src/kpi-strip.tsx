// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-10 06:26 PM Johnny Chu - Chu Hoàng Anh] S046-9 #597 — KpiStrip: dải thẻ số liệu đầu màn danh sách, chỉ VẼ (màn đã có số từ truy vấn của mình).
//   Chuyển từ open-ketoan KpiCards (14 tệp, quyết định Q046-17): cùng props; react-router ⇒ href + onNavigate (Q-UI-3), lucide ⇒ ký tự,
//   chữ qua i18n `shell` (kpi.*), CSS chỉ token. Khác `dashboard` KpiCard: thẻ đó tự gọi action lấy số.
import { useState, type MouseEvent as RMouseEvent, type ReactElement, type ReactNode } from 'react';
import { useFormat, useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { money, type FormatOptions } from './format.js';

/**
 * Tone of a KPI card: `bad`, `warn`, `ok` or `info`.
 * @bizcity-role CTR UIX
 */
export type KpiTone = 'bad' | 'warn' | 'ok' | 'info';

/**
 * KPI card: key, label, numeric value (`null` while loading), tone, icon, optional `href` or `onClick`, hover hint and money formatting flag.
 * @bizcity-role CTR UIX
 */
export interface KpiStripItem {
  key: string;
  label: string;
  /** null / undefined ⇒ đang tải ("…"). */
  value: number | null | undefined;
  /** Mức: bad đỏ (số khác 0 tô đỏ), warn cam, ok mặc định, info xanh. */
  tone?: KpiTone;
  icon?: ReactNode;
  /** Bấm ⇒ mở đường này (thẻ là liên kết); có `onNavigate` thì app tự điều hướng. */
  href?: string;
  /** Bấm ⇒ màn tự làm (vd lọc danh sách). Không có href lẫn onClick ⇒ thẻ không bấm được. */
  onClick?: () => void;
  /** Chữ rê chuột. */
  hint?: string;
  /** Số tiền: định dạng tiền của lõi. */
  money?: boolean;
  /** Dòng nhỏ dưới số. */
  sub?: string;
}

/**
 * Props of `KpiStrip`: `items`, computation time `at`, `onNavigate` for in-app links, collapse `storageKey` and `format`.
 * @bizcity-role CTR UIX
 */
export interface KpiStripProps {
  items: KpiStripItem[];
  /** Giờ tính số — hiện ở mỗi thẻ. */
  at?: string | number | Date | null;
  /** App điều hướng trong trang (router của app); không có ⇒ trình duyệt mở href như liên kết thường. */
  onNavigate?: (href: string) => void;
  /** Khoá localStorage nhớ "thu gọn" theo máy. App đã có dữ liệu cũ truyền khoá cũ (open-ketoan: `ketoan.kpi.gon`). */
  storageKey?: string;
  format?: FormatOptions;
}

/**
 * Default `localStorage` key (`bz.kpi.collapsed`) remembering whether the KPI strip is collapsed.
 * @bizcity-role CTR UIX
 */
export const KPI_DEFAULT_KEY = 'bz.kpi.collapsed';

const readFlag = (key: string): boolean => { try { return typeof window !== 'undefined' && window.localStorage.getItem(key) === '1'; } catch { return false; } };
const writeFlag = (key: string, on: boolean): void => { try { window.localStorage.setItem(key, on ? '1' : '0'); } catch { /* bộ nhớ máy bị chặn: chỉ nhớ trong phiên */ } };

/**
 * Số hiện trên thẻ (thuần, có test).
 * @bizcity-role UIX FND
 */
export function kpiValueText(it: Pick<KpiStripItem, 'value' | 'money'>, format?: FormatOptions): string {
  if (it.value === null || it.value === undefined) return '…';
  if (it.money) return money(it.value, { ...format, blankZero: false });
  return it.value.toLocaleString(format?.locale ?? 'vi-VN', { maximumFractionDigits: 0 });
}

/**
 * Giờ:phút tính số (thuần, có test).
 * @bizcity-role UIX FND
 */
export function kpiTimeText(at: KpiStripProps['at'], format?: FormatOptions): string | null {
  if (at === null || at === undefined || at === '') return null;
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return null;
  return new Intl.DateTimeFormat(format?.locale ?? 'vi-VN', { hour: '2-digit', minute: '2-digit', timeZone: format?.timeZone ?? 'Asia/Ho_Chi_Minh' }).format(d);
}

/**
 * Row of KPI cards with tone colours, values, computation time and links or click handlers, collapsible with the state remembered per device.
 * @bizcity-role UIX
 */
export function KpiStrip({ items, at, onNavigate, storageKey = KPI_DEFAULT_KEY, format: own }: KpiStripProps) {
  const { t } = useT();
  // [2026-12-18 11:55 PM Võ Hoàng] PHASE-008 VFER-017 — không truyền `format` ⇒ lấy locale số / múi giờ từ I18nProvider (đóng góp)
  const format = useFormat(own);
  const [collapsed, setCollapsed] = useState(() => readFlag(storageKey));
  const flip = () => setCollapsed((v) => { writeFlag(storageKey, !v); return !v; });
  const time = kpiTimeText(at, format);
  const go = (href: string) => (e: RMouseEvent<HTMLAnchorElement>) => {
    if (!onNavigate || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onNavigate(href);
  };
  return <div className={collapsed ? 'bz-kpi bz-kpi-collapsed' : 'bz-kpi'}>
    {!collapsed && items.map((k) => {
      const tone = k.tone ?? 'ok';
      const body = <>
        {k.icon && <span className={`bz-kpi-ic bz-kpi-${tone}`} aria-hidden="true">{k.icon}</span>}
        <span className="bz-kpi-tx">
          <small>{k.label}</small>
          <b className={tone === 'bad' && k.value ? 'bz-kpi-bad' : undefined}>{kpiValueText(k, format)}</b>
          {k.sub && <em>{k.sub}</em>}
        </span>
        {time && <span className="bz-kpi-time" title={t('kpi.as_of')}><span aria-hidden="true">◷</span> {time}</span>}
      </>;
      const cls = `bz-kpi-card bz-kpi-${tone}`;
      return k.href
        ? <a key={k.key} className={cls} href={k.href} title={k.hint} onClick={go(k.href)}>{body}</a>
        : <button key={k.key} type="button" className={cls} title={k.hint} onClick={k.onClick} disabled={!k.onClick}>{body}</button>;
    })}
    <button type="button" className="bz-kpi-toggle" aria-expanded={!collapsed} title={collapsed ? t('kpi.expand') : t('kpi.collapse')} aria-label={collapsed ? t('kpi.expand') : t('kpi.collapse')} onClick={flip}>
      <span aria-hidden="true">{collapsed ? '▾' : '▴'}</span>
    </button>
  </div>;
}

/**
 * Token-only CSS for the KPI strip and its cards (`.bz-kpi*` classes).
 * @bizcity-role UIX
 */
export const KPI_STRIP_CSS = `
.bz-kpi{position:relative;display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:var(--space-2);margin-bottom:var(--space-2)}
.bz-kpi-collapsed{display:flex;justify-content:center;margin-bottom:var(--space-1)}
.bz-kpi-card{display:flex;align-items:center;gap:var(--space-3);min-width:0;padding:var(--space-2) var(--space-3);border:1px solid var(--border);border-left:4px solid var(--primary);border-radius:var(--radius);background:var(--card);color:var(--foreground);text-align:left;text-decoration:none;font:inherit;cursor:pointer}
.bz-kpi-card:hover{box-shadow:var(--shadow)}
.bz-kpi-card:disabled{cursor:default;box-shadow:none}
.bz-kpi-card.bz-kpi-bad{border-left-color:var(--destructive)}
.bz-kpi-card.bz-kpi-warn{border-left-color:var(--warning)}
.bz-kpi-card.bz-kpi-info{border-left-color:var(--info)}
.bz-kpi-ic{display:grid;place-items:center;flex:none;width:36px;height:36px;border-radius:var(--radius);background:var(--primary-soft);color:var(--primary)}
.bz-kpi-ic.bz-kpi-bad{background:var(--destructive-soft);color:var(--destructive)}
.bz-kpi-ic.bz-kpi-warn{background:var(--warning-soft);color:var(--warning)}
.bz-kpi-ic.bz-kpi-info{background:var(--muted);color:var(--info)}
.bz-kpi-tx{display:flex;flex-direction:column;min-width:0;flex:1}
.bz-kpi-tx small{font-size:var(--fs-xs);color:var(--muted-foreground);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bz-kpi-tx b{font-size:var(--fs-lg);font-weight:700;font-variant-numeric:tabular-nums}
.bz-kpi-tx b.bz-kpi-bad{color:var(--destructive)}
.bz-kpi-tx em{font-style:normal;font-size:var(--fs-xs);color:var(--muted-foreground)}
.bz-kpi-time{align-self:flex-end;display:inline-flex;align-items:center;gap:var(--space-1);font-size:var(--fs-xs);color:var(--muted-foreground);white-space:nowrap}
.bz-kpi-toggle{position:absolute;left:50%;bottom:calc(-1 * var(--space-3));transform:translateX(-50%);display:grid;place-items:center;width:26px;height:14px;padding:0;border:1px solid var(--border);border-radius:0 0 var(--radius-sm) var(--radius-sm);background:var(--card);color:var(--muted-foreground);font-size:var(--fs-xs);line-height:1;cursor:pointer}
.bz-kpi-collapsed .bz-kpi-toggle{position:static;transform:none}
`;

/**
 * Chèn KPI_STRIP_CSS (ScreenStyles đã gồm; dùng riêng khi app không nạp ScreenStyles).
 * @bizcity-role UIX
 */
export function KpiStripStyles(): ReactElement { return styleEl('kpi-strip', KPI_STRIP_CSS); }
