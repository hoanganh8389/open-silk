// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 04:20 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — EvidenceDrawer (bằng chứng của một thẻ số) và RunReceiptDrawer (biên nhận của một lượt kiểm); mockup t02 chủ duyệt 2026-12-05.
/**
 *   <EvidenceDrawer open onClose title="Tổng giá mua" value="123.140.000 ₫" view={metricEvidenceView({ evidence, status, accounting })} onOpenTrust={…} />
 *   <RunReceiptDrawer runId="1764…" onClose={…} load={(id) => call('core.trust.summary', { runId: id })} />
 *
 * Luật: chỉ vẽ dữ kiện của evidence-model.ts (không tự suy trạng thái); cái còn thiếu được liệt kê, không ẩn (DTUI-04, DTUI-11);
 * lỗi đọc biên nhận chỉ hiện câu chung, KHÔNG chép thông báo lỗi của máy chủ ra màn (DTUI-07).
 */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useT } from './i18n.js';
import { Sheet } from './ui-kit.js';
import { TrustBadge } from './trust.js';
import { runReceiptView, type MetricEvidenceView, type RunReceiptInput, type RunReceiptView } from './evidence-model.js';
import { TRUST_STATUSES, type TrustStatus } from './trust-model.js';

function Row({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return <div className="bz-ev-row"><dt>{label}</dt><dd>{children}</dd></div>;
}

/**
 * Ngăn bằng chứng của MỘT thẻ số: nghĩa, nguồn, cách tính, mã bằng chứng, và vì sao chưa kiểm chứng.
 * @bizcity-role UIX TRS
 */
export function EvidenceDrawer({ open, onClose, title, value, fetchedAt, view, onOpenTrust, onOpenReceipt }: {
  open: boolean; onClose: () => void; title: string; value: string; view: MetricEvidenceView;
  /** Giờ lấy dữ liệu của thẻ (hiện để tham khảo; KHÔNG phải mốc bằng chứng). */
  fetchedAt?: string;
  onOpenTrust?: () => void;
  /** Có mã lượt hợp lệ ⇒ nút mở biên nhận. */
  onOpenReceipt?: (runId: string) => void;
}): ReactElement | null {
  const { t } = useT();
  const none = <span className="bz-ev-none">{t('evidence.none')}</span>;
  return (
    <Sheet open={open} title={`${t('evidence.title')}: ${title}`} onClose={onClose}>
      <div className="bz-ev" data-status={view.status}>
        <div className="bz-ev-head"><span className="bz-ev-value">{value}</span><TrustBadge status={view.status} /></div>
        <dl className="bz-ev-list">
          <Row label={t('evidence.field.semantic')}>{view.semantic ?? none}</Row>
          <Row label={t('evidence.field.source')}>{view.source}{view.href ? <> · <a href={view.href}>{t('evidence.open_source')}</a></> : null}</Row>
          <Row label={t('evidence.field.calc')}>{view.calc ?? none}</Row>
          {fetchedAt ? <Row label={t('evidence.field.fetched')}>{fetchedAt}</Row> : null}
          <Row label={t('evidence.field.ref')}>
            {view.evidenceRef ? <code>{view.evidenceRef}</code> : none}
            {view.runId && onOpenReceipt ? <> <button type="button" className="bz-ev-link" onClick={() => onOpenReceipt(view.runId!)}>{t('trust.receipt.open')}</button></> : null}
          </Row>
          <Row label={t('evidence.field.accounting')}>{t(`trust.acc.${view.accounting}` as never)}</Row>
        </dl>
        {view.missing.length ? (
          <div className="bz-ev-missing" role="note">
            <b>{t('evidence.missing.title')}</b>
            <ul>{view.missing.map((m) => <li key={m} data-missing={m}>{t(`evidence.missing.${m}` as never)}</li>)}</ul>
          </div>
        ) : null}
        {onOpenTrust ? <button type="button" className="bz-ev-link" onClick={onOpenTrust}>{t('evidence.open_trust')}</button> : null}
      </div>
    </Sheet>
  );
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; view: RunReceiptView | null };

/**
 * Biên nhận của một lượt kiểm: đọc lại lượt đã lưu bằng \`load(runId)\`, hiện mã, thời điểm, băm, số phép kiểm theo trạng thái.
 * @bizcity-role UIX TRS
 */
export function RunReceiptDrawer({ runId, onClose, load, now = Date.now }: {
  runId: string | null; onClose: () => void; load: (runId: string) => Promise<RunReceiptInput>; now?: () => number;
}): ReactElement | null {
  const { t } = useT();
  const [res, setRes] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    if (!runId) return;
    let live = true;
    setRes({ state: 'loading' });
    load(runId).then((r) => { if (live) setRes({ state: 'ready', view: runReceiptView(r, now()) }); })
      .catch(() => { if (live) setRes({ state: 'error' }); }); // câu lỗi của máy chủ KHÔNG được chép ra màn (DTUI-07)
    return () => { live = false; };
  }, [runId]);
  return (
    <Sheet open={runId !== null} title={t('evidence.receipt.title')} onClose={onClose}>
      <div className="bz-ev" aria-busy={res.state === 'loading' || undefined}>
        {res.state === 'loading' ? <p role="status">{t('evidence.receipt.loading')}</p> : null}
        {res.state === 'error' ? <p role="alert" className="bz-ev-error">{t('evidence.receipt.error')}</p> : null}
        {res.state === 'ready' && !res.view ? <p>{t('evidence.receipt.none')}</p> : null}
        {res.state === 'ready' && res.view ? <RunReceiptBody v={res.view} /> : null}
      </div>
    </Sheet>
  );
}

/**
 * Thân biên nhận (đã tải xong): tách ra để vẽ / test không cần chờ tải.
 * @bizcity-role UIX TRS
 */
export function RunReceiptBody({ v }: { v: RunReceiptView }): ReactElement {
  const { t } = useT();
  return (
    <>
      <dl className="bz-ev-list">
        <Row label={t('evidence.receipt.run')}><code>{v.runId}</code></Row>
        <Row label={t('evidence.receipt.at')}>{v.at}</Row>
        <Row label={t('evidence.receipt.hash')}><code className="bz-ev-hash">{v.hash}</code></Row>
        <Row label={t('evidence.receipt.reused')}>{v.reused ? t('evidence.yes') : t('evidence.no')}</Row>
        <Row label={t('evidence.receipt.checks')}>{v.total}</Row>
      </dl>
      <ul className="bz-ev-counts">
        {TRUST_STATUSES.filter((s: TrustStatus) => v.counts[s] > 0).map((s) => <li key={s} data-status={s}><TrustBadge status={s} /> <b>{v.counts[s]}</b></li>)}
      </ul>
      <p className="bz-ev-note">{t('evidence.receipt.note')}</p>
    </>
  );
}
