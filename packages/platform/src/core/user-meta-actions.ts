// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 — action tuỳ chọn cá nhân (tách khỏi user-meta.ts để actions.ts dựng ctx.userMeta mà không vòng import).
//   App gắn: mountActions(app, USER_META_ACTIONS) — lõi không tự mở đường.
import { z } from 'zod';
import type { Db } from '../db/client.js';
import { defineAction, type AnyActionDef } from './actions.js';
import { USER_META_KEY_RE, userMetaFor } from './user-meta.js';

// ── action cho web-shell: tuỳ chọn của CHÍNH người gọi (cột đang ẩn, bộ lọc đã lưu…). Không mở cho trợ lý (tuỳ chọn hiển thị của người).
//    Quyền documents:read như bộ thông báo của tôi (core.notify.mine / read / prefs): action ghi không được công khai (STD-ACT-2).
const Key = z.string().regex(USER_META_KEY_RE, 'khoá dạng <app>.<…>');
const meOf = (ctx: { data: { tx: unknown }; tenant: { id: string }; actor: { id: string } }) => userMetaFor(ctx.data.tx as Db, ctx.tenant.id, ctx.actor.id);
/**
 * Action `core.me.meta.list` (GET `/api/v1/me/meta`): return the caller's personal preference values, optionally filtered by key prefix.
 * @bizcity-role DAT UIX
 */
export const meMetaListAction = defineAction({
  id: 'core.me.meta.list', title: 'Tuỳ chọn cá nhân', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ prefix: z.string().max(120).optional() }), output: z.object({ values: z.record(z.string(), z.unknown()) }),
  expose: { http: { method: 'GET', path: '/api/v1/me/meta' }, mcp: false, ai: 'deny' },
  async handler(ctx, { prefix }) { return { values: await meOf(ctx).list(prefix) }; },
});
/**
 * Action `core.me.meta.set` (PUT `/api/v1/me/meta/:key`): store a personal preference value for the caller.
 * @bizcity-role DAT UIX
 */
export const meMetaSetAction = defineAction({
  id: 'core.me.meta.set', title: 'Lưu tuỳ chọn cá nhân', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ key: Key, value: z.unknown() }), output: z.object({ key: z.string() }),
  expose: { http: { method: 'PUT', path: '/api/v1/me/meta/:key' }, mcp: false, ai: 'deny' },
  async handler(ctx, { key, value }) { await meOf(ctx).set(key, value); return { key }; },
});
/**
 * Action `core.me.meta.delete` (DELETE `/api/v1/me/meta/:key`): delete one of the caller's personal preference keys and report whether it existed.
 * @bizcity-role DAT UIX
 */
export const meMetaDeleteAction = defineAction({
  id: 'core.me.meta.delete', title: 'Xoá tuỳ chọn cá nhân', permission: 'documents:read', effect: 'write', idempotency: 'natural', sideEffects: ['settings'],
  input: z.object({ key: Key }), output: z.object({ key: z.string(), deleted: z.boolean() }),
  expose: { http: { method: 'DELETE', path: '/api/v1/me/meta/:key' }, mcp: false, ai: 'deny' },
  async handler(ctx, { key }) { return { key, deleted: await meOf(ctx).delete(key) }; },
});
/**
 * The three personal-preference actions (list, set, delete) for the app to mount.
 * @bizcity-role DAT UIX
 */
export const USER_META_ACTIONS: readonly AnyActionDef[] = [meMetaListAction, meMetaSetAction, meMetaDeleteAction] as AnyActionDef[];
