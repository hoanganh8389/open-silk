// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 02:00 PM Võ Hoàng] PHASE-008 SUC-06 — SUC-06a (= open-ketoan S047-50, S046-9b): đầu trang kiểu "chỉ biểu tượng" (khuôn MH11 của open-ketoan) —
//   một hàng nút biểu tượng (việc của màn · thêm · Làm mới · Xuất · In · Cột · Hướng dẫn · i), nút có aria-label + title, biểu tượng do app đưa;
//   tên màn và tên đơn vị chỉ hiện khi in. Tệp mới, không đổi `PageHeader` của ui-kit (bề mặt API app đang dùng). Không react-query / router (đóng góp)
import type { ReactNode } from 'react';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';

const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ') || undefined;

/**
 * Biểu tượng của các nút sẵn có (app đưa bộ icon của mình; thiếu thì dùng ký tự mặc định).
 * @bizcity-role CTR UIX
 */
export interface PageHeaderBarIcons { refresh?: ReactNode; print?: ReactNode; help?: ReactNode; info?: ReactNode }
/**
 * Props của `PageHeaderBar`.
 * @bizcity-role CTR UIX
 */
export interface PageHeaderBarProps {
  /** Tên màn — chỉ hiện khi in (trên màn hình tên nằm ở thẻ màn). */ title: string; code?: string;
  /** Mô tả ngắn: biểu tượng i, rê chuột hoặc trình đọc màn hình đọc được. */ subtitle?: string;
  /** Dòng ghi chú theo dữ liệu đang xem, đứng đầu hàng. */ note?: ReactNode;
  /** Tên đơn vị — chỉ hiện khi in. */ orgName?: string;
  /** Việc riêng của màn, đứng đầu hàng nút. */ actions?: ReactNode; /** Nút thêm sau việc của màn (vd "Khôi phục dữ liệu chuẩn"). */ extra?: ReactNode;
  onRefresh?: () => void; refreshing?: boolean; /** true ⇒ window.print(). */ onPrint?: true | (() => void); onHelp?: () => void;
  /** Chỗ nút Xuất (giữa Làm mới và In). */ exportSlot?: ReactNode; /** Chỗ nút Thiết lập cột (giữa In và Hướng dẫn). */ columnsSlot?: ReactNode;
  icons?: PageHeaderBarIcons;
  /** Lớp thêm cho đầu trang. */ className?: string; /** Lớp thêm cho mỗi nút sẵn có (app khớp kiểu nút của mình). */ buttonClassName?: string;
}

/** Một nút biểu tượng sẵn có; không có `onClick` ⇒ không vẽ. */
function IconBtn({ cls, label, title, onClick, icon, extraClass, busy }: { cls: string; label: string; title?: string; onClick?: () => void; icon: ReactNode; extraClass?: string; busy?: boolean }) {
  if (!onClick) return null;
  return <button type="button" className={cx('bz-pagebar-btn', cls, extraClass)} aria-label={label} title={title ?? label} onClick={onClick} data-refreshing={busy ? '' : undefined}>{icon}</button>;
}
const glyph = (ch: string, spin?: boolean) => <span className={cx('bz-page-ico', spin && 'bz-spin')} aria-hidden="true">{ch}</span>;
const printOf = (onPrint: PageHeaderBarProps['onPrint']) => (onPrint === true ? () => window.print() : onPrint);

/** Hàng nút: việc của màn · thêm · Làm mới · Xuất · In · Cột · Hướng dẫn · i. */
function PageBarActions(p: PageHeaderBarProps) {
  const { t } = useT();
  const ic = p.icons ?? {};
  const b = p.buttonClassName;
  return <span className="bz-pagebar-actions">
    {p.actions}{p.extra}
    <IconBtn cls="bz-page-refresh" label={t('ui.refresh')} title={t('ui.refresh_title')} onClick={p.onRefresh} icon={ic.refresh ?? glyph('⟳', p.refreshing)} extraClass={b} busy={p.refreshing} />
    {p.exportSlot}
    <IconBtn cls="bz-page-print" label={t('ui.print')} title={t('ui.print_title')} onClick={printOf(p.onPrint)} icon={ic.print ?? glyph('⎙')} extraClass={b} />
    {p.columnsSlot}
    <IconBtn cls="bz-page-help" label={t('ui.help')} onClick={p.onHelp} icon={ic.help ?? glyph('?')} extraClass={b} />
    {p.subtitle && <span className="bz-pagebar-info" role="img" tabIndex={0} title={p.subtitle} aria-label={`${t('ui.about')}: ${p.subtitle}`}>{ic.info ?? 'i'}</span>}
  </span>;
}

/**
 * Đầu trang chỉ biểu tượng: một hàng nút có `aria-label` / `title` (không chữ trên nút); tên màn, mã, tên đơn vị chỉ hiện khi in.
 * Mỗi nút sẵn có giữ lớp ổn định `bz-page-refresh` / `bz-page-print` / `bz-page-help` như `PageHeader`.
 * @bizcity-role UIX
 */
export function PageHeaderBar(p: PageHeaderBarProps) {
  return <header className={cx('bz-pagebar', p.className)}>
    {p.orgName && <div className="bz-pagebar-org">{p.orgName}</div>}
    <div className="bz-pagebar-title"><h1>{p.title}</h1>{p.code && <span className="bz-pagebar-code">{p.code}</span>}</div>
    <div className="bz-pagebar-tools">
      {p.note && <span className="bz-pagebar-note">{p.note}</span>}
      <PageBarActions {...p} />
    </div>
  </header>;
}

/**
 * CSS chỉ token của `PageHeaderBar` (`.bz-pagebar*`): tên màn / đơn vị ẩn trên màn hình, hiện khi in; hàng nút ẩn khi in.
 * @bizcity-role UIX
 */
export const PAGE_HEADER_BAR_CSS = `
.bz-pagebar{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2);padding:var(--space-1) 0}
.bz-pagebar-title,.bz-pagebar-org{display:none}
.bz-pagebar-tools{display:flex;flex:1;align-items:center;gap:var(--space-2);min-width:0}
.bz-pagebar-note{color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-pagebar-actions{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-1);margin-left:auto}
.bz-pagebar-btn{display:inline-grid;place-items:center;width:var(--control-sm);height:var(--control-sm);padding:0;border:1px solid var(--border);border-radius:var(--radius-sm);background:var(--card);color:var(--foreground);cursor:pointer}
.bz-pagebar-btn:hover{background:var(--accent)}
.bz-pagebar-info{display:inline-grid;place-items:center;width:var(--control-sm);height:var(--control-sm);color:var(--muted-foreground);cursor:help}
@media print{.bz-pagebar-org{display:block;flex-basis:100%;font-weight:600}.bz-pagebar-title{display:flex;align-items:baseline;gap:var(--space-2)}.bz-pagebar-title h1{margin:0;font-size:var(--fs-xl)}.bz-pagebar-tools{display:none}}
`;
/**
 * CSS của `PageHeaderBar`: đặt một lần mỗi trang.
 * @bizcity-role UIX
 */
export function PageHeaderBarStyles() { return styleEl('page-header-bar', PAGE_HEADER_BAR_CSS); }
