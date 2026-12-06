// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-06 01:44 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-6 — KHUÔN action ghi một bước vòng đời (docs/guides/ITEM-LIFECYCLE.md): cổng TRƯỚC, bảng của app SAU, cùng giao dịch.
//   Đổi `mine.` thành tiền tố module của bạn; thay phần "ghi dòng của app" bằng bảng riêng của bạn (kèm migration của bạn).
import { core, fromCore } from './core.mjs';
const { defineAction } = await import(core('platform/dist/core/actions.js'));
const { recordItemSteps } = await import(core('platform/dist/core/item-record.js'));
const { z } = await fromCore('zod');

export const recordStep = defineAction({
  id: 'mine.item.step', title: 'Ghi bước vòng đời vật phẩm', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'],
  input: z.object({ steps: z.array(z.any()).min(1).max(200) }), output: z.object({ to: z.array(z.string()), eventIds: z.array(z.string().nullable()) }),
  expose: { http: { method: 'POST', path: '/api/v1/mine/item-steps' }, mcp: true, ai: 'propose' },
  async handler(ctx, { steps }) {
    const res = await recordItemSteps(ctx, steps);   // kiểm khuôn · loại + phiên bản ghim · năng lực · chuyển · định danh · liên kết chứng từ trước · sự kiện
    // … ghi DÒNG của app (bảng riêng của bạn) ở đây, SAU cổng, trong cùng giao dịch …
    return { to: res.map((r) => r.to), eventIds: res.map((r) => r.eventId) };
  },
});
