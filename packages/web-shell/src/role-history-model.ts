// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:39 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a — mô hình thuần của màn "Lịch sử vai" (mockup u6): đọc `core.roles.history` (RoleHistoryItem),
//   lọc trên URL (từ / đến ngày theo giờ Việt Nam, người, vai, loại việc), dựng chữ cho từng cột (lúc, việc, đối tượng, phạm vi · hiệu lực, ai làm, biên nhận). Không React.
import type { ShellT } from './i18n-core.js';
import { addDays, showDate, splitIso } from './date-model.js';

/**
 * Kinds of role history entries: assignments, revocations, rule changes, role create / update / archive and primary role changes.
 * @bizcity-role CTR GRD
 */
export const HISTORY_KINDS = ['assigned', 'revoked', 'rule_added', 'rule_removed', 'role_created', 'role_updated', 'role_archived', 'primary_role_changed'] as const;
/**
 * Role history entry kind, one of `HISTORY_KINDS`.
 * @bizcity-role CTR GRD
 */
export type HistoryKind = (typeof HISTORY_KINDS)[number];
/**
 * Number of role history rows requested per page from `core.roles.history`.
 * @bizcity-role UIX DAT
 */
export const HISTORY_PAGE = 50;

/**
 * Role history entry: id, time, kind, source, actor, affected user and roles, scope and validity, permission rule, reason and receipt.
 * @bizcity-role CTR GRD
 */
export interface HistoryItem {
  id: string; at: string; kind: HistoryKind; source: string;
  actor: { kind: 'user' | 'system'; id: string; name?: string };
  userId?: string; role?: string; previousRole?: string;
  scope?: { type: 'tenant' | 'branch' | 'warehouse' | 'org_unit'; id?: string }; purpose?: string; validFrom?: string; validTo?: string;
  permission?: string; effect?: 'allow' | 'deny'; reason?: string; receipt?: string;
}

/**
 * Màu nhãn "Việc": gán / tạo xanh, thu hồi đỏ, đổi luật / sửa xanh dương, đổi vai chính vàng, ngừng vai xám.
 * @bizcity-role UIX
 */
export const KIND_TONE: Record<HistoryKind, 'success' | 'danger' | 'info' | 'warning' | undefined> = {
  assigned: 'success', revoked: 'danger', rule_added: 'info', rule_removed: 'info', role_created: 'success', role_updated: 'info', role_archived: undefined, primary_role_changed: 'warning',
};

/**
 * Role history filters kept in the URL: date range, user id, role key and entry kind.
 * @bizcity-role CTR UIX
 */
export interface HistoryUrl { from: string; to: string; user: string; role: string; kind: HistoryKind | '' }
const ROLE_KEY = /^[a-z][a-z0-9_-]{1,59}$/;
/**
 * `?from=yyyy-mm-dd&to=…&user=…&role=…&kind=…` — giá trị sai bị bỏ (không báo lỗi trên URL).
 * @bizcity-role UIX GRD
 */
export function parseHistoryUrl(search: string): HistoryUrl {
  const q = new URLSearchParams(search);
  const day = (k: string) => (splitIso(q.get(k)) ? String(q.get(k)).slice(0, 10) : '');
  const kind = q.get('kind') ?? '';
  return {
    from: day('from'), to: day('to'),
    user: /^[0-9]{1,18}$/.test(q.get('user') ?? '') ? q.get('user')! : '',
    role: ROLE_KEY.test(q.get('role') ?? '') ? q.get('role')! : '',
    kind: (HISTORY_KINDS as readonly string[]).includes(kind) ? (kind as HistoryKind) : '',
  };
}
/**
 * Serialize role history filters into a `?from=…&to=…&user=…&role=…&kind=…` query string, omitting empty values.
 * @bizcity-role UIX
 */
export function historyUrl(u: HistoryUrl): string {
  const q = new URLSearchParams();
  for (const k of ['from', 'to', 'user', 'role', 'kind'] as const) if (u[k]) q.set(k, u[k]);
  const s = q.toString();
  return s ? `?${s}` : '';
}
/**
 * Return true when any role history filter (dates, user, role or kind) is set.
 * @bizcity-role UIX
 */
export const hasFilter = (u: HistoryUrl): boolean => !!(u.from || u.to || u.user || u.role || u.kind);

/**
 * Đầu ngày theo giờ Việt Nam (UTC+7) ⇒ ISO UTC: '2026-09-01' ⇒ '2026-08-31T17:00:00Z'.
 * @bizcity-role FND
 */
export function vnDayStart(iso: string): string {
  const p = splitIso(iso)!;
  return new Date(Date.UTC(p.y, p.m - 1, p.d) - 7 * 3600_000).toISOString().replace('.000Z', 'Z');
}
/**
 * Đầu vào core.roles.history: "đến ngày" gồm cả ngày đó (lõi: `to` không gồm ⇒ đầu ngày hôm sau).
 * @bizcity-role DAT GRD
 */
export function historyInput(u: HistoryUrl, cursor?: string | null): Record<string, string> {
  return {
    ...(u.from ? { from: vnDayStart(u.from) } : {}), ...(u.to ? { to: vnDayStart(addDays(u.to, 1)) } : {}),
    ...(u.user ? { userId: u.user } : {}), ...(u.role ? { role: u.role } : {}), ...(u.kind ? { kind: u.kind } : {}),
    limit: String(HISTORY_PAGE), ...(cursor ? { cursor } : {}),
  };
}

/**
 * Lúc theo giờ Việt Nam: ISO UTC ⇒ 'dd/mm/yyyy HH:mm'.
 * @bizcity-role UIX FND
 */
export function atText(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return iso;
  const d = new Date(ms + 7 * 3600_000);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

type Names = Record<string, string>;
const userName = (id: string | undefined, users: Names): string => (id ? users[id] ?? `#${id}` : '—');
const roleName = (key: string | undefined, roles: Names): string => (key ? roles[key] ?? key : '—');

/**
 * Cột "Người được gán / vai": dòng đậm + dòng nhỏ.
 * @bizcity-role UIX
 */
export function subjectOf(it: HistoryItem, users: Names, roles: Names, t: ShellT): { title: string; sub: string } {
  switch (it.kind) {
    case 'assigned': case 'revoked': return { title: userName(it.userId, users), sub: roleName(it.role, roles) };
    case 'primary_role_changed': return { title: userName(it.userId, users), sub: `${roleName(it.previousRole, roles)} → ${roleName(it.role, roles)}` };
    case 'rule_added': case 'rule_removed':
      return { title: roleName(it.role, roles), sub: t(`hist.rule_${it.kind === 'rule_added' ? 'add' : 'remove'}`, { effect: t(`roles.col_${it.effect === 'deny' ? 'deny' : 'allow'}`), perm: it.permission ?? '' }) };
    default: return { title: roleName(it.role, roles), sub: it.kind === 'role_archived' ? t('hist.archived_sub') : '' };
  }
}

/**
 * Cột "Phạm vi · hiệu lực": chỉ lần gán / thu hồi có; khác ⇒ '—'.
 * @bizcity-role UIX GRD
 */
export function scopeOf(it: HistoryItem, t: ShellT): string {
  if (!it.scope) return '—';
  const parts = [it.scope.type === 'tenant' || !it.scope.id ? t('users.scope_tenant') : t(`users.scope_${it.scope.type}`, { id: it.scope.id })];
  if (it.purpose && it.purpose !== 'operate') parts.push(t('users.purpose', { purpose: t(`users.purpose_${['approve', 'report', 'export'].includes(it.purpose) ? it.purpose : 'other'}`, { purpose: it.purpose }) }));
  const from = it.validFrom ? showDate(it.validFrom.slice(0, 10)) : '';
  const to = it.validTo ? showDate(it.validTo.slice(0, 10)) : '';
  if (from && to) parts.push(`${from} → ${to}`);
  else if (to) parts.push(t('users.valid_to', { date: to }));
  return parts.join(' · ');
}

/**
 * Return the display name of a history entry's actor: its name, the translated system label, or `#<id>`.
 * @bizcity-role UIX
 */
export const actorText = (it: HistoryItem, t: ShellT): string => it.actor.name ?? (it.actor.kind === 'system' ? t('hist.system') : `#${it.actor.id}`);
/**
 * Biên nhận rút gọn (10 ký tự + …); bản đủ để ở title.
 * @bizcity-role UIX
 */
export const shortReceipt = (r: string | undefined): string => (!r ? '' : r.length > 12 ? `${r.slice(0, 10)}…` : r);

// [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b — xuất CSV: lấy ĐỦ các trang theo bộ lọc (200 dòng / lần, tối đa EXPORT_CAP), chữ giống trên màn,
//   biên nhận đủ + mã dòng; ô bắt đầu bằng = + - @ được thêm ' (chặn công thức khi mở bằng Excel); BOM để Excel đọc đúng tiếng Việt.
/**
 * Maximum number of role history rows collected for a CSV export.
 * @bizcity-role UIX DAT
 */
export const EXPORT_CAP = 5000;
const CSV_FORMULA = /^[=+\-@\t\r]/;
/**
 * Escape one CSV cell: prefix formula-like values (`= + - @`) with a quote and wrap values containing quotes, commas, semicolons or newlines.
 * @bizcity-role FND GRD
 */
export function csvCell(v: string): string {
  const s = CSV_FORMULA.test(v) ? `'${v}` : v;
  return /[",\n\r;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
/**
 * Build a BOM-prefixed CSV of role history entries with translated headers and the same text as the screen, escaping cells via `csvCell`.
 * @bizcity-role UIX DAT
 */
export function historyCsv(items: readonly HistoryItem[], users: Names, roles: Names, t: ShellT): string {
  const head = ['hist.col_at', 'hist.col_kind', 'hist.col_subject', 'hist.col_detail', 'hist.col_scope', 'hist.col_actor', 'hist.col_reason', 'hist.col_receipt', 'hist.col_id'].map((k) => t(k));
  const lines = items.map((it) => {
    const s = subjectOf(it, users, roles, t);
    return [atText(it.at), t(`hist.kind_${it.kind}`), s.title, s.sub, scopeOf(it, t), actorText(it, t), it.reason ?? '', it.receipt ?? '', it.id];
  });
  return `\uFEFF${[head, ...lines].map((r) => r.map(csvCell).join(',')).join('\r\n')}\r\n`;
}
/**
 * Lấy hết các trang theo bộ lọc (200 / lần) tới EXPORT_CAP dòng. Lỗi lõi ⇒ ném ra (màn hiện câu lỗi).
 * @bizcity-role DAT GRD
 */
export async function collectHistory(call: (id: string, input: Record<string, unknown>) => Promise<any>, u: HistoryUrl, cap = EXPORT_CAP):
  Promise<{ items: HistoryItem[]; truncated: boolean }> {
  const items: HistoryItem[] = [];
  let cursor: string | null = null;
  do {
    const r = await call('core.roles.history', { ...historyInput(u, cursor), limit: '200' });
    items.push(...(Array.isArray(r?.data) ? r.data : []));
    cursor = r?.meta?.nextCursor ?? null;
  } while (cursor && items.length < cap);
  return { items: items.slice(0, cap), truncated: !!cursor || items.length > cap };
}
/**
 * Return the CSV export file name `lich-su-vai-<today>.csv`.
 * @bizcity-role UIX
 */
export const historyFileName = (today: string): string => `lich-su-vai-${today}.csv`;
