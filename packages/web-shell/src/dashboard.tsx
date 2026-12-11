// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 09:13 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 / R-UX-14 — DashboardScreen theo mockup d1 / d3 chủ duyệt 2026-11-29
/**
 * Màn Tổng quan chung cho mọi app dùng Open Silk. App chỉ KHAI thẻ; màn lo tải, bốn trạng thái và bố cục:
 *
 *   import { DashboardScreen, type DashboardCard } from '@bizcity/web-shell/dashboard';
 *   const cards: DashboardCard[] = [
 *     { key: 'doanh-thu', title: 'Doanh thu tuần', kind: 'kpi', action: 'ban-hang.bao-cao.tuan', value: (d) => tien(d.total), delta: (d) => ({ text: '▲ 12%', tone: 'up' }) },
 *     { key: 'viec', title: 'Việc của tôi', kind: 'list', action: 'core.task.mine', rows: (d) => d.items.map(…), empty: 'Không còn việc nào' },
 *     { key: 'tuan', title: 'Doanh thu 12 tuần', kind: 'bars', action: 'ban-hang.bao-cao.12-tuan', bars: (d) => d.weeks.map(…) },
 *   ];
 *   <DashboardScreen title="Chào Lan" cards={cards} call={call} />
 *
 * Luật (R-UX-14, bizcity_ux@1):
 *   - mỗi thẻ gọi action của nó RIÊNG: một thẻ lỗi / không quyền không làm trắng thẻ khác;
 *   - đủ bốn trạng thái (R-UX-5): đang tải · rỗng (câu + gợi ý) · lỗi (câu + "Cách sửa" + mã) · không có quyền;
 *   - thẻ số (kpi) xếp hàng đầu, thẻ còn lại chia lưới bên dưới; điện thoại: một cột (CSS của app theo tiền tố bz-).
 * Mọi đọc qua `call(actionId, input)` của app; không fetch riêng. className tiền tố `bz-`.
 */
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { viewState, type ViewState } from './model.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — chữ của màn Tổng quan (bốn trạng thái, nút Nạp lại) qua useT (khoá `dash.*`, `state.*`)
import { useT } from './i18n.js';
import { TrustBadge } from './trust.js';
import { EvidenceDrawer } from './evidence.js';
import { kpiStatus, metricEvidenceView } from './evidence-model.js';
import { checkStatus, type AccountingApplicability, type TrustCheck, type TrustStatus } from './trust-model.js';

type Data = any;
type Tone = 'up' | 'down' | 'flat';
type Err = { code?: string; message?: string; details?: { remedy?: { hint?: string } } };

interface CardBase { key: string; title: string; action: string; input?: Record<string, unknown>; note?: string }
// [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ — tham số thứ hai `meta` (phong bì danh sách: total, sums…): thẻ số đếm bằng `count=exact` của action list. Thêm tham số, không đổi tham số cũ.
/**
 * Dashboard KPI card: `value` and optional `delta` format the action data, with optional `evidence` describing the number's source.
 * @bizcity-role CTR UIX
 */
export interface KpiCard extends CardBase { kind: 'kpi'; value: (d: Data, meta?: Data) => string; delta?: (d: Data, meta?: Data) => { text: string; tone?: Tone } | undefined; evidence?: KpiEvidence }
// [2026-12-05 06:52 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — thẻ số có nguồn (D-DT-6, DTUI-04/05): app khai NGHĨA của số và NGUỒN; trạng thái KHÔNG do app đặt — lấy từ `trust` của DashboardScreen (nguồn phép kiểm), thiếu ⇒ "Chưa kiểm chứng".
/**
 * Evidence for a KPI number: meaning, source and link, calculation note, evidence reference and the id of the trust check behind it.
 * @bizcity-role CTR TRS UIX
 */
export interface KpiEvidence {
  /** Nghĩa của số, phân biệt các loại giá trị (vd "Giá mua đã nhập — không phải giá trị hiện tại"). */
  semantic?: string;
  /** Nguồn dữ liệu, người đọc hiểu được (vd "danh sách tài sản đang theo dõi"). */
  source: string;
  /** Liên kết tới nguồn; hiện trong ngăn bằng chứng (nút "Xem nguồn" của thẻ mở ngăn đó). */
  href?: string;
  // [2026-12-06 04:35 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — ngăn bằng chứng (mockup t02): cách tính, và mã bằng chứng của con số (chỉ khi có biên nhận thật; không có ⇒ không bao giờ Đã kiểm chứng, kpiStatus)
  /** Cách tính: gồm / loại trừ gì, tiền tệ, làm tròn. */
  calc?: string;
  /** Mã bằng chứng của riêng con số này (vd `trust-run:<id>`). Thiếu ⇒ thẻ không thể "Đã kiểm chứng". */
  evidenceRef?: string;
  // [2026-12-06 06:25 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — mã của PHÉP KIỂM sau con số này (id trong `trustChecks` của DashboardScreen). Có ⇒ trạng thái và mã bằng chứng của thẻ lấy từ phép kiểm đó; không tìm thấy ⇒ Chưa kiểm chứng.
  check?: string;
}
/**
 * Dashboard list card: `rows` maps the action data to labelled rows with optional tag, tone, meta text and link.
 * @bizcity-role CTR UIX
 */
export interface ListCard extends CardBase { kind: 'list'; rows: (d: Data) => { label: string; tag?: string; tone?: 'ok' | 'warn' | 'bad'; meta?: string; href?: string }[]; empty?: string }
/**
 * Dashboard bar-chart card: `bars` maps the action data to labelled values, with optional empty text.
 * @bizcity-role CTR UIX
 */
export interface BarsCard extends CardBase { kind: 'bars'; bars: (d: Data) => { label: string; value: number }[]; empty?: string }
/**
 * Dashboard card definition: a `KpiCard`, `ListCard` or `BarsCard`.
 * @bizcity-role CTR UIX
 */
export type DashboardCard = KpiCard | ListCard | BarsCard;

/**
 * Kết quả đã tải của một thẻ: dữ liệu (phần `data` của phong bì action) hoặc lỗi.
 * @bizcity-role CTR UIX
 */
export type CardResult = { data: Data; meta?: Data } | { error: Err };

/**
 * Hàm thuần: trạng thái của một thẻ. Không có kết quả ⇒ đang tải; lỗi quyền ⇒ forbidden; kpi luôn "ready" khi có dữ liệu.
 * @bizcity-role UIX
 */
export function cardState(card: DashboardCard, r: CardResult | undefined): ViewState {
  if (!r) return 'loading';
  if ('error' in r) return viewState({ error: r.error });
  if (card.kind === 'kpi') return r.data == null ? 'empty' : 'ready';
  const rows = card.kind === 'list' ? card.rows(r.data) : card.bars(r.data);
  return viewState({ rows });
}

function CardState({ state, card, error }: { state: ViewState; card: DashboardCard; error?: Err }): ReactElement | null {
  const { t } = useT();
  if (state === 'loading') return <div className="bz-state bz-loading" role="status" aria-busy="true"><span className="bz-skeleton" /></div>;
  if (state === 'forbidden') return <div className="bz-state bz-forbidden" role="alert">{t('dash.forbidden')}</div>;
  if (state === 'error') {
    const hint = error?.details?.remedy?.hint;
    return (
      <div className="bz-state bz-error" role="alert">
        <b>{error?.message ?? t('dash.load_failed')}</b>
        {hint ? <span>{t('dash.hint', { hint })}</span> : <span>{t('dash.hint_default')}</span>}
        {error?.code ? <code className="bz-code">{error.code}</code> : null}
      </div>
    );
  }
  if (state === 'empty') return <div className="bz-state bz-empty">{card.kind !== 'kpi' && card.empty ? card.empty : t('state.empty')}</div>;
  return null;
}

function Body({ card, data, meta }: { card: DashboardCard; data: Data; meta?: Data }): ReactElement {
  if (card.kind === 'kpi') {
    const d = card.delta?.(data, meta);
    return <div className="bz-kpi"><div className="bz-kpi-value">{card.value(data, meta)}</div>{d ? <span className={`bz-delta bz-${d.tone ?? 'flat'}`}>{d.text}</span> : null}</div>;
  }
  if (card.kind === 'list') {
    return (
      <ul className="bz-dash-list">
        {card.rows(data).map((r, i) => (
          <li key={i}>
            {r.tag ? <span className={`bz-tag bz-${r.tone ?? 'muted'}`}>{r.tag}</span> : null}
            {r.href ? <a href={r.href}>{r.label}</a> : <span>{r.label}</span>}
            {r.meta ? <span className="bz-meta">{r.meta}</span> : null}
          </li>
        ))}
      </ul>
    );
  }
  // [2026-11-29 10:26 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — ảnh chụp mã thật lộ lỗi: nhãn cột tràn đáy thẻ ⇒ cột nằm trong vùng riêng, nhãn ở dưới, trong thẻ
  const bars = card.bars(data);
  const max = Math.max(1, ...bars.map((b) => b.value));
  return (
    <div className="bz-bars" role="img" aria-label={`${card.title}: ${bars.map((b) => `${b.label} ${b.value}`).join(', ')}`}>
      {bars.map((b, i) => (
        <div key={i} className={`bz-bar${i === bars.length - 1 ? ' bz-current' : ''}`}>
          <span className="bz-bar-fill"><i style={{ height: `${Math.round((b.value / max) * 100)}%` }} /></span>
          <small>{b.label}</small>
        </div>
      ))}
    </div>
  );
}

/** Một thẻ: tự tải qua `call`, giữ lỗi của riêng nó. */
/** Dòng nguồn của thẻ số: nghĩa của số, nhãn trạng thái (từ nguồn phép kiểm; thiếu mã bằng chứng ⇒ không bao giờ xanh), nút mở ngăn bằng chứng. */
function KpiEvidenceLine({ ev, status, onOpen }: { ev: KpiEvidence; status?: TrustStatus; onOpen: () => void }): ReactElement {
  const { t } = useT();
  return (
    <div className="bz-kpi-evidence-wrap">
      {ev.semantic ? <small className="bz-kpi-semantic">{ev.semantic}</small> : null}
      <div className="bz-kpi-evidence">
        <TrustBadge status={kpiStatus(ev, status)} />
        <button type="button" className="bz-ev-link" aria-haspopup="dialog" onClick={onOpen}>{t('trust.kpi.view')}</button>
      </div>
    </div>
  );
}

/**
 * Render one dashboard card: calls its action, shows loading, error, empty or data states, and an evidence drawer with trust status for KPI cards.
 * @bizcity-role UIX DAT
 */
export function DashboardCardView({ card, call, initial, reloadKey = 0, trust, accounting, onOpenTrust, onOpenReceipt, startOpen = false, check, trustAt }: { card: DashboardCard; call: Call; initial?: CardResult; reloadKey?: number; trust?: TrustStatus; check?: TrustCheck; trustAt?: number; accounting?: AccountingApplicability; onOpenTrust?: () => void; onOpenReceipt?: (runId: string) => void; startOpen?: boolean }): ReactElement {
  const [res, setRes] = useState<CardResult | undefined>(initial);
  const [drawer, setDrawer] = useState(startOpen);
  const [fetchedAt, setFetchedAt] = useState<string | undefined>(undefined);
  useEffect(() => {
    if (initial && reloadKey === 0) return;
    let live = true;
    setRes(undefined);
    call(card.action, card.input ?? {})
      .then((r) => { if (live) { setRes({ data: r?.data ?? r, ...(r?.meta ? { meta: r.meta } : {}) }); setFetchedAt(new Date().toLocaleTimeString()); } })
      .catch((e) => { if (live) setRes({ error: (e?.error ?? e) as Err }); });
    return () => { live = false; };
  }, [card.action, JSON.stringify(card.input ?? {}), call, reloadKey]);
  const state = cardState(card, res);
  // [2026-12-06 06:25 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4: thẻ khai `evidence.check` ⇒ trạng thái và mã bằng chứng lấy từ phép kiểm đó (không do app đặt). Không có phép kiểm / chưa chạy ⇒ Chưa kiểm chứng.
  const ev = card.kind === 'kpi' && card.evidence ? (card.evidence.check ? { ...card.evidence, ...(check?.evidenceRef ? { evidenceRef: check.evidenceRef } : {}) } : card.evidence) : undefined;
  const status: TrustStatus | undefined = card.kind === 'kpi' && card.evidence?.check ? (check ? checkStatus(check, trustAt ?? Date.now()) : 'not_verified') : trust;
  return (
    <section className={`bz-card bz-dash-card bz-${card.kind}-card`} data-card={card.key} data-state={state}>
      <header><h3>{card.title}</h3>{card.note ? <small>{card.note}</small> : null}</header>
      {state === 'ready' && res && 'data' in res ? <Body card={card} data={res.data} meta={res.meta} /> : <CardState state={state} card={card} error={res && 'error' in res ? res.error : undefined} />}
      {card.kind === 'kpi' && card.evidence && state === 'ready' ? <KpiEvidenceLine ev={ev!} status={status} onOpen={() => setDrawer(true)} /> : null}
      {card.kind === 'kpi' && card.evidence && state === 'ready' && res && 'data' in res ? (
        <EvidenceDrawer open={drawer} onClose={() => setDrawer(false)} title={card.title} value={card.value(res.data, res.meta)} fetchedAt={fetchedAt}
          view={metricEvidenceView({ evidence: ev!, status, accounting })}
          onOpenTrust={onOpenTrust ? () => { setDrawer(false); onOpenTrust(); } : undefined} onOpenReceipt={onOpenReceipt} />
      ) : null}
    </section>
  );
}

/**
 * Dashboard page with a title, optional toolbar and a grid of `DashboardCard`s, passing preloaded results, trust status and evidence callbacks to each card.
 * @bizcity-role UIX
 */
export function DashboardScreen({ title, cards, call, initial, toolbar, trust, accounting, onOpenTrust, onOpenReceipt, openEvidence, trustChecks, trustAt }: {
  title: string; cards: DashboardCard[]; call: Call;
  /** Kết quả sẵn theo `key` (render máy chủ / test); có thì thẻ đó không gọi action ở lần đầu. */
  initial?: Record<string, CardResult>;
  toolbar?: ReactElement;
  /** DT-UI-1: trạng thái tin cậy theo `key` của thẻ, lấy từ nguồn phép kiểm (không do app tự đặt). Thẻ có `evidence` mà không có mục ở đây ⇒ Chưa kiểm chứng. */
  trust?: Record<string, TrustStatus>;
  /** [2026-12-06 04:35 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — phạm vi kế toán của app (hiện trong ngăn bằng chứng); thiếu ⇒ chưa xác định. */
  accounting?: AccountingApplicability;
  /** Mở Trung tâm tin cậy từ ngăn bằng chứng. */
  onOpenTrust?: () => void;
  /** Mở biên nhận của một lượt kiểm (mã lượt đã kiểm khuôn). */
  onOpenReceipt?: (runId: string) => void;
  /** [2026-12-06 05:20 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — mở sẵn ngăn bằng chứng của thẻ có `key` này (liên kết chia sẻ, ảnh chụp thật). */
  openEvidence?: string;
  /** [2026-12-06 06:25 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — kết quả phép kiểm (từ nguồn tin cậy) để thẻ có `evidence.check` lấy trạng thái + mã bằng chứng; `trustAt` là mốc giờ máy chủ (L-170). */
  trustChecks?: readonly TrustCheck[];
  trustAt?: number;
}): ReactElement {
  const { t } = useT();
  const [reloadKey, setReloadKey] = useState(0);
  const kpis = cards.filter((c) => c.kind === 'kpi');
  const rest = cards.filter((c) => c.kind !== 'kpi');
  return (
    <main className="bz-dashboard">
      <div className="bz-head"><h1>{title}</h1>{toolbar}<button type="button" className="bz-btn" onClick={() => setReloadKey((k) => k + 1)}>{t('dash.reload')}</button></div>
      {kpis.length ? <div className="bz-kpis">{kpis.map((c) => <DashboardCardView key={c.key} card={c} call={call} initial={initial?.[c.key]} reloadKey={reloadKey} trust={trust?.[c.key]} accounting={accounting} onOpenTrust={onOpenTrust} onOpenReceipt={onOpenReceipt} startOpen={openEvidence === c.key} check={c.kind === 'kpi' && c.evidence?.check ? trustChecks?.find((k) => k.id === c.evidence!.check) : undefined} trustAt={trustAt} />)}</div> : null}
      {rest.length ? <div className="bz-dash-grid">{rest.map((c) => <DashboardCardView key={c.key} card={c} call={call} initial={initial?.[c.key]} reloadKey={reloadKey} />)}</div> : null}
    </main>
  );
}
