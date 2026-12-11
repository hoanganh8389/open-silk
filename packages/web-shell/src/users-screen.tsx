// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — màn "Người dùng" mặc định của lõi (mockup u2, chủ duyệt 2026-12-07; Q-UI-5: dựng trên DataGrid chế độ máy chủ).
//   Danh sách từ `core.users.list` (lọc / sắp / con trỏ trên URL — R-ROUTE; bộ lọc đã lưu; xuất CSV qua `core.users.export`): người dùng + email, vai chính, vai theo đơn vị
//   (phạm vi, hạn), đăng nhập gần nhất + số phiên đang mở, trạng thái lõi suy ra, nút theo trạng thái. Màn TỰ gọi: gửi lại / thu hồi lời mời, gỡ tạm khoá (hỏi lại bằng Confirm).
//   Khoá / mở khoá cần lý do + xác thực lại ⇒ app mở sheet (u7) qua onLock / onUnlock; mời / tạo ⇒ onInvite / onCreate (u3); bấm dòng ⇒ onOpen (u4).
//   Lõi không trả lý do khoá / hạn tạm khoá / hạn lời mời ở danh sách ⇒ chưa hiện (bàn giao lane T, xem LANES).
/**
 *   <UsersScreen call={call} search={location.search} onSearch={(s) => navigate(`/nguoi-dung${s}`)} meId={me.id}
 *     onOpen={(id) => navigate(`/nguoi-dung/${id}`)} onInvite={…} onCreate={…} onLock={(u) => …} onUnlock={(u) => …} />
 */
import { useEffect, useMemo, useState, type ReactElement } from 'react';
import { DataGrid, type Column } from './data-grid.js';
import { FilterSheet, SavedViews, downloadExport, type Call } from './components.js';
import { Badge, Btn, Confirm, Empty, ErrorBox, Loading, PageHeader, State, toUiError } from './ui-kit.js';
import { filterChips, listInput, listUrl, parseListUrl } from './model.js';
import { cellToCoreFilters, coreFiltersToCell } from './grid-model.js';
import { dateTime, parseNum, type FormatOptions } from './format.js';
import { useT } from './i18n.js';
import { styleEl } from './style-el.js';
// [2026-12-08 06:12 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 — sheet khoá / mở khoá có lý do dùng sẵn; bốn trạng thái (không có quyền · phiên hết · lỗi có cách sửa · rỗng có việc làm tiếp)
import { LockUserSheet } from './lock-sheet.js';
import { loadKind, type LockAction } from './lock-model.js';
import {
  CONFIRM_VERBS, VERB_ACTION, extraAssignments, isUserStatus, isWriteVerb, rowVerbs, scopeText, sessionCount, statusTone, toUserRow, usersMeta,
  type UserRow, type UserVerb,
} from './users-model.js';

type Err = { code?: string; message?: string; hint?: string; requestId?: string } | null;

/**
 * Props of `UsersScreen`: `call`, URL `search` / `onSearch`, current user id, `canWrite`, open / invite / create / lock / unlock / export callbacks and preloaded data.
 * @bizcity-role CTR UIX GRD
 */
export interface UsersScreenProps {
  call: Call;
  /** Chuỗi query đang mở (`?q=&f.status.in=…&sort=`) — app giữ trên URL. */
  search: string;
  onSearch: (search: string) => void;
  /** Id người đang đăng nhập: dòng của chính mình không có nút sửa. */
  meId?: string;
  /** Người xem có quyền users:write? Không ⇒ nút ghi khoá kèm lý do. Mặc định có (lõi vẫn kiểm). */
  canWrite?: boolean;
  onOpen?: (id: string) => void;
  onInvite?: () => void;
  onCreate?: () => void;
  /** Sheet khoá / mở khoá riêng của app; thiếu ⇒ dùng LockUserSheet của lõi. */
  onLock?: (u: UserRow) => void;
  onUnlock?: (u: UserRow) => void;
  /** Phiên hết / bị thu hồi khi tải ⇒ nút "Đăng nhập lại" gọi hàm này. */
  onSignIn?: () => void;
  /** Tệp xuất đã về; thiếu ⇒ tự tải xuống. */
  onExported?: (file: { filename?: string; content?: string; contentType?: string; encoding?: string; format: string }) => void;
  /** Khoá bộ lọc đã lưu (tuỳ chọn cá nhân). `false` ⇒ tắt. */
  viewsKey?: string | false;
  /** Dữ liệu có sẵn (vẽ ở máy chủ / test). */
  initial?: { rows: Record<string, unknown>[]; next?: string | null } | { error: Err };
  initialRoles?: { key: string; label: string }[];
  /** Đổi để tải lại (vd sau khi sheet mời / khoá đóng). */
  reloadKey?: unknown;
  format?: FormatOptions;
}

/**
 * Users list screen driven by the URL query: search, filters and saved views, role labels from `core.roles.list`, and invite, create, open, lock / unlock and export actions.
 * @bizcity-role UIX GRD
 */
export function UsersScreen({ call, search, onSearch, meId, canWrite = true, onOpen, onInvite, onCreate, onLock, onUnlock, onSignIn, onExported, viewsKey = 'core.users', initial, initialRoles, reloadKey, format }: UsersScreenProps): ReactElement {
  const { t } = useT();
  const [roles, setRoles] = useState(initialRoles ?? null);
  useEffect(() => {
    if (initialRoles) return;
    let live = true;
    call('core.roles.list', {}).then((r) => { if (live) setRoles(((r?.roles ?? []) as { key: string; label: string }[]).map((x) => ({ key: x.key, label: x.label }))); }, () => { if (live) setRoles([]); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const meta = useMemo(() => usersMeta(t, roles ?? []), [t, roles]);
  const roleLabel = (k: string) => roles?.find((r) => r.key === k)?.label ?? k;
  const st = parseListUrl(search, meta);
  const key = listUrl(st);
  const first = initial && 'rows' in initial ? initial : null;
  const [rows, setRows] = useState<UserRow[] | null>(first ? first.rows.map(toUserRow) : null);
  const [next, setNext] = useState<string | null>(first?.next ?? null);
  const [error, setError] = useState<Err>(initial && 'error' in initial ? initial.error : null);
  const [tick, setTick] = useState(0);
  const [more, setMore] = useState<'idle' | 'busy' | Err>('idle');
  const [filterOpen, setFilterOpen] = useState(false);
  const [cellErr, setCellErr] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ verb: UserVerb; row: UserRow } | null>(null);
  const [note, setNote] = useState<{ text: string; bad?: Err } | null>(null);
  const [lockFor, setLockFor] = useState<{ action: LockAction; row: UserRow } | null>(null);
  const firstKey = useMemo(() => key, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (initial && tick === 0 && key === firstKey && reloadKey === undefined) return;
    let live = true;
    setRows(null); setError(null); setMore('idle');
    call('core.users.list', listInput(st)).then((r) => {
      if (live) { setRows(((r?.data ?? []) as Record<string, unknown>[]).map(toUserRow)); setNext(r?.meta?.nextCursor ?? null); }
    }, (e) => { if (live) setError(e ?? { message: t('users.load_failed') }); });
    return () => { live = false; };
  }, [key, tick, reloadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const loadMore = () => {
    if (!next || more === 'busy') return;
    setMore('busy');
    call('core.users.list', listInput({ ...st, cursor: next })).then((r) => {
      setRows((old) => [...(old ?? []), ...((r?.data ?? []) as Record<string, unknown>[]).map(toUserRow)]); setNext(r?.meta?.nextCursor ?? null); setMore('idle');
    }, (e) => setMore(e ?? { message: t('list.load_more_failed') }));
  };
  const run = (verb: UserVerb, row: UserRow) => {
    const action = VERB_ACTION[verb];
    if (!action) return;
    setAsk(null); setBusy(row.id); setNote(null);
    call(action, { id: row.id }).then(() => {
      setBusy(null); setNote({ text: t(`users.done_${verb}`, { name: row.full_name || row.email }) }); setTick((n) => n + 1);
    }, (e) => { setBusy(null); setNote({ text: t(`users.failed_${verb}`, { name: row.full_name || row.email }), bad: e ?? {} }); });
  };
  const press = (verb: UserVerb, row: UserRow) => {
    if (verb === 'open') onOpen?.(row.id);
    else if (verb === 'lock') (onLock ? onLock(row) : setLockFor({ action: 'lock', row }));
    else if (verb === 'unlock') (onUnlock ? onUnlock(row) : setLockFor({ action: 'unlock', row }));
    else if (CONFIRM_VERBS.has(verb)) setAsk({ verb, row });
    else run(verb, row);
  };
  /** Nút có người xử lý: "Mở" cần onOpen, khoá / mở khoá cần sheet của app; nút màn tự gọi luôn có. */
  const handled = (v: UserVerb) => (v === 'open' ? !!onOpen : true);
  const noWrite = t('users.need_write');
  const gridWords = { yes: t('grid.yes'), no: t('grid.no'), blank: t('grid.blank'), total: t('grid.total') };
  const fmt = (v: string | null) => (v ? dateTime(v, format) : '');

  const columns: Column<UserRow>[] = [
    { key: 'full_name', header: t('users.col_user'), width: 240, value: (r) => r.full_name, render: (r) => <span className="bz-user-cell"><b>{r.full_name || r.email}</b>
      <small>{r.email}{meId && r.id === meId ? ` · ${t('users.you')}` : ''}</small></span> },
    { key: 'role', header: t('users.col_role'), width: 160, value: (r) => roleLabel(r.role), render: (r) => roleLabel(r.role) },
    { key: 'assignments', header: t('users.col_assignments'), width: 240, noSort: true, value: (r) => extraAssignments(r).map((a) => a.label).join(', '),
      render: (r) => { const xs = extraAssignments(r); return xs.length ? <span className="bz-user-roles">{xs.map((a) => <span key={a.id} data-kind={a.kind}>{a.label}<small>{scopeText(a, t)}</small></span>)}</span> : <span className="bz-user-none">—</span>; } },
    { key: 'last_login_at', header: t('users.col_last_login'), width: 170, type: 'datetime', value: (r) => r.last_login_at, render: (r) => {
      const n = sessionCount(r);
      return r.last_login_at ? <span className="bz-user-cell">{fmt(r.last_login_at)}{n > 0 && <small>{t('users.sessions', { count: n })}</small>}</span> : <span className="bz-user-none">—</span>;
    } },
    { key: 'status', header: t('users.col_status'), width: 170, value: (r) => r.status, render: (r) => <span data-status={r.status}><Badge tone={statusTone(r.status)}>{isUserStatus(r.status) ? t(`users.status_${r.status}`) : r.status}</Badge></span> },
    { key: 'actions', header: t('users.col_actions'), title: t('users.col_actions'), width: 240, noSort: true, noFilter: true, noExport: true, render: (r) => {
      if (meId && r.id === meId) return <span className="bz-user-acts"><span className="bz-user-none">{t('users.self_note')}</span></span>;
      return <span className="bz-user-acts" onClick={(e) => e.stopPropagation()}>{rowVerbs(r, meId).filter(handled).map((v) => {
        const locked = isWriteVerb(v) && !canWrite;
        return <Btn key={v} size="sm" tone={v === 'lock' || v === 'revoke_invite' ? 'ghost' : 'default'} data-verb={v} disabled={locked || busy === r.id} busy={busy === r.id && !!VERB_ACTION[v]}
          title={locked ? noWrite : undefined} onClick={() => press(v, r)}>{t(v === 'unlock' && r.status === 'pending_approval' ? 'users.verb_approve' : `users.verb_${v}`)}</Btn>;
      })}</span>;
    } },
  ];
  const filterable = (k: string) => meta.list!.filters.some((x) => x.name === k);

  return (
    <section className="bz-users" aria-label={t('users.title')}>
      <PageHeader title={t('users.title')} subtitle={t('users.subtitle')} actions={<>
        <Btn data-act="export" onClick={() => call('core.users.export', { ...listInput(st), format: 'csv' }).then((r) => (onExported ?? downloadExport)({ ...r, format: 'csv' }), (e) => setNote({ text: t('users.export_failed'), bad: e ?? {} }))}
          disabled={!canWrite} title={canWrite ? undefined : noWrite}>{t('users.export')}</Btn>
        {onCreate && <Btn data-act="create" disabled={!canWrite} title={canWrite ? undefined : noWrite} onClick={onCreate}>{t('users.create')}</Btn>}
        {onInvite && <Btn data-act="invite" tone="primary" disabled={!canWrite} title={canWrite ? undefined : noWrite} onClick={onInvite}>{t('users.invite')}</Btn>}
      </>} />
      <div className="bz-chips">
        <input className="bz-search" type="search" aria-label={t('users.search')} placeholder={t('users.search')} key={st.q} defaultValue={st.q}
          onKeyDown={(e) => { if (e.key === 'Enter') onSearch(listUrl({ ...st, q: (e.target as HTMLInputElement).value, cursor: '' })); }} />
        {filterChips(meta, st, t).map((c) => (
          <span key={`${c.field}.${c.op}`} className="bz-chip">{c.text}<button type="button" aria-label={t('list.remove_filter', { filter: c.text })} onClick={() => onSearch(listUrl(c.without))}>✕</button></span>
        ))}
        <button type="button" className="bz-chip bz-chip-add" aria-expanded={filterOpen} onClick={() => setFilterOpen(true)}>{t('list.add_filter')}</button>
        {viewsKey && <SavedViews meta={meta} call={call} viewsKey={viewsKey} search={search} onSearch={onSearch} />}
      </div>
      {filterOpen && <FilterSheet meta={meta} st={st} onClose={() => setFilterOpen(false)} onApply={(n) => { setFilterOpen(false); onSearch(listUrl(n)); }} />}
      {note && (note.bad ? <ErrorBox error={{ ...note.bad, message: note.bad.message ? `${note.text} ${note.bad.message}` : note.text }} /> : <div className="bz-state bz-ok" role="status">{note.text}</div>)}
      {error ? (() => {
        const k = loadKind(error); const ue = toUiError(error) ?? { message: t('users.load_failed') };
        if (k === 'denied') return <State kind="denied" title={t('users.denied_title')} desc={t('users.denied_desc')} error={{ message: ue.message, code: [ue.code, (error as { details?: { reason?: string } })?.details?.reason].filter(Boolean).join(' · ') || undefined, requestId: ue.requestId }} />;
        if (k === 'session') return <State kind="error" title={t('users.session_title')} desc={t('users.session_desc')} error={{ ...ue, message: ue.message }} action={onSignIn ? <Btn tone="primary" data-act="sign-in" onClick={onSignIn}>{t('users.sign_in_again')}</Btn> : undefined} />;
        return <State kind="error" title={t('users.load_failed')} desc={ue.message} error={{ ...ue, hint: ue.hint ?? t('users.error_hint') }} action={<Btn onClick={() => setTick((n) => n + 1)}>{t('users.retry')}</Btn>} />;
      })()
        : rows === null ? <Loading text={t('users.loading')} />
        : rows.length === 0 ? <Empty text={st.q || st.filters.length ? t('users.empty_filtered') : t('users.empty')} desc={st.q || st.filters.length ? t('users.empty_filtered_desc') : t('users.empty_desc')} actions={onInvite && canWrite && !st.q && !st.filters.length ? <Btn tone="primary" onClick={onInvite}>{t('users.invite')}</Btn> : undefined} />
        : <DataGrid<UserRow>
          rows={rows} rowKey={(r) => r.id} storageKey="core.users" columns={columns} format={format}
          onRowClick={onOpen ? (r) => onOpen(r.id) : undefined}
          rowClassName={(r) => (r.status === 'locked' ? 'bz-user-dim' : meId && r.id === meId ? 'bz-user-me' : '')}
          server={{
            sort: st.sort.map((x) => ({ key: x.field, dir: x.dir })),
            sortable: (k) => !!meta.list!.columns.find((c) => c.name === k)?.sort,
            onSort: (k, add) => {
              const s0 = st.sort.find((x) => x.field === k);
              const dir: 'asc' | 'desc' = s0?.dir === 'asc' ? 'desc' : 'asc';
              const sort = add ? (s0 ? st.sort.map((x) => (x.field === k ? { ...x, dir } : x)) : [...st.sort, { field: k, dir: 'asc' as const }]) : [{ field: k, dir }];
              onSearch(listUrl({ ...st, cursor: '', sort }));
            },
            filterable,
            filters: Object.fromEntries(meta.list!.filters.map((x) => [x.name, coreFiltersToCell(st.filters, x, gridWords)])),
            filterErrors: cellErr,
            onFilter: (k, text) => {
              const fm = meta.list!.filters.find((x) => x.name === k);
              if (!fm) return;
              const r = cellToCoreFilters(text, fm, parseNum);
              if (!r.ok) { setCellErr((e) => ({ ...e, [k]: t(r.reason === 'op' ? 'grid.filter_bad_op' : 'grid.filter_bad_value') })); return; }
              setCellErr((e) => { const x = { ...e }; delete x[k]; return x; });
              onSearch(listUrl({ ...st, cursor: '', filters: [...st.filters.filter((x) => x.field !== k), ...r.filters] }));
            },
          }}
        />}
      {rows !== null && rows.length > 0 && <p className="bz-users-foot">{t(next ? 'users.count_more' : 'users.count', { count: rows.length })} {t('users.no_delete')}</p>}
      {more !== 'idle' && more !== 'busy' && <ErrorBox error={more ?? { message: t('list.load_more_failed') }} />}
      {next && <button type="button" className="bz-more" disabled={more === 'busy'} aria-busy={more === 'busy'} onClick={loadMore}>{more === 'busy' ? t('list.loading_more') : t('list.load_more')}</button>}
      {lockFor && <LockUserSheet open call={call} action={lockFor.action} user={lockFor.row} onClose={() => setLockFor(null)}
        onDone={(r) => { setNote({ text: t(`users.done_${r.action === 'unlock' && lockFor.row.status === 'pending_approval' ? 'approve' : r.action}`, { name: lockFor.row.full_name || lockFor.row.email }) }); setTick((n) => n + 1); }} />}
      <Confirm open={!!ask} danger={ask?.verb === 'revoke_invite'} title={ask ? t(`users.confirm_${ask.verb}_title`, { name: ask.row.full_name || ask.row.email }) : ''}
        consequence={ask ? t(`users.confirm_${ask.verb}_body`) : ''} confirmLabel={ask ? t(`users.verb_${ask.verb}`) : undefined}
        busy={!!ask && busy === ask.row.id} onConfirm={() => ask && run(ask.verb, ask.row)} onCancel={() => setAsk(null)} />
    </section>
  );
}

// [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 — CSS chỉ token, lớp `bz-user*` / `bz-users*` riêng (L-99)
/**
 * CSS string for the Users screen: user and role cells, action buttons, dimmed and current-user rows, and mobile touch targets.
 * @bizcity-role UIX
 */
export const USERS_CSS = `
.bz-users{display:flex;flex-direction:column;gap:var(--space-3);min-width:0}
.bz-user-cell{display:flex;flex-direction:column;min-width:0}
.bz-user-cell small,.bz-user-roles small{color:var(--muted-foreground);font-size:var(--fs-xs);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bz-user-roles{display:flex;flex-direction:column;gap:var(--space-1)}
.bz-user-roles>span{display:flex;flex-direction:column}
.bz-user-none{color:var(--subtle-foreground)}
.bz-user-acts{display:flex;flex-wrap:wrap;gap:var(--space-1)}
.bz-user-dim td{color:var(--muted-foreground)}
.bz-user-me td:first-child b::after{content:"";display:inline-block;width:6px;height:6px;margin-left:var(--space-1);border-radius:50%;background:var(--primary);vertical-align:middle}
.bz-users-foot{margin:0;color:var(--muted-foreground);font-size:var(--fs-sm)}
/* [2026-12-08 08:50 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a — điện thoại: nút chạm 44 px (danh sách đã thành thẻ ở DataGrid) */
@media (max-width:640px){.bz-users .bz-btn{min-height:var(--control)}}
`;
/**
 * CSS màn Người dùng: một lần mỗi trang (ScreenStyles đã kèm).
 * @bizcity-role UIX
 */
export function UsersStyles() { return styleEl('users', USERS_CSS); }
