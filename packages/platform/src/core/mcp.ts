// @bizcity-layer P mcp
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: cửa MCP rút từ open-ketoan (modules/system/mcp.routes.ts + core/json-schema.ts), cùng hành vi
/**
 * MCP (bizcity_mcp@1 — hồ sơ của bizcity-mcp-tool@1.0.0).
 *   POST /mcp   JSON-RPC 2.0, một đối tượng, không giữ phiên: initialize, ping, tools/list, tools/call
 *
 * Công cụ SINH TỪ REGISTRY ACTION, không viết tay: action có `expose.mcp` và `expose.ai` ∈ read | propose.
 *   - tên = id action, `-` → `_` (STD-MCP-1); annotations / confirm suy từ expose.ai (STD-MCP-3);
 *   - chỉ liệt kê công cụ người gọi có quyền (STD-MCP-7); danh sách có trần (STD-MCP-8);
 *   - ghi (propose): XÁC NHẬN TRƯỚC (STD-MCP-4). Không kèm confirm_token → chạy thử để xem trước, cấp token (mcp_confirm_tokens, một lần,
 *     900 giây, gắn công cụ + người gọi + băm tham số). Có token → ghi thật với Idempotency-Key = mcp:<token> (STD-MCP-5), bằng chứng via = mcp:<client>.
 * Lõi không gọi LLM ở đây. Phần theo app (lõi không viết chữ nghiệp vụ — R-CORE-8), truyền qua mountMcpRoutes(app, o):
 *   name / title / instructions   serverInfo + lời dẫn cho client (open-ketoan: 'bizcity-core-ketoan', lời dẫn kế toán)
 *   mode.read / mode.write        nhãn _meta.bizcity.mode (open-ketoan: 'accounting' / 'accounting_entry'; mặc định 'read' / 'write')
 *   aliasPrefix                   tiền tố llm_alias (open-ketoan: 'kt_'; mặc định 'bz_')
 * App gắn: mountMcpRoutes(app, o) — lõi không tự mở đường.
 */
import { randomBytes } from 'node:crypto';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z, ZodError } from 'zod';
import { ERROR_CATALOG, MCP_ERROR_CATALOG } from '@bizcity/contracts';
import { db } from '../db/client.js';
import { requireAuthenticated, type AuthContext } from './auth.js';
import { AppError } from './errors.js';
import { listActions, requestHash, runAction, type AnyActionDef } from './actions.js';
import { BUILD_VERSION } from './version.js';
import { metrics } from './metrics.js';
import { markError, withSpan } from './tracing.js';

/**
 * Plain JSON object type (`Record<string, unknown>`) used for MCP payloads and JSON Schemas.
 * @bizcity-role CTR
 */
export type Json = Record<string, unknown>;
/**
 * zod → JSON Schema (draft 2020-12) cho inputSchema / outputSchema của công cụ: phía vào (trường có mặc định không bắt buộc);
 * kiểu không biểu diễn được (z.custom, transform) → {}.
 * @bizcity-role FND INT
 */
export function zodToJson(s: z.ZodType): Json {
  const { $schema: _bo, ...j } = z.toJSONSchema(s, { target: 'draft-2020-12', io: 'input', unrepresentable: 'any' }) as Json;
  return j;
}

/**
 * Options for the MCP endpoint: server name, title, instructions, read/write mode labels and the LLM alias prefix for tools.
 * @bizcity-role CTR INT
 */
export interface McpOptions {
  name?: string;
  title?: string;
  instructions?: string;
  mode?: { read?: string; write?: string };
  aliasPrefix?: string;
}
const MCP_DEFAULTS = {
  name: 'bizcity-core', title: 'Bizcity Core',
  instructions: 'Công cụ của một đơn vị, sinh từ action. Mọi thao tác ghi phải xem trước rồi người dùng xác nhận (confirm_token). data.as_of là thời điểm số liệu.',
  mode: { read: 'read', write: 'write' }, aliasPrefix: 'bz_',
};

const CONFIRM_TTL_MS = 900_000;
const LIST_LIMIT = 50;
const LIST_MAX = 500;
const PROTOCOL = '2025-06-18';

// ── Công cụ ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
const toolName = (a: AnyActionDef) => a.id.replace(/-/g, '_');
const llmAlias = (a: AnyActionDef, prefix: string) => `${prefix}${a.id.split('.').slice(1).join('_').replace(/[^a-z0-9_]/g, '_')}`.slice(0, 64);
const isTool = (a: AnyActionDef) => !!a.expose.mcp && (a.expose.ai === 'read' || a.expose.ai === 'propose');
const canCall = (a: AnyActionDef, auth: AuthContext) => a.permission === 'public' || auth.permissions.has(a.permission);
const visibleTools = (auth: AuthContext) => listActions().filter((a) => isTool(a) && canCall(a, auth));

function descriptor(a: AnyActionDef, o: { mode: { read: string; write: string }; aliasPrefix: string }) {
  const read = a.effect === 'read';
  const out = zodToJson(a.output);
  const dataSchema = out.type === 'object'
    ? { ...out, properties: { ...(out.properties as Json), as_of: { type: 'string', format: 'date-time', description: 'Thời điểm số liệu (UTC)' } } }
    : { type: 'object', properties: { items: out, as_of: { type: 'string', format: 'date-time' } } };
  return {
    name: toolName(a),
    title: a.title,
    description: [a.title, a.description, read ? '' : 'Ghi: lần gọi đầu chỉ trả bản xem trước + confirm_token; người dùng đồng ý thì gọi lại cùng tham số kèm confirm_token.', `Quyền: ${a.permission}.`]
      .filter(Boolean).join(' '),
    inputSchema: zodToJson(a.input),
    outputSchema: { type: 'object', properties: { success: { type: 'boolean' }, complete: { type: 'boolean' }, message: { type: 'string' }, data: dataSchema, meta: { type: 'object' } } },
    annotations: read
      ? { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false }
      : { readOnlyHint: false, destructiveHint: !!a.expose.destructive, idempotentHint: true, openWorldHint: false },
    _meta: {
      bizcity: {
        contract: 'bizcity-mcp-tool@1.0.0', profile: 'bizcity_mcp@1', action: a.id,
        mode: read ? o.mode.read : o.mode.write, confirm: read ? 'never' : 'always', llm_alias: llmAlias(a, o.aliasPrefix), since: '1.0',
      },
    },
  };
}

// ── Phong bì kết quả (tool §3) ────────────────────────────────────────────────────────────────────────────────────────────
function toolOk(title: string, data: unknown, meta: Json, opts: { complete?: boolean; message?: string; limit?: number } = {}) {
  const asOf = new Date().toISOString();
  const limit = Math.min(Math.max(opts.limit ?? LIST_LIMIT, 1), LIST_MAX);
  let body: Json;
  if (Array.isArray(data)) {
    body = { items: data.slice(0, limit), as_of: asOf };
    meta = { ...meta, total: data.length, truncated: data.length > limit };
  } else body = { ...((data ?? {}) as Json), as_of: asOf };
  const message = opts.message ?? `${title}: xong`;
  const env = { success: true, complete: opts.complete ?? true, message, data: body, meta };
  return { content: [{ type: 'text', text: `${message}\n${JSON.stringify(body).slice(0, 20_000)}` }], structuredContent: env };
}

// Gợi ý / thử lại lấy từ danh mục mã lỗi (bizcity_errors@1) — một nguồn với API và tài liệu.
const SPEC: Record<string, { hint: string; retryable: boolean }> = { ...ERROR_CATALOG, ...MCP_ERROR_CATALOG };

function toolError(code: string, message: string, details?: unknown) {
  const hint = SPEC[code]?.hint ?? '';
  return {
    isError: true,
    content: [{ type: 'text', text: hint ? `${message} ${hint}` : message }],
    structuredContent: { success: false, code, message, hint, help_code: code, error: { code, retryable: SPEC[code]?.retryable ?? false, details: details ?? null } },
  };
}

function errorOf(err: unknown) {
  if (err instanceof AppError) return toolError(err.code, err.message, err.details);
  if (err instanceof ZodError) return toolError('VALIDATION_ERROR', 'Tham số không hợp lệ', err.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  return toolError('INTERNAL_ERROR', 'Lỗi hệ thống');
}

// ── tools/call ────────────────────────────────────────────────────────────────────────────────────────────────────────────
interface CallParams { name?: unknown; arguments?: unknown; _meta?: Record<string, unknown> }

async function callTool(req: FastifyRequest, auth: AuthContext, params: CallParams) {
  const name = String(params.name ?? '');
  // [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action: tên công cụ cũ (từ ActionDef.aliases) vẫn gọi được; tools/list chỉ liệt kê tên mới
  const def = visibleTools(auth).find((a) => toolName(a) === name || (a.aliases ?? []).some((x) => x.replace(/-/g, '_') === name));
  if (!def) return toolError('NOT_FOUND', `Không có công cụ ${name}, hoặc tài khoản đang dùng không có quyền gọi`);
  const meta = params._meta ?? {};
  const args = { ...((params.arguments ?? {}) as Record<string, unknown>) };
  const confirmToken = (meta.confirm_token ?? args.confirm_token) as string | undefined;
  delete args.confirm_token;
  const via = `mcp:${String(meta.client ?? 'client').replace(/[^\w.-]/g, '').slice(0, 40) || 'client'}`;
  const base = { auth, requestId: String(req.id), via };
  // Span MCP (S2, ADR-0010): chỉ tên công cụ ĐÃ ĐĂNG KÝ (tên lạ trả NOT_FOUND ở trên, không thành tên span), kênh, pha xác nhận.
  const phase = def.effect === 'read' ? 'read' : confirmToken ? 'confirm' : 'preview';
  return withSpan(`mcp tools/call ${name}`, {
    attributes: { 'bizcity.mcp.tool': name, 'bizcity.mcp.via': via, 'bizcity.mcp.phase': phase, 'bizcity.module': def.id.split('.')[0]! },
  }, async (span) => {
  try {
    if (def.effect === 'read') {
      const r = await runAction(def, args, base);
      return toolOk(def.title, r.data, { requestId: r.meta.requestId }, { limit: Number(meta.limit) || undefined });
    }
    const argsHash = requestHash(args);
    if (!confirmToken) {
      // Xem trước = chạy thật trong giao dịch rồi huỷ (bút toán, số chứng từ… đúng như khi ghi); action không hỗ trợ thì xem trước tham số.
      const preview = def.dryRun ? (await runAction(def, args, { ...base, dryRun: true })).data : def.input.parse(args);
      const jti = randomBytes(24).toString('base64url');
      const expiresAt = new Date(Date.now() + CONFIRM_TTL_MS);
      await db.insertInto('mcp_confirm_tokens').values({ jti, tenant_id: auth.tenantId, tool: name, actor: auth.actor, args_hash: argsHash, expires_at: expiresAt }).execute();
      return toolOk(def.title, { status: 'needs_confirmation', preview, confirm_token: jti, expires_at: expiresAt.toISOString() }, { requestId: String(req.id) },
        { complete: false, message: `Cần người dùng xác nhận trước khi ${def.title.toLowerCase()}` });
    }
    const tok = await db.selectFrom('mcp_confirm_tokens').selectAll().where('jti', '=', confirmToken).where('tenant_id', '=', auth.tenantId).executeTakeFirst();
    if (!tok || tok.tool !== name || tok.actor !== auth.actor || new Date(tok.expires_at).getTime() < Date.now()) {
      return toolError('MCP_CONFIRM_INVALID', 'Token xác nhận sai, hết hạn hoặc không thuộc công cụ / người gọi này');
    }
    if (tok.args_hash !== argsHash) return toolError('MCP_CONFIRM_ARGS_CHANGED', 'Tham số khác bản đã xem trước');
    const clientKey = meta.idempotency_key == null ? null : String(meta.idempotency_key);
    // Token một lần: gọi lại chỉ được khi kèm đúng idempotency_key của lần dùng đầu (STD-MCP-5) → trả kết quả cũ.
    if (tok.used_at && (clientKey === null || tok.idempotency_key !== clientKey)) return toolError('MCP_CONFIRM_INVALID', 'Token xác nhận đã dùng');
    const r = await runAction(def, args, { ...base, idempotencyKey: `mcp:${confirmToken}` });
    await db.updateTable('mcp_confirm_tokens').set({ used_at: new Date(), idempotency_key: clientKey })
      .where('jti', '=', confirmToken).where('used_at', 'is', null).execute();
    // data.status nói về luồng xác nhận (needs_confirmation → done); kết quả của action nằm riêng ở data.result.
    return toolOk(def.title, { status: 'done', result: r.data }, { requestId: r.meta.requestId, receipt: r.meta.receipt, replayed: r.meta.idempotency === 'replayed' });
  } catch (err) {
    markError(span, err);
    if (!(err instanceof AppError) && !(err instanceof ZodError)) req.log.error({ err, tool: name }, 'mcp tools/call lỗi');
    return errorOf(err);
  }
  });
}

// ── Endpoint ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
const rpcError = (id: unknown, code: number, message: string) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } });

/**
 * Mount the authenticated `POST /mcp` JSON-RPC endpoint that lists MCP-exposed actions as tools and runs tool calls through the action runtime.
 * @bizcity-role INT RNT
 */
export async function mountMcpRoutes(app: FastifyInstance, opts: McpOptions = {}): Promise<void> {
  const o = { ...MCP_DEFAULTS, ...opts, mode: { ...MCP_DEFAULTS.mode, ...opts.mode } };
  // @bizcity-route: giao thức MCP (JSON-RPC) — mỗi công cụ gọi bên trong đã chạy qua runAction
  app.post('/mcp', {
    preHandler: requireAuthenticated(),
    schema: {
      tags: ['MCP'],
      summary: 'MCP (JSON-RPC 2.0): initialize, tools/list, tools/call — công cụ sinh từ action (bizcity_mcp@1)',
      description: 'Một đối tượng JSON-RPC mỗi yêu cầu, không giữ phiên. Xác thực như API (Bearer phiên hoặc X-Api-Key). Ghi luôn qua xác nhận: confirm_token trong params._meta hoặc arguments.',
    },
    handler: async (req, reply) => {
      const auth = req.auth!;
      const msg = req.body as { jsonrpc?: unknown; id?: unknown; method?: unknown; params?: unknown } | undefined;
      if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
        return rpcError(null, -32600, 'Yêu cầu JSON-RPC không hợp lệ (một đối tượng, jsonrpc = "2.0", có method; không nhận batch)');
      }
      const params = (msg.params ?? {}) as Record<string, unknown>;
      if (msg.id === undefined) return reply.code(202).send(); // thông báo (notifications/initialized…): không trả lời
      const done = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id, result });
      switch (msg.method) {
        case 'initialize':
          return done({
            protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : PROTOCOL,
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: o.name, title: o.title, version: BUILD_VERSION.version },
            instructions: o.instructions,
          });
        case 'ping':
          return done({});
        case 'tools/list':
          return done({ tools: visibleTools(auth).map((a) => descriptor(a, o)) });
        case 'tools/call': {
          const r = await callTool(req, auth, params as CallParams);
          // Nhãn tool chỉ nhận tên công cụ có thật (R-OBS-4: client gửi tên lạ không làm nổ số chuỗi số đo).
          const known = listActions().some((a) => isTool(a) && (toolName(a) === params.name || (a.aliases ?? []).some((x) => x.replace(/-/g, '_') === params.name)));
          const result = 'isError' in r ? 'error' : r.structuredContent.complete === false ? 'needs_confirmation' : 'ok';
          metrics.mcpCalls.inc({ tool: known ? String(params.name) : 'unknown', result });
          return done(r);
        }
        default:
          return rpcError(msg.id, -32601, `Không hỗ trợ phương thức ${msg.method}`);
      }
    },
  });
}
