// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 11:36 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn "Cài đặt hệ thống › Tình trạng nền tảng" (mockup web-shell f5): thẻ % theo app, bảng mục dùng chung × app (mức 0–4, bằng chứng khi trỏ chuột),
//   chú giải mức, chỗ trống lớn nhất. App đưa dữ liệu: `board` (đã có) hoặc `load` (vd đọc tệp scoreboard.json đi kèm bản cài) — màn không tự gọi mạng.
//   Bốn trạng thái: đang tải · lỗi đọc (có cách sửa) · tệp sai hình dạng (chỉ đúng chỗ) · trống. Dùng kèm <UiKitStyles /> + <PlatformStatusStyles />.
import { useEffect, useState, type ReactElement } from 'react';
import { State, toUiError, type UiError } from './ui-kit.js';
import { styleEl } from './style-el.js';
import { useT } from './i18n.js';
import { appPercent, parseScoreboard, SCORE_LEVELS, type Scoreboard } from './scoreboard-model.js';

/**
 * Props of `PlatformStatus`: preloaded scoreboard `board`, optional `load` function and header links.
 * @bizcity-role CTR UIX TRS
 */
export interface PlatformStatusProps {
  /** Dữ liệu scoreboard đã có (render máy chủ / test). */
  board?: unknown;
  /** Đọc scoreboard khi gắn (khi không có `board`). */
  load?: () => Promise<unknown>;
  /** Liên kết đầu màn (README, Kiến trúc…), app tự chọn. */
  links?: { label: string; href: string }[];
}

/**
 * Platform status screen that renders a scoreboard (given or loaded via `load`) as per-app percent tiles, a capability-by-app level table (0-4) and top gaps.
 * @bizcity-role UIX TRS
 */
export function PlatformStatus({ board, load, links }: PlatformStatusProps): ReactElement {
  const { t, locale } = useT();
  const [raw, setRaw] = useState<unknown>(board);
  const [err, setErr] = useState<UiError | null>(null);
  useEffect(() => {
    if (board !== undefined || !load) return;
    let live = true;
    load().then((v) => { if (live) setRaw(v); }, (e) => { if (live) setErr(toUiError(e) ?? { message: t('ps.load_failed') }); });
    return () => { live = false; };
  }, [board, load]); // eslint-disable-line react-hooks/exhaustive-deps
  const head = <header className="bz-ps-head"><h1>{t('ps.title')}</h1>{links?.length ? <nav className="bz-ps-links">{links.map((l) => <a key={l.href} href={l.href}>{l.label}</a>)}</nav> : null}</header>;
  const wrap = (body: ReactElement) => <section className="bz-ps" aria-label={t('ps.title')}>{head}{body}</section>;
  if (err) return wrap(<State kind="error" error={{ ...err, hint: err.hint ?? t('ps.load_hint') }} />);
  if (raw === undefined) return wrap(<State kind="loading" />);
  const parsed = parseScoreboard(raw);
  if (!parsed.ok) return wrap(<State kind="error" error={{ message: t('ps.invalid', { reason: parsed.reason }), hint: t('ps.invalid_hint'), code: 'VALIDATION_ERROR' }} />);
  const b: Scoreboard = parsed.board;
  if (!b.primitives.length) return wrap(<State kind="empty" title={t('ps.empty')} desc={t('ps.invalid_hint')} />);
  const num = (n: number) => n.toLocaleString(locale);
  return wrap(<>
    <div className="bz-ps-stats">
      {b.apps.map((a) => <div key={a} className="bz-ps-stat" data-app={a}><b>{num(appPercent(b, a))}%</b><span>{t('ps.avg', { app: a })}</span></div>)}
      {(b.version || b.measuredAt) && <div className="bz-ps-stat bz-ps-ver"><b>{b.version ?? '—'}</b><span>{t('ps.measured', { at: b.measuredAt ?? '—' })}</span></div>}
    </div>
    <div className="bz-ps-card">
      <table className="bz-ps-table">
        <thead><tr><th scope="col">{t('ps.col_primitive')}</th>{b.apps.map((a) => <th key={a} scope="col" className="bz-ps-lvcol">{a}</th>)}<th scope="col">{t('ps.col_gap')}</th></tr></thead>
        <tbody>{b.primitives.map((p) => <tr key={p.id} data-id={p.id}>
          <td><b>{p.id}</b> {p.name}</td>
          {b.apps.map((a) => <td key={a} className="bz-ps-lvcol"><span className="bz-ps-lv" data-lv={p.levels[a]} title={p.evidence?.[a] ?? t('ps.no_evidence')}
            aria-label={t('ps.level_of', { app: a, level: p.levels[a] ?? 0, label: t(`ps.level_${p.levels[a] ?? 0}`) })}>{p.levels[a]}</span></td>)}
          <td className="bz-ps-gap">{p.gap ?? ''}</td>
        </tr>)}</tbody>
      </table>
      <p className="bz-ps-legend">{t('ps.legend')} {SCORE_LEVELS.map((l) => <span key={l} className="bz-ps-key"><span className="bz-ps-lv" data-lv={l}>{l}</span> {t(`ps.level_${l}`)}</span>)}</p>
    </div>
    {b.topGaps.length > 0 && <div className="bz-ps-card bz-ps-gaps"><h2>{t('ps.top_gaps')}</h2><ol>{b.topGaps.map((g, i) => <li key={i}>{g}</li>)}</ol></div>}
  </>);
}

/**
 * CSS string for the platform status screen: per-app percent tiles, the shared-capability level table, legend and top gaps list.
 * @bizcity-role UIX TRS
 */
export const PLATFORM_STATUS_CSS = `
.bz-ps{display:grid;gap:var(--space-4);font-family:var(--font-sans);color:var(--foreground);min-width:0}
.bz-ps-head{display:flex;flex-wrap:wrap;align-items:center;gap:var(--space-2)}.bz-ps-head h1{margin:0 auto 0 0;font-size:var(--fs-xl, 24px)}
.bz-ps-links{display:flex;flex-wrap:wrap;gap:var(--space-3)}.bz-ps-links a{color:var(--primary);text-decoration:none}
.bz-ps-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:var(--space-3)}
.bz-ps-stat{padding:var(--space-3) var(--space-4);border:1px solid var(--border);border-radius:var(--radius);background:var(--card)}
.bz-ps-stat b{display:block;font-size:26px;font-family:var(--font-mono, monospace)}.bz-ps-stat span{color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-ps-card{border:1px solid var(--border);border-radius:var(--radius);background:var(--card);overflow:auto}
.bz-ps-table{width:100%;border-collapse:collapse}.bz-ps-table th,.bz-ps-table td{padding:var(--space-2) var(--space-3);border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
.bz-ps-table th{background:var(--muted);font-size:var(--fs-sm)}.bz-ps-lvcol{text-align:center!important;white-space:nowrap}
.bz-ps-gap{color:var(--muted-foreground);font-size:var(--fs-sm)}
.bz-ps-lv{display:inline-grid;place-items:center;width:34px;height:26px;border-radius:var(--radius-sm);font:700 13px var(--font-mono, monospace);background:var(--muted);color:var(--foreground)}
.bz-ps-lv[data-lv="0"]{background:var(--destructive-soft);color:var(--destructive)}.bz-ps-lv[data-lv="1"]{background:var(--warning-soft);color:var(--warning)}
.bz-ps-lv[data-lv="3"]{background:var(--primary-soft);color:var(--primary)}.bz-ps-lv[data-lv="4"]{background:var(--success-soft);color:var(--success)}
.bz-ps-legend{display:flex;flex-wrap:wrap;gap:var(--space-2) var(--space-3);align-items:center;margin:0;padding:var(--space-2) var(--space-3);font-size:var(--fs-sm);color:var(--muted-foreground)}
.bz-ps-key{display:inline-flex;gap:var(--space-1);align-items:center}
.bz-ps-gaps{padding:var(--space-3) var(--space-4)}.bz-ps-gaps h2{margin:0 0 var(--space-2);font-size:var(--fs-md, 16px)}.bz-ps-gaps ol{margin:0;padding-left:var(--space-5, 20px);display:grid;gap:var(--space-1)}
@media (max-width:640px){.bz-ps-table thead{display:none}.bz-ps-table tr{display:grid;grid-template-columns:repeat(4,auto);gap:var(--space-1)}.bz-ps-table td:first-child,.bz-ps-gap{grid-column:1/-1}}
`;
/**
 * Inject the platform status screen CSS (`PLATFORM_STATUS_CSS`) once per page via `styleEl`.
 * @bizcity-role UIX
 */
export function PlatformStatusStyles(): ReactElement { return styleEl('platform-status', PLATFORM_STATUS_CSS); }
