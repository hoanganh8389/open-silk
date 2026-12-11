// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-04 07:21 PM Johnny Chu - Chu Hoàng Anh] S005-F8-2 — thao tác hàng loạt chạy ở máy chủ (PHASE-005 · 80 §2 "Bulk actions"): chỉ gọi action ĐÃ KHAI ở `bulk` của màn
// với danh sách ID; mỗi dòng đi qua runAction đầy đủ (quyền, kiểm input, phạm vi chi nhánh, idempotency, bằng chứng, sự kiện) trong giao dịch RIÊNG; kết quả theo từng dòng.
/**
 * THAO TÁC HÀNG LOẠT — `core.bulk.run`, POST /api/v1/bulk (header Idempotency-Key bắt buộc).
 *
 *   Input  { screen, action, ids[1..500, không trùng, không rỗng], input? }  — `input` là phần chung gộp vào từng dòng (dòng thêm `id`; `input.id` bị từ chối).
 *   Output { action, total, done, failed, results[{ id, ok, code?, message?, remedy?, data? }] } — giữ thứ tự `ids`.
 *
 *   Cổng (trước khi chạy dòng nào):
 *     - màn chưa khai / màn chứng từ / người gọi không đọc được màn ⇒ NOT_FOUND (không lộ có màn);
 *     - module của màn đang tắt ở đơn vị ⇒ MODULE_DISABLED;
 *     - `action` không nằm trong `bulk` của màn ⇒ VALIDATION_ERROR (không chạy action tuỳ ý theo mã);
 *     - người gọi không thấy nút đó trong metadata màn (cùng luật screenMeta: thiếu quyền của action) ⇒ FORBIDDEN;
 *     - action đọc ⇒ VALIDATION_ERROR (hàng loạt chỉ cho action ghi).
 *   Dòng: runAction(def, { ...input, id }, { auth của người gọi, requestId <gọi>/bulk/<n>, Idempotency-Key = <khoá gọi>:<id> — dài quá 128 ⇒ bulk:<sha256> })
 *     ⇒ mỗi dòng một giao dịch, commit độc lập: dòng lỗi không huỷ dòng đã xong, không chặn dòng sau. Không có UPDATE hàng loạt bằng SQL.
 *   Gửi lặp cùng khoá ⇒ phản hồi lần đầu (idempotency của action). Lần đầu hỏng giữa chừng rồi gửi lại cùng khoá ⇒ dòng đã xong phát lại
 *     phản hồi cũ (khoá dòng ổn định), dòng chưa chạy / đã lỗi chạy lại.
 *   Bằng chứng của lời gọi: ghi chú action, total, done, failed; mỗi dòng có bằng chứng riêng của action đích.
 *   Giới hạn: giao dịch của chính core.bulk.run (dòng action_requests) mở suốt lượt chạy, mỗi dòng mượn thêm một kết nối ⇒ tối đa
 *     BULK_CONCURRENCY lượt chạy cùng lúc mỗi tiến trình; lượt thứ BULK_CONCURRENCY + 1 bị từ chối ngay RATE_LIMITED (không chờ — chờ trong lúc
 *     giữ kết nối có thể làm cạn pool), gửi lại cùng khoá sau đó chạy bình thường.
 *   Không mở cho trợ lý AI / MCP (ai 'deny'): trợ lý gọi từng action đã mở cho nó.
 *
 * App bật: mountActions(app, BULK_ACTIONS). Màn khai `bulk: ['archive', …]` (defineScreen) — metadata màn mang danh sách nút theo quyền người xem.
 */
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { ERROR_CODES, ERROR_REMEDY, type ErrorCode } from '@bizcity/contracts';
import { defineAction, runAction, type AnyActionDef } from '../core/actions.js';
import { AppError, Errors } from '../core/errors.js';
import { disabledGatedModules } from '../core/module-registry.js';
import { getScreen, screenBulkAction, screenMeta } from './screen.js';

/**
 * Số ID tối đa của một lượt.
 * @bizcity-role RNT GRD
 */
export const BULK_MAX_IDS = 500;
/**
 * Số lượt chạy cùng lúc mỗi tiến trình (mỗi lượt giữ 1 kết nối + mượn 1–2 kết nối cho dòng; pool mặc định 10).
 * @bizcity-role RNT
 */
export const BULK_CONCURRENCY = 2;
let running = 0;

const remedy = (text: string) => ({ steps: [{ text }], owner: 'creator', verify: {} });

const Input = z.object({
  screen: z.string().min(1).describe('Khoá màn (defineScreen), vd golden.nhom-khach'),
  action: z.string().min(1).describe('Mã action đã khai ở `bulk` của màn, vd golden.nhom-khach.archive'),
  ids: z.array(z.string().trim().min(1)).min(1).max(BULK_MAX_IDS).describe(`ID các bản ghi, 1–${BULK_MAX_IDS}, không trùng`),
  input: z.record(z.string(), z.unknown()).optional().describe('Phần input chung gộp vào từng dòng (dòng tự thêm id)'),
});
const Row = z.object({
  id: z.string(), ok: z.boolean(), code: z.string().optional(), message: z.string().optional(), remedy: z.unknown().optional(), data: z.unknown().optional(),
});
const Output = z.object({ action: z.string(), total: z.number().int(), done: z.number().int(), failed: z.number().int(), results: z.array(Row) });
/**
 * Per-id result of a `core.bulk.run` call: id, ok flag, and optional error code, message, remedy or returned data.
 * @bizcity-role CTR RNT
 */
export type BulkRow = z.infer<typeof Row>;

/**
 * Khoá Idempotency-Key của một dòng: ổn định theo (khoá lời gọi, id); dài quá 128 ký tự ⇒ băm.
 * @bizcity-role RNT GRD
 */
export function bulkRowKey(callKey: string, id: string): string {
  const plain = `${callKey}:${id}`;
  return plain.length <= 128 ? plain : `bulk:${createHash('sha256').update(`${callKey}\n${id}`).digest('hex')}`;
}

/** Lỗi của một dòng ⇒ { code, message, remedy? } (remedy của lỗi, không có thì của mã trong danh mục). */
function rowError(e: unknown): { code: string; message: string; remedy?: unknown } {
  if (e instanceof AppError) {
    const d = e.details as { remedy?: unknown } | undefined;
    const r = (d && typeof d === 'object' && !Array.isArray(d) && d.remedy !== undefined) ? d.remedy : ERROR_REMEDY[e.code as ErrorCode];
    return { code: e.code, message: e.message, ...(r !== undefined ? { remedy: r } : {}) };
  }
  if (e instanceof z.ZodError) return { code: ERROR_CODES.VALIDATION, message: e.issues.map((i) => `${i.path.join('.') || 'input'}: ${i.message}`).join('; ') };
  return { code: ERROR_CODES.INTERNAL, message: 'Lỗi hệ thống ở dòng này' }; // không lộ chi tiết lỗi lạ (R-ERR-4)
}

/**
 * `core.bulk.run` — POST /api/v1/bulk: chạy một action đã khai ở `bulk` của màn cho từng ID, kết quả theo dòng.
 * @bizcity-role RNT
 */
export const bulkRunAction = defineAction({
  id: 'core.bulk.run', title: 'Thao tác hàng loạt', permission: 'documents:read', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  description: 'Chạy một action ĐÃ KHAI ở `bulk` của màn cho từng ID; mỗi dòng đủ quyền + kiểm trong giao dịch riêng; kết quả theo dòng (lỗi kèm remedy). Quyền thật là quyền của action đích.',
  input: Input, output: Output,
  expose: { http: { method: 'POST', path: '/api/v1/bulk' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'bulk' },
  async handler(ctx, { screen, action, ids, input }) {
    const seen = new Set<string>();
    const dup = [...new Set(ids.filter((id) => (seen.has(id) ? true : (seen.add(id), false))))];
    if (dup.length) throw Errors.validation(`Danh sách ID có mã trùng: ${dup.slice(0, 10).join(', ')}${dup.length > 10 ? '…' : ''}`, { field: 'ids', duplicates: dup.slice(0, 50), remedy: remedy('Bỏ ID trùng rồi gửi lại (mỗi bản ghi một lần).') });
    if (input && 'id' in input) throw Errors.validation('input chung không được có "id" — ID của từng dòng lấy từ ids', { field: 'input.id', remedy: remedy('Bỏ trường id khỏi input; đặt các ID vào ids.') });
    const s = getScreen(screen);
    if (!s || s.kind === 'document') throw Errors.notFound(`màn ${screen}`);
    const meta = screenMeta(s, (p) => ctx.can(p));
    if (!meta) throw Errors.notFound(`màn ${screen}`);
    const mod = screen.split('.')[0]!;
    if ((await disabledGatedModules(ctx.tenant.id || undefined)).has(mod)) throw Errors.moduleDisabled(mod);
    const def: AnyActionDef | undefined = screenBulkAction(screen, action);
    if (!def) {
      throw Errors.validation(`Màn ${screen} không khai thao tác hàng loạt ${action}`, { field: 'action', declared: s.bulk.map((b) => b.id), remedy: remedy(`Chọn một thao tác có trên thanh "đã chọn" của màn (${s.bulk.map((b) => b.id).join(', ') || 'màn này không có thao tác hàng loạt'}).`) });
    }
    if (!meta.bulk.some((b) => b?.id === def.id)) throw Errors.forbidden(`Bạn không có quyền ${def.title.toLowerCase()} trên màn ${s.label}`);
    if (def.effect !== 'write') throw Errors.validation(`${def.id} là action đọc — thao tác hàng loạt chỉ chạy action ghi`, { field: 'action', remedy: remedy('Dùng Xuất hoặc danh sách để đọc nhiều bản ghi.') });
    if (def.id === 'core.bulk.run') throw Errors.validation('Không lồng thao tác hàng loạt');
    const callKey = ctx.idempotencyKey;
    if (!callKey) throw Errors.validation('core.bulk.run cần header Idempotency-Key');
    if (running >= BULK_CONCURRENCY) throw Errors.rateLimited(`Đang có ${running} lượt thao tác hàng loạt chạy — gửi lại sau ít giây (cùng Idempotency-Key)`);
    running += 1;
    const results: BulkRow[] = [];
    try {
      const auth = ctx.legacyAuth; // dòng chạy với ĐÚNG ngữ cảnh người gọi (quyền, vai, phạm vi chi nhánh) — runAction là cổng chung
      for (const [n, id] of ids.entries()) {
        try {
          const r = await runAction(def, { ...(input ?? {}), id }, { auth, requestId: `${ctx.requestId}/bulk/${n + 1}`, idempotencyKey: bulkRowKey(callKey, id) });
          results.push({ id, ok: true, data: r.data });
        } catch (e) {
          results.push({ id, ok: false, ...rowError(e) });
        }
      }
    } finally { running -= 1; }
    const done = results.filter((r) => r.ok).length;
    const failed = results.length - done;
    ctx.evidence.note('action', def.id);
    ctx.evidence.note('total', results.length);
    ctx.evidence.note('done', done);
    ctx.evidence.note('failed', failed);
    return { action: def.id, total: results.length, done, failed, results };
  },
});

/**
 * Action thao tác hàng loạt: app gắn mountActions(app, BULK_ACTIONS).
 * @bizcity-role RNT DOM
 */
export const BULK_ACTIONS: readonly AnyActionDef[] = [bulkRunAction] as AnyActionDef[];
