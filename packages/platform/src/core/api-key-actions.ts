// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 08:04 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 2 — action khoá API về lõi (open-ketoan PHASE-046 đợt 2): cùng mã action, cùng đường, cùng luật với bản của app
/**
 * KHOÁ API CỦA ĐƠN VỊ (`api_keys`, khoá không gắn app). App gắn `API_KEY_ACTIONS` như các action lõi khác; lõi không tự mở đường.
 *
 *   core.api-key.list     GET    /api/v1/api-keys        danh sách (không bao giờ trả khoá, chỉ tiền tố)
 *   core.api-key.create   POST   /api/v1/api-keys        tạo; khoá đầy đủ chỉ trả một lần ở đây (bằng chứng / bản phản hồi lưu che `key`)
 *   core.api-key.delete   DELETE /api/v1/api-keys/:id    thu hồi (đặt revoked_at; khoá đã thu hồi ⇒ NOT_FOUND)
 *
 * Phạm vi khoá lấy từ sổ `registerApiScopes` (nền khai `documents:write`, `reports:read`; app cộng thêm, vd open-ketoan `catalog:write`) —
 * lõi không viết cứng danh sách. Người tạo phải tự có mọi quyền phạm vi mang theo (cả quyền kéo theo): khoá không vượt quyền người tạo.
 * Quyền gác `users:write`; không mở cho trợ lý / MCP. Nhật ký: `api_key.create`, `api_key.revoke` (writeAudit).
 */
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import { writeAudit } from './audit.js';
import { scopePermissions, type AuthContext } from './auth.js';
import { Errors } from './errors.js';
import { idSchema } from './http.js';
import { listApiScopes } from './roles.js';
import { generateApiKey } from './security/password.js';

const Meta = { permission: 'users:write' as const, tags: ['users'] };
const NO_AI = { mcp: false, ai: 'deny' } as const;
const DEFAULT_SCOPES = ['documents:write', 'reports:read'];

/** Người gọi phải tự có mọi quyền `permissions` (lời báo cùng chữ với open-ketoan). */
function assertHolds(auth: AuthContext, permissions: Iterable<string>, what: string): void {
  const missing = [...permissions].filter((p) => !auth.permissions.has(p as never));
  if (missing.length) throw Errors.forbidden(`${what} có quyền bạn không có (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? '…' : ''}) — không cấp được`);
}

const KeyRow = z.object({
  id: z.string(), name: z.string(), keyPrefix: z.string(), scopes: z.array(z.string()),
  lastUsedAt: z.date().nullable(), revokedAt: z.date().nullable(), createdAt: z.date(),
});

/**
 * Action `core.api-key.list` (GET /api/v1/api-keys): list the tenant's API keys (prefix, scopes, last use, revocation) newest first, never the secret.
 * @bizcity-role GRD
 */
export const apiKeyListAction = defineAction({
  id: 'core.api-key.list', title: 'Danh sách khoá API', ...Meta, effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.array(KeyRow),
  expose: { http: { method: 'GET', path: '/api/v1/api-keys' }, ...NO_AI },
  async handler(ctx) {
    const rows = await ctx.data.tx.selectFrom('api_keys')
      .select(['id', 'name', 'key_prefix', 'scopes', 'last_used_at', 'revoked_at', 'created_at'])
      .where('tenant_id', '=', ctx.tenant.id).orderBy('created_at', 'desc').execute();
    return rows.map((k) => ({ id: String(k.id), name: k.name, keyPrefix: k.key_prefix, scopes: k.scopes, lastUsedAt: k.last_used_at, revokedAt: k.revoked_at, createdAt: k.created_at }));
  },
});

const CreateInput = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z.array(z.string()).min(1).default(DEFAULT_SCOPES)
    .refine((s) => s.every((x) => listApiScopes().includes(x)), { message: 'Phạm vi khoá không có trong sổ phạm vi (registerApiScopes)' }),
});

/**
 * Action `core.api-key.create` (POST /api/v1/api-keys): create a tenant API key with scopes the caller already holds and return the raw key exactly once.
 * @bizcity-role GRD
 */
export const apiKeyCreateAction = defineAction({
  id: 'core.api-key.create', title: 'Tạo khoá API (khoá chỉ trả về một lần)', ...Meta, effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
  input: CreateInput, output: z.object({ id: z.string(), key: z.string(), keyPrefix: z.string() }),
  expose: { http: { method: 'POST', path: '/api/v1/api-keys', status: 201 }, ...NO_AI },
  evidence: { objectType: 'api_key' },
  async handler(ctx, input) {
    assertHolds(ctx.legacyAuth, scopePermissions(input.scopes), 'Khoá API');
    const k = generateApiKey();
    const row = await ctx.data.tx.insertInto('api_keys')
      .values({ tenant_id: ctx.tenant.id, name: input.name, key_prefix: k.prefix, key_hash: k.hash, scopes: input.scopes })
      .returning(['id']).executeTakeFirstOrThrow();
    await writeAudit(ctx.data.tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, action: 'api_key.create', objectType: 'api_key', objectId: String(row.id), after: { name: input.name, scopes: input.scopes } });
    return { id: String(row.id), key: k.key, keyPrefix: k.prefix };
  },
});

/**
 * Action `core.api-key.delete` (DELETE /api/v1/api-keys/:id): revoke an active tenant API key by setting `revoked_at`; throws not-found if none is active.
 * @bizcity-role GRD
 */
export const apiKeyDeleteAction = defineAction({
  id: 'core.api-key.delete', title: 'Thu hồi khoá API', ...Meta, effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
  input: z.object({ id: idSchema }), output: z.object({ revoked: z.literal(true) }),
  expose: { http: { method: 'DELETE', path: '/api/v1/api-keys/:id' }, ...NO_AI },
  evidence: { objectType: 'api_key', objectId: (i) => i.id },
  async handler(ctx, { id }) {
    const row = await ctx.data.tx.updateTable('api_keys').set({ revoked_at: new Date() })
      .where('tenant_id', '=', ctx.tenant.id).where('id', '=', id).where('revoked_at', 'is', null)
      .returning(['id', 'name']).executeTakeFirst();
    if (!row) throw Errors.notFound('khoá API đang hiệu lực');
    await writeAudit(ctx.data.tx, { tenantId: ctx.tenant.id, actor: ctx.actor.id, action: 'api_key.revoke', objectType: 'api_key', objectId: id, before: row });
    return { revoked: true as const };
  },
});

/**
 * Ba action khoá API — app gắn cùng action lõi khác (mountActions).
 * @bizcity-role GRD RNT
 */
export const API_KEY_ACTIONS: readonly AnyActionDef[] = [apiKeyListAction, apiKeyCreateAction, apiKeyDeleteAction];
