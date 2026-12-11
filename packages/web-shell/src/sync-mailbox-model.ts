// @bizcity-layer U web-shell
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 10:31 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 — hộp thư kết nối (mockup chủ duyệt 2026-11-30): phần THUẦN (test được không cần React):
//   đếm thư mục từ `counts` của core.sync.mailbox.list, nhãn hai cột tách nhau (VẬN CHUYỂN: gói tới bên kia chưa · NGHIỆP VỤ: bên kia làm gì với nó),
//   câu lý do, lọc tìm, nút nào được bấm ở một gói, lỗi ⇒ câu người đọc được. Không có gì sửa được nội dung gói (R-STD-SYNC-5).
import type { UiError } from './ui-kit.js';

/**
 * Sync mailbox folder: `inbox`, `sent`, `outbox`, or the attention folders `buffered`, `quarantined` and `failed`.
 * @bizcity-role CTR EVT
 */
export type MailFolder = 'inbox' | 'sent' | 'outbox' | 'buffered' | 'quarantined' | 'failed';
/**
 * Badge tone used by mailbox views: `success`, `warning`, `danger`, `info` or undefined.
 * @bizcity-role CTR UIX
 */
export type Tone = 'success' | 'warning' | 'danger' | 'info' | undefined;

/**
 * Thư mục trái (k4): ba thư mục thường + ba "cần người xem".
 * @bizcity-role UIX EVT
 */
export const MAIL_FOLDERS: { id: MailFolder; label: string; icon: string; attention: boolean }[] = [
  { id: 'inbox', label: 'Hộp đến', icon: '📥', attention: false },
  { id: 'sent', label: 'Đã gửi', icon: '📤', attention: false },
  { id: 'outbox', label: 'Chờ gửi', icon: '⏳', attention: false },
  { id: 'buffered', label: 'Đệm', icon: '🧩', attention: true },
  { id: 'quarantined', label: 'Cách ly', icon: '🚧', attention: true },
  { id: 'failed', label: 'Lỗi', icon: '⛔', attention: true },
];

/**
 * Một dòng của core.sync.mailbox.list.
 * @bizcity-role CTR EVT
 */
export interface MailRow {
  dir: 'in' | 'out'; ref: string; eventId: string; peer: string; type: string; subject: string; docRef: string | null;
  transport: string; business: string | null; reason: string | null; at: string; attempts: number;
}
/**
 * Result of `core.sync.mailbox.list`: current folder, raw counts by direction and state, and rows.
 * @bizcity-role CTR EVT
 */
export interface MailList { folder: MailFolder; counts: Record<string, number>; rows: MailRow[] }

/**
 * Số trên từng thư mục — cùng quy tắc chọn dòng của lõi (sync-mailbox.ts). Khoá counts: `in:<state>` · `out:<status>`.
 * @bizcity-role UIX EVT
 */
export function folderCounts(counts: Record<string, number>): Record<MailFolder, number> {
  const n = (k: string) => counts[k] ?? 0;
  const sum = (p: string) => Object.entries(counts).reduce((s, [k, v]) => (k.startsWith(p) ? s + v : s), 0);
  return { inbox: sum('in:'), sent: sum('out:'), outbox: n('out:pending'), buffered: n('in:buffered'), quarantined: n('in:quarantined'), failed: n('in:failed') + n('out:dead') };
}

const TRANSPORT: Record<string, [string, Tone]> = {
  received: ['Đã nhận', 'success'], waiting: ['Chờ gửi', undefined], retrying: ['Thử lại', 'warning'], dead: ['Gửi không được', 'danger'],
};
const BUSINESS: Record<string, [string, Tone]> = {
  processed: ['Đã xử lý', 'success'], posted: ['Đã ghi sổ', 'success'], pending_approval: ['Chờ duyệt', 'warning'], rejected: ['Từ chối', 'danger'],
  buffered: ['Đệm', 'warning'], quarantined: ['Cách ly', 'danger'], failed: ['Lỗi xử lý', 'danger'],
};

/**
 * Cột Vận chuyển: gói đã tới bên kia chưa.
 * @bizcity-role UIX EVT
 */
export function transportView(r: Pick<MailRow, 'transport'>): { label: string; tone: Tone } {
  const x = TRANSPORT[r.transport]; return x ? { label: x[0], tone: x[1] } : { label: r.transport, tone: undefined };
}

/**
 * Cột Nghiệp vụ: bên nhận đã làm gì. Gói đến chưa xử lý ⇒ "Chờ xử lý"; gói đi chưa có biên nhận nghiệp vụ ⇒ "—".
 * @bizcity-role UIX EVT
 */
export function businessView(r: Pick<MailRow, 'dir' | 'business'>): { label: string; tone: Tone } {
  if (!r.business) return r.dir === 'in' ? { label: 'Chờ xử lý', tone: 'info' } : { label: '—', tone: undefined };
  const x = BUSINESS[r.business]; return x ? { label: x[0], tone: x[1] } : { label: r.business, tone: undefined };
}

const REASON: Record<string, string> = {
  SYNC_CONTENT_MISMATCH: 'cùng mã gói, nội dung khác bản đã nhận',
  POLICY_VIOLATION: 'trái quy tắc nhận của bản cài này',
  transient: 'lỗi tạm (mạng / bên kia bận)',
  crash: 'tiến trình dừng giữa chừng',
  permanent: 'lỗi vĩnh viễn — sửa ở nguồn rồi gửi bản mới',
};
/**
 * Câu lý do ngắn dưới nhãn (mã lạ ⇒ giữ nguyên mã, không đoán).
 * @bizcity-role UIX
 */
export function reasonLine(reason: string | null | undefined): string | null {
  if (!reason) return null;
  return REASON[reason] ?? reason;
}

/**
 * Ô tìm (k4): mã chứng từ, mã gói, loại sự kiện, chủ thể, bản cài — không phân biệt hoa thường.
 * @bizcity-role UIX
 */
export function filterRows(rows: MailRow[], q: string | MailFilter): MailRow[] {
  // [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 — thêm lọc Chiều / Vận chuyển / Nghiệp vụ (mockup k4), lọc theo NHÃN đang hiện trên dòng
  const f: MailFilter = typeof q === 'string' ? { q } : q;
  const s = (f.q ?? '').trim().toLowerCase();
  return rows.filter((r) => (!s || [r.eventId, r.ref, r.type, r.subject, r.docRef ?? '', r.peer].some((x) => x.toLowerCase().includes(s)))
    && (!f.dir || r.dir === f.dir)
    && (!f.transport || transportView(r).label === f.transport)
    && (!f.business || businessView(r).label === f.business));
}

/**
 * Bộ lọc của danh sách k4 (ô tìm + ba ô chọn). Giá trị ô chọn = nhãn đang hiện (vd "Đã nhận", "Cách ly").
 * @bizcity-role CTR UIX
 */
export interface MailFilter { q?: string; dir?: 'in' | 'out' | null; transport?: string | null; business?: string | null }

/**
 * Lựa chọn cho ô Vận chuyển / Nghiệp vụ: các nhãn có trong dòng đã nạp, giữ thứ tự xuất hiện.
 * @bizcity-role UIX
 */
export function filterOptions(rows: MailRow[]): { transport: string[]; business: string[] } {
  const uniq = (a: string[]) => [...new Set(a)];
  return { transport: uniq(rows.map((r) => transportView(r).label)), business: uniq(rows.map((r) => businessView(r).label)) };
}

/**
 * Giờ ngắn "HH:MM · dd/MM" (giờ máy người xem).
 * @bizcity-role UIX FND
 */
export function shortAt(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso); if (Number.isNaN(d.getTime())) return String(iso);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())} · ${p(d.getDate())}/${p(d.getMonth() + 1)}`;
}

/**
 * Gói đã mở (core.sync.mailbox.open).
 * @bizcity-role CTR EVT
 */
export interface MailPackage {
  dir: 'in' | 'out'; ref: string; header: Record<string, unknown>; state: string; reason?: string | null; errorClass?: string | null;
  content: unknown; deliveryReceipt: unknown; businessReceipt: unknown; timeline: Record<string, unknown>;
  conflicts?: { ref: string; bodyHash: string; receivedAt: string }[]; canRetry: boolean; canReopen: boolean;
}

/**
 * Nút của một gói (k5): Thử lại (sync:manage) · Mở lại từ cách ly (sync:quarantine). Không có nút nào ⇒ nói vì sao.
 * @bizcity-role UIX GRD EVT
 */
export function packageActions(p: Pick<MailPackage, 'dir' | 'state' | 'reason' | 'errorClass' | 'canRetry' | 'canReopen'>, canQuarantine: boolean):
  { retry: boolean; reopen: boolean; reopenLocked: string | null; why: string | null } {
  const reopenLocked = p.canReopen && !canQuarantine ? 'Cần quyền sync:quarantine để mở lại gói từ cách ly.' : null;
  const reopen = p.canReopen && canQuarantine;
  let why: string | null = null;
  if (!p.canRetry && !p.canReopen) {
    if (p.dir === 'in' && p.state === 'quarantined') why = 'Gói cách ly vì khác nội dung bản đã nhận: bên gửi phải gửi bản sửa với mã gói mới. Không mở lại được.';
    else if (p.dir === 'out' && p.state === 'dead') why = 'Lỗi vĩnh viễn: sửa ở nguồn rồi gửi bản mới — gửi lại y nguyên vẫn hỏng.';
    else why = 'Gói không lỗi — không có việc gì phải làm.';
  }
  return { retry: p.canRetry, reopen, reopenLocked, why };
}

/**
 * Tiêu đề trang gói: loại sự kiện · chứng từ (hoặc chủ thể).
 * @bizcity-role UIX
 */
export function packageTitle(p: Pick<MailPackage, 'header'>): string {
  const h = p.header; return `${String(h.type ?? 'gói')} · ${String(h.docRef ?? h.subject ?? '')}`.replace(/ · $/, '');
}

const ERR: Record<string, [string, string]> = {
  FORBIDDEN: ['Bạn không có quyền ở hộp thư kết nối', 'Nhờ chủ đơn vị cấp quyền sync:manage (xem / thử lại) hoặc sync:quarantine (mở lại từ cách ly).'],
  NOT_FOUND: ['Không thấy gói này', 'Gói thuộc đơn vị khác hoặc mã gói sai — quay lại hộp thư và mở lại.'],
  SYNC_NOT_RETRYABLE: ['Gói này không thử lại được', 'Chỉ thử lại gói đến đang lỗi xử lý, hoặc gói đi hết lượt vì lỗi tạm. Lỗi vĩnh viễn: sửa ở nguồn.'],
  SYNC_NOT_QUARANTINED: ['Gói không còn ở cách ly', 'Nạp lại hộp thư — có thể người khác đã xử lý.'],
  SYNC_CONTENT_MISMATCH: ['Không mở lại được bản khác nội dung', 'Bên gửi phải gửi bản sửa thành mã gói mới.'],
  VALIDATION_ERROR: ['Dữ liệu chưa đúng', 'Lý do cần ít nhất 5 ký tự.'],
};
/**
 * Lỗi gọi action ⇒ câu + gợi ý (mã lý do nằm ở details.reason khi lõi trả CONFLICT).
 * @bizcity-role UIX
 */
export function mailboxError(e: unknown): UiError {
  const x = (e ?? {}) as { code?: string; message?: string; requestId?: string; details?: { reason?: string } };
  const key = x.details?.reason && ERR[x.details.reason] ? x.details.reason : (x.code ?? 'INTERNAL_ERROR');
  const m = ERR[key];
  return { message: m?.[0] ?? x.message ?? 'Không làm được', ...(m ? { hint: m[1] } : {}), code: key, ...(x.requestId ? { requestId: x.requestId } : {}) };
}
