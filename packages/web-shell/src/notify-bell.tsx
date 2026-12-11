// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 07:18 PM Johnny Chu - Chu Hoàng Anh] S005-F8-3 đợt 2 — chuông thông báo của khung (mockup n7 khung chuông + thanh trên web-shell.html, chủ duyệt) và
//   màn mở lại một việc nhập nền từ đường dẫn chuông `/imports/<id>` (bàn giao #288).
/**
 * NotificationBell: 🔔 + số chưa đọc (core.notify.mine), bảng thông báo: chấm chưa đọc, tiêu đề, dòng phụ, giờ; bấm một mục ⇒ đánh dấu đã đọc + mở đường dẫn
 * (app quyết cách mở — vd đổi hash); "Đánh dấu đã đọc" ⇒ core.notify.read cho các mục chưa đọc đang hiện. Đọc lại khi mở bảng và mỗi 60 giây.
 * Máy chủ chưa gắn core.notify.* (NOT_FOUND phía trình khách) ⇒ không vẽ gì.
 * ImportJobView: đọc core.imports.get + màn của thực thể (core.meta.screens) ⇒ sheet nhập ở khung n7 (đang chạy / có lỗi / chờ ghi / đã ghi).
 */
import { useEffect, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import type { ScreenMeta } from './model.js';
import { useT } from './i18n.js';
import { ImportSheet } from './import-sheet.js';
import { jobView, type ImportJob } from './import-model.js';

/**
 * In-app notification: id, source, title, optional body and link, creation time and read flag.
 * @bizcity-role CTR EVT UIX
 */
export interface NotifyItem { id: string; source: string; title: string; body: string | null; link: string | null; createdAt: string; read: boolean }

/**
 * `/imports/<id>` ⇒ mã việc nhập; đường dẫn khác ⇒ null.
 * @bizcity-role UIX
 */
export function importLink(link: string | null | undefined): string | null {
  const m = /^\/imports\/(\d{1,18})$/.exec(String(link ?? ''));
  return m ? m[1]! : null;
}
// [2026-12-10 12:03 AM Johnny Chu - Chu Hoàng Anh] S003-9 — ref của lõi ("vidu.tai-san:12") hoặc refLink ("/app/vidu/tai-san/12") ⇒ { entity, id } để app mở màn chi tiết
/**
 * `ns.ten:id` hoặc `/app/ns/ten/id` ⇒ { entity: "ns.ten", id }; dạng khác ⇒ null.
 * @bizcity-role UIX GRD
 */
export function refTarget(refOrLink: string | null | undefined): { entity: string; id: string } | null {
  const s = String(refOrLink); // null / undefined ⇒ chuỗi không khớp ⇒ null
  const m = /^([a-z][a-z0-9_-]*\.[a-z0-9._-]+):([A-Za-z0-9_-]{1,64})$/.exec(s) ?? /^\/app\/([a-z][a-z0-9_-]*)\/([a-z0-9._-]+)\/([A-Za-z0-9_-]{1,64})$/.exec(s);
  if (!m) return null;
  return m.length === 3 ? { entity: m[1]!, id: m[2]! } : { entity: `${m[1]}.${m[2]}`, id: m[3]! };
}
/**
 * Mã các mục chưa đọc (gửi core.notify.read, tối đa 100).
 * @bizcity-role UIX
 */
export const unreadIds = (items: NotifyItem[]): string[] => items.filter((i) => !i.read).map((i) => i.id).slice(0, 100);
/**
 * Giờ:phút theo máy người xem (dòng phụ của mục).
 * @bizcity-role UIX FND
 */
export const timeOf = (iso: string): string => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/**
 * Header bell polling `core.notify.mine` every 60 s: unread count, notification list, mark-as-read and link opening; renders nothing when the service is absent.
 * @bizcity-role UIX EVT
 */
export function NotificationBell({ call, onOpenLink, initial, initialOpen = false }: {
  call: Call; onOpenLink?: (link: string) => void;
  /** Dữ liệu sẵn (render máy chủ / test). */ initial?: { items: NotifyItem[]; unread: number }; initialOpen?: boolean;
}): ReactElement | null {
  const { t } = useT();
  const [data, setData] = useState<{ items: NotifyItem[]; unread: number } | null>(initial ?? null);
  const [state, setState] = useState<'ready' | 'off' | 'error' | 'loading'>(initial ? 'ready' : 'loading');
  const [open, setOpen] = useState(initialOpen);
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (initial && tick === 0) return;
    let live = true;
    call('core.notify.mine', {}).then((r) => { if (live) { setData(r); setState('ready'); } },
      (e) => { if (live) setState(e?.code === 'NOT_FOUND' && !e?.status ? 'off' : 'error'); });
    return () => { live = false; };
  }, [tick]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (state === 'off') return; const id = setInterval(() => setTick((n) => n + 1), 60_000); return () => clearInterval(id); }, [state]);
  if (state === 'off') return null;
  const items = data?.items ?? [];
  const unread = data?.unread ?? 0;
  const mark = (ids: string[]) => { if (!ids.length) return Promise.resolve(); return call('core.notify.read', { ids }).then(() => setTick((n) => n + 1), () => undefined); };
  return (
    <span className="bz-bell">
      <button type="button" className="bz-bell-btn" aria-haspopup="true" aria-expanded={open} aria-label={t('bell.button', { count: unread })}
        onClick={() => { const o = !open; setOpen(o); if (o) setTick((n) => n + 1); }}>🔔{unread > 0 && <b className="bz-bell-n">{unread > 99 ? '99+' : unread}</b>}</button>
      {open && <div className="bz-bell-pop" role="dialog" aria-label={t('bell.title')}>
        <header><b>🔔 {t('bell.title')}</b>{unread > 0 && <button type="button" className="bz-bell-all" onClick={() => void mark(unreadIds(items))}>{t('bell.mark_read')}</button>}</header>
        {state === 'loading' && !data ? <p className="bz-hint" role="status">{t('state.loading')}</p>
          : state === 'error' ? <p className="bz-field-error" role="alert">{t('bell.load_failed')} <button type="button" onClick={() => setTick((n) => n + 1)}>{t('common.retry')}</button></p>
          : items.length === 0 ? <p className="bz-hint">{t('bell.empty')}</p>
          : <ul>{items.map((i) => (
              <li key={i.id} data-read={i.read || undefined}>
                <button type="button" onClick={() => { void mark(i.read ? [] : [i.id]); if (i.link) { setOpen(false); onOpenLink?.(i.link); } }}>
                  <span className={`bz-bell-dot${i.read ? ' bz-off' : ''}`} aria-hidden="true" />
                  <span><b>{i.title}</b><small className="bz-hint">{[i.body, timeOf(i.createdAt)].filter(Boolean).join(' · ')}</small></span>
                </button>
              </li>))}</ul>}
      </div>}
    </span>
  );
}

/**
 * Mở lại một việc nhập nền theo mã (đường dẫn chuông `/imports/<id>`).
 * @bizcity-role UIX DAT
 */
export function ImportJobView({ call, id, onClose, onWritten, initial }: {
  call: Call; id: string; onClose: () => void; onWritten?: (r: { count: number; at: string }) => void;
  /** Dữ liệu sẵn (render máy chủ / test). */ initial?: { job: ImportJob; meta: ScreenMeta } | { error: { code?: string; message?: string } };
}): ReactElement {
  const { t } = useT();
  const [got, setGot] = useState<{ job: ImportJob; meta: ScreenMeta } | { error: { code?: string; message?: string } } | null>(initial ?? null);
  useEffect(() => {
    if (initial) return;
    let live = true;
    (async () => {
      const job = (await call('core.imports.get', { id })) as ImportJob & { entity: string };
      const all = ((await call('core.meta.screens', {}))?.screens ?? []) as ScreenMeta[];
      const meta = all.find((m) => m.entity === job.entity && m.import);
      if (!meta) throw { code: 'FORBIDDEN', message: t('import.job.no_screen') };
      return { job, meta };
    })().then((r) => { if (live) setGot(r); }, (e) => { if (live) setGot({ error: e ?? {} }); });
    return () => { live = false; };
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!got) return <div className="bz-state bz-loading" role="status">{t('import.job.loading')}</div>;
  if ('error' in got) {
    const gone = got.error.code === 'NOT_FOUND';
    return <div className={`bz-state ${gone ? 'bz-empty' : 'bz-error'}`} role={gone ? 'status' : 'alert'}>{gone ? t('import.job.gone') : got.error.message ?? t('import.err.unknown')}
      {got.error.code ? <code className="bz-code"> {got.error.code}</code> : null} <button type="button" onClick={onClose}>{t('import.close')}</button></div>;
  }
  const done = jobView(got.job).phase === 'done';
  return <ImportSheet meta={got.meta} call={call} onClose={onClose} {...(onWritten ? { onWritten } : {})}
    initial={{ step: done ? 4 : 3, mode: 'bg', job: got.job, file: { name: got.job.fileName, format: 'csv', content: '', size: 0 } }} />;
}
