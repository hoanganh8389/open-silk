// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — action-client HTTP của web-shell: gọi action theo MÃ qua REST của lõi, trả ĐẦU RA action (quy ước Call)
/**
 * Biến bảng tuyến (mã action ⇒ method + đường dẫn) thành hàm `Call` cho mọi thành phần web-shell.
 *
 *   import { createHttpCall } from '@bizcity/web-shell/action-client';
 *   const call = createHttpCall(routes, { headers: () => ({ authorization: `Bearer ${token}` }) });
 *   <ScreenRenderer meta={meta} call={call} … />
 *
 * Luật:
 *   - Quy ước `Call`: trả ĐẦU RA của action (phần `data` của phong bì `{ ok, data, meta }`); list ⇒ `{ data, meta }` như lõi trả.
 *   - Lỗi: ném đúng phong bì lỗi của lõi `{ code, message, details, requestId }` (+ `status`) — thành phần hiện câu + cách sửa từ đó.
 *     Câu trả lời không phải JSON (502 của proxy…) ⇒ `NETWORK_ERROR` kèm mã HTTP, không nuốt lỗi.
 *   - GET / DELETE: tham số đường dẫn thay vào `:tên`, phần còn lại thành chuỗi truy vấn (giữ khoá dạng `f.loai.eq`).
 *     POST / PUT / PATCH: thân JSON (bỏ tham số đã vào đường dẫn).
 *   - Lệnh ghi có header `Idempotency-Key` MỚI mỗi lần gọi (một lần bấm = một khoá); app tự đưa khoá khi cần gửi lại đúng khoá cũ.
 *   - Bảng tuyến do app đưa (máy chủ của app biết mình gắn action nào). Mã lạ ⇒ lỗi ngay, không đoán đường dẫn.
 */
import type { Call } from './components.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — câu lỗi phía trình khách qua khoá `shell` (HttpCallOptions.t / tham số `t`, mặc định tiếng Việt)
import { shellT, type ShellT } from './i18n-core.js';

/**
 * HTTP route of one action: method, path template with `:param` placeholders, and optional `write` flag overriding the method-based default.
 * @bizcity-role CTR INT
 */
export interface ActionRoute { method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; path: string; write?: boolean }
/**
 * Map from action id to its `ActionRoute`, used by `createHttpCall`.
 * @bizcity-role CTR INT
 */
export type ActionRoutes = Record<string, ActionRoute>;
/**
 * Options of `createHttpCall`: API base URL, per-call extra headers, custom `fetch`, idempotency key generator and translator for client-side error messages.
 * @bizcity-role CTR INT
 */
export interface HttpCallOptions {
  /** Gốc API, mặc định '' (cùng nguồn). */
  base?: string;
  /** Header thêm mỗi lần gọi (phiên, khoá API…). */
  headers?: () => Record<string, string>;
  fetch?: typeof fetch;
  /** Sinh khoá chống gửi lặp; mặc định crypto.randomUUID. */
  idempotencyKey?: () => string;
  /** Hàm dịch câu lỗi phía trình khách (mặc định tiếng Việt). Lỗi do máy chủ trả giữ nguyên câu của máy chủ. */
  t?: ShellT;
}
/**
 * Error shape thrown by the HTTP action client: `code`, `message`, optional `details` and `requestId`, and HTTP `status` (0 for client-side errors).
 * @bizcity-role CTR INT
 */
export interface CallError { code: string; message: string; details?: Record<string, unknown>; requestId?: string; status: number }

const PARAM = /:([A-Za-z_][A-Za-z0-9_]*)/g;

/**
 * Dựng yêu cầu HTTP cho một lời gọi action (hàm thuần — test được không cần mạng).
 * @bizcity-role INT
 */
export function buildRequest(route: ActionRoute, input: Record<string, unknown>, base = '', t: ShellT = shellT): { url: string; method: string; body?: string } {
  const used = new Set<string>();
  const path = route.path.replace(PARAM, (_m, name: string) => {
    const v = input[name];
    if (v === undefined || v === null || v === '') throw Object.assign(new Error(t('client.missing_path_param', { name })),{ code: 'VALIDATION_ERROR', status: 0, details: { field: name } });
    used.add(name);
    return encodeURIComponent(String(v));
  });
  const rest = Object.entries(input).filter(([k, v]) => !used.has(k) && v !== undefined);
  if (route.method === 'GET' || route.method === 'DELETE') {
    const q = new URLSearchParams();
    for (const [k, v] of rest) if (v !== null && v !== '') q.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    const s = q.toString();
    return { url: `${base}${path}${s ? `?${s}` : ''}`, method: route.method };
  }
  return { url: `${base}${path}`, method: route.method, body: JSON.stringify(Object.fromEntries(rest)) };
}

/**
 * Build a `Call` that maps action ids to HTTP requests via `routes`, adds idempotency keys on writes and unwraps the envelope, throwing a `CallError` on failure.
 * @bizcity-role INT RNT
 */
export function createHttpCall(routes: ActionRoutes, opts: HttpCallOptions = {}): Call {
  const f = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const key = opts.idempotencyKey ?? (() => globalThis.crypto.randomUUID());
  const t = opts.t ?? shellT;
  return async (actionId, input) => {
    const route = routes[actionId];
    if (!route) throw Object.assign(new Error(t('client.unknown_action', { id: actionId })), { code: 'NOT_FOUND', status: 0 });
    const req = buildRequest(route, input ?? {}, opts.base, t);
    const write = route.write ?? route.method !== 'GET';
    const headers: Record<string, string> = { accept: 'application/json', ...(req.body !== undefined ? { 'content-type': 'application/json' } : {}), ...(write ? { 'idempotency-key': key() } : {}), ...opts.headers?.() };
    const res = await f(req.url, { method: req.method, headers, ...(req.body !== undefined ? { body: req.body } : {}) });
    let env: { ok?: boolean; data?: unknown; error?: Partial<CallError> } | null = null;
    try { env = await res.json(); } catch { env = null; }
    if (!env || typeof env !== 'object') {
      throw Object.assign(new Error(t('client.not_json', { status: res.status })), { code: 'NETWORK_ERROR', status: res.status } satisfies Partial<CallError>);
    }
    if (env.ok === false || !res.ok) {
      const e = env.error ?? {};
      throw Object.assign(new Error(e.message ?? t('client.http_error', { status: res.status })), { code: e.code ?? 'INTERNAL_ERROR', details: e.details, requestId: e.requestId, status: res.status });
    }
    return env.data;
  };
}
