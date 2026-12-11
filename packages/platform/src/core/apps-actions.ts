// @bizcity-layer P apps.external
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 08:25 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: kết nối app ngoài tiến trình (ADR-0011 mức 2) rút từ open-ketoan (modules/apps/apps.{routes,service}.ts), cùng mã action, cùng đường
/**
 * Kết nối app ngoài tiến trình với đơn vị. Dữ liệu: app_installations + api_keys.app_key.
 *   GET   /api/v1/apps                    app cài trong bản này + trạng thái kết nối của đơn vị   (mọi người đăng nhập)
 *   POST  /api/v1/apps/:key/install       core.app.install  — khoá API + bí mật webhook trả MỘT lần (users:write)
 *   POST  /api/v1/apps/:key/enable        core.app.enable   ·  /disable core.app.disable              (users:write)
 *   POST  /api/v1/apps/:key/scope         core.app.scope    — đồng ý phạm vi mới của manifest         (users:write)
 *   POST  /api/v1/apps/:key/rotate        core.app.rotate   — xoay khoá API + bí mật webhook          (users:write)
 *   POST  /api/v1/apps/:key/ticket        vé iframe ≤ 5 phút cho người dùng đang đăng nhập
 *   POST  /api/v1/apps/ticket/exchange    app đổi vé lấy ngữ cảnh (đơn vị, người dùng, phạm vi)     (khoá API của app)
 * Phần theo app: reportedPermissions — quyền nào được báo cho app ngoài khi đổi vé (mặc định: quyền lõi + quyền module đã đăng ký;
 *   open-ketoan truyền danh sách quyền 0.1 của mình để giữ hợp đồng cũ). Mỗi thay đổi ghi nhật ký với người làm.
 * App gắn: mountAppRoutes(app, o) — lõi không tự mở đường.
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db, type Db } from '../db/client.js';
import { Errors } from './errors.js';
import { writeAudit } from './audit.js';
import { authOf, listModulePermissions, PERMISSIONS, requireAuthenticated, requirePermission, requireUser, type AuthContext } from './auth.js';
import { ok } from './http.js';
import { generateApiKey } from './security/password.js';
import { appEventTypes, getAppManifest, listAppManifests, newWebhookSalt, signAppTicket, verifyAppTicket, webhookSecret, type AppManifest } from './apps.js';
import { assertNotSampleTenant, defineAction, mountActions, sameTx, type ActionTx, type AnyActionDef } from './actions.js';

/**
 * Options for `mountAppRoutes`; `reportedPermissions` supplies the permission list reported to an external app when it exchanges a ticket.
 * @bizcity-role CTR INT
 */
export interface AppRoutesOptions {
  /** Quyền được báo cho app ngoài lúc đổi vé (lọc từ quyền của khoá app). */
  reportedPermissions?: () => readonly string[];
}
let reportedPermissions: () => readonly string[] = () => [...PERMISSIONS, ...listModulePermissions().map((p) => p.key)];

const need = (key: string): AppManifest => {
  const m = getAppManifest(key);
  if (!m) throw Errors.notFound(`app "${key}" trong bản cài này`);
  return m;
};

const lockInstallation = (trx: Db, tenantId: string, key: string) =>
  trx.selectFrom('app_installations').selectAll().where('tenant_id', '=', tenantId).where('app_key', '=', key).forUpdate().executeTakeFirst();

/** Cấp khoá mới cho app (khoá cũ còn hiệu lực thì thu hồi trước). */
async function issueKey(trx: Db, tenantId: string, m: AppManifest) {
  await trx.updateTable('api_keys').set({ revoked_at: new Date() })
    .where('tenant_id', '=', tenantId).where('app_key', '=', m.key).where('revoked_at', 'is', null).execute();
  const k = generateApiKey();
  const row = await trx.insertInto('api_keys')
    .values({ tenant_id: tenantId, name: `App ${m.label}`, key_prefix: k.prefix, key_hash: k.hash, scopes: [], app_key: m.key })
    .returning('id').executeTakeFirstOrThrow();
  return { id: row.id, key: k.key, prefix: k.prefix };
}

const secretsOut = (tenantId: string, m: AppManifest, salt: string, key: { key: string; prefix: string }) => ({
  apiKey: key.key, keyPrefix: key.prefix,
  webhookSecret: m.app.webhook?.url ? webhookSecret(tenantId, m.key, salt) : null,
});

/**
 * Service for per-tenant app installations: list manifests with connection status, install, enable/disable, accept scope changes, rotate keys, and issue/exchange one-time iframe tickets.
 * @bizcity-role INT DAT
 */
export const appInstallations = {
  /** App cài trong bản này + trạng thái kết nối của đơn vị. */
  async list(auth: AuthContext) {
    const rows = await db.selectFrom('app_installations').selectAll().where('tenant_id', '=', auth.tenantId).execute();
    return listAppManifests().map((m) => {
      const r = rows.find((x) => x.app_key === m.key);
      return {
        key: m.key, id: m.id, label: m.label, description: m.description, version: m.version, icon: m.ui?.icon ?? null,
        scopes: m.app.scopes ?? [], events: appEventTypes(m), webhook: Boolean(m.app.webhook?.url),
        ui: m.ui?.origin ? { origin: m.ui.origin, entry: m.ui.entry ?? '/' } : null,
        installation: r ? {
          status: r.status, appVersion: r.app_version, permissions: r.permissions, events: r.events, installedAt: r.installed_at,
          // Manifest đổi phạm vi so với lúc chủ đơn vị đồng ý → cần đồng ý lại (update) mới có hiệu lực.
          scopeChanged: r.app_version !== m.version || [...r.permissions].sort().join() !== [...(m.app.scopes ?? [])].sort().join()
            || [...r.events].sort().join() !== appEventTypes(m).sort().join(),
        } : null,
      };
    });
  },

  /** Kết nối app: đồng ý phạm vi trong manifest, nhận khoá API + bí mật webhook (một lần). */
  async install(auth: AuthContext, key: string) {
    return db.transaction().execute((trx) => appInstallations.installIn(trx, auth, key));
  },

  // [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): bản *In chạy trong giao dịch của action (defineAction); bản cũ giữ chữ ký, tự mở giao dịch
  async installIn(trx: ActionTx, auth: AuthContext, key: string) {
    const m = need(key);
    return sameTx(trx, async (trx) => {
      const cur = await lockInstallation(trx, auth.tenantId, key);
      if (cur) throw Errors.conflict(cur.status === 'active' ? `App ${m.label} đã kết nối với đơn vị này` : `App ${m.label} đã kết nối nhưng đang tắt — bật lại thay vì kết nối mới`);
      const salt = newWebhookSalt();
      const permissions = m.app.scopes ?? [];
      const events = appEventTypes(m);
      await trx.insertInto('app_installations').values({
        tenant_id: auth.tenantId, app_key: key, app_version: m.version, permissions, events, webhook_salt: salt, installed_by: auth.actor,
      }).execute();
      const k = await issueKey(trx, auth.tenantId, m);
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'app.install', objectType: 'app', objectId: key, after: { version: m.version, permissions, events, apiKeyId: k.id } });
      return { key, permissions, events, ...secretsOut(auth.tenantId, m, salt, k) };
    });
  },

  /** Bật / tắt kết nối. Tắt: khoá app bị từ chối, webhook ngừng; dữ liệu và bút toán app đã nộp giữ nguyên. */
  async setStatus(auth: AuthContext, key: string, status: 'active' | 'disabled') {
    return db.transaction().execute((trx) => appInstallations.setStatusIn(trx, auth, key, status));
  },

  // [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): bản *In chạy trong giao dịch của action (defineAction); bản cũ giữ chữ ký, tự mở giao dịch
  async setStatusIn(trx: ActionTx, auth: AuthContext, key: string, status: 'active' | 'disabled') {
    need(key);
    return sameTx(trx, async (trx) => {
      const cur = await lockInstallation(trx, auth.tenantId, key);
      if (!cur) throw Errors.notFound(`kết nối app "${key}" của đơn vị`);
      if (cur.status === status) return { key, status, changed: false };
      await trx.updateTable('app_installations').set({ status, updated_by: auth.actor, updated_at: new Date() })
        .where('tenant_id', '=', auth.tenantId).where('app_key', '=', key).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: status === 'active' ? 'app.enable' : 'app.disable', objectType: 'app', objectId: key, before: { status: cur.status }, after: { status } });
      return { key, status, changed: true };
    });
  },

  /** Đồng ý phạm vi mới của manifest (app nâng cấp xin thêm / bớt quyền, sự kiện). Không đổi khoá. */
  async updateScope(auth: AuthContext, key: string) {
    return db.transaction().execute((trx) => appInstallations.updateScopeIn(trx, auth, key));
  },

  // [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): bản *In chạy trong giao dịch của action (defineAction); bản cũ giữ chữ ký, tự mở giao dịch
  async updateScopeIn(trx: ActionTx, auth: AuthContext, key: string) {
    const m = need(key);
    return sameTx(trx, async (trx) => {
      const cur = await lockInstallation(trx, auth.tenantId, key);
      if (!cur) throw Errors.notFound(`kết nối app "${key}" của đơn vị`);
      const after = { version: m.version, permissions: m.app.scopes ?? [], events: appEventTypes(m) };
      await trx.updateTable('app_installations').set({ app_version: after.version, permissions: after.permissions, events: after.events, updated_by: auth.actor, updated_at: new Date() })
        .where('tenant_id', '=', auth.tenantId).where('app_key', '=', key).execute();
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'app.scope', objectType: 'app', objectId: key, before: { version: cur.app_version, permissions: cur.permissions, events: cur.events }, after });
      return { key, ...after };
    });
  },

  /** Xoay khoá: thu hồi khoá API cũ, cấp khoá mới + bí mật webhook mới (một lần). */
  async rotate(auth: AuthContext, key: string) {
    return db.transaction().execute((trx) => appInstallations.rotateIn(trx, auth, key));
  },

  // [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): bản *In chạy trong giao dịch của action (defineAction); bản cũ giữ chữ ký, tự mở giao dịch
  async rotateIn(trx: ActionTx, auth: AuthContext, key: string) {
    const m = need(key);
    return sameTx(trx, async (trx) => {
      const cur = await lockInstallation(trx, auth.tenantId, key);
      if (!cur) throw Errors.notFound(`kết nối app "${key}" của đơn vị`);
      const salt = newWebhookSalt();
      await trx.updateTable('app_installations').set({ webhook_salt: salt, updated_by: auth.actor, updated_at: new Date() })
        .where('tenant_id', '=', auth.tenantId).where('app_key', '=', key).execute();
      const k = await issueKey(trx, auth.tenantId, m);
      await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'app.rotate', objectType: 'app', objectId: key, after: { apiKeyId: k.id } });
      return { key, ...secretsOut(auth.tenantId, m, salt, k) };
    });
  },

  /** Vé iframe cho người dùng đang đăng nhập (≤ 5 phút). Giao diện chuyển vé cho iframe qua postMessage, không qua URL. */
  async ticket(auth: AuthContext, key: string) {
    const m = need(key);
    if (auth.kind !== 'user') throw Errors.forbidden('Vé iframe chỉ cấp cho người dùng đăng nhập giao diện');
    if (!m.ui?.origin) throw Errors.validation(`App ${m.label} không có giao diện nhúng (ui.origin)`);
    const inst = await db.selectFrom('app_installations').select('status').where('tenant_id', '=', auth.tenantId).where('app_key', '=', key).executeTakeFirst();
    if (inst?.status !== 'active') throw Errors.moduleDisabled(key);
    const t = await signAppTicket({ tenantId: auth.tenantId, app: key, userId: auth.actor.replace(/^user:/, ''), name: auth.actorName, role: auth.role ?? '' });
    return { ...t, origin: m.ui.origin, url: `${m.ui.origin}${m.ui.entry ?? '/'}` };
  },

  /** App (bằng khoá của nó) đổi vé lấy ngữ cảnh: đơn vị, người dùng đang mở iframe, phạm vi của app. */
  async exchange(auth: AuthContext, ticket: string) {
    if (!auth.app) throw Errors.forbidden('Chỉ khoá API của app đổi được vé iframe');
    const c = await verifyAppTicket(ticket);
    if (!c) throw Errors.unauthorized('Vé không hợp lệ hoặc đã hết hạn');
    if (c.app !== auth.app || c.tenantId !== auth.tenantId) throw Errors.forbidden('Vé không cấp cho app / đơn vị này');
    const user = await db.selectFrom('users').select(['id', 'full_name', 'role', 'is_active']).where('tenant_id', '=', c.tenantId).where('id', '=', c.userId).executeTakeFirst();
    if (!user?.is_active) throw Errors.unauthorized('Người dùng của vé không còn hoạt động');
    const tenant = await db.selectFrom('tenants').select(['id', 'code', 'name']).where('id', '=', c.tenantId).executeTakeFirstOrThrow();
    return {
      app: auth.app,
      tenant: { id: String(tenant.id), code: tenant.code, name: tenant.name },
      user: { id: String(user.id), name: user.full_name, role: user.role },
      // [2026-11-09 05:20 PM kiennt] PHASE-028 — giai đoạn 3.1: chỉ báo quyền Core app được cấp (như trước) — quyền chứng từ chi tiết được documents:write kéo theo là chi tiết thi hành, không đổi hợp đồng của app
      permissions: [...auth.permissions].filter((p) => reportedPermissions().includes(p)).sort(),
    };
  },
};

const tags = ['App ngoài tiến trình'];
const keyParam = z.object({ key: z.string().regex(/^[a-z][a-z0-9-]*$/, 'Khoá app sai khuôn') });

/**
 * Register the app routes on Fastify: GET /api/v1/apps, iframe ticket issue and exchange endpoints, and mount `APP_ACTIONS`.
 * @bizcity-role INT RNT
 */
export async function mountAppRoutes(app: FastifyInstance, opts: AppRoutesOptions = {}): Promise<void> {
  if (opts.reportedPermissions) reportedPermissions = opts.reportedPermissions;
  const r = app.withTypeProvider<ZodTypeProvider>();
  const admin = requirePermission('users:write');

  // Mọi người dùng của đơn vị (menu Tiện ích dựng từ danh sách này); nút quản trị kiểm users:write riêng.
  r.get('/api/v1/apps', { preHandler: requireAuthenticated(), schema: { tags, summary: 'App ngoài tiến trình cài trong bản này và trạng thái kết nối của đơn vị' }, handler: async (req) => ok(await appInstallations.list(authOf(req))) });
  // @bizcity-route: vé một lần cho ứng dụng nhúng (đổi phiên), không ghi dữ liệu nghiệp vụ
  r.post('/api/v1/apps/:key/ticket', {
    preHandler: requireUser(), schema: { tags, summary: 'Vé iframe ngắn hạn cho người dùng đang đăng nhập', params: keyParam },
    handler: async (req) => ok(await appInstallations.ticket(authOf(req), req.params.key)),
  });
  // Chỉ khoá app (appInstallations.exchange kiểm auth.app); không cần quyền Core nào vì chỉ trả ngữ cảnh của vé app đó giữ.
  // @bizcity-route: công khai — đổi vé một lần lấy phiên của ứng dụng
  r.post('/api/v1/apps/ticket/exchange', {
    preHandler: requireAuthenticated(), schema: { tags, summary: 'App đổi vé iframe lấy ngữ cảnh (gọi bằng khoá API của app)', body: z.object({ ticket: z.string().min(20).max(4096) }) },
    handler: async (req) => ok(await appInstallations.exchange(authOf(req), req.body.ticket)),
  });
  mountActions(app, [...APP_ACTIONS]);
}

// [2026-11-03 04:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W6 đợt 3 (SC-ACT-1): route ghi qua defineAction — quyền, kiểm input, idempotency, giao dịch, bằng chứng do runtime; đường dẫn / thân yêu cầu / mã 201 như cũ.
// Mã cũ trong handler chạy trong giao dịch của action (sameTx); service tự mở giao dịch có bản *In.
const anyOut = z.custom<object>((v) => typeof v === 'object' && v !== null);

/**
 * Write actions for out-of-process app connections: `core.app.install`, `enable`, `disable`, `scope` (accept new manifest scopes) and `rotate` (new API key and webhook secret).
 * @bizcity-role INT GRD
 */
export const APP_ACTIONS: readonly AnyActionDef[] = [
  defineAction({
    id: 'core.app.install', title: 'Kết nối app với đơn vị (khoá API và bí mật webhook chỉ trả về một lần)', tags,
    permission: 'users:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
    input: keyParam, output: anyOut,
    expose: { http: { method: 'POST', path: '/api/v1/apps/:key/install', status: 201 }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'app', objectId: (i) => String(i.key) },
    // [2026-11-17 11:21 AM Johnny Chu - Chu Hoàng Anh] PHASE-036 — S036-7 (T036-4): đơn vị mẫu không kết nối app ngoài (không có app thì webhook không nhận sự kiện của đơn vị mẫu)
    handler: async (ctx, input) => { await assertNotSampleTenant(ctx.data.tx, ctx.tenant.id, 'kết nối ứng dụng ngoài'); return appInstallations.installIn(ctx.data.tx, ctx.legacyAuth, input.key); },
  }),
  defineAction({
    id: 'core.app.enable', title: 'Bật lại kết nối app', tags,
    permission: 'users:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
    input: keyParam, output: anyOut,
    expose: { http: { method: 'POST', path: '/api/v1/apps/:key/enable' }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'app', objectId: (i) => String(i.key) },
    handler: async (ctx, input) => { await assertNotSampleTenant(ctx.data.tx, ctx.tenant.id, 'kết nối ứng dụng ngoài'); return appInstallations.setStatusIn(ctx.data.tx, ctx.legacyAuth, input.key, 'active'); },
  }),
  defineAction({
    id: 'core.app.disable', title: 'Tắt kết nối app: khoá bị từ chối, webhook ngừng; dữ liệu và bút toán giữ nguyên', tags,
    permission: 'users:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
    input: keyParam, output: anyOut,
    expose: { http: { method: 'POST', path: '/api/v1/apps/:key/disable' }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'app', objectId: (i) => String(i.key) },
    handler: (ctx, input) => appInstallations.setStatusIn(ctx.data.tx, ctx.legacyAuth, input.key, 'disabled'),
  }),
  defineAction({
    id: 'core.app.scope', title: 'Đồng ý phạm vi quyền / sự kiện mới trong manifest app', tags,
    permission: 'users:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
    input: keyParam, output: anyOut,
    expose: { http: { method: 'POST', path: '/api/v1/apps/:key/scope' }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'app', objectId: (i) => String(i.key) },
    handler: (ctx, input) => appInstallations.updateScopeIn(ctx.data.tx, ctx.legacyAuth, input.key),
  }),
  defineAction({
    id: 'core.app.rotate', title: 'Xoay khoá API và bí mật webhook của app (trả về một lần)', tags,
    permission: 'users:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
    input: keyParam, output: anyOut,
    expose: { http: { method: 'POST', path: '/api/v1/apps/:key/rotate' }, mcp: false, ai: 'deny' },
    evidence: { objectType: 'app', objectId: (i) => String(i.key) },
    handler: (ctx, input) => appInstallations.rotateIn(ctx.data.tx, ctx.legacyAuth, input.key),
  }),
];
