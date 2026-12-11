// @bizcity-layer S server
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 01:00 AM Johnny Chu - Chu Hoàng Anh] UAR-01b (Q-UAR-6 R1b, ADR-0012 D2, R-CORE-10 đường A) — quan sát cho mọi yêu cầu, RÚT LÊN LÕI từ hai bản gần như giống hệt:
//   open-cake `apps/api/src/observability.ts` (114 dòng) và open-ketoan `apps/api/src/core/observability.ts` (81 dòng) + `modules/system/metrics.routes.ts`. App xoá bản riêng khi lên bản có gói này.
//   Dùng NGUYÊN các mảnh của lõi (tracing / metrics / logger / errors); không import @opentelemetry/* ở đây (R-OBS-7: chỉ tracing.ts của lõi).
//   - X-Request-Id ở mọi phản hồi (R-OBS-1); nhận traceparent của bên gọi ⇒ TIẾP trace đó; traceId vào log;
//   - sau xác thực: tenant, actor, actorKind vào log (mã, không tên — R-SEC-10 / R-LOG-4), KHÔNG làm nhãn số đo (R-OBS-4);
//   - xong yêu cầu: một dòng log { route, method, status, ms, errCode } + bizcity_http_*;
//   - GET /metrics (Prometheus, R-OBS-3): METRICS_TOKEN đặt thì cần Bearer; chạy các collector app đã đăng ký rồi mới xuất.
//   /metrics, health không có span (Prometheus / Docker gọi mỗi 15 giây — trace chỉ thêm nhiễu).
//   Các mảnh lõi được TRUYỀN VÀO (ObsCore) chứ không import tĩnh: lõi đọc env lúc import, server phải kiểm config trước (docs/uar/20 §5, bước 2).
import { timingSafeEqual } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Errors } from '@bizcity/platform/core/errors';
import type { collect, metrics, renderMetrics } from '@bizcity/platform/core/metrics';
import type { TraceScope, currentTraceId, endServerSpan, runInScope, startServerSpan } from '@bizcity/platform/core/tracing';

export interface ObsCore {
  metrics: typeof metrics;
  renderMetrics: typeof renderMetrics;
  collect: typeof collect;
  startServerSpan: typeof startServerSpan;
  runInScope: typeof runInScope;
  endServerSpan: typeof endServerSpan;
  currentTraceId: typeof currentTraceId;
  Errors: typeof Errors;
  pool: { totalCount: number; idleCount: number; waitingCount: number; options: { max?: number } };
  BUILD_VERSION: { version: string; kernel: string; standard: string | null };
}

const TRACEPARENT = /^[\da-f]{2}-([\da-f]{32})-[\da-f]{16}-[\da-f]{2}$/;
const UNTRACED = new Set(['/metrics', '/api/v1/system/health', '/api/v1/system/health/ready']);
const incomingTraceId = (req: FastifyRequest): string | undefined => {
  const tp = req.headers.traceparent;
  return typeof tp === 'string' ? TRACEPARENT.exec(tp)?.[1] : undefined;
};

/**
 * Mã yêu cầu: nhận X-Request-Id hợp lệ của bên gọi (nginx, Hub), không thì sinh mới. Truyền vào Fastify `genReqId`.
 * @bizcity-role TRS
 */
export function genReqId(raw: { headers: Record<string, string | string[] | undefined> }): string {
  const h = raw.headers['x-request-id'];
  const v = Array.isArray(h) ? h[0] : h;
  return v && /^[A-Za-z0-9._:-]{8,128}$/.test(v) ? v : `req-${crypto.randomUUID().slice(0, 13)}`;
}

/**
 * Bearer so sánh thời gian không đổi; chưa đặt METRICS_TOKEN ⇒ mở (như open-cake / open-ketoan: /metrics chỉ nên nằm sau mạng nội bộ).
 * @bizcity-role GRD
 */
export function metricsTokenOk(header: string | undefined, want: string | undefined): boolean {
  if (!want) return true;
  const given = Buffer.from(header?.startsWith('Bearer ') ? header.slice(7) : '');
  const w = Buffer.from(want);
  return given.length === w.length && timingSafeEqual(given, w);
}

export function registerObservability(app: FastifyInstance, c: ObsCore, opts: { metricsRoute?: boolean } = {}): void {
  const scopes = new WeakMap<FastifyRequest, TraceScope>();
  c.metrics.buildInfo.set({ version: c.BUILD_VERSION.version, kernel: c.BUILD_VERSION.kernel, standard: c.BUILD_VERSION.standard ?? '' }, 1);

  // Hook dạng callback: done() chạy TRONG ngữ cảnh span ⇒ mọi hook / handler sau đó là con của span HTTP.
  app.addHook('onRequest', (req, reply, done) => {
    reply.header('x-request-id', req.id);
    const route = req.routeOptions.url ?? 'unmatched';
    if (UNTRACED.has(route)) {
      const traceId = incomingTraceId(req);
      if (traceId) req.log = req.log.child({ traceId });
      done();
      return;
    }
    const scope = c.startServerSpan(req.method, route, req.headers, String(req.id));
    scopes.set(req, scope);
    c.runInScope(scope, () => {
      const traceId = c.currentTraceId() ?? incomingTraceId(req);
      if (traceId) req.log = req.log.child({ traceId });
      done();
    });
  });

  // Sau authPlugin: danh tính vào log của yêu cầu; mã đơn vị vào span.
  // [2026-12-11 12:48 AM Johnny Chu - Chu Hoàng Anh] L-205 — preValidation thay preHandler: lượt bị từ chối ở bước kiểm dữ liệu (400) dừng trước preHandler nên span
  //   không có mã đơn vị ⇒ Bàn soi của đơn vị lọc mất (open-ketoan đã sửa bản chép của app 09/12; bản của Runner còn sót).
  app.addHook('preValidation', async (req) => {
    const a = req.auth;
    if (a) {
      req.log = req.log.child({ tenant: a.tenantId, actor: a.actor, actorKind: a.kind });
      scopes.get(req)?.span.setAttribute('bizcity.tenant', a.tenantId);
    }
  });

  app.addHook('onResponse', async (req, reply) => {
    const route = req.routeOptions.url ?? 'unmatched';
    const status = reply.statusCode;
    c.metrics.httpRequests.inc({ method: req.method, route, status: String(status) });
    c.metrics.httpDuration.observe({ method: req.method, route }, reply.elapsedTime / 1000);
    if (reply.errCode) c.metrics.httpErrors.inc({ code: reply.errCode });
    // thông điệp giữ tiếng Việt như lõi và hai app: bảng điều khiển / cảnh báo Loki lọc theo đúng chuỗi này
    if (route !== '/metrics') req.log.info({ route, method: req.method, status, ms: Math.round(reply.elapsedTime), ...(reply.errCode ? { errCode: reply.errCode } : {}) }, 'xong yêu cầu');
    const scope = scopes.get(req);
    if (scope) { scopes.delete(req); c.endServerSpan(scope, status, reply.errCode); }
  });

  // Bên gọi ngắt giữa chừng: onResponse không chạy — vẫn đóng span (499 như nginx).
  app.addHook('onRequestAbort', async (req) => {
    const scope = scopes.get(req);
    if (scope) { scopes.delete(req); c.endServerSpan(scope, 499); }
  });

  if (opts.metricsRoute === false) return;
  app.get('/metrics', { config: { public: true } }, async (req, reply) => {
    if (!metricsTokenOk(req.headers.authorization, process.env.METRICS_TOKEN)) throw c.Errors.unauthorized('Cần Authorization: Bearer <METRICS_TOKEN>.');
    await c.collect(req.log);
    c.metrics.dbPool.set({ state: 'total' }, c.pool.totalCount);
    c.metrics.dbPool.set({ state: 'idle' }, c.pool.idleCount);
    c.metrics.dbPool.set({ state: 'waiting' }, c.pool.waitingCount);
    c.metrics.dbPoolMax.set({}, c.pool.options.max ?? 10);
    return reply.type('text/plain; version=0.0.4; charset=utf-8').send(c.renderMetrics());
  });
}
