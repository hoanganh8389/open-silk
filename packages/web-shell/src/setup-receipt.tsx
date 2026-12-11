// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — SetupReceiptDrawer (biên nhận thiết lập, mockup t05 chủ duyệt 2026-12-05).
/**
 *   <SetupReceiptDrawer open onClose={…} load={() => call('core.setup.receipt', {})} accounting="not_applicable" />
 *
 * Luật: chỉ vẽ dữ kiện của setup-model.ts; không có dấu xanh (đã ghi ≠ đã kiểm chứng); lỗi đọc chỉ hiện câu chung, KHÔNG chép thông báo của máy chủ ra màn (DTUI-07).
 */
import { useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { useT } from './i18n.js';
import { Sheet } from './ui-kit.js';
import { setupReceiptView, type SetupReceiptInput, type SetupReceiptView } from './setup-model.js';
import type { AccountingApplicability } from './trust-model.js';

function Row({ label, children }: { label: string; children: ReactNode }): ReactElement {
  return <div className="bz-ev-row"><dt>{label}</dt><dd>{children}</dd></div>;
}

type Loaded = { state: 'loading' } | { state: 'error' } | { state: 'ready'; view: SetupReceiptView };

/**
 * Drawer that loads a setup receipt through the `load` callback when opened and renders it, with loading and error states and an accounting applicability label.
 * @bizcity-role UIX TRS
 */
export function SetupReceiptDrawer({ open, onClose, load, accounting = 'undetermined' }: {
  open: boolean; onClose: () => void; load: () => Promise<SetupReceiptInput>; accounting?: AccountingApplicability;
}): ReactElement {
  const { t } = useT();
  const [res, setRes] = useState<Loaded>({ state: 'loading' });
  useEffect(() => {
    if (!open) return;
    let live = true;
    setRes({ state: 'loading' });
    load().then((r) => { if (live) setRes({ state: 'ready', view: setupReceiptView(r, accounting) }); })
      .catch(() => { if (live) setRes({ state: 'error' }); }); // câu lỗi của máy chủ KHÔNG được chép ra màn (DTUI-07)
    return () => { live = false; };
  }, [open]);
  return (
    <Sheet open={open} title={t('setup.title')} onClose={onClose}>
      <div className="bz-ev" aria-busy={res.state === 'loading' || undefined}>
        {res.state === 'loading' ? <p role="status">{t('setup.loading')}</p> : null}
        {res.state === 'error' ? <p role="alert" className="bz-ev-error">{t('setup.error')}</p> : null}
        {res.state === 'ready' ? <SetupReceiptBody v={res.view} /> : null}
      </div>
    </Sheet>
  );
}

const none = (t: (k: string) => string): ReactElement => <span className="bz-ev-none">{t('setup.none')}</span>;

/**
 * Thân biên nhận (đã tải xong): tách ra để vẽ / test không cần chờ tải.
 * @bizcity-role UIX TRS
 */
export function SetupReceiptBody({ v }: { v: SetupReceiptView }): ReactElement {
  const { t } = useT();
  const a = v.approval;
  return (
    <>
      <p className="bz-ev-note">{t('setup.intro')}</p>

      <h3 className="bz-ev-h">{t('setup.modules')}</h3>
      {v.modulesState === 'unavailable' ? <p role="alert" className="bz-ev-error">{t('setup.unavailable')}</p> : v.modules.length === 0 ? <p>{none(t)}</p> : (
        <ul className="bz-ev-list-plain" data-testid="setup-modules">
          {v.modules.map((m) => <li key={m.key}><b>{m.id ?? m.key}</b>{m.version ? ` ${m.version}` : ''}{m.hash ? <> · <code className="bz-ev-hash">{m.hash}</code></> : null}</li>)}
        </ul>
      )}

      <h3 className="bz-ev-h">{t('setup.template')}</h3>
      {v.template.state === 'recorded' ? (
        <dl className="bz-ev-list">
          <Row label={t('setup.template.name')}>{v.template.template} {v.template.version}</Row>
          {v.template.core ? <Row label={t('setup.template.core')}>{v.template.core}</Row> : null}
          {v.template.digest ? <Row label={t('setup.template.digest')}><code className="bz-ev-hash">{v.template.digest}</code></Row> : null}
        </dl>
      ) : <p>{v.template.state === 'unavailable' ? t('setup.unavailable') : t('setup.template.none')}</p>}

      <h3 className="bz-ev-h">{t('setup.approval')}</h3>
      {a.state === 'recorded' ? (
        <dl className="bz-ev-list">
          <Row label={t('setup.approval.by')}>{a.approvedBy ?? none(t)}</Row>
          <Row label={t('setup.approval.at')}>{a.approvedAt ?? none(t)}</Row>
          <Row label={t('setup.approval.revision')}>{a.revision ?? none(t)}</Row>
          <Row label={t('setup.approval.count')}>{a.count}</Row>
          {a.specHash ? <Row label={t('setup.approval.hash')}><code className="bz-ev-hash">{a.specHash}</code></Row> : null}
          {a.note ? <Row label={t('setup.approval.note')}>{a.note}</Row> : null}
        </dl>
      ) : <p>{a.state === 'unavailable' ? t('setup.unavailable') : t('setup.approval.none')}</p>}

      <h3 className="bz-ev-h">{t('setup.accounting')}</h3>
      <p>{t(`setup.accounting.${v.accounting}`)}</p>

      <h3 className="bz-ev-h">{t('setup.conditions')}</h3>
      <ul className="bz-ev-list-plain" data-testid="setup-conditions">
        {v.conditions.map((c) => <li key={c.key} data-state={c.state}>{t(`setup.cond.${c.key}`)} — <b>{t(`setup.state.${c.state}`)}</b></li>)}
      </ul>
      <p className="bz-ev-note">{t('setup.note')}</p>
    </>
  );
}
