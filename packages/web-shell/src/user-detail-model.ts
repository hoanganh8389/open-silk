// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 06:20 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a — mô hình thuần của màn "Chi tiết người dùng" (mockup u4, chủ duyệt 2026-12-07): đọc kết quả core.users.get,
//   nút đầu màn theo trạng thái (chính mình ⇒ không nút sửa), tên máy từ user agent, "dùng N phút trước", hiệu lực lần gán vai. Không React.
import type { ShellT } from './i18n-core.js';
import { date } from './format.js';
import { extraAssignments, type UserAssignment } from './users-model.js';

/**
 * User shown on the user detail screen: id, email, full name, primary role, status, active flag, last login, creation and invitation times.
 * @bizcity-role CTR UIX
 */
export interface DetailUser { id: string; email: string; fullName: string; role: string; status: string; isActive: boolean; lastLoginAt: string | null; createdAt: string; invitedAt: string | null }
/**
 * Open session of a user: id, created / last used / expiry times, `current` flag, user agent and IP prefix.
 * @bizcity-role CTR GRD UIX
 */
export interface DetailSession { id: string; createdAt: string; lastUsedAt: string; expiresAt: string; current?: boolean; userAgent?: string; ipPrefix?: string }
/**
 * Data of the user detail screen from `core.users.get`: the user, role assignments and open sessions.
 * @bizcity-role CTR UIX
 */
export interface UserDetailData { user: DetailUser; assignments: UserAssignment[]; sessions: DetailSession[] }

/**
 * Đọc an toàn kết quả core.users.get (thiếu ⇒ trống, không vỡ màn).
 * @bizcity-role UIX DAT
 */
export function toDetail(r: unknown): UserDetailData {
  const x = (r ?? {}) as { user?: Record<string, unknown>; assignments?: unknown; sessions?: unknown };
  const u = x.user ?? {};
  const s = (v: unknown) => (typeof v === 'string' ? v : v === null || v === undefined ? '' : String(v));
  const n = (v: unknown) => (typeof v === 'string' && v ? v : null);
  return {
    user: { id: s(u.id), email: s(u.email), fullName: s(u.fullName), role: s(u.role), status: s(u.status), isActive: u.isActive === true, lastLoginAt: n(u.lastLoginAt), createdAt: s(u.createdAt), invitedAt: n(u.invitedAt) },
    assignments: Array.isArray(x.assignments) ? (x.assignments as UserAssignment[]) : [],
    sessions: Array.isArray(x.sessions) ? (x.sessions as DetailSession[]) : [],
  };
}

/**
 * Header action on the user detail screen: reset password, sign out everywhere, lock, unlock, clear lockout, resend or revoke invite.
 * @bizcity-role CTR GRD UIX
 */
export type DetailVerb = 'reset_password' | 'logout_all' | 'lock' | 'unlock' | 'clear_lockout' | 'resend_invite' | 'revoke_invite';
/**
 * Nút đầu màn theo trạng thái (mockup u4). Chính mình ⇒ không nút (lõi chặn AUTHZ_SELF_ASSIGN; tự đăng xuất / đổi mật khẩu ở menu tài khoản).
 * @bizcity-role UIX GRD
 */
export function detailVerbs(u: Pick<DetailUser, 'id' | 'status'>, sessions: number, meId?: string): DetailVerb[] {
  if (meId && u.id === meId) return [];
  const out = (xs: (DetailVerb | false)[]) => xs.filter((x): x is DetailVerb => !!x);
  switch (u.status) {
    case 'active': case 'must_change_password': return out(['reset_password', sessions > 0 && 'logout_all', 'lock']);
    case 'temporarily_locked': return out(['clear_lockout', 'reset_password', sessions > 0 && 'logout_all', 'lock']);
    case 'invited': return ['resend_invite', 'revoke_invite'];
    case 'locked': case 'pending_approval': return ['unlock'];
    default: return [];
  }
}
/**
 * Nút đầu màn gọi thẳng lõi (không cần sheet): có hỏi lại trước (Confirm).
 * @bizcity-role CTR GRD
 */
export const DETAIL_ACTION: Partial<Record<DetailVerb, string>> = {
  logout_all: 'core.users.sessions.revoke', clear_lockout: 'core.users.clear-lockout', resend_invite: 'core.users.invite.resend', revoke_invite: 'core.users.invite.revoke',
};
/**
 * Detail actions that ask for confirmation before running: `logout_all`, `clear_lockout` and `revoke_invite`.
 * @bizcity-role UIX GRD
 */
export const DETAIL_CONFIRM: ReadonlySet<DetailVerb> = new Set(['logout_all', 'clear_lockout', 'revoke_invite']);

const BROWSERS: [RegExp, string][] = [[/Edg\//, 'Edge'], [/OPR\/|Opera/, 'Opera'], [/Firefox\//, 'Firefox'], [/CriOS\/|Chrome\//, 'Chrome'], [/Safari\//, 'Safari']];
const SYSTEMS: [RegExp, string][] = [[/iPhone/, 'iPhone'], [/iPad/, 'iPad'], [/Android/, 'Android'], [/Windows/, 'Windows'], [/Mac OS X|Macintosh/, 'macOS'], [/Linux/, 'Linux']];
/**
 * "Chrome · Windows" từ user agent; không đọc được ⇒ null (màn hiện "Máy không rõ").
 * @bizcity-role UIX
 */
export function deviceName(ua?: string): string | null {
  if (!ua) return null;
  const b = BROWSERS.find(([re]) => re.test(ua))?.[1];
  const o = SYSTEMS.find(([re]) => re.test(ua))?.[1];
  return b || o ? [b, o].filter(Boolean).join(' · ') : null;
}
/**
 * "vừa xong" · "N phút / giờ / ngày trước"; mốc sai ⇒ ''.
 * @bizcity-role FND UIX
 */
export function ago(iso: string, now: number, t: ShellT): string {
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const m = Math.floor(ms / 60000); // tương lai ⇒ âm ⇒ "vừa xong"
  if (m < 1) return t('detail.ago_now');
  if (m < 60) return t('detail.ago_min', { count: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t('detail.ago_hour', { count: h });
  return t('detail.ago_day', { count: Math.floor(h / 24) });
}
/**
 * Hiệu lực lần gán: "01/10/2026 → 31/12/2026" · "từ 15/11/2026".
 * @bizcity-role UIX
 */
export const validity = (a: Pick<UserAssignment, 'validFrom' | 'validTo'>, t: ShellT): string =>
  a.validTo ? `${date(a.validFrom)} → ${date(a.validTo)}` : t('detail.valid_from', { date: date(a.validFrom) });
/**
 * Lần gán hiện ở bảng "Vai theo đơn vị" (bỏ dòng trùng vai chính ở cả đơn vị — như danh sách).
 * @bizcity-role UIX GRD
 */
export const detailAssignments = (d: UserDetailData): UserAssignment[] => extraAssignments({ role: d.user.role, assignments: d.assignments });
