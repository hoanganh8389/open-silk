// @bizcity-layer P actions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-30 11:10 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — runtime action defineAction, idempotency, dry-run (PHASES 2.5).
// [2026-10-30 11:27 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — bằng chứng chỉ thêm, chuỗi băm theo đơn vị, biên nhận (PHASES 2.6).
// [2026-10-30 11:45 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — MCP cho trợ lý AI: POST /mcp, công cụ sinh từ action, xác nhận trước khi ghi (PHASES 2.11, 2.12).
// [2026-10-30 12:10 PM Johnny Chu - Chu Hoàng Anh] ADR-0007 — chuẩn hoá mã lỗi, quan sát, bộ giám sát, cài nhanh, kiến trúc, đóng góp.
// [2026-10-30 12:50 PM Johnny Chu - Chu Hoàng Anh] CONG-BO — bản công bố kiến trúc: 4 lớp hợp đồng, luật hạ tầng, checklist nhận việc.
// [2026-10-30 07:46 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — transactional outbox, subscriber, đồng hồ, correlation_id.
// [2026-10-30 08:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 — MCP ghi: lập nháp, đề xuất huỷ, luôn chờ duyệt; ADR-0009 đề xuất.
// [2026-10-31 08:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-012 — ledger.query (PHASES 3.7, S012-2): ctx.ledger.query trong giao dịch của action, Kernel đăng ký bằng registerLedgerReader ở app.ts
// [2026-11-01 04:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — dời từ apps/api/src/core/actions.ts sang packages/platform (@bizcity/platform, D010-7 chặng 2); import tương đối viết lại theo chỗ mới
// [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets: ctx.secrets trong runtime action (đóng góp)
/**
 * RUNTIME ACTION (bizcity_action@1, PHASES 2.5) — một khai báo `defineAction` sinh route HTTP + mô tả OpenAPI; registry dùng chung
 * cho MCP (2.12), CLI. Runtime làm thay handler các bước ACTION §4:
 *   quyền → kiểm input (zod) → idempotency (action_requests) → mở giao dịch → handler → bằng chứng (audit_logs) → lưu phản hồi
 *   → commit, hoặc rollback khi dry-run → { ok, data, meta: { requestId, dryRun?, idempotency?, receipt? } }.
 * Bằng chứng (bizcity_evidence@1): action ghi chạy thật → đúng một bản ghi audit_logs (kể cả khi lỗi nghiệp vụ, ở giao dịch riêng),
 * biên nhận meta.receipt = { evidenceId, hash, at }; gửi lặp trả lại biên nhận lần đầu.
 * Handler không gọi requirePermission, writeAudit, reply.status, không tự mở giao dịch (ACTION §4).
 *
 * Idempotency (§8): header `Idempotency-Key` (8–128 ký tự). Dòng action_requests ghi trong CÙNG giao dịch với handler: lỗi thì
 * không có dòng (gửi lại được); hai yêu cầu cùng khoá song song → yêu cầu sau chờ khoá duy nhất của yêu cầu trước rồi trả lại
 * phản hồi đó. Dry-run (`?dryRun=1`): chạy thật trong giao dịch rồi huỷ — mẫu tro-ly /simulate; không ghi idempotency, bằng chứng.
 *
 * Trước Phase 3 (tách @bizcity/module-sdk) ctx còn `legacyAuth` để handler đang chuyển gọi service cũ cần AuthContext
 * (voucherService…). Không đưa vào SDK — packages/module-sdk/API.md §5.
 */
import { createHash } from 'node:crypto';
import { userMetaFor, type UserMetaApi } from './user-meta.js'; // [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — ctx.userMeta
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { sql, type Transaction } from 'kysely';
import { asModuleRole } from '../db/module-db.js';
import { sendNotification, type NotifyInput } from './notify.js';
import { z } from 'zod';
import { ERROR_CODES, WORKSPACE_SEAT_HEADER, docRefModule, type AttachmentRef, type DocLinkRole, type DocRef, type DocumentLink, type DocumentSignature, type DocumentVersion, type ErrorCode, type FileInput } from '@bizcity/contracts';
import { db, type Db } from '../db/client.js';
import type { Database } from '../db/types.js';
import { env } from '../config/env.js';
import { currentActionScope, runInActionScope, writeEvidence, type ActionScope, type EvidenceEntry, type EvidenceReceipt } from './audit.js';
import { emitEvent } from './events.js';
import { AppError, Errors } from './errors.js';
import { ok, queryBool } from './http.js';
import { metrics } from './metrics.js';
import { currentRequest, withRequestContext } from './request-context.js';
import { withSpan } from './tracing.js';
import { documents } from './documents.js';
import { requireDocument } from './authz/scope.js';
import type { AuthzPurpose, AuthzResourceContext } from './authz/types.js';
import { documentSpine, type DocumentHeader, type DocumentHeaderInput } from './document-spine.js';
import { workflowActor } from './workflow.js';
import { resolvePort, type PortCall, type PortKey } from './ports.js';
import { readSetting } from './settings.js';
import { moduleSecretDecls, secretsFor, type SecretsApi } from './secrets.js';
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — chặn action của module đã tắt
import { assertModuleEnabled, disabledGatedModules } from './module-registry.js';
// [2026-11-09 11:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51a (B5a, 26 §4.1 ①): ctx.libraries — kiểm theo thư viện dùng chung trong action
import { flushLibraryUsageIfDue, makeLibraryContext, type ActionLibraries } from './libraries/context.js';
import { placeChecked, seatGate, type BoundSeat } from './workspace/bind.js'; // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — one seat per write
import { isHighRiskPermission, isKnownPermission, MUST_CHANGE_PASSWORD_ACTIONS, passwordChangeRequired, type AuthContext, type Permission } from './auth.js';

// [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6: đọc một cookie từ header Cookie (không thêm phụ thuộc, R-PLAT-5)
/**
 * Giá trị cookie `name` trong header Cookie (`a=1; b=2`); không có ⇒ undefined.
 * @bizcity-role FND
 */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) {
      const v = part.slice(i + 1).trim();
      try { return decodeURIComponent(v); } catch { return v; } // nuot-loi: cookie không mã hoá URL ⇒ dùng nguyên chuỗi
    }
  }
  return undefined;
}

/**
 * Whether an action only reads (`'read'`) or writes (`'write'`) state.
 * @bizcity-role CTR RNT
 */
export type ActionEffect = 'read' | 'write';
// [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — entering one's own desk must not require a document or catalogue right
/**
 * Permission value for personal actions: any signed-in user, no business right, never an API key or assistant. The handler decides the rest (seat, record). Same meaning as `requireUser()` for routes.
 * A normal-looking key that is never granted to anyone, so code that only knows `permissions.has(def.permission)` stays closed.
 * @bizcity-role CTR GRD
 */
export const SIGNED_IN: Permission = 'core:signed-in';
/**
 * Idempotency mode of an action: `'required'` (Idempotency-Key mandatory), `'natural'` (repeat-safe by design) or `'none'`.
 * @bizcity-role CTR RNT
 */
export type ActionIdempotency = 'required' | 'natural' | 'none';
/**
 * HTTP method an action route may be mounted with: `GET`, `POST`, `PUT`, `PATCH` or `DELETE`.
 * @bizcity-role CTR RNT
 */
export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
/**
 * Capability Contract (CONG-BO-KIEN-TRUC §3): action ghi chạm vào đâu — ledger = có thể sinh bút toán (qua một cửa sổ cái).
 * analysis = chỉ lưu kết quả phân tích của Core (vd lượt Kiểm chuẩn); không đổi chứng từ, sổ, danh mục, cấu hình.
 * @bizcity-role CTR RNT
 */
// [2026-11-02 03:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-020 — thêm sideEffect 'analysis' cho action chỉ lưu kết quả phân tích (core.conformance.run, ADR-0012)
export type ActionSideEffect = 'documents' | 'ledger' | 'masterdata' | 'settings' | 'external' | 'analysis';

/**
 * Context passed to an action handler: actor, tenant, request id, optional idempotency key, dry-run flag, permission check `can()` and data/ledger helpers.
 * @bizcity-role CTR RNT
 */
export interface ActionContext {
  readonly actor: { id: string; name: string; kind: AuthContext['kind'] };
  readonly tenant: { id: string };
  readonly requestId: string;
  // [2026-12-04 07:21 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — khoá Idempotency-Key của lời gọi cho action cần dẫn khoá con ổn định (core.bulk.run: một khoá mỗi dòng)
  /** Idempotency-Key của lời gọi này (action ghi chạy thật, có gửi khoá); khác ⇒ undefined. Chỉ dùng để dẫn khoá con ổn định khi action gọi lại runAction. */
  readonly idempotencyKey?: string;
  readonly dryRun: boolean;
  // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
  /** The seat this call is bound to (header `x-bizcity-seat`); null = none named, rights are the person's as before. */
  readonly seat?: BoundSeat | null;
  /** Người gọi có quyền này không (quyền phụ trong handler, vd duyệt cấp 2). */
  can(permission: Permission): boolean;
  // [2026-12-20 08:40 PM Johnny Chu - Chu Hoàng Anh] L1-03 (ADR-0021 D4) — kiểm trên chứng từ, kể cả người có quyền toàn đơn vị
  /**
   * Check the permission against one stored document (rule conditions and separation of duty). Throws `FORBIDDEN` with the reason code.
   * The resource must be read from the stored record, never from the input.
   */
  authz: { require(permission: Permission, resource: AuthzResourceContext, purpose?: AuthzPurpose): Promise<void> };
  // [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4 (§14): phạm vi chi nhánh của người gọi cho action liệt kê / theo mã của module
  /**
   * Mã chi nhánh người gọi được làm việc (bật giới hạn theo chi nhánh, có lần gán tại chi nhánh / kho / vùng). `null` = mọi chi nhánh.
   * Action liệt kê lọc theo danh sách này; action theo mã khai `branchOf` để Core so (không tự so trong handler).
   */
  readonly branchScope: readonly string[] | null;
  // [2026-11-02 04:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.10 (ADR-0011 D4): ctx.data.module — đọc ghi bảng của module bằng vai trò mod_<key>_rw (không chạm bảng Kernel ở tầng CSDL)
  data: {
    tx: Transaction<Database>;
    /**
     * Chạy `fn` với vai trò mod_<key>_rw của module (schema mod_<key>, khung nhìn bizcity_read khai trong manifest): PostgreSQL
     * chặn mọi đọc / ghi bảng Kernel trong `fn`. Cùng giao dịch, cùng đơn vị (RLS). Xong (kể cả lỗi) trả về vai trò API.
     * Gọi ctx.ledger / ctx.documents NGOÀI `fn`. Module chưa có CSDL riêng (`module migrate`) → NOT_READY.
     */
    module<T>(fn: (tx: Transaction<Database>) => Promise<T>): Promise<T>;
    /**
     * Một mục của lô (action theo lô): chạy `fn` trong SAVEPOINT của giao dịch action. Mục lỗi chỉ huỷ phần của nó,
     * trả `{ ok: false, error }` để handler báo trong kết quả; các mục khác giữ nguyên, lưu cùng lúc khi cả lô xong.
     */
    item<T>(fn: (tx: Transaction<Database>) => Promise<T>): Promise<ItemResult<T>>;
  };
  evidence: { note(key: string, value: unknown): void };
  // [2026-12-01 12:15 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-11 — móc sau commit
  /**
   * Chạy `fn` SAU KHI giao dịch của action commit (huỷ đệm, báo ra ngoài…). Giao dịch huỷ, chạy thử (dryRun) hay gửi lặp ⇒ KHÔNG chạy.
   * `fn` lỗi không làm hỏng kết quả action (dữ liệu đã lưu) — lỗi được ghi log.
   */
  afterCommit(fn: () => void | Promise<void>): void;
  // [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — tuỳ chọn cá nhân của CHÍNH người gọi (≈ wp_usermeta; khoá đăng ký bằng registerUserMetaKeys). Khoá API / công khai ⇒ UNAUTHORIZED khi gọi.
  readonly userMeta: UserMetaApi;
  /**
   * Thư viện dùng chung (bizcity_library@1) trong action — [2026-11-09 11:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-030 S030-51a: `validate` (không ném lỗi) và `require`
   * (block → Errors.validation mã LIB-*, warn → ctx.meta('libraryWarnings')), đã áp cấu hình đơn vị; ghi bằng chứng `libraries`
   * và đếm lượt dùng (nguồn modules/<key>). Chi tiết: docs/phases/PHASE-030-THU-VIEN-NGHIEP-VU-ERP-VN/26-KHO-THU-VIEN.md §4.1.
   */
  libraries: ActionLibraries;
  // [2026-11-03 11:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 8a: ctx.meta theo hợp đồng ACTION 1.2.0 §4.1: hàm `ctx.meta(khoá, giá trị)` thêm trường vào meta của phản hồi (gate, findings, held…); khoá runtime (requestId, receipt, idempotency, dryRun) bị cấm; chạy thử giữ meta; gửi lặp không phát lại. Gán thuộc tính / Object.assign (mã cũ) vẫn nhận.
  readonly meta: ActionMeta;
  /**
   * Phát sự kiện miền trong giao dịch của action (bizcity_event@1 STD-EVT-1): huỷ / dry-run thì không có sự kiện.
   * Loại phải mang tiền tố module của action (`<module>.`, STD-EVT-3); `bizcity.*` chỉ Core phát.
   */
  events: { emit(type: string, data: Record<string, unknown>, opts: { subject: string; version?: number; dedupeKey?: string }): Promise<string | null> };
  /**
   * [2026-11-28 09:41 PM Johnny Chu - Chu Hoàng Anh] S004-W2-3 — cổng của app có kiểu (Q-P4-1): `ctx.port(LEDGER)` … Lõi chỉ truyền giao dịch + người gọi + mã action + effect; bên cấp tự kiểm luật của nó.
   * Chưa có nhà cung cấp ⇒ CAPABILITY_MISSING.
   */
  port<T>(key: PortKey<T>): T;
  // [2026-12-06 01:27 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — 0.8.0-beta.5: bí danh ctx.ledger đã xoá — gọi sổ qua cổng của app: ctx.port(LEDGER) (open-ketoan: @ketoan/ledger-port).
  /** Cấu hình đơn vị theo registry (settings.registry, core/settings.ts): chỉ khoá module sở hữu, khoá lạ là lỗi. */
  settings: { get<T = unknown>(key: string): Promise<T> };
  // [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets: ctx.secrets (BIZCITY-SECRETS-v1 §3) (đóng góp)
  /**
   * Bí mật mã hoá theo đơn vị của module (mật khẩu / khoá API tích hợp ngoài): chỉ tên `<module>.<tên>` khai ở manifest `secrets[]`.
   * `get` chỉ phía máy chủ — không trả giá trị ra giao diện; `has` cho giao diện biết đã đặt lúc nào, bởi ai. set / delete chỉ trong action ghi.
   */
  secrets: SecretsApi;
  // [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G4)
  /** Thông báo trong ứng dụng (notify.inapp): nguồn = module của action; trả id hoặc null khi trùng dedupeKey. */
  notify: { send(n: NotifyInput): Promise<string | null> };
  // [2026-10-31 10:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-012 — ctx.actions.call (module-sdk API.md §2, câu hỏi mở 3): gọi action đọc của module khác
  /** Gọi action đọc công khai của module khác theo mã, với quyền của người gọi (STD-MOD-3; xem callAction). */
  actions: { call<O = unknown>(id: string, input: unknown): Promise<O> };
  /**
   * Bước riêng của module trong trace (ADR-0010 §3): span `step <module>.<tên>` con của span action. Module KHÔNG import
   * @opentelemetry/* (R-OBS-7). Tên: chữ thường, số, gạch ngang, chấm. Thuộc tính đi qua danh sách cho phép — không gắn dữ liệu.
   */
  trace: { step<T>(name: string, fn: () => Promise<T>): Promise<T> };
  // [2026-11-01 12:16 AM Johnny Chu - Chu Hoàng Anh] PHASE-010 — ctx.documents (bizcity_document@1 §7, PHASES 2.7): số, phiên bản, liên kết, đính kèm trong giao dịch của action
  /**
   * Chứng từ dùng chung trong giao dịch của action (core/documents.ts). Ghi (saveVersion, link, attach) chỉ trên docRef của
   * chính module (`<module>.…`, như ctx.events.emit); dãy số tự gắn tiền tố module. Đọc được mọi docRef của đơn vị.
   */
  documents: {
    nextNumber(series: string, opts?: { date?: string; width?: number }): Promise<string>;
    saveVersion(docRef: DocRef, snapshot: unknown): Promise<number>;
    versions(docRef: DocRef): Promise<DocumentVersion[]>;
    link(from: DocRef, to: DocRef, role: DocLinkRole): Promise<void>;
    links(docRef: DocRef): Promise<DocumentLink[]>;
    attach(docRef: DocRef, file: FileInput, meta?: { kind?: string; note?: string }): Promise<AttachmentRef>;
    attachments(docRef: DocRef): Promise<AttachmentRef[]>;
    // [2026-11-01 03:13 PM Johnny Chu - Chu Hoàng Anh] PHASE-010 — documents.signatures: ký / huỷ ký theo vai ở phiên bản hiện tại (chỉ người dùng đăng nhập)
    sign(docRef: DocRef, role: string): Promise<DocumentSignature>;
    signatures(docRef: DocRef): Promise<DocumentSignature[]>;
    unsign(docRef: DocRef, role: string): Promise<void>;
    // [2026-11-28 07:52 PM Johnny Chu - Chu Hoàng Anh] S003-14 — trục chứng từ (document-spine.ts): đầu phiếu, chuyển trạng thái, ghi chú, lưu trữ; chỉ loại của module mình
    create(type: string, input: DocumentHeaderInput): Promise<DocumentHeader>;
    get(docRef: DocRef): Promise<DocumentHeader>;
    update(docRef: DocRef, patch: DocumentHeaderInput): Promise<DocumentHeader>;
    transition(docRef: DocRef, verb: string, input?: { reason?: string }): Promise<DocumentHeader & { ledger: boolean }>;
    note(docRef: DocRef, body: string): Promise<void>;
    archive(docRef: DocRef, reason: string): Promise<void>;
    restore(docRef: DocRef): Promise<void>;
    activities(docRef: DocRef): ReturnType<typeof documentSpine.activities>;
  };
  /** @deprecated Cầu nối Phase 2→3 cho service cũ cần AuthContext. Không có trong @bizcity/module-sdk. */
  readonly legacyAuth: AuthContext;
  /** [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — phần HTTP của lời gọi (cookie, IP, header phản hồi); null khi không gọi qua route. */
  readonly http: ActionHttp | null;
}

/**
 * Declaration of an action: stable `<module>.<entity>.<verb>` id, optional legacy aliases, title, zod input/output schemas, permissions, exposure (HTTP/MCP) and handler.
 * @bizcity-role CTR RNT
 */
export interface ActionDef<I extends z.ZodObject = z.ZodObject, O extends z.ZodTypeAny = z.ZodTypeAny> {
  /** `<module>.<thực thể>.<động từ>` (STD-ACT-6), không đổi sau khi phát hành. */
  id: string;
  // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action (open-ketoan PHASE-046 điểm chặn 2: đổi mã khi chuyển về lõi làm vỡ idempotency, bằng chứng, tên công cụ MCP)
  /**
   * Mã cũ ĐÃ PHÁT HÀNH của action này (vd `core.notification.read` → `core.notify.read`). Gọi theo mã cũ (callAction, tên công cụ MCP cũ) vẫn
   * chạy action này; gửi lặp cùng Idempotency-Key đã dùng với mã cũ được PHÁT LẠI, không chạy lần hai. tools/list chỉ liệt kê tên mới.
   * Chỉ khai khi đầu vào / đầu ra của mã cũ còn tương thích; khác hợp đồng thì giữ action cũ, không dùng bí danh.
   */
  aliases?: readonly string[];
  title: string;
  description?: string;
  tags?: string[];
  input: I;
  output: O;
  /** STD-ACT-2. 'public' chỉ cho action đọc, kèm lý do trong manifest `waivers`. */
  permission: Permission | 'public';
  // [2026-12-21 08:08 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — opt-in per action, so an action that does not know places never becomes callable through a place-limited role
  /**
   * The action accepts a right that a person holds only at some places (a seat). `required`: the call must name one seat (header `x-bizcity-seat`). `optional`: without
   * a seat, every live seat of the person counts. The handler must limit itself with `ctx.seat.require(…)` or `workspaceWhere(ctx, …)`; one that does neither fails and is rolled back.
   * Not declared: only a right for the whole tenant opens the action, as before.
   */
  seat?: 'required' | 'optional';
  effect: ActionEffect;
  /** STD-ACT-4: write ⇒ không 'none'. 'natural' = đặt trạng thái tuyệt đối / có kiểm trạng thái, gửi lại không tạo thêm gì. */
  idempotency: ActionIdempotency;
  /** Tác dụng phụ (bắt buộc với effect write, cấm với read). Bằng chứng: write → biên nhận (receipt), read → không. */
  sideEffects?: ActionSideEffect[];
  /** Cho phép ?dryRun=1 (STD-ACT-7: không hiệu ứng ngoài giao dịch). */
  dryRun?: boolean;
  expose: {
    // [2026-11-03 07:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 5: query = trường lấy từ query string của POST/PUT/PATCH (gộp vào input); bodyLimit = cỡ thân tối đa (byte)
    http?: { method: HttpMethod; path: string; status?: 200 | 201; query?: z.ZodObject; bodyLimit?: number };
    mcp?: boolean;
    ai?: 'deny' | 'read' | 'propose' | 'execute';
    /** Công cụ MCP huỷ / đảo cái đã có (annotations.destructiveHint): client cảnh báo rõ hơn trước khi xác nhận. */
    destructive?: boolean;
  };
  errors?: ErrorCode[];
  /** Đối tượng ghi vào bằng chứng (mặc định: thực thể trong id, mã = output.id). */
  evidence?: {
    objectType?: string;
    objectId?: (input: z.infer<I>, output: z.infer<O>) => string | undefined;
  };
  // [2026-12-01 05:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 — STD-EVD-5: action có dữ liệu cá nhân / nội dung tin không chép nguyên đầu vào vào bằng chứng
  // [2026-12-07 Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 — chuyển `evidence.input` thành thành viên gốc `evidenceInput`: thêm thuộc tính trong kiểu `evidence` bị cổng API (AT-10) tính là phá vỡ
  /**
   * Đầu vào ghi vào bằng chứng (`audit_logs.after_data.input`): `'full'` (mặc định — như cũ, đã che trường bí mật) ·
   * `'hash'` = chỗ giữ `{ ref: 'in:sha256:<băm>' }` (cùng băm với `inputHash`, đối chiếu được thân gốc mà không lưu nội dung) ·
   * `'none'` = bỏ hẳn. Action nhận mã xác minh, nội dung tin, thông tin khách nên khai `'hash'`.
   */
  evidenceInput?: 'full' | 'hash' | 'none';
  // [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4 (§14, H14): action theo mã bản ghi khai chi nhánh của bản ghi; runtime so với ctx.branchScope trước handler
  /**
   * Chi nhánh (mã) của bản ghi action chạm tới — đọc ở bảng của module (`ctx.data.module`), không lấy từ input do client gửi. Runtime gọi
   * TRƯỚC handler, cùng giao dịch; người bị giới hạn chi nhánh mà bản ghi ở chi nhánh ngoài phạm vi → FORBIDDEN `BRANCH_OUT_OF_SCOPE`.
   * Trả rỗng / null (không thấy bản ghi) thì để handler tự báo. Không khai = action không giới hạn theo chi nhánh của bản ghi.
   */
  branchOf?(ctx: ActionContext, input: z.infer<I>): Promise<string | readonly string[] | null | undefined>;
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6 (bizcity_users@1 1.2.0 §10.1): action GHI công khai cho cửa trước đăng nhập (đăng nhập, làm mới vé)
  /**
   * Action ghi gọi được KHÔNG cần đăng nhập (`permission: 'public'`) — chỉ cho cửa trước đăng nhập của lõi (core.auth.login / refresh…), lý do bắt buộc.
   * Runtime: bỏ qua Idempotency-Key (chưa có đơn vị để giữ khoá), không mở cho trợ lý (expose.mcp phải false, ai 'deny'); bằng chứng do handler ghi khi đã biết người.
   */
  publicWrite?: { reason: string };
  /**
   * Đầu vào chứa bí mật (mật khẩu, mã, vé — R-USER-30): băm đầu vào (inputHash của bằng chứng, request_hash của idempotency) tính trên bản ĐÃ CHE
   * (redactSecrets), không trên mật khẩu thật — băm sha256 của một mật khẩu yếu dò ngược được.
   */
  secretInput?: true;
  handler(ctx: ActionContext, input: z.infer<I>): Promise<z.infer<O>>;
}

// [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6: lớp HTTP mỏng cho action cần cookie / header phản hồi / IP (đăng nhập, làm mới vé, đăng xuất)
/**
 * Phần HTTP của lời gọi (chỉ có khi gọi qua route; MCP / CLI / gọi trong tiến trình: null). Handler vẫn không đặt mã HTTP (ACTION §4).
 * @bizcity-role CTR RNT
 */
export interface ActionHttp {
  /** IP của người gọi (req.ip). */
  ip?: string;
  userAgent?: string;
  host?: string;
  /** Giá trị cookie theo tên (đọc thẳng header Cookie, không cần plugin). */
  cookie(name: string): string | undefined;
  /** Đặt header phản hồi (Set-Cookie…); giữ cả khi handler ném lỗi. */
  setHeader(name: string, value: string): void;
}

/**
 * Action bất kỳ (đã xoá kiểu input / output) — cho registry và danh sách action của một module.
 * @bizcity-role CTR RNT
 */
export type AnyActionDef = ActionDef<any, any>;

// [2026-12-06 06:30 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.7: đã xoá ba hàm no-op registerLedgerReader / registerLedgerSubmitter / registerLedgerCancelGate (deprecated từ 0.8.0-beta.5). App cấp cổng sổ bằng `providePort(LEDGER, …)`, module gọi `ctx.port(LEDGER)`.

/**
 * Action khai quyền không có trong Core lẫn manifest module (gõ sai / module chưa khai) — app.ts dừng khởi động.
 * @bizcity-role GRD
 */
export function unknownActionPermissions(): { action: string; permission: string }[] {
  return [...registry.values()].filter((d) => d.permission !== 'public' && d.permission !== SIGNED_IN && !isKnownPermission(d.permission)).map((d) => ({ action: d.id, permission: d.permission }));
}
/** Mã chứng từ của module: `<module>:<phần còn lại>`. */
const SUBMIT_KEY_RE = /^([a-z][a-z0-9-]*):\S+$/;

// [2026-11-02 10:43 AM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.14: luật chủ chứng từ dùng chung cho module (ctx.ledger.submit) và app ngoài tiến trình (Kernel, khoá app)
/**
 * Chứng từ do một chủ nộp (module mức 1 qua ctx.ledger.submit, app mức 2 qua khoá app — ADR-0011 D5): docKey phải
 * `<chủ>:…`; sourceSystem = chủ (bỏ trống hoặc mặc định 'external' → đặt bằng chủ, khác → từ chối).
 * @bizcity-role GRD
 */
export function ownDocument<T extends { docKey?: unknown; sourceSystem?: unknown }>(owner: string, doc: T, who: 'module' | 'app'): T & { sourceSystem: string } {
  const k = SUBMIT_KEY_RE.exec(String(doc?.docKey ?? ''));
  if (k?.[1] !== owner) throw Errors.validation(`docKey "${String(doc?.docKey)}" phải bắt đầu "${owner}:" — ${who} chỉ nộp chứng từ của mình (ADR-0011 D5)`);
  if (doc.sourceSystem !== undefined && doc.sourceSystem !== 'external' && doc.sourceSystem !== owner) throw Errors.validation(`sourceSystem của chứng từ ${who} ${owner} phải là "${owner}"`);
  return { ...doc, sourceSystem: owner };
}

const ID_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){2,}$/;
// [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): giao dịch của action cho mã cũ viết dạng db.transaction().execute(fn)
// [2026-11-03 05:40 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3: không lưu bí mật vào bằng chứng / bản phản hồi gửi lặp
// [2026-11-03 11:55 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 8a: ctx.meta theo hợp đồng ACTION 1.2.0 §4.1
/** Khoá trong meta của phản hồi thuộc về runtime — handler không được ghi (§4.1). */
const RESERVED_META = new Set(['requestId', 'receipt', 'idempotency', 'dryRun']);
/**
 * `ctx.meta`: hàm `(khoá, giá trị)`; còn nhận gán thuộc tính và Object.assign cho mã viết theo dạng object (§4.1 Tương thích).
 * @bizcity-role CTR RNT
 */
export type ActionMeta = ((key: string, value: unknown) => void) & { [key: string]: unknown };
function makeMeta(actionId: string, store: Record<string, unknown>): ActionMeta {
  const put = (k: string, v: unknown) => {
    if (RESERVED_META.has(k)) throw new Error(`Action ${actionId}: khoá meta "${k}" là của runtime`);
    store[k] = v;
  };
  return new Proxy(((k: string, v: unknown) => put(k, v)) as ActionMeta, {
    set: (_t, p, v) => { if (typeof p !== 'string') return false; put(p, v); return true; },
    get: (t, p, r) => (typeof p === 'string' && Object.hasOwn(store, p) ? store[p] : Reflect.get(t, p, r)),
    has: (t, p) => (typeof p === 'string' && Object.hasOwn(store, p)) || Reflect.has(t, p),
    deleteProperty: (_t, p) => { if (typeof p === 'string') delete store[p]; return true; },
  });
}

const SECRET_KEY = /(^key$|password$|secret$|token$|apikey$|api_key$|privatekey$)/i;
/**
 * Che trường bí mật (mật khẩu, khoá API, token, secret…) trước khi ghi bằng chứng (audit_logs) và trước khi lưu phản hồi để trả
 * lại khi gửi lặp (action_requests). Người gọi lần đầu vẫn nhận đủ; gửi lặp nhận bản đã che (khoá chỉ trả về một lần).
 * @bizcity-role GRD TRS
 */
// [2026-12-01 12:15 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-02 — chỉ che giá trị CHUỖI / SỐ: object không bí mật trùng tên (vd key: { keyId, prefix }) giữ khuôn, bên trong vẫn được duyệt che tiếp
export function redactSecrets<T>(v: T): T {
  const walk = (x: unknown): unknown => {
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object' && !(x instanceof Date)) return Object.fromEntries(Object.entries(x).map(([k, val]) => [k, SECRET_KEY.test(k) && (typeof val === 'string' || typeof val === 'number') && val !== '' ? '***' : walk(val)]));
    return x;
  };
  return walk(v) as T;
}

// [2026-11-03 07:55 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 5: thân lớn (nạp danh mục, bảng giá, ảnh hoá đơn…) không chép vào bằng chứng
/**
 * Maximum size in bytes (64 KiB) of an action input copied into evidence; larger inputs are replaced by their size via `compactEvidence`.
 * @bizcity-role TRS
 */
export const EVIDENCE_INPUT_MAX = 64 * 1024;
/**
 * input của bằng chứng quá EVIDENCE_INPUT_MAX byte: chỉ giữ cỡ (inputHash của bằng chứng vẫn đối chiếu được thân gốc).
 * @bizcity-role TRS
 */
export function compactEvidence<T>(after: T): T {
  if (!after || typeof after !== 'object' || !('input' in after)) return after;
  const bytes = Buffer.byteLength(JSON.stringify((after as { input: unknown }).input) ?? '', 'utf8');
  return bytes > EVIDENCE_INPUT_MAX ? { ...after, input: { omitted: true, bytes } } as T : after;
}

// [2026-11-03 09:20 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 6: action theo lô — mỗi mục một SAVEPOINT trong giao dịch của action
/**
 * Outcome of one batch item run in a savepoint: `{ ok: true, value }` or `{ ok: false, error }`.
 * @bizcity-role CTR RNT
 */
export type ItemResult<T> = { ok: true; value: T } | { ok: false; error: unknown };
let savepointSeq = 0;
/**
 * Chạy `fn` trong SAVEPOINT của `trx` (thay "mỗi mục một giao dịch" của route lô cũ). Lỗi → ROLLBACK TO SAVEPOINT, trả lỗi;
 * giao dịch ngoài vẫn dùng tiếp được. Dùng ở service bản *In; handler action gọi ctx.data.item.
 * @bizcity-role RNT DAT
 */
export async function inSavepoint<T>(trx: Transaction<Database>, fn: (tx: Transaction<Database>) => Promise<T>): Promise<ItemResult<T>> {
  const scope = currentActionScope();
  const noted = scope?.audit.length ?? 0;
  const name = sql.id(`bz_item_${++savepointSeq}`);
  await sql`SAVEPOINT ${name}`.execute(trx);
  try {
    const value = await fn(trx);
    await sql`RELEASE SAVEPOINT ${name}`.execute(trx);
    return { ok: true, value };
  } catch (error) {
    await sql`ROLLBACK TO SAVEPOINT ${name}`.execute(trx);
    if (scope) scope.audit.length = noted; // ghi chú nhật ký của mục bị huỷ bỏ theo mục (ACTION §4.4)
    return { ok: false, error };
  }
}
/**
 * Lời nhắn của lỗi một mục (như route lô cũ báo).
 * @bizcity-role FND
 */
export const itemMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Giao dịch runtime mở cho action (ctx.data.tx).
 * @bizcity-role CTR DAT
 */
export type ActionTx = Transaction<Database>;
/**
 * Chạy fn trong giao dịch có sẵn — thay `db.transaction().execute(fn)` khi mã cũ đã nằm trong giao dịch của action (không mở giao dịch lồng).
 * @bizcity-role RNT DAT
 */
export function sameTx<T>(trx: ActionTx, fn: (trx: ActionTx) => Promise<T>): Promise<T> {
  return fn(trx);
}

// [2026-12-20 10:33 PM Johnny Chu - Chu Hoàng Anh] L1-05 (ADR-0021 D5) — quyết định thẩm quyền trên chứng từ đi cùng bằng chứng; quá lớn (chạy lô) thì bỏ bước chi tiết
function withAuthz<T extends object>(after: T, scope: ActionScope): T {
  if (!scope.authz?.length) return after;
  const big = Buffer.byteLength(JSON.stringify(scope.authz), 'utf8') > EVIDENCE_INPUT_MAX;
  return { ...after, authz: big ? scope.authz.map(({ trace: _t, ...r }) => r) : scope.authz };
}

/** notes của bằng chứng kèm nhật ký nghiệp vụ gom được (ACTION §4.4); lớn hơn EVIDENCE_INPUT_MAX thì chỉ giữ cỡ. */
function withAuditNotes(notes: Record<string, unknown>, scope: ActionScope): Record<string, unknown> | undefined {
  const out = { ...notes };
  if (scope.audit.length) {
    const bytes = Buffer.byteLength(JSON.stringify(scope.audit), 'utf8');
    out.audit = bytes > EVIDENCE_INPUT_MAX ? { omitted: true, bytes } : scope.audit;
  }
  return Object.keys(out).length ? out : undefined;
}

const registry = new Map<string, AnyActionDef>();
/** Mã cũ → mã chính (ActionDef.aliases). [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action */
const aliasOf = new Map<string, string>();
/**
 * Action theo mã chính HOẶC mã cũ (bí danh); không có ⇒ undefined.
 * @bizcity-role RNT
 */
export function findAction(id: string): AnyActionDef | undefined {
  return registry.get(id) ?? registry.get(aliasOf.get(id) ?? '');
}

/**
 * Khai báo action; kiểm các luật đọc được từ khai báo (STD-ACT-2, -4, -6) ngay lúc nạp.
 * @bizcity-role RNT GRD
 */
export function defineAction<I extends z.ZodObject, O extends z.ZodTypeAny>(def: ActionDef<I, O>): ActionDef<I, O> {
  if (!ID_RE.test(def.id)) throw new Error(`Mã action không đúng dạng <module>.<thực thể>.<động từ>: ${def.id}`);
  if (!def.permission) throw new Error(`Action ${def.id} thiếu permission (STD-ACT-2)`);
  if (def.seat && (def.permission === 'public' || def.permission === SIGNED_IN)) throw new Error(`Action ${def.id}: seat cần một quyền nghiệp vụ, không dùng với action công khai`);
  if (def.effect === 'write' && def.idempotency === 'none') throw new Error(`Action ghi ${def.id} phải có idempotency 'required' hoặc 'natural' (STD-ACT-4)`);
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6: ngoại lệ có khai báo cho cửa trước đăng nhập (publicWrite + lý do), không mở cho trợ lý
  if (def.publicWrite && (def.permission !== 'public' || def.effect !== 'write' || !def.publicWrite.reason.trim())) throw new Error(`Action ${def.id}: publicWrite chỉ cho action ghi permission 'public', kèm lý do`);
  if (def.publicWrite && (def.expose.mcp === true || (def.expose.ai ?? 'deny') !== 'deny')) throw new Error(`Action ghi công khai ${def.id} không được mở cho trợ lý (expose.mcp false, ai 'deny')`);
  if (def.effect === 'write' && def.permission === 'public' && !def.publicWrite) throw new Error(`Action ghi ${def.id} không được công khai (STD-ACT-2)`);
  if (def.effect === 'write' && def.expose.ai === 'execute') throw new Error(`Action ghi ${def.id} không được expose.ai = 'execute' trong v1 (ACTION §6)`);
  if (def.effect === 'write' && !def.sideEffects?.length) throw new Error(`Action ghi ${def.id} phải khai sideEffects (Capability Contract)`);
  if (def.effect === 'read' && def.sideEffects?.length) throw new Error(`Action đọc ${def.id} không được có sideEffects`);
  for (const a of def.aliases ?? []) if (!ID_RE.test(a) || a === def.id) throw new Error(`Action ${def.id}: bí danh "${a}" sai dạng hoặc trùng mã chính`); // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action
  return def;
}

/**
 * Mọi action đã gắn route (cho /system/capabilities, MCP 2.12).
 * @bizcity-role RNT
 */
export function listActions(): AnyActionDef[] {
  return [...registry.values()];
}

/**
 * Băm input đã chuẩn hoá (khoá sắp xếp) để so hai lần gửi cùng Idempotency-Key.
 * @bizcity-role EVT FND
 */
export function requestHash(input: unknown): string {
  const norm = (v: unknown): unknown =>
    Array.isArray(v) ? v.map(norm) : v && typeof v === 'object' && !(v instanceof Date)
      ? Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, norm((v as Record<string, unknown>)[k])]))
      : v;
  return createHash('sha256').update(JSON.stringify(norm(input))).digest('hex');
}

/** Tên bước của ctx.trace.step (thành tên span — không chứa dữ liệu). */
const STEP_RE = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

class DryRunRollback extends Error {
  constructor(readonly output: unknown) {
    super('dry-run');
  }
}

/**
 * Call envelope for `runAction`: auth context, request id, optional Idempotency-Key, dry-run flag, AI channel (`via`) and HTTP details.
 * @bizcity-role CTR RNT
 */
export interface ActionCall {
  auth: AuthContext | undefined;
  requestId: string;
  idempotencyKey?: string;
  dryRun?: boolean;
  /** Gọi qua AI (MCP / Cell): kênh, vd mcp:claude — bằng chứng ghi actor_kind = ai, on_behalf_of = người dùng (STD-MCP-9, STD-EVD-6). */
  via?: string;
  // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
  /** Seat id named by the client. Never a proof of rights: it is looked up among the caller's own live seats. */
  seat?: string;
  /** [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — phần HTTP (mountActions điền; test gọi runAction tự đưa). */
  http?: ActionHttp;
}

/**
 * Result of `runAction`: output `data`, HTTP `status`, and `meta` with request id, dry-run / replay markers and the evidence receipt for real writes.
 * @bizcity-role CTR RNT
 */
export interface ActionResult<T = unknown> {
  data: T;
  status: number;
  /** receipt: biên nhận bằng chứng (bizcity_evidence@1 §3) — có với action ghi chạy thật, kể cả khi gửi lặp. */
  meta: { requestId: string; dryRun?: true; idempotency?: 'replayed'; receipt?: EvidenceReceipt; [extra: string]: unknown };
}

// [2026-11-01 04:13 PM Johnny Chu - Chu Hoàng Anh] ADR-0010 — OpenTelemetry từ lõi (PHASE-018 W5): span ở khớp nối Platform + cổng Kernel, lọc thuộc tính, traceparent qua outbox
/**
 * Chạy một action theo ACTION §4. Dùng chung cho HTTP, MCP, CLI, callAction.
 * Span `action <id>` (S3, ADR-0010): bizcity.module = tiền tố của id (STD-ACT-6) — module không tự khai nên không khai sai; mọi
 * span con (cổng Kernel, CSDL, sự kiện, bước ctx.trace.step) nằm dưới nó → lỗi khoanh được tới module / bước.
 * @bizcity-role RNT
 */
export function runAction<I extends z.ZodObject, O extends z.ZodTypeAny>(def: ActionDef<I, O>, rawInput: unknown, call: ActionCall): Promise<ActionResult<z.infer<O>>> {
  // [2026-12-26 02:12 PM Johnny Chu - Chu Hoàng Anh] SI-01-GAP (LANES §6 I · T → R, STAB SI-01) — gọi NGOÀI ngữ cảnh yêu cầu (việc nền, CLI, test) mà có auth: mở ngữ cảnh mang đơn vị của auth,
  //   để pool đặt bizcity.tenant_id và RLS đứng chặn như ở đường HTTP / MCP. Trước đây bizcity_tenant_visible() trả true cho mọi đơn vị ở đường này.
  //   Ngữ cảnh đã có đơn vị (yêu cầu đã xác thực, dispatcher) thì giữ nguyên; không auth thì không đổi gì.
  const rc = currentRequest();
  if (call.auth && !rc?.tenantId) {
    const base = rc ?? { requestId: call.requestId, correlationId: call.requestId };
    return withRequestContext({ ...base, tenantId: String(call.auth.tenantId) }, () => runActionTraced(def, rawInput, call));
  }
  return runActionTraced(def, rawInput, call);
}

function runActionTraced<I extends z.ZodObject, O extends z.ZodTypeAny>(def: ActionDef<I, O>, rawInput: unknown, call: ActionCall): Promise<ActionResult<z.infer<O>>> {
  const dryRun = call.dryRun === true;
  return withSpan(`action ${def.id}`, {
    attributes: {
      'bizcity.action.id': def.id, 'bizcity.module': def.id.split('.')[0]!, 'bizcity.action.effect': def.effect, 'bizcity.dry_run': dryRun,
      'bizcity.action.permission': def.permission, // [2026-12-26 02:02 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 — quyền action đòi, cho Bàn soi
      ...(call.auth ? { 'bizcity.tenant': call.auth.tenantId } : {}),
      ...(call.via ? { 'bizcity.mcp.via': call.via } : {}),
    },
  }, async (span) => {
    const res = await runActionUntraced(def, rawInput, call);
    if (def.effect === 'write' && !dryRun && call.idempotencyKey) span.setAttribute('bizcity.idempotency', res.meta.idempotency === 'replayed' ? 'replayed' : 'new');
    return res;
  });
}

// [2026-11-17 11:21 AM Johnny Chu - Chu Hoàng Anh] PHASE-036 — S036-7 (B5a, 00 §14, T036-4): đơn vị mẫu (tenants.is_sample) không gửi gì ra ngoài — chặn ở máy chủ, không chỉ ẩn nút
/**
 * Đơn vị mẫu → CONFLICT SAMPLE_TENANT. Dùng ở runtime (action sideEffects external) và ở việc kết nối app ngoài.
 * @bizcity-role GRD
 */
export async function assertNotSampleTenant(conn: Db, tenantId: string, what: string): Promise<void> {
  if (!tenantId) return;
  const r = await sql<{ is_sample: boolean }>`SELECT is_sample FROM tenants WHERE id = ${tenantId}`.execute(conn);
  if (r.rows[0]?.is_sample) throw Errors.conflict(`Công ty Mẫu (dữ liệu hư cấu) không ${what} — đăng nhập đơn vị của bạn để làm việc này`, { reason: 'SAMPLE_TENANT' });
}

async function runActionUntraced<I extends z.ZodObject, O extends z.ZodTypeAny>(def: ActionDef<I, O>, rawInput: unknown, call: ActionCall): Promise<ActionResult<z.infer<O>>> {
  const auth = call.auth;
  if (def.permission !== 'public') {
    if (!auth) throw Errors.unauthorized();
    if (def.permission === SIGNED_IN) { // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
      if (auth.kind !== 'user' || call.via) throw Errors.forbidden('Chỉ dùng cho người dùng đăng nhập, không dùng bằng khoá API hoặc trợ lý');
    } else if (!auth.permissions.has(def.permission) && !(def.seat && auth.kind === 'user')) {
      // [2026-12-24 10:40 PM Johnny Chu - Chu Hoàng Anh] L1-C23 — câu từ chối nêu quyền còn thiếu (người dùng biết xin quyền gì, quản trị biết cấp quyền gì); a declared seat action is decided by the seat gate below
      throw new AppError(ERROR_CODES.FORBIDDEN, `Bạn thiếu quyền ${def.permission} để dùng chức năng này (${def.id})`, 403, { permission: def.permission, action: def.id });
    }
    // [2026-11-02 05:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.3: quyền module risk high không cho trợ lý AI (BIZCITY-MODULE §3)
    if (call.via && isHighRiskPermission(def.permission)) throw Errors.forbidden(`Quyền ${def.permission} rủi ro cao: trợ lý AI không làm thay được, người dùng tự làm`);
  }
  // [2026-11-30 10:59 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 / T-11 — gọi qua trợ lý (via) chỉ được action đã MỞ cho trợ lý: expose.mcp = true và ai ≠ 'deny'.
  // Trước đây chỉ máy chủ MCP lọc danh sách công cụ; runAction (lớp chung của mọi đường vào) không chặn ⇒ một kênh gọi thẳng runAction với via lách được (vd chuyển chủ dữ liệu).
  if (call.via && (def.expose?.mcp !== true || def.expose?.ai === 'deny')) throw Errors.forbidden(`Action ${def.id} không mở cho trợ lý AI — người dùng tự làm`);
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B5 (R-USER-22): phải đổi mật khẩu ⇒ chỉ me / change-password / logout, ở lớp chung của mọi đường vào
  //   Action công khai (menu, giới thiệu, đăng nhập / làm mới vé) không đòi đăng nhập nên không bị chặn — chặn chúng chỉ làm người đang phải đổi mật khẩu kẹt.
  if (auth?.mustChangePassword && def.permission !== 'public' && !MUST_CHANGE_PASSWORD_ACTIONS.has(def.id)) throw passwordChangeRequired();
  // [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — module đã tắt ở đơn vị ⇒ MODULE_DISABLED ở lớp chung của REST / MCP / gọi trong tiến trình (chỉ module đã registerModules)
  await assertModuleEnabled(def.id, auth?.tenantId);
  const input = def.input.parse(rawInput) as z.infer<I>; // ZodError → VALIDATION_ERROR (core/http.ts)
  const dryRun = call.dryRun === true;
  if (dryRun && !def.dryRun) throw Errors.validation(`Action ${def.id} không hỗ trợ chạy thử (dryRun)`);
  if (def.sideEffects?.includes('external')) await assertNotSampleTenant(db, auth?.tenantId ?? '', 'gửi dữ liệu ra ngoài');
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6: action ghi công khai bỏ qua Idempotency-Key (action_requests cần đơn vị)
  const key = def.effect === 'write' && !dryRun && !def.publicWrite ? call.idempotencyKey : undefined;
  if (key !== undefined && (key.length < 8 || key.length > 128)) throw Errors.validation('Idempotency-Key dài 8–128 ký tự');
  if (def.effect === 'write' && def.idempotency === 'required' && !dryRun && !key) {
    throw Errors.validation(`Action ${def.id} cần header Idempotency-Key (một khoá cho một ý định thao tác; gửi lại dùng đúng khoá cũ)`);
  }
  const status = def.expose.http?.status ?? 200;
  const meta: ActionResult['meta'] = { requestId: call.requestId };
  const tenantId = auth?.tenantId ?? '';
  // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — R-USER-30: đầu vào bí mật ⇒ băm trên bản đã che (không băm mật khẩu thật vào bằng chứng)
  const inputHash = def.effect === 'write' ? requestHash(call.seat ? { seat: call.seat, input: def.secretInput ? redactSecrets(input) : input } : def.secretInput ? redactSecrets(input) : input) : ''; // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — same key with another seat is another request
  const notes: Record<string, unknown> = {};
  const scope: ActionScope = { audit: [] };
  const responseMeta: Record<string, unknown> = {};
  // Bằng chứng (STD-EVD-1): action ghi chạy thật → đúng một bản ghi, thành công hay thất bại vì lỗi nghiệp vụ trong handler.
  const evidenceOn = def.effect === 'write' && !dryRun && !!auth;
  const objectType = def.evidence?.objectType ?? def.id.split('.')[1]!;
  // [2026-12-01 05:38 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 — def.evidenceInput: 'hash' thay đầu vào bằng chỗ giữ băm, 'none' bỏ hẳn (cả nhánh thành công lẫn lỗi)
  const inputMode = def.evidenceInput ?? 'full';
  const shapeInput = (after: unknown): unknown => {
    if (inputMode === 'full' || !after || typeof after !== 'object' || !('input' in after)) return after;
    const { input: _omit, ...rest } = after as { input: unknown };
    return inputMode === 'hash' ? { ...rest, input: { ref: `in:sha256:${inputHash}` } } : rest;
  };
  const evidence = (objectId: unknown, result: EvidenceEntry['result'], after: unknown): EvidenceEntry => {
    after = shapeInput(after);
    const oid = objectId == null ? undefined : String(objectId);
    return {
      tenantId, actor: auth!.actor, actorKind: call.via ? 'ai' : auth!.kind, actorVia: call.via ?? (auth!.app ? `app:${auth!.app}` : undefined), onBehalfOf: call.via ? auth!.actor : undefined, action: def.id, moduleId: def.id.split('.')[0], objectType, objectId: oid,
      subject: oid ? `${objectType}:${oid}` : undefined, requestId: call.requestId, idempotencyKey: key, inputHash: `sha256:${inputHash}`, result, after: compactEvidence(redactSecrets(after)),
    };
  };
  let inHandler = false;
  const committed: (() => void | Promise<void>)[] = [];

  try {
    const res = await db.transaction().execute(async (trx) => {
      // [2026-12-21 08:08 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — before the idempotency replay: a person who lost the seat gets no stored answer either
      const gate = auth ? await seatGate(trx, auth, def, call.seat) : null, seat = gate?.seat ?? null;
      if (seat) notes.seat = seat.id;
      if (key) {
        // Khoá quá hạn giữ (7 ngày) thì coi như khoá mới.
        // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action: khoá đã dùng với MÃ CŨ (trong 7 ngày) ⇒ phát lại như gửi lặp, không chạy lần hai
        const ids = [def.id, ...(def.aliases ?? [])];
        await trx.deleteFrom('action_requests').where('tenant_id', '=', tenantId).where('action_id', 'in', ids).where('idem_key', '=', key)
          .where('created_at', '<', sql<Date>`now() - interval '7 days'`).execute();
        const prevAlias = def.aliases?.length
          ? await trx.selectFrom('action_requests').select(['request_hash', 'status_code', 'response', 'actor'])
            .where('tenant_id', '=', tenantId).where('action_id', 'in', def.aliases).where('idem_key', '=', key).orderBy('id', 'desc').executeTakeFirst()
          : undefined;
        const inserted = prevAlias ? undefined : await trx.insertInto('action_requests')
          .values({ tenant_id: tenantId, action_id: def.id, idem_key: key, request_hash: inputHash, actor: auth?.actor ?? 'public' })
          .onConflict((oc) => oc.columns(['tenant_id', 'action_id', 'idem_key']).doNothing())
          .returning('id').executeTakeFirst();
        if (!inserted) {
          const prev = prevAlias ?? await trx.selectFrom('action_requests').select(['request_hash', 'status_code', 'response', 'actor'])
            .where('tenant_id', '=', tenantId).where('action_id', '=', def.id).where('idem_key', '=', key).executeTakeFirstOrThrow();
          if (prev.request_hash !== inputHash) throw Errors.idempotencyConflict();
          // [2026-11-30 05:12 PM Johnny Chu - Chu Hoàng Anh] S007-T-8 — chủ chốt: khoá vẫn theo (đơn vị, action, khoá) như chuẩn §8, nhưng người gọi khác người lần đầu ⇒ xung đột,
          // không phát lại phản hồi của người kia (trước đây: người 2 dùng trùng khoá nhận kết quả của người 1, lệnh của người 2 không chạy).
          if (prev.actor !== (auth?.actor ?? 'public')) throw Errors.idempotencyConflict('Idempotency-Key này đã được người khác dùng cho thao tác này — tạo khoá mới cho lần gửi của bạn');
          // Gửi lặp không ghi bằng chứng mới: trả lại biên nhận của lần đầu.
          const ev = await trx.selectFrom('audit_logs').select(['id', 'hash', 'created_at'])
            .where('tenant_id', '=', tenantId).where('action', 'in', ids).where('idempotency_key', '=', key).where('result_ok', '=', true) // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action
            .orderBy('id', 'desc').executeTakeFirst();
          const receipt = ev ? { evidenceId: ev.id, hash: ev.hash ?? '', at: new Date(ev.created_at).toISOString() } : undefined;
          return { data: prev.response as z.infer<O>, status: prev.status_code, meta: { ...meta, idempotency: 'replayed' as const, ...(receipt ? { receipt } : {}) } };
        }
      }
      const portCall: PortCall = { tx: trx, auth, tenantId, actionId: def.id, effect: def.effect, dryRun };
      // [2026-12-06 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 — cổng của module đã tắt (tên cổng `<module>.…`, cùng luật chủ = tiền tố như action STD-ACT-6)
      //   ⇒ MODULE_DISABLED. ctx.port đồng bộ nên đọc tập module tắt trước (đệm; rỗng ngay khi không module nào được gác).
      const portOff = await disabledGatedModules(tenantId || undefined, trx);
      // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — a named seat only narrows: the right must also come from that seat, and the seat goes into the evidence
      const ctxMeta = makeMeta(def.id, responseMeta);
      const ctx: ActionContext = {
        actor: { id: auth?.actor ?? 'public', name: auth?.actorName ?? '', kind: auth?.kind ?? 'user' },
        tenant: { id: tenantId },
        requestId: call.requestId,
        ...(key ? { idempotencyKey: key } : {}), // [2026-12-04 07:21 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — khoá của lời gọi cho khoá con theo dòng
        dryRun,
        can: (p) => (def.seat && seat ? seat.can(p) : !!auth?.permissions.has(p) && (!seat || seat.can(p))),
        seat,
        authz: { require: async (p, resource, purpose) => { if (!auth) throw Errors.unauthorized(); if (seat) await seat.require(p, resource, purpose); else await requireDocument(auth, p, resource, purpose, trx); } }, // [2026-12-20 08:40 PM Johnny Chu - Chu Hoàng Anh] L1-03
        branchScope: gate?.branchCodes ? gate.branchCodes.filter((c) => !auth?.branchScope || auth.branchScope.includes(c)) : auth?.branchScope ?? null, // [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4: phạm vi chi nhánh do lớp phân quyền đặt
        data: {
          tx: trx,
          // [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4: tách ra asModuleRole (dùng chung với subscriber, hook)
          module: (fn) => asModuleRole(trx, def.id.split('.')[0]!, () => fn(trx)),
          item: (fn) => inSavepoint(trx, fn),
        },
        evidence: { note: (k, v) => { notes[k] = v; } },
        afterCommit: (fn) => { committed.push(fn); },
        userMeta: userMetaFor(trx, tenantId, auth?.kind === 'user' ? auth.actor : ''), // [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2
        meta: ctxMeta,
        libraries: makeLibraryContext({ trx, tenantId, actionId: def.id, dryRun, note: (k, v) => { notes[k] = v; }, meta: (k, v) => ctxMeta(k, v) }),
        events: {
          emit: (type, data, o) => {
            const mod = def.id.split('.')[0]!;
            if (!type.startsWith(`${mod}.`)) throw new Error(`Action ${def.id} chỉ phát sự kiện ${mod}.* (STD-EVT-3), không phát ${type}`);
            return emitEvent(trx, {
              tenantId, type, data, subject: o.subject, version: o.version, dedupeKey: o.dedupeKey, source: mod,
              actor: { kind: call.via ? 'ai' : auth?.kind ?? 'user', id: auth?.actor ?? 'public' },
            });
          },
        },
        port: (key) => {
          const owner = key.name.split('.')[0]!;
          if (portOff.has(owner)) throw Errors.moduleDisabled(owner);
          return resolvePort(key, portCall);
        },
        settings: { get: (key) => readSetting(trx, tenantId, def.id.split('.')[0]!, key) },
        // [2026-11-25 11:32 PM Võ Hoàng] FLOW — platform.secrets: ctx.secrets — module = tiền tố id action, chỉ tên đã khai, action đọc không ghi được (đóng góp)
        secrets: secretsFor(trx, { tenantId, module: def.id.split('.')[0]!, actor: auth?.actor ?? 'public', declared: moduleSecretDecls(def.id.split('.')[0]!), readOnly: def.effect !== 'write' }),
        notify: { send: (n) => sendNotification(trx, tenantId, def.id.split('.')[0]!, n) },
        actions: {
          call: (id, input) => {
            if (!auth) throw Errors.unauthorized();
            return callAction(id, input, auth);
          },
        },
        documents: (() => {
          const mod = def.id.split('.')[0]!;
          const actor = auth?.actor ?? 'public';
          const own = (ref: DocRef, what = 'docRef') => {
            if (docRefModule(ref) !== mod) throw Errors.validation(`Action ${def.id} chỉ ghi chứng từ của module ${mod} (${what} ${ref})`);
          };
          return {
            nextNumber: (series, o) => documents.nextNumber(trx, tenantId, mod, series, o),
            saveVersion: async (ref, snapshot) => { own(ref); return (await documents.saveVersion(trx, tenantId, ref, snapshot, actor)).version; },
            versions: (ref) => documents.versions(trx, tenantId, ref),
            link: (from, to, role) => { own(from, 'from'); return documents.link(trx, tenantId, from, to, role, actor); },
            links: (ref) => documents.links(trx, tenantId, ref),
            attach: async (ref, file, m) => { own(ref); const { created: _c, ...a } = await documents.attach(trx, tenantId, ref, file, m ?? {}, actor); return a; },
            attachments: (ref) => documents.attachments(trx, tenantId, ref),
            sign: (ref, role) => { own(ref); return documents.sign(trx, tenantId, ref, role, { actor, name: auth?.actorName ?? actor, kind: call.via ? 'ai' : auth?.kind ?? 'public' }); },
            signatures: (ref) => documents.signatures(trx, tenantId, ref),
            unsign: (ref, role) => { own(ref); return documents.unsign(trx, tenantId, ref, role, { actor, role: auth?.role ?? null }); },
            create: (type, inp) => { if (type.split('.')[0] !== mod) throw Errors.validation(`Action ${def.id} chỉ tạo chứng từ của module ${mod} (loại ${type})`); return documentSpine.create(trx, tenantId, type, inp, actor); },
            get: (ref) => documentSpine.get(trx, tenantId, ref),
            update: (ref, p) => { own(ref); return documentSpine.update(trx, tenantId, ref, p, actor); },
            transition: (ref, verb, inp) => {
              own(ref);
              if (!auth) throw Errors.unauthorized();
              return documentSpine.transition(trx, tenantId, ref, verb, workflowActor(auth), inp);
            },
            note: (ref, body) => documentSpine.note(trx, tenantId, ref, body, actor),
            archive: (ref, reason) => { own(ref); return documentSpine.archive(trx, tenantId, ref, actor, reason); },
            restore: (ref) => { own(ref); return documentSpine.restore(trx, tenantId, ref, actor); },
            activities: (ref) => documentSpine.activities(trx, tenantId, ref),
          } satisfies ActionContext['documents'];
        })(),
        trace: {
          step: (name, fn) => {
            const mod = def.id.split('.')[0]!;
            if (!STEP_RE.test(name)) throw new Error(`ctx.trace.step: tên bước "${name}" phải dạng chữ thường, số, gạch ngang, chấm (vd tinh-thue)`);
            return withSpan(`step ${mod}.${name}`, { attributes: { 'bizcity.module': mod, 'bizcity.step': name } }, () => fn());
          },
        },
        get legacyAuth() {
          if (!auth) throw Errors.unauthorized();
          return auth;
        },
        http: call.http ?? null, // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6
      };
      // [2026-11-17 05:30 PM khanhtd] NT-HT-003 — GĐ4 (H14): chi nhánh của bản ghi phải trong phạm vi của người gọi (chỉ khi người gọi bị giới hạn)
      if (def.branchOf && ctx.branchScope) {
        const got = await def.branchOf(ctx, input);
        const ds = typeof got === 'string' ? [got] : [...(got ?? [])];
        const ngoai = ds.filter((c) => !ctx.branchScope!.includes(c));
        if (ngoai.length) throw Errors.forbidden(`Bạn không làm việc ở chi nhánh ${ngoai.join(', ')} — chỉ ở: ${ctx.branchScope.join(', ')} (BRANCH_OUT_OF_SCOPE)`);
      }
      inHandler = true;
      const output = await (evidenceOn ? runInActionScope(scope, () => def.handler(ctx, input)) : def.handler(ctx, input));
      if (def.seat && auth?.kind === 'user' && !placeChecked(trx)) throw new Error(`Action ${def.id} declares seat but its handler never limited itself to a place: use ctx.seat.require(…) or workspaceWhere(ctx, …)`);
      // STD-ACT-3: phản hồi đúng khuôn output — kiểm khi chạy test (CONF-RUN-3), không tốn ở bản chạy thật.
      if (env.NODE_ENV === 'test') {
        const checked = def.output.safeParse(output);
        if (!checked.success) throw new Error(`Action ${def.id} trả sai khuôn output: ${checked.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
      }
      if (dryRun) throw new DryRunRollback(output);
      const result = { data: output, status, meta: { ...responseMeta, ...meta } as ActionResult['meta'] };
      if (evidenceOn) {
        const objectId = def.evidence?.objectId?.(input, output) ?? (output as { id?: unknown } | null)?.id;
        result.meta = { ...responseMeta, ...meta, receipt: await writeEvidence(trx, evidence(objectId, { ok: true }, withAuthz((() => { const n = withAuditNotes(notes, scope); return n ? { input, notes: n } : { input }; })(), scope))) };
      }
      if (key) {
        await trx.updateTable('action_requests').set({ response: JSON.stringify(redactSecrets(output ?? null)), status_code: status })
          .where('tenant_id', '=', tenantId).where('action_id', '=', def.id).where('idem_key', '=', key).execute();
      }
      return result;
    });
    for (const fn of committed) { try { await fn(); } catch (e) { process.emitWarning(`afterCommit của ${def.id} lỗi: ${(e as Error).message}`); } }
    metrics.actions.inc({ action: def.id, result: 'ok', code: '' });
    // [2026-11-01 12:04 AM Johnny Chu - Chu Hoàng Anh] PHASE-018 — bizcity_idempotency_requests_total: đếm sau commit (new / replayed), xung đột khoá ở nhánh lỗi
    if (key) metrics.idempotency.inc({ result: res.meta.idempotency === 'replayed' ? 'replayed' : 'new' });
    await flushLibraryUsageIfDue(db);
    return res;
  } catch (err) {
    await flushLibraryUsageIfDue(db);
    if (err instanceof DryRunRollback) return { data: err.output as z.infer<O>, status: 200, meta: { ...responseMeta, ...meta, dryRun: true } };
    if (key && err instanceof AppError && err.code === ERROR_CODES.IDEMPOTENCY_CONFLICT) metrics.idempotency.inc({ result: 'conflict' });
    metrics.actions.inc({ action: def.id, result: 'error', code: err instanceof AppError ? err.code : err instanceof z.ZodError ? ERROR_CODES.VALIDATION : ERROR_CODES.INTERNAL });
    // Thất bại trong handler: giao dịch đã huỷ → ghi bằng chứng "result_ok = false" ở giao dịch riêng. Ghi lỗi thì vẫn ném lỗi gốc.
    if (inHandler && evidenceOn) {
      const code = err instanceof AppError ? err.code : err instanceof z.ZodError ? ERROR_CODES.VALIDATION : ERROR_CODES.INTERNAL;
      await db.transaction().execute((trx) => writeEvidence(trx, evidence((input as { id?: unknown }).id, { ok: false, code }, withAuthz({ input, message: (err as Error).message }, scope))))
        .catch(() => undefined);
    }
    throw err;
  }
}

// [2026-10-31 10:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-012 — callAction: module gọi action đọc công khai của module khác theo mã (STD-MOD-3), thay import code chéo
/**
 * Gọi action công khai của module khác theo mã (BIZCITY-MODULE §2 `requires.modules`, STD-MOD-3: phụ thuộc module chỉ qua action /
 * sự kiện, không import code). Chạy đủ ACTION §4 với quyền của chính người gọi. Mã chưa đăng ký → NOT_FOUND, không trả rỗng ngầm.
 * v1 chỉ action đọc: action ghi cần khoá idempotency của lời gọi gốc, chưa có cách truyền.
 * @bizcity-role RNT
 */
export async function callAction<T = unknown>(id: string, input: unknown, auth: AuthContext): Promise<T> {
  const def = findAction(id); // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action
  if (!def) throw Errors.notFound(`action ${id} (module cung cấp chưa bật)`);
  if (def.effect !== 'read') throw Errors.validation(`callAction chỉ gọi action đọc; ${id} là action ghi`);
  return (await runAction(def, input, { auth, requestId: currentRequest()?.requestId ?? `call:${id}` })).data as T;
}

const pathParams = (path: string) =>[...path.matchAll(/:([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]!);

/**
 * Gắn route HTTP cho các action có `expose.http`. Tham số đường dẫn + (GET/DELETE: query; còn lại: body) gộp thành input.
 * OpenAPI: params / querystring / body tách từ cùng schema input.
 */
/**
 * Đưa action vào registry (MCP, CLI) — kể cả action không có route HTTP.
 * @bizcity-role RNT
 */
export function registerActions(defs: AnyActionDef[]): void {
  for (const def of defs) {
    if (registry.has(def.id) && registry.get(def.id) !== def) throw new Error(`Trùng mã action: ${def.id}`);
    // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action: mã cũ không được trùng mã chính / bí danh của action khác
    if (aliasOf.has(def.id) && aliasOf.get(def.id) !== def.id) throw new Error(`Mã action ${def.id} đang là bí danh của ${aliasOf.get(def.id)}`);
    for (const a of def.aliases ?? []) {
      if (registry.has(a) || (aliasOf.has(a) && aliasOf.get(a) !== def.id)) throw new Error(`Bí danh ${a} của ${def.id} trùng action khác`);
      aliasOf.set(a, def.id);
    }
    registry.set(def.id, def);
  }
}

/**
 * Register the given actions and mount a Fastify route for each one that declares `expose.http`, mapping path, query and body into the input and running it via `runAction`.
 * @bizcity-role RNT
 */
export function mountActions(app: FastifyInstance, defs: AnyActionDef[]): void {
  registerActions(defs);
  for (const def of defs) {
    const http = def.expose.http;
    if (!http) continue;
    const names = pathParams(http.path);
    const mask = Object.fromEntries(names.map((n) => [n, true])) as Record<string, true>;
    const inQuery = http.method === 'GET' || http.method === 'DELETE';
    // Trường query của POST/PUT/PATCH không nằm trong thân
    const qMask = Object.fromEntries(Object.keys(!inQuery && http.query ? http.query.shape : {}).map((n) => [n, true])) as Record<string, true>;
    const rest = def.input.omit({ ...mask, ...qMask });
    const dry = def.dryRun ? z.object({ dryRun: queryBool.describe('1 = chạy thử trong giao dịch rồi huỷ, không ghi gì') }) : null;
    const notes = [
      def.description,
      `Action \`${def.id}\` · quyền \`${def.permission}\` · ${def.effect === 'write' ? `ghi · idempotency ${def.idempotency}` : 'đọc'}`,
      def.effect === 'write' && def.idempotency === 'required' ? 'Header `Idempotency-Key` (8–128 ký tự) bắt buộc: gửi lại cùng khoá + cùng nội dung → trả đúng phản hồi lần đầu.' : '',
    ].filter(Boolean).join('\n\n');
    app.route({
      method: http.method,
      url: http.path,
      schema: {
        tags: def.tags,
        summary: def.title,
        description: notes,
        ...(names.length ? { params: def.input.pick(mask) } : {}),
        // [2026-11-03 07:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 4: thân mà {} đã hợp lệ (mọi trường tuỳ chọn / có mặc định) thì được gửi thiếu
        ...(inQuery ? { querystring: dry ? rest.merge(dry) : rest } : { ...(Object.keys(rest.shape).length ? { body: rest.safeParse({}).success ? rest.nullish() : rest } : {}), ...(dry || http.query ? { querystring: http.query && dry ? http.query.merge(dry) : (http.query ?? dry)! } : {}) }),
      },
      ...(http.bodyLimit ? { bodyLimit: http.bodyLimit } : {}),
      config: def.permission === 'public' ? { public: true } : {},
      handler: async (req: FastifyRequest, reply) => {
        const params = (req.params ?? {}) as Record<string, unknown>;
        const query = { ...((req.query ?? {}) as Record<string, unknown>) };
        // Action không khai dryRun thì query không qua schema (chuỗi "1"): vẫn phải nhận ra để từ chối, không chạy thật.
        const flag = query.dryRun;
        const dryRun = flag === true || (typeof flag === 'string' && ['1', 'true', 'on', 'yes'].includes(flag.toLowerCase()));
        delete query.dryRun;
        const fromQuery = Object.fromEntries(Object.keys(qMask).filter((k) => k in query).map((k) => [k, query[k]]));
        const raw = inQuery ? { ...query, ...params } : { ...((req.body ?? {}) as Record<string, unknown>), ...fromQuery, ...params };
        const header = req.headers['idempotency-key'];
        // [2026-12-05 12:22 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — B6: lớp HTTP mỏng (cookie, IP, header phản hồi) cho action đăng nhập / phiên
        const http: ActionHttp = {
          ip: req.ip, host: req.host,
          ...(typeof req.headers['user-agent'] === 'string' ? { userAgent: req.headers['user-agent'] } : {}),
          cookie: (name) => readCookie(req.headers.cookie, name),
          setHeader: (name, value) => { const cur = reply.getHeader(name); reply.header(name, cur === undefined ? value : ([] as string[]).concat(cur as string | string[], value)); },
        };
        const seat = req.headers[WORKSPACE_SEAT_HEADER]; // [2026-12-21 07:28 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024)
        const res = await runAction(def, raw, { auth: req.auth, requestId: String(req.id), idempotencyKey: Array.isArray(header) ? header[0] : header, dryRun, http, ...(typeof seat === 'string' && seat ? { seat } : {}) });
        return reply.status(res.status).send(ok(res.data, res.meta));
      },
    });
  }
}
