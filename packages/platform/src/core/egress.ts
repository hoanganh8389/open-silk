// @bizcity-layer P security
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 06:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — TRUNG HOÀ STAGING: bản staging (thường khôi phục từ dữ liệu thật, UAR-AT-20) KHÔNG được gửi
//   hoá đơn / thanh toán / tin / thư / webhook thật. Một cổng duy nhất quyết mọi tác động ra ngoài (docs/uar/30 §4: "danh mục tác động ngoài + chặn mặc định"):
//   - OPENSILK_ENV=staging ⇒ chế độ `neutral`, KHÔNG ghi đè được (OPENSILK_EGRESS=live ở staging ⇒ lỗi UAR_EGRESS_STAGING_LIVE);
//   - OPENSILK_EGRESS=neutral bật trung hoà ở môi trường khác (máy dev chạy bản sao dữ liệu thật);
//   - OPENSILK_EGRESS_ALLOW = danh sách cho phép, phân cách dấu phẩy: `<loại>` (cả loại, vd `mail` cho máy thư sandbox) hoặc `<loại>:<host[:cổng]>`
//     (vd `http:sandbox-einvoice.example.vn`, `peer:10.0.0.5:8443`). Không có mặc định nào được phép — kể cả 127.0.0.1.
//   Lõi tự trung hoà các kênh của lõi: thư giao dịch (mailer), kênh thông báo ngoài (email / zalo / webhook), giao tới bản cài khác (peer-delivery).
//   Mã module / SDK gọi mạng bằng fetch / http(s).request bị chặn ở mức tiến trình (installEgressGuard, Runner gắn khi neutral) — gói nào mở socket
//   riêng (net / tls trực tiếp) phải tự gọi assertEgress trước khi gửi.
//   Không file nào ở đây đọc CSDL hay env lúc import — Runner nạp được trước preflight.
import http from 'node:http';
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';

/**
 * Egress mode: `live` lets outbound effects through, `neutral` blocks them except allow-listed targets.
 * @bizcity-role CTR GRD
 */
export type EgressMode = 'live' | 'neutral';
/**
 * Loại tác động ra ngoài. `http` = mọi lời gọi mạng của mã app / module / SDK (hoá đơn điện tử, cổng thanh toán, Zalo OA…).
 * @bizcity-role CTR GRD
 */
export type EgressKind = 'mail' | 'notify' | 'peer' | 'http';
const KINDS: readonly EgressKind[] = ['mail', 'notify', 'peer', 'http'];

/**
 * Lỗi cấu hình trung hoà (đọc env).
 * @bizcity-role GRD
 */
export class EgressConfigError extends Error {
  readonly code: 'UAR_EGRESS_STAGING_LIVE' | 'UAR_EGRESS_INVALID';
  constructor(code: EgressConfigError['code'], message: string) {
    super(`${code}: ${message} — staging always neutralizes outbound effects; allow sandbox targets with OPENSILK_EGRESS_ALLOW=<kind>[:<host[:port]>] (kind: mail | notify | peer | http)`); this.name = 'EgressConfigError'; this.code = code; }
}
/**
 * Một tác động ra ngoài bị chặn vì đang trung hoà. Không mang nội dung (thư, hoá đơn…) — chỉ loại + đích.
 * @bizcity-role GRD
 */
export class EgressNeutralizedError extends Error {
  readonly code = 'UAR_EGRESS_NEUTRALIZED' as const;
  readonly kind: EgressKind;
  readonly target: string;
  constructor(kind: EgressKind, target: string) {
    super(`UAR_EGRESS_NEUTRALIZED: outbound ${kind} to ${target || '(unknown target)'} blocked — egress is neutralized (staging); add it to OPENSILK_EGRESS_ALLOW only if it is a sandbox`);
    this.name = 'EgressNeutralizedError'; this.kind = kind; this.target = target;
  }
}

/**
 * Parsed outbound-effect configuration: mode (`live` or `neutral`), whether running in staging, and the allow-list of `<kind>[:<host[:port]>]` targets.
 * @bizcity-role CTR GRD
 */
export interface EgressConfig { mode: EgressMode; staging: boolean; allow: readonly string[] }

/**
 * Đọc cấu hình trung hoà từ env (mỗi lần gọi — rẻ; không giữ bản cũ). Sai ⇒ EgressConfigError.
 * @bizcity-role GRD
 */
export function egressConfig(env: NodeJS.ProcessEnv = process.env): EgressConfig {
  const stage = (env.OPENSILK_ENV ?? '').trim().toLowerCase();
  const want = (env.OPENSILK_EGRESS ?? '').trim().toLowerCase();
  if (want && want !== 'live' && want !== 'neutral') throw new EgressConfigError('UAR_EGRESS_INVALID', `OPENSILK_EGRESS="${want}" — expected live | neutral`);
  const staging = stage === 'staging';
  if (staging && want === 'live') throw new EgressConfigError('UAR_EGRESS_STAGING_LIVE', 'OPENSILK_ENV=staging cannot run with OPENSILK_EGRESS=live');
  const allow = (env.OPENSILK_EGRESS_ALLOW ?? '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  for (const a of allow) {
    const kind = a.split(':')[0] as EgressKind;
    if (!KINDS.includes(kind) || a === `${kind}:`) throw new EgressConfigError('UAR_EGRESS_INVALID', `OPENSILK_EGRESS_ALLOW entry "${a}" is not <kind> or <kind>:<host[:port]>`);
  }
  return { mode: staging || want === 'neutral' ? 'neutral' : 'live', staging, allow };
}

/**
 * Chế độ hiện tại.
 * @bizcity-role GRD
 */
export const egressMode = (env: NodeJS.ProcessEnv = process.env): EgressMode => egressConfig(env).mode;

/**
 * Đích của một URL dạng `host[:cổng]` (chữ thường, cổng mặc định bỏ đi).
 * @bizcity-role FND
 */
export function egressTarget(url: string | URL): string {
  try { return new URL(String(url)).host.toLowerCase(); } catch { return ''; }
}

/**
 * Tác động `kind` tới `target` có được đi không. `target` với mail / notify = tên kênh (vd `zalo`); với peer / http = `host[:cổng]`.
 * @bizcity-role GRD
 */
export function egressAllowed(kind: EgressKind, target: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const c = egressConfig(env);
  if (c.mode === 'live') return true;
  const t = target.trim().toLowerCase();
  return c.allow.some((a) => a === kind || (t !== '' && a === `${kind}:${t}`));
}

const counts = new Map<string, number>();
const warned = new Set<string>();
function note(kind: EgressKind, target: string): void {
  const k = `${kind}:${target}`;
  counts.set(k, (counts.get(k) ?? 0) + 1);
  if (warned.has(k)) return;
  warned.add(k);
  // một dòng mỗi (loại, đích) — không nội dung, không người nhận
  process.stderr.write(`[egress] neutralized: blocked ${kind} to ${target || '(no target)'} (staging) — further blocks are only counted\n`);
}

/**
 * Ném EgressNeutralizedError nếu tác động không được đi (và đếm). Mã module mở socket riêng gọi trước khi gửi.
 * @bizcity-role GRD
 */
export function assertEgress(kind: EgressKind, target: string): void {
  if (egressAllowed(kind, target)) return;
  note(kind, target);
  throw new EgressNeutralizedError(kind, target);
}
/**
 * Như assertEgress nhưng trả boolean (true = được đi); chặn thì đếm. Kênh lõi dùng để ghi "đã trung hoà" thay vì lỗi.
 * @bizcity-role GRD
 */
export function egressPermit(kind: EgressKind, target: string): boolean {
  if (egressAllowed(kind, target)) return true;
  note(kind, target);
  return false;
}

/**
 * Số lần đã chặn theo `<loại>:<đích>` từ lúc tiến trình chạy.
 * @bizcity-role GRD TRS
 */
export function egressStats(): { mode: EgressMode; allow: readonly string[]; neutralized: Record<string, number> } {
  const c = egressConfig();
  return { mode: c.mode, allow: c.allow, neutralized: Object.fromEntries(counts) };
}

// ── chặn ở mức tiến trình ─────────────────────────────────────────────────────────────────────────────────────────
type FetchFn = typeof globalThis.fetch;
let rawFetch: FetchFn | null = null;
let rawHttp: { hr: typeof http.request; hg: typeof http.get; sr: typeof https.request; sg: typeof https.get } | null = null;

/**
 * fetch gốc (trước khi gắn chặn) sau khi đã kiểm `kind` — kênh lõi (peer) dùng để không bị chặn lần hai dưới loại `http`.
 * @bizcity-role GRD INT
 */
export async function egressFetch(kind: EgressKind, url: string | URL, init?: RequestInit): Promise<Response> {
  assertEgress(kind, egressTarget(url));
  return (rawFetch ?? globalThis.fetch)(url, init);
}

function targetOfRequestArgs(proto: 'http:' | 'https:', args: unknown[]): string {
  const a = args[0];
  if (typeof a === 'string' || a instanceof URL) return egressTarget(a);
  const o = (a ?? {}) as { host?: string; hostname?: string; port?: number | string; protocol?: string };
  const host = (o.hostname ?? o.host ?? 'localhost').toLowerCase().replace(/:\d+$/, '');
  const port = o.port ? String(o.port) : '';
  const dflt = (o.protocol ?? proto) === 'https:' ? '443' : '80';
  return port && port !== dflt ? `${host.includes(':') ? `[${host}]` : host}:${port}` : host;
}

/**
 * Gắn chặn vào fetch toàn cục + http(s).request / get: đích không có trong OPENSILK_EGRESS_ALLOW (loại `http`) ⇒ EgressNeutralizedError
 * TRƯỚC khi mở kết nối. Gọi lại không gắn lần hai. Trả hàm gỡ (cho test). Kết nối CSDL (pg, socket riêng) không qua đây.
 * @bizcity-role GRD RNT
 */
export function installEgressGuard(): () => void {
  if (rawFetch) return uninstallEgressGuard;
  rawFetch = globalThis.fetch;
  const f = rawFetch;
  globalThis.fetch = (async (input: Parameters<FetchFn>[0], init?: RequestInit) => {
    const u = typeof input === 'string' || input instanceof URL ? input : (input as Request).url;
    assertEgress('http', egressTarget(u));
    return f(input, init);
  }) as FetchFn;
  rawHttp = { hr: http.request, hg: http.get, sr: https.request, sg: https.get };
  const wrap = <T extends (...a: any[]) => any>(fn: T, proto: 'http:' | 'https:'): T => ((...args: unknown[]) => { assertEgress('http', targetOfRequestArgs(proto, args)); return fn(...args); }) as T;
  http.request = wrap(rawHttp.hr, 'http:');
  http.get = wrap(rawHttp.hg, 'http:');
  https.request = wrap(rawHttp.sr, 'https:');
  https.get = wrap(rawHttp.sg, 'https:');
  syncBuiltinESMExports(); // `import { request } from 'node:https'` cũng thấy bản đã bọc
  return uninstallEgressGuard;
}
function uninstallEgressGuard(): void {
  if (rawFetch) globalThis.fetch = rawFetch;
  if (rawHttp) { http.request = rawHttp.hr; http.get = rawHttp.hg; https.request = rawHttp.sr; https.get = rawHttp.sg; syncBuiltinESMExports(); }
  rawFetch = null; rawHttp = null;
}
