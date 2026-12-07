// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 — BƠM LỖI cho Bàn soi (chỉ máy phát triển, chỉ khi INSPECTOR=dev):
//   mỗi action gây ĐÚNG MỘT loại sự cố để thấy nó hiện trên Bàn soi: câu trùng / nghi N+1 · câu chậm · câu SQL lỗi · gửi trùng (new → replayed) ·
//   từ chối quyền (gọi bằng khoá "chỉ xem"). Không ghi dữ liệu nghiệp vụ: chỉ SELECT; "ghi thử" là action ghi rỗng để có khoá chống gửi trùng.
//   Giá trị tham số mồi (SOI_MOI) để kiểm Bàn soi KHÔNG giữ giá trị: chuỗi này không được xuất hiện ở trace / gói.
//   "Epoch cũ" chưa bơm được: khối sổ nhận / epoch trên Bàn soi là S006-I4-3 (chờ lane T).
import { sql, z } from '../_deps.mjs';
import { defineAction } from '../../packages/platform/dist/core/actions.js';

export const SOI_MOI = 'moi-soi-7351-khong-duoc-lo';
const path = (p) => ({ http: { method: 'POST', path: `/api/v1/vi-du/soi/${p}` }, mcp: false, ai: 'deny' });
const doc = (title) => ({ title, permission: 'documents:read', effect: 'read', idempotency: 'natural', input: z.object({}).passthrough(), output: z.object({ ok: z.boolean() }) });

/** Câu trùng + nghi N+1: cùng câu, cùng nơi gọi, 6 lần (ngưỡng trùng 3, N+1 5). Tham số mang giá trị mồi. */
export const cauTrung = defineAction({ id: 'vidu.soi.cau-trung', ...doc('Bơm lỗi: câu trùng / N+1'), expose: path('cau-trung'),
  async handler(ctx) { for (let i = 0; i < 6; i++) await sql`SELECT count(*) FROM vd_nhan_vien WHERE tenant_id = ${ctx.tenant.id} AND code = ${SOI_MOI + i}`.execute(ctx.data.tx); return { ok: true }; } });

/** Câu chậm: vượt ngưỡng chậm mặc định 100 ms. */
export const cham = defineAction({ id: 'vidu.soi.cham', ...doc('Bơm lỗi: câu chậm'), expose: path('cham'),
  async handler(ctx) { await sql`SELECT pg_sleep(0.15), ${SOI_MOI}::text AS moi`.execute(ctx.data.tx); return { ok: true }; } });

/** Câu SQL lỗi: cột không có ⇒ action báo lỗi, Bàn soi gắn cờ câu hỏng. */
export const loiSql = defineAction({ id: 'vidu.soi.loi-sql', ...doc('Bơm lỗi: câu SQL hỏng'), expose: path('loi-sql'),
  async handler(ctx) { await sql`SELECT cot_khong_co FROM vd_nhan_vien WHERE code = ${SOI_MOI}`.execute(ctx.data.tx); return { ok: true }; } });

/** Ghi thử: action ghi KHÔNG ghi gì (chỉ một SELECT) — gửi hai lần cùng Idempotency-Key ⇒ new rồi replayed; gọi bằng khoá chỉ xem ⇒ từ chối. */
export const ghiThu = defineAction({ id: 'vidu.soi.ghi-thu', title: 'Bơm lỗi: ghi thử (gửi trùng / từ chối)', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['documents'], // không ghi bảng nghiệp vụ; lõi chỉ ghi bằng chứng + khoá chống gửi trùng
  input: z.object({}).passthrough(), output: z.object({ ok: z.boolean() }), expose: path('ghi-thu'),
  async handler(ctx) { await sql`SELECT ${SOI_MOI}::text AS moi`.execute(ctx.data.tx); return { ok: true }; } });

export const BOM_LOI_ACTIONS = [cauTrung, cham, loiSql, ghiThu];
