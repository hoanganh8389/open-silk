// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 03:06 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 — cổng thư giao dịch của lõi (bizcity_users@1 1.2.0 §12, PHASE-003 · 50 §4.3, Q-U-13):
//   thư mời / đặt lại mật khẩu / xác nhận đăng ký tới MỘT địa chỉ, không qua tuỳ chọn tắt thông báo, không gộp. Lõi không giữ máy chủ thư, không giữ khoá.
/**
 * Bộ gửi thư giao dịch. Thứ tự chọn:
 *   1. `registerMailer(m)` — app / add-on đăng ký (SMTP, dịch vụ thư…; khoá ở cấu hình của app, không ở lõi);
 *   2. bộ gửi kênh `email` của thông báo (`registerNotificationChannel`) — dùng lại, người nhận tra theo userId;
 *   3. không có ⇒ `null`: action quản trị trả VALIDATION_ERROR + EMAIL_CHANNEL_MISSING; trang quên mật khẩu vẫn trả cùng một câu (không lộ cấu hình).
 * `createRecordingMailer()` — bộ gửi CHỈ GHI (máy dev, test): giữ thư trong bộ nhớ của tiến trình, dòng log không có liên kết / mã.
 * Liên kết trong thư mang mã một lần sau `#` (R-USER-23) — KHÔNG bao giờ ghi liên kết, nội dung thư hay mã vào log, bằng chứng, sự kiện.
 */
import type { Db } from '../db/client.js';
import { notificationChannelSender } from './notify-rules.js';
import { egressPermit } from './egress.js';

/**
 * Kind of transactional mail: `'invite'`, `'password_reset'` or `'signup_verify'`.
 * @bizcity-role CTR INT
 */
export type MailKind = 'invite' | 'password_reset' | 'signup_verify';
/**
 * Một thư giao dịch (đã dựng nội dung theo ngôn ngữ đơn vị). `link` chứa mã một lần — bộ gửi chỉ đưa vào thư.
 * @bizcity-role CTR INT
 */
export interface TransactionalMail {
  tenantId: string; userId: string; to: string; kind: MailKind; locale: string;
  /** Tên người gửi hiển thị = tên đơn vị (Q-U-13). */
  fromName: string;
  subject: string; text: string; link: string;
  /** `<kind>:<mã dòng user_tokens>` — bộ gửi chuyển cho nhà cung cấp để chống gửi trùng khi thử lại. */
  idempotencyKey: string;
}
/**
 * Transactional mail sender an app registers: `configured()` reports whether a tenant can send, `send()` delivers one mail and throws on failure.
 * @bizcity-role CTR INT
 */
export interface Mailer {
  /** Đơn vị này gửi thư được chưa (đã cấu hình). false ⇒ EMAIL_CHANNEL_MISSING cho quản trị. */
  configured(trx: Db, tenantId: string): Promise<boolean>;
  /** Gửi một thư. Ném lỗi ⇒ bên gọi quyết (mời: huỷ cả action; quên mật khẩu: chỉ ghi cảnh báo). */
  send(trx: Db, mail: TransactionalMail): Promise<void>;
}

let mailer: Mailer | null = null;
/**
 * App đăng ký bộ gửi thư giao dịch (null = gỡ).
 * @bizcity-role INT
 */
export function registerMailer(m: Mailer | null): void { mailer = m; }

/**
 * Bộ gửi đang dùng: đã đăng ký ⇒ bộ đó; không thì kênh `email` của thông báo (nếu có); không thì null.
 * @bizcity-role INT
 */
export function currentMailer(): Mailer | null {
  const m = baseMailer();
  return m && neutralized(m);
}
// [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — staging trung hoà: thư giao dịch KHÔNG đi (mời / đặt lại mật khẩu / xác nhận), luồng vẫn chạy như đã gửi;
//   một dòng cảnh báo cho (mail) không địa chỉ, không liên kết. OPENSILK_EGRESS_ALLOW=mail cho máy thư sandbox.
const neutralized = (m: Mailer): Mailer => ({
  configured: (trx, tenantId) => m.configured(trx, tenantId),
  send: async (trx, mail) => { if (egressPermit('mail', '')) await m.send(trx, mail); },
});
function baseMailer(): Mailer | null {
  if (mailer) return mailer;
  const ch = notificationChannelSender('email');
  if (!ch) return null;
  return {
    configured: (trx, tenantId) => ch.configured(trx, tenantId),
    send: (trx, m) => ch.send(trx, {
      tenantId: m.tenantId, userId: m.userId, ruleId: `core.auth.${m.kind}`, eventId: m.idempotencyKey,
      title: m.subject, body: m.text, link: m.link, idempotencyKey: m.idempotencyKey,
    }),
  };
}

/**
 * Thư đã "gửi" của bộ gửi chỉ ghi (bản sao trong bộ nhớ, tối đa 100 thư gần nhất).
 * @bizcity-role CTR TST
 */
export interface RecordedMail extends TransactionalMail { at: string }
/**
 * Bộ gửi CHỈ GHI cho máy dev / test: không gửi ra ngoài, giữ thư trong bộ nhớ (`mails`), ghi một dòng cảnh báo KHÔNG có liên kết / mã.
 * Không dùng ở bản thật (không ai nhận được thư).
 * @bizcity-role TST INT
 */
export function createRecordingMailer(o: { configured?: boolean; quiet?: boolean } = {}): Mailer & { mails: RecordedMail[] } {
  const mails: RecordedMail[] = [];
  return {
    mails,
    configured: async () => o.configured ?? true,
    async send(_trx, m) {
      mails.push({ ...m, at: new Date().toISOString() });
      if (mails.length > 100) mails.shift();
      if (!o.quiet) process.emitWarning(`[mailer chỉ ghi] thư ${m.kind} cho ${maskEmail(m.to)} (đơn vị ${m.tenantId}) — không gửi ra ngoài`);
    },
  };
}

/**
 * Che địa chỉ thư cho log: `a***@a.vn`.
 * @bizcity-role FND TRS
 */
export const maskEmail = (e: string): string => { const i = e.indexOf('@'); return i > 0 ? `${e[0]}***${e.slice(i)}` : '***'; };
