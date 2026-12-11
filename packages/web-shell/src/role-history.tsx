// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:39 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — màn "Lịch sử vai" mặc định của lõi (mockup u6, chủ duyệt 2026-12-07), CHỈ ĐỌC:
//   ai gán / thu hồi / đổi luật / tạo · sửa · ngừng vai / đổi vai chính, lúc nào, lý do, biên nhận bằng chứng — từ `core.roles.history`.
//   Lọc trên URL (từ / đến ngày, người, vai, loại việc — đổi lọc: replace), tải thêm theo con trỏ, bốn trạng thái. Không có nút sửa / xoá dòng: lịch sử chỉ thêm.
// Dùng:
//   <RoleHistoryScreen call={call} search={location.search} onSearch={(s) => navigate(`/vai/lich-su${s}`, { replace: true })} />
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import type { Call } from './components.js';
import { Badge, Btn, Loading, PageHeader, State, toUiError } from './ui-kit.js';
import { DateInput } from './filter-kit.js';
import { todayIso } from './date-model.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
import { loadKind } from './lock-model.js';
import {
  HISTORY_KINDS, KIND_TONE, actorText, atText, hasFilter, historyInput, historyUrl, parseHistoryUrl, scopeOf, shortReceipt, subjectOf,
  collectHistory, historyCsv, historyFileName,
  type HistoryItem, type HistoryUrl,
} from './role-history-model.js';

type Err = { code?: string; message?: string; details?: Record<string, unknown>; requestId?: string } | null;
type Opt = { key: string; label: string };

/**
 * Props of `RoleHistoryScreen`: `call`, URL `search` / `onSearch`, `onSignIn`, preloaded history, roles and users, and an `onDownload` override for CSV export.
 * @bizcity-role CTR UIX GRD
 */
export interface RoleHistoryScreenProps {
  call: Call;
  /** Chuỗi tìm của URL (`?from=…&to=…&user=…&role=…&kind=…`). */ search: string;
  /** Đổi lọc ⇒ app thay URL (replace). */ onSearch: (next: string) => void;
  onSignIn?: () => void;
  /** Có sẵn (vẽ ở máy chủ / test). */ initial?: { data: HistoryItem[]; nextCursor?: string | null } | { error: Err };
  /** Vai (core.roles.list) / người (core.users.list) cho tên và ô lọc; thiếu ⇒ màn tự tải (lỗi ⇒ hiện mã). */ initialRoles?: Opt[]; initialUsers?: Opt[];
  // [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — xuất CSV đủ các trang theo bộ lọc; app thay cách tải tệp được (mặc định: tải về bằng trình duyệt)
  /** Tải tệp CSV (tên, nội dung). Thiếu ⇒ trình duyệt tải về. */ onDownload?: (name: string, text: string) => void;
}

const isErr = (v: unknown): v is { error: Err } => !!v && typeof v === 'object' && 'error' in (v as object);

/**
 * Role assignment history screen from `core.roles.history` with URL filters (date range, user, role, kind), load-more paging and CSV export of all pages.
 * @bizcity-role UIX GRD
 */
export function RoleHistoryScreen({ call, search, onSearch, onSignIn, initial, initialRoles, initialUsers, onDownload = browserDownload }: RoleHistoryScreenProps): ReactElement {
  const { t } = useT();
  const url = parseHistoryUrl(search);
  const key = historyUrl(url);
  const [items, setItems] = useState<HistoryItem[] | null>(initial && !isErr(initial) ? initial.data : null);
  const [next, setNext] = useState<string | null>(initial && !isErr(initial) ? initial.nextCursor ?? null : null);
  const [error, setError] = useState<Err>(isErr(initial) ? initial.error : null);
  const [more, setMore] = useState<'idle' | 'busy' | Err>('idle');
  const [tick, setTick] = useState(0);
  const [roles, setRoles] = useState<Opt[]>(initialRoles ?? []);
  const [users, setUsers] = useState<Opt[]>(initialUsers ?? []);
  const firstKey = useMemo(() => key, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [exporting, setExporting] = useState(false);
  const [exported, setExported] = useState<{ text: string; bad?: boolean } | null>(null);

  useEffect(() => {
    if (!initialRoles) call('core.roles.list', {}).then((r) => setRoles(Array.isArray(r?.roles) ? r.roles.map((x: Opt) => ({ key: x.key, label: x.label })) : []), () => {});
    if (!initialUsers) call('core.users.list', { limit: '200' }).then((r) => setUsers(((r?.data ?? []) as { id: unknown; full_name?: string; email?: string }[])
      .map((u) => ({ key: String(u.id), label: u.full_name || u.email || `#${u.id}` }))), () => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (initial && tick === 0 && key === firstKey) return;
    let live = true;
    setItems(null); setError(null); setMore('idle');
    call('core.roles.history', historyInput(url)).then((r) => {
      if (live) { setItems(Array.isArray(r?.data) ? r.data : []); setNext(r?.meta?.nextCursor ?? null); }
    }, (e) => { if (live) setError(e ?? { message: t('hist.load_failed') }); });
    return () => { live = false; };
  }, [key, tick]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = () => {
    if (!next || more === 'busy') return;
    setMore('busy');
    call('core.roles.history', historyInput(url, next)).then((r) => {
      setItems((old) => [...(old ?? []), ...(Array.isArray(r?.data) ? r.data : [])]); setNext(r?.meta?.nextCursor ?? null); setMore('idle');
    }, (e) => setMore(e ?? { message: t('list.load_more_failed') }));
  };
  const go = (p: Partial<HistoryUrl>) => { setExported(null); onSearch(historyUrl({ ...url, ...p })); };
  const userNames = useMemo(() => Object.fromEntries(users.map((u) => [u.key, u.label])), [users]);
  const roleNames = useMemo(() => Object.fromEntries(roles.map((r) => [r.key, r.label])), [roles]);

  const exportCsv = () => {
    if (exporting) return;
    setExporting(true); setExported(null);
    collectHistory(call, url).then(({ items: all, truncated }) => {
      const name = historyFileName(todayIso());
      onDownload(name, historyCsv(all, userNames, roleNames, t));
      setExporting(false); setExported({ text: t(truncated ? 'hist.export_capped' : 'hist.export_done', { count: all.length, file: name }) });
    }, (e) => { setExporting(false); setExported({ text: `${t('hist.export_failed')}: ${toUiError(e)?.message ?? ''}`.replace(/: $/, ''), bad: true }); });
  };
  const head = <PageHeader title={t('hist.title')} subtitle={t('hist.subtitle')}
    actions={<Btn data-act="export" busy={exporting} disabled={!items?.length} title={items?.length ? t('hist.export_hint') : t('hist.export_empty')} onClick={exportCsv}>{t('hist.export')}</Btn>} />;
  const filters = <div className="bz-rhist-filters" role="group" aria-label={t('hist.filters')}>
    <label className="bz-field"><span>{t('period.from')}</span><DateInput value={url.from} onValueChange={(v) => go({ from: v })} /></label>
    <label className="bz-field"><span>{t('period.to')}</span><DateInput value={url.to} min={url.from || undefined} onValueChange={(v) => go({ to: v })} /></label>
    <label className="bz-field"><span>{t('hist.user')}</span>
      <select value={url.user} data-filter="user" onChange={(e) => go({ user: e.target.value })}><option value="">{t('hist.all')}</option>
        {url.user && !userNames[url.user] && <option value={url.user}>#{url.user}</option>}
        {users.map((u) => <option key={u.key} value={u.key}>{u.label}</option>)}</select></label>
    <label className="bz-field"><span>{t('hist.role')}</span>
      <select value={url.role} data-filter="role" onChange={(e) => go({ role: e.target.value })}><option value="">{t('hist.all')}</option>
        {url.role && !roleNames[url.role] && <option value={url.role}>{url.role}</option>}
        {roles.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}</select></label>
    <label className="bz-field"><span>{t('hist.kind')}</span>
      <select value={url.kind} data-filter="kind" onChange={(e) => go({ kind: e.target.value as HistoryUrl['kind'] })}><option value="">{t('hist.all')}</option>
        {HISTORY_KINDS.map((k) => <option key={k} value={k}>{t(`hist.kind_${k}`)}</option>)}</select></label>
    {hasFilter(url) && <Btn size="sm" tone="ghost" data-act="clear" onClick={() => onSearch('')}>{t('hist.clear')}</Btn>}
  </div>;

  let body: ReactElement;
  if (error) {
    const k = loadKind(error); const ue = toUiError(error) ?? { message: t('hist.load_failed') };
    body = k === 'denied' ? <State kind="denied" title={t('hist.denied_title')} desc={t('users.denied_desc')} error={{ message: ue.message, code: ue.code, requestId: ue.requestId }} />
      : k === 'session' ? <State kind="error" title={t('users.session_title')} desc={t('users.session_desc')} error={ue} action={onSignIn ? <Btn tone="primary" data-act="sign-in" onClick={onSignIn}>{t('users.sign_in_again')}</Btn> : undefined} />
      : <State kind="error" title={t('hist.load_failed')} desc={ue.message} error={{ ...ue, hint: ue.hint ?? t('users.error_hint') }} action={<Btn onClick={() => setTick((n) => n + 1)}>{t('users.retry')}</Btn>} />;
  } else if (!items) body = <Loading text={t('hist.loading')} />;
  else if (items.length === 0) body = <State kind="empty" title={t(hasFilter(url) ? 'hist.empty_filtered' : 'hist.empty')} desc={t(hasFilter(url) ? 'users.empty_filtered_desc' : 'hist.empty_desc')}
    action={hasFilter(url) ? <Btn data-act="clear" onClick={() => onSearch('')}>{t('hist.clear')}</Btn> : undefined} />;
  else body = <>
    <div className="bz-rhist-frame">
      <table className="bz-rhist">
        <thead><tr><th>{t('hist.col_at')}</th><th>{t('hist.col_kind')}</th><th>{t('hist.col_subject')}</th><th>{t('hist.col_scope')}</th><th>{t('hist.col_actor')}</th><th>{t('hist.col_reason')}</th><th>{t('hist.col_receipt')}</th></tr></thead>
        <tbody>{items.map((it) => {
          const s = subjectOf(it, userNames, roleNames, t);
          return <tr key={it.id} data-kind={it.kind} data-id={it.id}>
            <td><time dateTime={it.at}>{atText(it.at)}</time></td>
            <td>{KIND_TONE[it.kind] ? <Badge tone={KIND_TONE[it.kind]}>{t(`hist.kind_${it.kind}`)}</Badge> : <span className="bz-rhist-plain">{t(`hist.kind_${it.kind}`)}</span>}</td>
            <td><b>{s.title}</b>{s.sub && <small>{s.sub}</small>}</td>
            <td>{scopeOf(it, t)}</td>
            <td>{actorText(it, t)}</td>
            <td>{it.reason ?? '—'}</td>
            <td>{it.receipt ? <code title={it.receipt}>{shortReceipt(it.receipt)}</code> : <span title={t('hist.no_receipt')}>—</span>}</td>
          </tr>;
        })}</tbody>
      </table>
    </div>
    {next && <div className="bz-rhist-more">
      <Btn data-act="more" busy={more === 'busy'} onClick={loadMore}>{t('list.load_more')}</Btn>
      {more && typeof more === 'object' && <span className="bz-err" role="alert">{more.message}</span>}
    </div>}
  </>;

  return <section className="bz-rhist-screen">
    {head}
    {filters}
    {exported && <div className={exported.bad ? 'bz-state bz-err' : 'bz-state bz-ok'} role={exported.bad ? 'alert' : 'status'} data-note="export">{exported.text}</div>}
    {body}
    <p className="bz-rhist-note">{t('hist.note')}</p>
  </section>;
}

// [2026-12-08 07:39 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — CSS chỉ token, lớp `bz-rhist*` riêng (L-99); bảng cuộn ngang trong khung khi hẹp
/**
 * Token-only CSS for the role history screen (`.bz-rhist*` classes).
 * @bizcity-role UIX
 */
export const ROLE_HISTORY_CSS = `
.bz-rhist-screen{display:flex;flex-direction:column;gap:var(--space-3);min-width:0}
.bz-rhist-filters{display:flex;flex-wrap:wrap;gap:var(--space-2);align-items:flex-end}
.bz-rhist-filters .bz-field{display:flex;flex-direction:column;gap:var(--space-1);font-size:var(--fs-sm)}
.bz-rhist-frame{overflow-x:auto;background:var(--card);border:1px solid var(--border);border-radius:var(--radius)}
.bz-rhist{width:100%;border-collapse:collapse;font-size:var(--fs-sm)}
.bz-rhist th,.bz-rhist td{padding:var(--space-2);border-bottom:1px solid var(--border);text-align:left;vertical-align:top}
.bz-rhist th{color:var(--muted-foreground);font-weight:600;white-space:nowrap}
.bz-rhist td:first-child{white-space:nowrap}
.bz-rhist td b,.bz-rhist td small{display:block}
.bz-rhist small,.bz-rhist-plain,.bz-rhist-note{color:var(--muted-foreground);font-size:var(--fs-xs)}
.bz-rhist code{font-family:var(--font-mono);font-size:var(--fs-xs)}
.bz-rhist-more{display:flex;gap:var(--space-2);align-items:center;justify-content:center}
.bz-rhist-note{margin:0}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: ô lọc một hàng mỗi ô, nút / ô 44 px (bảng cuộn ngang trong khung) */
@media (max-width:640px){.bz-rhist-filters .bz-field{flex:1 1 100%}.bz-rhist-screen .bz-btn,.bz-rhist-filters select,.bz-rhist-filters input{min-height:var(--control)}}
`;
/** Tải tệp bằng trình duyệt (Blob + liên kết tạm). Không có trình duyệt ⇒ không làm gì. */
function browserDownload(name: string, text: string): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) return;
  const href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 0);
}
/**
 * Render a `<style>` element that injects `ROLE_HISTORY_CSS` once.
 * @bizcity-role UIX
 */
export function RoleHistoryStyles() { return styleEl('role-history', ROLE_HISTORY_CSS); }
