// @bizcity-layer P diagnostics
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:09 PM Johnny Chu - Chu Hoàng Anh] S046-12 — lượt A app mỏng: tra mã phát hiện rút từ open-ketoan (modules/system/findings.routes.ts), cùng mã action, cùng đường
//   core.findings.list     GET /api/v1/findings?gate=A|B|L&level=&q=   mọi mã Gate A / Gate B / cổng L (FINDINGS_LIBRARY + mã luật riêng của thư viện)
//   core.findings.explain  GET /api/v1/findings/:code                  một mã: vì sao, cách sửa, luật gốc, trang học
// Nội dung theo app: gói nội dung của app đăng ký mã bằng registerFindingsData (@bizcity/contracts); lõi không giữ mã nghiệp vụ.
// Hai action mở cho MCP (ai: 'read'). Quyền đọc do app chọn (lõi không viết cứng quyền danh mục — R-VAI): mặc định documents:read;
//   open-ketoan giữ hợp đồng cũ bằng mountActions(app, [...findingsActions('catalog:read')]). Gắn một bản duy nhất (trùng mã action bị từ chối lúc gắn).
import { z } from 'zod';
import { FINDINGS_LIBRARY, explainFinding } from '@bizcity/contracts';
import { defineAction, type AnyActionDef } from './actions.js';
import type { Permission } from './auth.js';
import { Errors } from './errors.js';
import { libraryRuleFindings } from './libraries/index.js';

const entry = z.object({
  code: z.string(), gate: z.enum(['A', 'B', 'L']), level: z.enum(['block', 'warn', 'info']), step: z.string(),
  title: z.string(), why: z.string(), fix: z.string(), rule: z.string(), learn: z.string().nullable(),
  status: z.enum(['draft', 'approved']), source: z.string(),
});
const tags = ['Thư viện mã'];

/**
 * Hai action tra mã phát hiện, đọc bằng quyền `permission` (mặc định documents:read).
 * @bizcity-role TRS
 */
export function findingsActions(permission: Permission = 'documents:read'): readonly AnyActionDef[] {
  const findingsListAction = defineAction({
    id: 'core.findings.list', title: 'Danh sách mã phát hiện của hai cổng kiểm chuẩn', tags,
    description: 'Mọi mã của Gate A (khai báo danh mục) và Gate B (trạm tiền kiểm trước khi ghi), cùng một khuôn: mức, bước, vì sao, cách sửa, luật gốc. '
      + 'Cổng L: mã chung LIB-* của thư viện dùng chung và mã luật riêng của từng thư viện. Lọc theo cổng, mức, hoặc chữ trong mã / tiêu đề.',
    permission, effect: 'read', idempotency: 'none',
    input: z.object({ gate: z.enum(['A', 'B', 'L']).optional(), level: z.enum(['block', 'warn', 'info']).optional(), q: z.string().trim().max(64).optional() }),
    output: z.object({ items: z.array(entry), total: z.number() }),
    expose: { http: { method: 'GET', path: '/api/v1/findings' }, mcp: true, ai: 'read' },
    handler: async (_ctx, input) => {
      const q = input.q?.toLowerCase();
      const items = [...FINDINGS_LIBRARY, ...libraryRuleFindings()].filter((f) => (!input.gate || f.gate === input.gate) && (!input.level || f.level === input.level)
        && (!q || f.code.toLowerCase().includes(q) || f.title.toLowerCase().includes(q)));
      return { items: [...items], total: items.length };
    },
  });

  const findingsExplainAction = defineAction({
    id: 'core.findings.explain', title: 'Giải thích một mã phát hiện', tags,
    description: 'Khi phản hồi có mã phát hiện: trả vì sao cần, cách sửa, luật gốc, trang học. Dùng thay cho đoán nghĩa mã.',
    permission, effect: 'read', idempotency: 'none',
    input: z.object({ code: z.string().trim().min(3).max(32) }),
    output: entry,
    expose: { http: { method: 'GET', path: '/api/v1/findings/:code' }, mcp: true, ai: 'read' },
    handler: async (_ctx, input) => {
      const f = explainFinding(input.code) ?? libraryRuleFindings().find((x) => x.code === input.code.trim().toUpperCase());
      if (!f) throw Errors.notFound(`mã phát hiện ${input.code} (xem GET /api/v1/findings)`);
      return f;
    },
  });

  return [findingsListAction, findingsExplainAction] as AnyActionDef[];
}

/**
 * Bản mặc định (documents:read).
 * @bizcity-role TRS
 */
export const FINDINGS_ACTIONS: readonly AnyActionDef[] = findingsActions();
