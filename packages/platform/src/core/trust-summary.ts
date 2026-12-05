// @bizcity-layer P core
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 (docs/ui/DUAL-TRUST.md D-DT-5; DTUI-03/04/07/13) — action CHỈ ĐỌC `core.trust.summary`: chạy các phép kiểm kỹ thuật có sẵn của lõi (chẩn đoán L1 / L3 + sức khoẻ module),
//   LƯU kết quả thành một lượt có mã (nhật ký vận hành JSONL, không bảng mới) và trả danh sách phép kiểm kèm mã bằng chứng `trust-run:<id>`, thời điểm quan sát, hạn.
//   Quy tắc không xanh giả nằm ở web-shell (trust-model.ts); ở đây chỉ cung cấp dữ kiện thật:
//     - "đạt" chỉ có mã bằng chứng khi lượt đã được lưu (lưu lỗi ⇒ không mã ⇒ web-shell coi là chưa kiểm chứng);
//     - phép kiểm không chạy được ⇒ unavailable / forbidden, không phải "đạt";
//     - phép kiểm không có gì để xét (empty) và cảnh báo (warn / info) ⇒ unknown kèm lý do, không phải "đạt".
//   Lớp nghiệp vụ (kế toán) KHÔNG nằm ở lõi: app có kế toán gắn thêm phép kiểm lớp `business` ở repo của nó. Không đọc dữ liệu nghiệp vụ, không số tiền, không tên khách (R-DIAG-6).
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { defineAction } from './actions.js';
import { Errors } from './errors.js';
import { moduleHealth, registeredModules } from './module-lifecycle.js';
import { appendRunLog, readRunLog, type RunLogEntry } from './run-log.js';
import { listDiagnostics, runDiagnostics, type DiagReport, type DiagResult } from '../system/diagnostics.js';

/** Luồng nhật ký lưu các lượt (một dòng = một lượt, theo đơn vị). */
export const TRUST_STREAM = 'trust-summary';
/** Kết quả còn "mới" bao lâu: hết hạn ⇒ web-shell hiện Quá hạn. Công bố trong phản hồi (`freshnessHours`) để người đọc biết. */
export const TRUST_FRESH_MS = 24 * 60 * 60 * 1000;
/** Gọi lại trong khoảng này dùng lại lượt vừa lưu, để mở màn nhiều lần không chạy chẩn đoán và ghi nhật ký liên tục. */
export const TRUST_REUSE_MS = 60 * 1000;

export type TrustOutcome = 'pass' | 'fail' | 'unknown' | 'forbidden' | 'unavailable';
/** Phép kiểm chưa gắn bằng chứng (lúc chạy). Khớp TrustCheck của @bizcity/web-shell/trust-model. */
export interface TrustCheckBase {
  id: string;
  layer: 'technical' | 'business';
  label: string;
  required: boolean;
  outcome: TrustOutcome;
  source: string;
  reason?: string;
  nextAction?: string;
}
export interface TrustCheckOut extends TrustCheckBase { observedAt?: string; expiresAt?: string; evidenceRef?: string }

// DTUI-07 / R-DIAG-6: chữ trả ra cho người chỉ có quyền đọc KHÔNG chứa đường dẫn tuyệt đối của máy chủ hay chuỗi kết nối. Câu lỗi của chẩn đoán (vd ENOENT ... scandir 'D:\projects\…') bị che trước khi ra khỏi lõi.
// Ba dạng: đường Windows (D:\… hoặc D:/…), đường POSIX từ hai đoạn trở lên (/srv/app/…), URL có scheme (postgres://…).
const PATH_RE = /[A-Za-z]:[\\/][^\s'"`)]*|(?:\/[\w.@-]+){2,}\/?[\w.@-]*|[a-z][a-z0-9+.-]*:\/\/[^\s'"`)]+/g;
export const redact = (s: string): string => s.replace(PATH_RE, '<đã che>');
const clip = (s: string, n = 200) => { const r = redact(s); return r.length > n ? `${r.slice(0, n - 1)}…` : r; };

/** Một kết quả chẩn đoán → một phép kiểm. Chỉ phép kiểm mức `error` là cổng bắt buộc. */
export function checkFromDiagnostic(r: DiagResult, layer: string, levelOf: (code: string) => 'error' | 'warn' | 'info' | undefined = () => undefined): TrustCheckBase {
  const base = { id: `diag.${r.code}`, layer: 'technical' as const, label: r.title, required: (levelOf(r.code) ?? 'error') === 'error', source: `diagnostics ${layer}` };
  if (r.ran === false) {
    const blocked = r.status === 'BLOCKED';
    // `fix` của phép kiểm không chạy được thường chép nguyên câu lỗi hệ thống ⇒ không dùng; chỉ dẫn chung, chi tiết ở nhật ký máy chủ
    return { ...base, outcome: blocked ? 'forbidden' : 'unavailable', ...(r.reason ? { reason: clip(r.reason) } : {}), nextAction: blocked ? 'Cấp quyền chạy phép kiểm này cho vai của bạn' : 'Xem nhật ký máy chủ (Bàn soi) để biết vì sao phép kiểm không chạy được' };
  }
  if (r.level === 'pass') return { ...base, outcome: 'pass' };
  if (r.level === 'error') return { ...base, outcome: 'fail', reason: `${r.count} chỗ sai`, nextAction: clip(r.fix) };
  // Không có gì để xét (R-DIAG-7: rỗng ≠ đạt): vẫn hiện "Chưa kiểm chứng" kèm lý do, nhưng KHÔNG bắt buộc — không tạo xanh, cũng không chặn lớp vì một thứ chưa có dữ liệu để kiểm.
  if (r.level === 'empty') return { ...base, required: false, outcome: 'unknown', reason: 'Không có gì để xét' };
  return { ...base, outcome: 'unknown', reason: `Cảnh báo: ${r.count} chỗ`, nextAction: clip(r.fix) };
}

/** Sức khoẻ module → phép kiểm. `health` null = module không khai health ⇒ unknown, không phải "đạt". */
export function checksFromModuleHealth(
  mods: readonly { manifest: { key: string; label?: string } }[],
  health: Record<string, { ok: boolean; detail?: string }>,
): TrustCheckBase[] {
  return mods.map((m) => {
    const h = health[m.manifest.key];
    const base = { id: `module.${m.manifest.key}`, layer: 'technical' as const, label: `Phân hệ ${m.manifest.label ?? m.manifest.key}`, required: true, source: 'core.module.list' };
    if (!h) return { ...base, outcome: 'unknown' as const, reason: 'Phân hệ không khai phép kiểm sức khoẻ' };
    return h.ok ? { ...base, outcome: 'pass' as const } : { ...base, outcome: 'fail' as const, reason: clip(h.detail ?? 'không khoẻ') };
  });
}

/** Băm canonical của danh sách phép kiểm (khoá sắp xếp): cùng kết quả ⇒ cùng băm; để người đọc kiểm lượt đã lưu không bị sửa. */
export function checksHash(checks: readonly TrustCheckBase[]): string {
  const canon = (v: unknown): string => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
    : v && typeof v === 'object' ? `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canon((v as Record<string, unknown>)[k])}`).join(',')}}` : JSON.stringify(v);
  return `sha256:${createHash('sha256').update(canon(checks)).digest('hex')}`;
}

/** Gắn bằng chứng của lượt đã lưu vào từng phép kiểm. Không có lượt (lưu lỗi) ⇒ không gắn gì: web-shell sẽ không bao giờ hiện xanh. */
export function withEvidence(checks: readonly TrustCheckBase[], run: { id: string; at: string } | null, freshMs = TRUST_FRESH_MS): TrustCheckOut[] {
  if (!run) return checks.map((c) => ({ ...c }));
  const expiresAt = new Date(Date.parse(run.at) + freshMs).toISOString();
  return checks.map((c) => ({ ...c, observedAt: run.at, expiresAt, evidenceRef: `trust-run:${run.id}` }));
}

interface Stored { checks: TrustCheckBase[]; hash: string }

const TrustCheckSchema = z.object({
  id: z.string(), layer: z.enum(['technical', 'business']), label: z.string(), required: z.boolean(), outcome: z.enum(['pass', 'fail', 'unknown', 'forbidden', 'unavailable']),
  source: z.string(), reason: z.string().optional(), nextAction: z.string().optional(),
  observedAt: z.string().optional(), expiresAt: z.string().optional(), evidenceRef: z.string().optional(),
});
const Output = z.object({
  /** Lượt đã lưu; null khi không lưu được (khi đó phép kiểm không mang mã bằng chứng). */
  run: z.object({ id: z.string(), at: z.string(), hash: z.string(), reused: z.boolean() }).nullable(),
  freshnessHours: z.number(),
  checks: z.array(TrustCheckSchema),
});

function shape(e: RunLogEntry<Stored>, reused: boolean) {
  return { run: { id: e.id, at: e.at, hash: e.data.hash, reused }, freshnessHours: TRUST_FRESH_MS / 3600000, checks: withEvidence(e.data.checks, e) };
}

/**
 * Chạy phép kiểm kỹ thuật của lõi cho đơn vị hiện tại, lưu lượt, trả kết quả. `runId` đọc lại một lượt đã lưu của chính đơn vị này
 * (bằng chứng truy ngược được: mã `trust-run:<id>` trong một phép kiểm ⇒ gọi lại với `runId`).
 * Chỉ đọc dữ liệu nghiệp vụ: không (chẩn đoán chạy trong giao dịch READ ONLY, R-DIAG-2). Việc duy nhất ghi là một dòng nhật ký vận hành.
 */
export const trustSummaryAction = defineAction({
  id: 'core.trust.summary', title: 'Tình trạng tin cậy kỹ thuật', permission: 'conformance:read', effect: 'read', idempotency: 'natural',
  input: z.object({ runId: z.string().regex(/^[0-9]{10,30}$/).optional() }), output: Output,
  // ai: 'read' — trợ lý đọc được cùng dữ kiện với người dùng (DTUI-13) và KHÔNG tự tính / bịa trạng thái.
  expose: { http: { method: 'GET', path: '/api/v1/trust/summary' }, mcp: true, ai: 'read' },
  async handler(ctx, { runId }) {
    const tenantId = String(ctx.tenant.id);
    if (runId) {
      const found = (await readRunLog<Stored>(TRUST_STREAM, { tenantId })).find((e) => e.id === runId);
      if (!found) throw Errors.notFound('lượt kiểm tin cậy');
      return shape(found, true);
    }
    const recent = (await readRunLog<Stored>(TRUST_STREAM, { tenantId, since: new Date(Date.now() - TRUST_REUSE_MS) })).at(-1);
    if (recent) return shape(recent, true);

    const checks: TrustCheckBase[] = [];
    for (const layer of ['L1', 'L3'] as const) {
      const report: DiagReport = await runDiagnostics({ tenantId }, { layer });
      const level = new Map(listDiagnostics(layer).map((c) => [c.code, c.level] as const));
      checks.push(...report.checks.map((r) => checkFromDiagnostic(r, layer, (code) => level.get(code))));
    }
    const mods = registeredModules();
    checks.push(...checksFromModuleHealth(mods, await moduleHealth(mods)));
    checks.sort((a, b) => a.id.localeCompare(b.id));

    const stored: Stored = { checks, hash: checksHash(checks) };
    let entry: RunLogEntry<Stored> | null = null;
    // nuot-loi: không lưu được lượt (ổ đĩa chỉ đọc…) thì vẫn trả kết quả, nhưng KHÔNG mã bằng chứng ⇒ không bao giờ hiện "Đã kiểm chứng"
    try { entry = await appendRunLog<Stored>(TRUST_STREAM, tenantId, stored); } catch { entry = null; }
    if (entry) return shape(entry, false);
    return { run: null, freshnessHours: TRUST_FRESH_MS / 3600000, checks: withEvidence(checks, null) };
  },
});

/** Action của Trust cho app đăng ký cùng MODULE_ACTIONS. */
export const TRUST_ACTIONS = [trustSummaryAction];
