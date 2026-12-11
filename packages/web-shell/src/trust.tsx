// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 06:48 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — thành phần Dual Trust UI dùng chung (DTUI §6; mockup t01, t03, t06 chủ duyệt 2026-12-05): TrustBadge, AppTrustEntry, TrustCenter, TrustPanel, useTrustChecks.
/**
 * App KHAI nguồn phép kiểm; thành phần chỉ vẽ. Không thành phần nào tự đặt trạng thái — mọi trạng thái đi qua trust-model.ts.
 *
 *   import { AppTrustEntry, TrustPanel, useTrustChecks } from '@bizcity/web-shell/trust';
 *   import { TrustStyles } from '@bizcity/web-shell/trust-css';
 *   const trust = useTrustChecks(async () => checksFromReadiness(await fetchReady(), new Date().toISOString()));
 *   <AppTrustEntry status={trust.overall} onOpen={() => setOpen(true)} />
 *   <TrustPanel open={open} onClose={() => setOpen(false)} trust={trust} applicability="undetermined" />
 *
 * Luật: chữ + biểu tượng cho mọi trạng thái (không chỉ màu); không phần trăm; nguồn hỏng ⇒ "Không có nguồn", không giữ kết quả cũ (DTUI-11);
 * màn chỉ đọc, không cấp quyền (DTUI-07).
 */
import { useCallback, useEffect, useState, type ReactElement } from 'react';
import { useT } from './i18n.js';
import { Sheet } from './ui-kit.js';
import { parseRunRef } from './evidence-model.js';
import {
  TRUST_TONE, applicabilityStatus, checkStatus, layerStatus, overallStatus, unavailableCheck,
  type AccountingApplicability, type TrustCheck, type TrustStatus,
} from './trust-model.js';

function Icon({ status }: { status: TrustStatus }): ReactElement {
  const mark = status === 'verified' ? <path d="M8.5 12l2.5 2.5 4.5-5" />
    : status === 'failed' ? <path d="M9.5 9.5l5 5M14.5 9.5l-5 5" />
    : status === 'not_applicable' || status === 'not_authorized' ? <path d="M9 12h6" />
    : <path d="M12 8v4.5M12 15.5h.01" />;
  return (
    <svg className="bz-trust-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
      <path d="M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z" />{mark}
    </svg>
  );
}

/**
 * Một nhãn trạng thái: biểu tượng + chữ. Màu xanh chỉ có ở `verified` (TRUST_TONE).
 * @bizcity-role UIX TRS
 */
export function TrustBadge({ status }: { status: TrustStatus }): ReactElement {
  const { t } = useT();
  return <span className={`bz-trust-badge bz-trust-${TRUST_TONE[status]}`} data-status={status}><Icon status={status} />{t(`trust.status.${status}` as never)}</span>;
}

/**
 * Nút Tin cậy gọn trên thanh trên của app (DTUI-02).
 * @bizcity-role UIX TRS
 */
export function AppTrustEntry({ status, onOpen }: { status: TrustStatus; onOpen: () => void }): ReactElement {
  const { t } = useT();
  const label = t(`trust.status.${status}` as never);
  return (
    <button type="button" className={`bz-trust-entry bz-trust-${TRUST_TONE[status]}`} data-status={status} aria-haspopup="dialog" onClick={onOpen}>
      <Icon status={status} /><span>{t('trust.entry', { status: label })}</span><span className="bz-trust-more">· {t('trust.entry_more')}</span>
    </button>
  );
}

/**
 * State returned by `useTrustChecks`: checks, time of the last result, loading flag, technical / business / overall status and `reload`.
 * @bizcity-role CTR TRS UIX
 */
export interface TrustState {
  checks: TrustCheck[];
  /** ms lúc có kết quả gần nhất (để suy "quá hạn"); undefined khi đang tải lần đầu. */
  at?: number;
  loading: boolean;
  technical: TrustStatus;
  business: TrustStatus;
  overall: TrustStatus;
  reload: () => void;
}

/**
 * Tải phép kiểm qua `load` của app. Lỗi ⇒ một phép kiểm "Không có nguồn" thay cho danh sách cũ (không giữ xanh cũ).
 * `applicability` quyết định lớp nghiệp vụ khi chưa có phép kiểm nghiệp vụ nào.
 */
/**
 * Kết quả `load`: chỉ danh sách phép kiểm, hoặc kèm `serverTime` (ISO) — mốc để suy "mới / quá hạn / ở tương lai". Có `serverTime` thì dùng nó, KHÔNG dùng đồng hồ máy khách (L-169: máy khách lệch giờ làm lượt vừa tạo bị coi là "quan sát ở tương lai" ⇒ không bao giờ xanh).
 * @bizcity-role CTR TRS
 */
export type TrustLoad = TrustCheck[] | { checks: TrustCheck[]; serverTime?: string };

/**
 * Hàm thuần: tách danh sách phép kiểm và mốc thời gian. `serverTime` không đọc được ⇒ dùng đồng hồ máy khách (`clientNow`).
 * @bizcity-role TRS
 */
export function resolveTrustLoad(result: TrustLoad, clientNow: number): { checks: TrustCheck[]; at: number } {
  if (Array.isArray(result)) return { checks: result, at: clientNow };
  const t = result.serverTime ? Date.parse(result.serverTime) : NaN;
  return { checks: result.checks, at: Number.isFinite(t) ? t : clientNow };
}

/**
 * Hook that loads trust checks via `load`, summarizes technical, business and overall status (using server time when given) and returns a `TrustState` with `reload`.
 * @bizcity-role UIX TRS
 */
export function useTrustChecks(load: () => Promise<TrustLoad>, applicability?: AccountingApplicability, now: () => number = Date.now): TrustState {
  const [checks, setChecks] = useState<TrustCheck[]>([]);
  const [at, setAt] = useState<number | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setLoading(true);
    load().then((res) => { if (live) { const r = resolveTrustLoad(res, now()); setChecks(r.checks); setAt(r.at); setLoading(false); } })
      .catch((e) => { if (live) { setChecks([unavailableCheck('trust.source', 'trust.source', 'load()', String(e?.message ?? e))]); setAt(now()); setLoading(false); } });
    return () => { live = false; };
  }, [tick]);
  const reload = useCallback(() => setTick((x) => x + 1), []);
  return { checks, at, loading, reload, ...summarize(checks, applicability, at ?? now(), loading) };
}

/**
 * Hàm thuần: ba trạng thái gộp từ danh sách phép kiểm. Đang tải lần đầu ⇒ chưa kiểm chứng.
 * @bizcity-role TRS
 */
export function summarize(checks: readonly TrustCheck[], applicability: AccountingApplicability | undefined, now: number, loading = false): { technical: TrustStatus; business: TrustStatus; overall: TrustStatus } {
  if (loading && checks.length === 0) return { technical: 'not_verified', business: applicabilityStatus(applicability), overall: 'not_verified' };
  const tech = checks.filter((c) => c.layer === 'technical');
  const biz = checks.filter((c) => c.layer === 'business');
  const technical = layerStatus(tech, now);
  // [2026-12-06 06:25 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 (DTUI-06): lớp nghiệp vụ chỉ "Đã kiểm chứng" khi phạm vi kế toán là "không áp dụng". Chưa xác định / cần / có điều kiện mà chưa có bằng chứng kế toán ⇒ tối đa "Chưa kiểm chứng" (thất bại vẫn hiện).
  const bizRaw = biz.length ? layerStatus(biz, now) : applicabilityStatus(applicability);
  const business: TrustStatus = bizRaw === 'verified' && applicability !== 'not_applicable' ? 'not_verified' : bizRaw;
  return { technical, business, overall: overallStatus(technical, business) };
}

function fmtTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function CheckRow({ c, now, onOpenReceipt }: { c: TrustCheck; now: number; onOpenReceipt?: (runId: string) => void }): ReactElement {
  const { t } = useT();
  const s = checkStatus(c, now);
  const label = c.id === 'trust.source' ? t('trust.source_check') : c.label;
  return (
    <tr data-check={c.id} data-status={s}>
      <td>
        <span className="bz-trust-check">{label}</span>
        {c.outcome === 'pass' && s === 'not_verified' && c.observedAt ? <small className="bz-trust-note">{t('trust.observed_pass', { time: fmtTime(c.observedAt) })}</small> : null}
        {c.reason ? <small className="bz-trust-note">{c.reason}</small> : null}
        {c.nextAction ? <small className="bz-trust-note">{t('trust.next', { action: c.nextAction })}</small> : null}
        {/* DT-UI-3: biên nhận chỉ mở khi mã bằng chứng đúng khuôn trust-run:<id> (chuỗi lạ không bao giờ gửi lên máy chủ) */}
        {onOpenReceipt && parseRunRef(c.evidenceRef) ? <button type="button" className="bz-ev-link" onClick={() => onOpenReceipt(parseRunRef(c.evidenceRef)!)}>{t('trust.receipt.open')}</button> : null}
      </td>
      <td><TrustBadge status={s} /></td>
      <td className="bz-trust-src">{c.source ?? '—'}</td>
    </tr>
  );
}

function Layer({ title, status, checks, now, children, onOpenReceipt }: { title: string; status: TrustStatus; checks: TrustCheck[]; now: number; children?: ReactElement | null; onOpenReceipt?: (runId: string) => void }): ReactElement {
  const { t } = useT();
  return (
    <section className="bz-trust-layer" data-layer-status={status}>
      <header><h4>{title}</h4><TrustBadge status={status} /></header>
      {children}
      {checks.length ? (
        <table className="bz-trust-table">
          <thead><tr><th scope="col">{t('trust.col.check')}</th><th scope="col">{t('trust.col.status')}</th><th scope="col">{t('trust.col.source')}</th></tr></thead>
          <tbody>{checks.map((c) => <CheckRow key={c.id} c={c} now={now} onOpenReceipt={onOpenReceipt} />)}</tbody>
        </table>
      ) : <p className="bz-trust-empty">{t('trust.no_checks')}</p>}
    </section>
  );
}

/**
 * Nội dung Trung tâm tin cậy: hai lớp, kiểm kê từng phép kiểm, phạm vi kế toán. Đặt trong Sheet (TrustPanel) hoặc một trang riêng.
 * @bizcity-role UIX TRS
 */
export function TrustCenter({ trust, applicability = 'undetermined', now, onOpenReceipt, onOpenSetup }: { trust: Omit<TrustState, 'reload'> & { reload?: () => void }; applicability?: AccountingApplicability; now?: number; onOpenReceipt?: (runId: string) => void; onOpenSetup?: () => void }): ReactElement {
  const { t } = useT();
  const at = now ?? trust.at ?? Date.now();
  const tech = trust.checks.filter((c) => c.layer === 'technical');
  const biz = trust.checks.filter((c) => c.layer === 'business');
  return (
    <div className="bz-trust-center" aria-busy={trust.loading || undefined}>
      <p className="bz-trust-intro">{t('trust.center.intro')}</p>
      {trust.reload ? <button type="button" className="bz-trust-reload" onClick={trust.reload} disabled={trust.loading}>{trust.loading ? t('trust.loading') : t('trust.reload')}</button> : null}
      <Layer title={t('trust.layer.technical')} status={trust.technical} checks={tech} now={at} onOpenReceipt={onOpenReceipt}>
        <p className="bz-trust-note">{t('trust.release_note')}</p>
      </Layer>
      <Layer title={t('trust.layer.business')} status={trust.business} checks={biz} now={at} onOpenReceipt={onOpenReceipt}>
        <div className="bz-trust-acc" data-applicability={applicability}>
          <b>{t('trust.acc.label')}: {t(`trust.acc.${applicability}` as never)}</b>
          <small>{t(`trust.acc.${applicability}_hint` as never)}</small>
        </div>
      </Layer>
      {onOpenSetup ? <button type="button" className="bz-ev-link" onClick={onOpenSetup}>{t('setup.open')}</button> : null}
    </div>
  );
}

/**
 * Trung tâm tin cậy trong Sheet trượt phải của ui-kit.
 * @bizcity-role UIX TRS
 */
export function TrustPanel({ open, onClose, trust, applicability, onOpenReceipt, onOpenSetup }: { open: boolean; onClose: () => void; trust: TrustState; applicability?: AccountingApplicability; onOpenReceipt?: (runId: string) => void; onOpenSetup?: () => void }): ReactElement | null {
  const { t } = useT();
  return <Sheet open={open} title={t('trust.center.title')} onClose={onClose}><TrustCenter trust={trust} applicability={applicability} onOpenReceipt={onOpenReceipt} onOpenSetup={onOpenSetup} /></Sheet>;
}
