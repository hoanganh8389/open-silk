// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b — action đối chiếu khoá kết nối bằng mã 4 số (khung k2b, chủ chọn "chỉ cho phần nhập tay"):
//   core.sync.pair-code  (đọc, settings:write)  BÊN ĐỌC: mã 4 số + vân tay của mỗi khoá đang dùng với bản cài kia — đọc cho người bên kia qua điện thoại
//   core.sync.pair-check (đọc, settings:write)  BÊN GÕ: gõ mã vừa nghe ⇒ khớp / không khớp với khoá ĐÃ DÁN ở đây (không trả mã; chỉ vân tay)
// Không mở cho MCP / trợ lý (ai: 'deny'): đối chiếu khoá là việc của hai người quản trị. App gắn: mountActions(app, PAIR_CHECK_ACTIONS).
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import { pairCheck, pairKeys } from './pair-check.js';

const Peer = z.string().regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'mã bản cài dạng chữ thường, số, -');
const Key = z.object({ keyId: z.string(), direction: z.enum(['gui', 'nhan']), fingerprint: z.string() });

/**
 * Action `core.sync.pair-code` (GET /api/v1/sync/peers/:peer/pair-code): list the peer's connection keys with their 4-digit check codes for out-of-band comparison.
 * @bizcity-role GRD INT
 */
export const pairCodeAction = defineAction({
  id: 'core.sync.pair-code', title: 'Mã đối chiếu khoá kết nối', permission: 'settings:write', effect: 'read', idempotency: 'natural',
  input: z.object({ peer: Peer }),
  output: z.object({ keys: z.array(Key.extend({ checkCode: z.string().regex(/^\d{4}$/) })) }),
  expose: { http: { method: 'GET', path: '/api/v1/sync/peers/:peer/pair-code' }, mcp: false, ai: 'deny' },
  async handler(ctx, { peer }) { return { keys: await pairKeys(ctx.tenant.id, peer) }; },
});

/**
 * Action `core.sync.pair-check` (POST /api/v1/sync/peers/:peer/pair-check): check a 4-digit code against the peer's connection keys and report whether and which key matches.
 * @bizcity-role GRD INT
 */
export const pairCheckAction = defineAction({
  id: 'core.sync.pair-check', title: 'Đối chiếu khoá kết nối bằng mã 4 số', permission: 'settings:write', effect: 'read', idempotency: 'natural',
  input: z.object({ peer: Peer, code: z.string().regex(/^\d{4}$/, 'mã đối chiếu gồm đúng 4 chữ số') }),
  output: z.object({ match: z.boolean(), keyId: z.string().nullable(), keys: z.array(Key) }),
  expose: { http: { method: 'POST', path: '/api/v1/sync/peers/:peer/pair-check' }, mcp: false, ai: 'deny' },
  async handler(ctx, { peer, code }) { return pairCheck(ctx.tenant.id, peer, code); },
});

/**
 * Peer pairing verification actions: `pairCodeAction` and `pairCheckAction`.
 * @bizcity-role GRD INT
 */
export const PAIR_CHECK_ACTIONS: readonly AnyActionDef[] = [pairCodeAction, pairCheckAction] as AnyActionDef[];
