// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 10:35 PM Johnny Chu - Chu Hoàng Anh] KHUNG-SEARCH-1 — tìm đa thực thể theo quyền (S005-F8-1, đánh giá độ trưởng thành 2026-12-02, chủ duyệt làm).
/**
 * TÌM KIẾM ĐA THỰC THỂ — dựng trên danh sách bizcity_list@1 đã có, không truy vấn riêng: mỗi nguồn là một ListDef có cột `search`;
 * lõi chạy đúng `listEngine.run` của danh sách đó với `q` ⇒ cùng quyền xem, cùng phạm vi theo vai, cùng che cột nhạy cảm, cùng điều kiện ngầm
 * (ẩn lưu trữ…). Không bảng chỉ mục mới.
 *
 *   registerSearchSource({ list, title, subtitle?, label?, route? })   khai một nguồn; `title` / `subtitle` là tên cột của danh sách.
 *       defineEntity tự khai nguồn cho thực thể có cột `search`; danh sách chứng từ (core.document.list) cũng là một nguồn.
 *   core.search  GET /api/v1/search?q=&limit=&sources=     (đăng nhập) nhóm kết quả theo nguồn; nguồn người xem không có quyền đọc ⇒ bỏ,
 *                                                          không nêu tên. Bảng lệnh Ctrl K ở web-shell (lane I) gọi action này.
 */
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { listEngine, listScopeOf, listViewerOf, type ListDef, type ListRow } from './list.js';
import { disabledGatedModules } from './module-registry.js';

/**
 * Global search source: the `ListDef` to query, which columns give the result title and subtitle, a group label and an optional in-app route builder.
 * @bizcity-role CTR DAT
 */
export interface SearchSource {
  list: ListDef;
  /** Cột làm dòng chính của một kết quả (tên cột của danh sách). */
  title: string;
  /** Cột làm dòng phụ (tuỳ chọn). */
  subtitle?: string;
  /** Tên nhóm hiển thị (mặc định nhãn của danh sách). */
  label?: string;
  /** Đường tới bản ghi trong app (tuỳ chọn; tương đối, không phải URL đầy đủ). */
  route?: (row: ListRow) => string | null;
}
const sources = new Map<string, SearchSource>();

/**
 * Khai một nguồn tìm. Khai lại cùng danh sách ⇒ thay (defineEntity gọi lại trong test).
 * @bizcity-role DAT
 */
export function registerSearchSource(s: SearchSource): void {
  const cols = new Set(s.list.columns.map((c) => c.field));
  const bad: string[] = [];
  if (!s.list.columns.some((c) => c.search)) bad.push('danh sách không có cột search');
  if (!cols.has(s.title)) bad.push(`title "${s.title}" không phải cột của danh sách`);
  if (s.subtitle && !cols.has(s.subtitle)) bad.push(`subtitle "${s.subtitle}" không phải cột của danh sách`);
  if (bad.length) throw new Error(`Nguồn tìm ${s.list.id}: ${bad.join('; ')}`);
  sources.set(s.list.id, s);
}
/**
 * Return every registered `SearchSource`, sorted by list id.
 * @bizcity-role DAT
 */
export const listSearchSources = (): SearchSource[] => [...sources.values()].sort((a, b) => a.list.id.localeCompare(b.list.id));
/**
 * Chỉ cho test.
 * @bizcity-role TST DAT
 */
export function forgetSearchSource(listId: string): void { sources.delete(listId); }

const str = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));
const Item = z.object({ id: z.string(), title: z.string(), subtitle: z.string().nullable(), route: z.string().nullable() });

/**
 * Action `core.search.query` (GET /api/v1/search): search text (2–100 chars) across registered list sources the caller may view, returning grouped results per source.
 * @bizcity-role DAT GRD
 */
export const searchAction = defineAction({
  id: 'core.search.query', title: 'Tìm trong mọi danh sách được xem', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({
    q: z.string().trim().min(2, 'gõ ít nhất 2 ký tự').max(100),
    limit: z.coerce.number().int().min(1).max(20).optional(),
    sources: z.union([z.string(), z.array(z.string())]).optional(),
  }),
  output: z.object({ q: z.string(), groups: z.array(z.object({ source: z.string(), label: z.string(), items: z.array(Item), more: z.boolean() })) }),
  expose: { http: { method: 'GET', path: '/api/v1/search' }, mcp: true, ai: 'read' },
  async handler(ctx, { q, limit, sources: only }) {
    const per = limit ?? 5;
    const pick = only === undefined ? null : new Set(Array.isArray(only) ? only : only.split(','));
    const viewer = listViewerOf(ctx);
    const groups = [];
    // [2026-12-06 10:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-177 — nguồn của module ĐÃ TẮT ở đơn vị (mã danh sách `<module>.…`) bị bỏ như nguồn không có quyền:
    //   trước đây action danh sách của module bị chặn (runAction) nhưng tìm đa nguồn vẫn trả dòng của nó. Danh sách chung (core.document.list) lọc theo dòng ở list engine.
    const off = await disabledGatedModules(ctx.tenant.id || undefined, ctx.data.tx as Db);
    for (const s of listSearchSources()) {
      if (pick && !pick.has(s.list.id)) continue;
      if (!viewer.can(s.list.permission)) continue; // không có quyền đọc danh sách ⇒ bỏ cả nguồn, không nêu tên
      if (off.has(s.list.id.split('.')[0]!)) continue;
      // [2026-12-06 10:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-14 L-178 — chạy trong runAs của danh sách như action danh sách (list.ts DX-P1): thực thể của module
      //   (storage.module, bảng ở mod_<khoá>) chỉ đọc được bằng vai mod_<khoá>_rw. Trước đây tìm chạy thẳng bằng vai app ⇒ "permission denied for schema mod_<khoá>"
      //   ⇒ CẢ lượt tìm lỗi với mọi người dùng ngay khi một module khai thực thể có cột search.
      const go = (tx: Db) => listEngine.run(tx, ctx.tenant.id, s.list, { q, limit: per, count: 'none', sums: false }, listScopeOf(s.list, ctx), viewer);
      const page = s.list.runAs ? await s.list.runAs(ctx.data.tx as Db, go) : await go(ctx.data.tx as Db);
      if (!page.data.length) continue;
      groups.push({
        source: s.list.id, label: s.label ?? s.list.label, more: page.meta.nextCursor !== null,
        items: page.data.map((r) => ({ id: String(r.id ?? ''), title: str(r[s.title]) ?? '', subtitle: s.subtitle ? str(r[s.subtitle]) : null, route: s.route ? s.route(r) : null })),
      });
    }
    if (pick && pick.size && ![...pick].some((id) => sources.has(id))) throw Errors.validation('Không có nguồn tìm nào trong danh sách sources', { field: 'sources' });
    return { q, groups };
  },
});

/**
 * Search actions an app mounts: currently only `searchAction` (`core.search.query`).
 * @bizcity-role DAT RNT
 */
export const SEARCH_ACTIONS: readonly AnyActionDef[] = [searchAction] as AnyActionDef[];
