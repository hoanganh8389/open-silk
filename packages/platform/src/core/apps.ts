// @bizcity-layer P apps.external
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-02 10:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.14 (ADR-0011 mức 2): app ngoài tiến trình — registry manifest kind "app", phạm vi quyền cho phép, webhook ký HMAC từ outbox, vé iframe ngắn hạn (khoá dẫn xuất riêng, không dùng được làm phiên)
// [2026-11-22 09:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B5 (R-LOG-2): chú thích lý do cho chỗ bỏ qua lỗi có chủ ý
/**
 * APP NGOÀI TIẾN TRÌNH (ADR-0011 mức 2, PHASES 3.14) — dịch vụ riêng (ngôn ngữ bất kỳ) nói chuyện với Core CHỈ qua API công khai.
 *
 *   Manifest      bizcity.module.json `kind: "app"` trong mã nguồn bản cài (apps/api/src/ung-dung/<key>/), không có mã chạy.
 *                 `app.scopes` = quyền Core app xin (chỉ trong APP_SCOPES), `events.subscribes[]` = sự kiện nhận qua webhook,
 *                 `app.webhook.url`, `ui.origin` + `ui.entry` = giao diện nhúng iframe.
 *   Kết nối       chủ đơn vị kết nối app (apps/api/src/modules/apps) → app_installations + khoá API gắn app (0051). Khoá app:
 *                 quyền = phạm vi đã đồng ý (core/auth.ts), cửa nạp buộc docKey `<app>:…` (Kernel), bằng chứng via `app:<key>`.
 *   Webhook       mỗi app một subscriber `<key>.webhook` trên outbox có sẵn (thử lại, dead, replay như mọi subscriber): chỉ
 *                 tạo việc giao cho đơn vị đã kết nối và nhận loại sự kiện đó (SubscriberDef.accepts), gửi POST JSON phong bì
 *                 sự kiện, ký `Bizcity-Signature: t=<giây>,v1=<hex HMAC-SHA256(bí mật, "<t>.<thân>")>`, `Idempotency-Key` =
 *                 id sự kiện (STD-EVT-2). Non-2xx / quá hạn → thử lại. Bí mật không lưu: HMAC(khoá máy chủ, đơn vị|app|muối).
 *   Vé iframe     JWT HS256 ≤ 5 phút, ký bằng khoá DẪN XUẤT riêng (không phải khoá phiên) → không dùng làm Bearer được.
 *                 Core trao vé cho iframe qua postMessage; app gửi vé + khoá API của nó tới POST /api/v1/apps/ticket/exchange.
 */
import { createHmac, randomBytes } from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import { sql } from 'kysely';
import { env } from '../config/env.js';
import { db, type Db } from '../db/client.js';
import { currentSiteId, ticketSiteAccepted } from '../db/site.js';
import { disabledModules } from './module-registry.js';
import { legacyEnvelope, registerOutboundChannel, type OutboundChannel } from './peer-delivery.js';
import { signHmac } from './sync-wire.js';
import { SECRETS_READ_RE } from './auth.js';

/**
 * Quyền Core cấp được cho khoá app. Quyền quản trị / duyệt / khoá kỳ / sửa phiếu người khác: không bao giờ (risk high).
 * @bizcity-role GRD CTR
 */
// [2026-11-02 03:28 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.14: bỏ catalog:write khỏi phạm vi app (app không ghi danh mục; cổng route chỉ mở cửa nạp)
// [2026-11-29 01:29 AM Johnny Chu - Chu Hoàng Anh] S004-W2-4c (R-CORE-8) — lõi chỉ giữ phạm vi chung; quyền của app (kế toán: catalog:read, ledger:read) đăng ký bằng registerAppScopes().
export const APP_SCOPES = ['documents:read', 'documents:write', 'reports:read'] as const;
const extraAppScopes = new Set<string>();
/**
 * App khai thêm quyền đọc mà khoá app được xin (chỉ quyền đọc rủi ro thấp; khuôn `<module>:read`).
 * @bizcity-role GRD RNT
 */
export function registerAppScopes(scopes: readonly string[]): void {
  for (const s of scopes) {
    if (!/^[a-z][a-z0-9-]*:read$/.test(s)) throw new Error(`registerAppScopes: "${s}" không phải quyền đọc <module>:read`);
    extraAppScopes.add(s);
  }
}
/**
 * Mọi phạm vi khoá app xin được: chung của lõi + app đăng ký.
 * @bizcity-role GRD
 */
export const appScopes = (): string[] => [...APP_SCOPES, ...extraAppScopes];
/**
 * Thời hạn vé iframe (ADR-0011: ≤ 5 phút).
 * @bizcity-role GRD
 */
export const APP_TICKET_TTL_SECONDS = 300;
const TICKET_AUDIENCE = 'bizcity.app-ticket';
const WEBHOOK_TIMEOUT_MS = 5_000;

/**
 * Manifest of an embedded app (`bizcity_module@1`, kind `app`): identity, label, requested key scopes, optional webhook URL and subscribed event types.
 * @bizcity-role CTR INT
 */
export interface AppManifest {
  contract: 'bizcity_module@1';
  id: string;
  key: string;
  kind: 'app';
  version: string;
  label: string;
  description: string;
  app: { scopes?: string[]; webhook?: { url: string } };
  events?: { subscribes?: { type: string; version: number }[] };
  ui?: { origin?: string; entry?: string; icon?: string; color?: string; order?: number };
  [field: string]: unknown;
}

const KEY_RE = /^[a-z][a-z0-9-]*$/;
const registry = new Map<string, AppManifest>();

const isLocalHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]';

/**
 * Kiểm một manifest app; trả danh sách lỗi (rỗng = đúng). Chạy lúc đăng ký (khởi động): sai → dừng như manifest module.
 * @bizcity-role GRD INT
 */
export function appManifestProblems(m: AppManifest): string[] {
  const bad: string[] = [];
  if (m.contract !== 'bizcity_module@1') bad.push(`contract "${m.contract}"`);
  if (m.kind !== 'app') bad.push(`kind "${m.kind}" ≠ "app"`);
  if (!KEY_RE.test(m.key ?? '')) bad.push(`key "${m.key}" sai khuôn`);
  if (!m.app || typeof m.app !== 'object') bad.push('thiếu app');
  // [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets: app xin được secrets:read:<module> (đọc bí mật module qua action gác quyền, mỗi lần đọc ghi nhật ký) (đóng góp)
  for (const s of m.app?.scopes ?? []) if (!appScopes().includes(s) && !SECRETS_READ_RE.test(s)) bad.push(`app.scopes "${s}" không cấp được cho app (chỉ ${appScopes().join(', ')}, secrets:read:<module>)`);
  const subs = m.events?.subscribes ?? [];
  if (subs.length && !m.app?.webhook?.url) bad.push('events.subscribes cần app.webhook.url');
  const checkUrl = (label: string, raw: string | undefined, originOnly: boolean) => {
    if (raw === undefined) return;
    let u: URL;
    try { u = new URL(raw); } catch { bad.push(`${label} "${raw}" không phải URL`); return; }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && (isLocalHost(u.hostname) || env.NODE_ENV !== 'production'))) bad.push(`${label} phải https`);
    if (u.username || u.password) bad.push(`${label} không được chứa tài khoản`);
    if (originOnly && u.origin !== raw) bad.push(`${label} phải là origin (scheme://host[:port]), không đường dẫn`);
  };
  checkUrl('app.webhook.url', m.app?.webhook?.url, false);
  checkUrl('ui.origin', m.ui?.origin, true);
  if (m.ui?.entry !== undefined && !/^\/[^\s]*$/.test(m.ui.entry)) bad.push('ui.entry phải là đường dẫn bắt đầu "/"');
  if (m.ui?.entry !== undefined && !m.ui.origin) bad.push('ui.entry cần ui.origin');
  return bad;
}

/**
 * Loại sự kiện app nhận qua webhook.
 * @bizcity-role INT EVT
 */
export const appEventTypes = (m: AppManifest): string[] => [...new Set((m.events?.subscribes ?? []).map((e) => e.type))];

/**
 * Đăng ký app (buildApp + test). Cùng đối tượng thì bỏ qua; khoá trùng với đối tượng khác → lỗi. App có webhook → đăng ký
 * subscriber `<key>.webhook`. `taken`: khoá phân hệ / add-in đã dùng — trùng thì consumer outbox lẫn nhau → lỗi.
 * @bizcity-role RNT INT
 */
export function registerAppManifests(list: AppManifest[], taken: Iterable<string> = []): void {
  const used = new Set(taken);
  for (const m of list) {
    const bad = appManifestProblems(m);
    if (used.has(m.key)) bad.push(`key "${m.key}" trùng phân hệ / add-in`);
    const cur = registry.get(m.key);
    if (cur && cur !== m) bad.push(`app "${m.key}" đăng ký hai lần`);
    if (bad.length) throw new Error(`Manifest app ${m.key}: ${bad.join('; ')}`);
    if (cur) continue;
    registry.set(m.key, m);
    if (m.app.webhook?.url && appEventTypes(m).length) registerOutboundChannel(webhookChannel(m));
  }
}

/**
 * Return all registered app manifests as an array.
 * @bizcity-role INT RNT
 */
export const listAppManifests = (): AppManifest[] => [...registry.values()];
/**
 * Return the registered app manifest for `key`, or `undefined` if no such app is registered.
 * @bizcity-role INT RNT
 */
export const getAppManifest = (key: string): AppManifest | undefined => registry.get(key);

// ── Khoá dẫn xuất: một khoá máy chủ (JWT_SECRET), mỗi mục đích một nhãn → vé / bí mật webhook không thay được phiên ─────────
const derive = (label: string) => createHmac('sha256', env.JWT_SECRET).update(label).digest();

/**
 * Generate a random 18-byte base64url salt used to derive (and rotate) an app's webhook signing secret.
 * @bizcity-role FND INT
 */
export const newWebhookSalt = (): string => randomBytes(18).toString('base64url');

/**
 * Bí mật ký webhook của (đơn vị, app). Không lưu ở CSDL; xoay = đổi muối.
 * @bizcity-role GRD INT
 */
export function webhookSecret(tenantId: string, appKey: string, salt: string): string {
  return `whsec_${createHmac('sha256', derive('bizcity.app.webhook')).update(`${tenantId}|${appKey}|${salt}`).digest('base64url')}`;
}

/**
 * Chữ ký webhook: `t=<giây>,v1=<hex>`; v1 = HMAC-SHA256(bí mật, "<t>.<thân>"). App so trong thời gian hằng và từ chối t quá 5 phút.
 * @bizcity-role INT GRD
 */
// [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] S002-4b phần 2 — cùng một hàm với giao tới bản cài khác (sync-wire.signHmac); tên cũ giữ nguyên (R-CORE-2)
export const signWebhook = (secret: string, body: string, at = Math.floor(Date.now() / 1000)): string => signHmac(secret, body, at);

/**
 * Claims carried by a signed app iframe ticket: tenant, app key, user id, display name and role.
 * @bizcity-role CTR GRD
 */
export interface AppTicketClaims { tenantId: string; app: string; userId: string; name: string; role: string }

const ticketKey = () => derive('bizcity.app.ticket');

// [2026-11-22 12:47 AM Johnny Chu - Chu Hoàng Anh] PHASE-039 — B2b (R-SITE-4): vé ứng dụng mang sid; vé của site khác không hợp lệ
/**
 * Sign a short-lived HS256 JWT app ticket (bound to the current site) from `AppTicketClaims`; returns the token and its ISO expiry time.
 * @bizcity-role GRD INT
 */
export async function signAppTicket(c: AppTicketClaims): Promise<{ ticket: string; expiresAt: string }> {
  const exp = Math.floor(Date.now() / 1000) + APP_TICKET_TTL_SECONDS;
  const ticket = await new SignJWT({ tid: c.tenantId, sid: currentSiteId(), app: c.app, name: c.name, role: c.role })
    .setProtectedHeader({ alg: 'HS256' }).setSubject(c.userId).setAudience(TICKET_AUDIENCE).setIssuedAt().setExpirationTime(exp)
    .sign(ticketKey());
  return { ticket, expiresAt: new Date(exp * 1000).toISOString() };
}

/**
 * Verify an app ticket's signature, audience and site; return its `AppTicketClaims`, or `null` when invalid, expired or issued for another site.
 * @bizcity-role GRD INT
 */
export async function verifyAppTicket(ticket: string): Promise<AppTicketClaims | null> {
  try {
    const { payload: p } = await jwtVerify(ticket, ticketKey(), { algorithms: ['HS256'], audience: TICKET_AUDIENCE });
    if (!p.sub || typeof p.tid !== 'string' || typeof p.app !== 'string') return null;
    if (!ticketSiteAccepted(p.sid)) return null;
    return { tenantId: p.tid, app: p.app, userId: p.sub, name: String(p.name ?? ''), role: String(p.role ?? '') };
  } catch {
    return null;
  }
}

// ── Webhook ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
/** Kết nối đang bật của (đơn vị, app) có nhận loại sự kiện này không; trả muối để ký. */
async function activeInstallation(trx: Db, tenantId: string, appKey: string, type: string) {
  return trx.selectFrom('app_installations').select(['webhook_salt'])
    .where('tenant_id', '=', tenantId).where('app_key', '=', appKey).where('status', '=', 'active')
    .where(sql<boolean>`${type} = ANY(events)`)
    .executeTakeFirst();
}

// [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] S002-4b phần 2 (ADR-0003 D-4) — webhook app ngoài chạy trên bộ gửi ra ngoài (nhận – gửi – chốt): không còn
//   gọi mạng trong giao dịch giữ khoá dòng giao. Hợp đồng với app KHÔNG đổi: consumer `<app>.webhook`, thân = phong bì 1.3, cùng header + chữ ký,
//   2xx = xong, mọi lỗi khác = thử lại (tối đa 10 lần, 10 giây → 1 giờ, nay có jitter), dead KHÔNG chặn sự kiện sau. Kết nối tắt sau lúc phát ⇒ xong không
//   gửi; phân hệ của app tắt ở đơn vị ⇒ skipped (như dispatcher nội bộ). Khoá cũ: app-webhook.test.mjs chạy được trên cả mã cũ lẫn mã mới.
function webhookChannel(m: AppManifest): OutboundChannel {
  const url = m.app.webhook!.url;
  return {
    id: `${m.key}.webhook`,
    module: m.key,
    on: appEventTypes(m),
    blockSubjectOnDead: false,
    lane: { maxAttempts: 10, baseDelayMs: 10_000, maxDelayMs: 3_600_000, timeoutMs: WEBHOOK_TIMEOUT_MS, leaseMs: 30_000 },
    accepts: async (trx, tenantId, type) => Boolean(await activeInstallation(trx, tenantId, m.key, type)),
    async prepare(c) {
      if ((await disabledModules(c.tenant_id)).has(m.key)) return { skip: 'skipped' };
      // Kết nối tắt / bỏ loại sự kiện sau lúc phát: không gửi, việc giao xong (bật lại không tự gửi bù — `events replay`).
      // Đọc ngoài giao dịch, trong ngữ cảnh không có đơn vị ⇒ lọc đơn vị tường minh ở câu truy vấn.
      const inst = await activeInstallation(db, c.tenant_id, m.key, c.type);
      if (!inst) return { skip: 'done' };
      const body = JSON.stringify(legacyEnvelope(c));
      return {
        url, body,
        headers: {
          'content-type': 'application/json', 'user-agent': 'bizcity-webhook/1', 'idempotency-key': c.event_id,
          'bizcity-event-id': c.event_id, 'bizcity-event-type': c.type,
          'bizcity-signature': signWebhook(webhookSecret(c.tenant_id, m.key, inst.webhook_salt), body),
        },
      };
    },
    // App ngoài không trả biên nhận bizcity_sync@1: 2xx = xong; mọi phản hồi khác (gồm 4xx, 3xx, mất mạng) = tạm thời, như trước.
    classify: (resp) => ('status' in resp && resp.status >= 200 && resp.status < 300 ? { class: 'done' } : { class: 'retry', reason: 'status' in resp ? `http:${resp.status}` : `network:${resp.network}` }),
  };
}
