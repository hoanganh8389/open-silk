// @bizcity-layer P ui-kit/print
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:32 PM Johnny Chu - Chu Hoàng Anh] S046-14 — lượt C app mỏng: hồ sơ in + cấu hình mẫu in rút từ open-ketoan
//   (apps/api/src/modules/print-templates/print-profile.routes.ts — mã gốc đóng góp của Nguyễn Văn Thủy 2026-11-11; print-template.routes.ts),
//   cùng mã action, cùng đường, cùng quyền; bảng print_profiles / print_template_settings do lõi tạo (0024).
//   Phần theo app đi qua PrintOptions (lõi không viết cứng nghiệp vụ — R-VAI):
//     profile   khuôn hồ sơ in (chức danh người ký là chữ nghiệp vụ) + cách gộp lớp + cách lược phần rỗng; mặc định: đối tượng JSON tự do, gộp nông.
//     branch    tra chi nhánh theo mã (bảng chi nhánh thuộc app): trả { code, parent } hoặc null; mặc định không có chi nhánh nào.
/**
 * Hồ sơ in (print_profiles): thông tin đơn vị trên bản in, theo lớp mặc định ← cả đơn vị ← chi nhánh cha ← chi nhánh.
 *   GET    /api/v1/print-profile?branchCode=   hồ sơ áp tại chi nhánh + các lớp đã lưu
 *   PUT    /api/v1/print-profile               core.print-profile.save    (settings:write)
 *   DELETE /api/v1/print-profile?branchCode=   core.print-profile.delete  (settings:write)
 * Cấu hình mẫu in (print_template_settings): bố cục mẫu nằm trong code giao diện của app; bảng chỉ lưu phần khác mặc định.
 *   GET    /api/v1/print-templates/effective?branchCode=   các dòng áp cho người đang dùng (người dùng, chi nhánh + cha, cả đơn vị)
 *   GET    /api/v1/print-templates/settings?scope=&scopeRef=&screen=
 *   PUT    /api/v1/print-templates/settings                thêm / sửa một dòng; đặt mặc định thì bỏ mặc định mẫu khác cùng màn, cùng phạm vi
 *   DELETE /api/v1/print-templates/settings?templateCode=&scope=&scopeRef=
 * Quyền mẫu in: phạm vi người dùng của chính mình — mọi người đã đăng nhập; đơn vị / chi nhánh / người khác — settings:write.
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { db, type Db } from '../db/client.js';
import { authOf, requireAuthenticated, requireUser, type AuthContext } from './auth.js';
import { Errors } from './errors.js';
import { ok } from './http.js';
import { writeAudit } from './audit.js';
import { defineAction, mountActions, type AnyActionDef } from './actions.js';

// ---------------------------------------------------------------- hợp đồng mẫu in (chung, không chữ nghiệp vụ)
/**
 * Levels at which a print template setting can apply: `tenant`, `branch` or `user`.
 * @bizcity-role CTR UIX
 */
export const PRINT_SCOPES = ['tenant', 'branch', 'user'] as const;
/**
 * Print setting scope, one of `PRINT_SCOPES`.
 * @bizcity-role CTR UIX
 */
export type PrintScope = (typeof PRINT_SCOPES)[number];
/**
 * Supported print paper formats: `A4`, `A4L`, `A5L`, `A5`, `roll80` and `label`.
 * @bizcity-role CTR UIX
 */
export const PRINT_PAPERS = ['A4', 'A4L', 'A5L', 'A5', 'roll80', 'label'] as const;

/**
 * Mã mẫu cố định: mã màn + ":" + mã mẫu, vd BH10:a5.
 * @bizcity-role CTR GRD
 */
export const printTemplateCode = z.string().trim().regex(/^[A-Za-z0-9]+:[a-z0-9-]+$/, 'Mã mẫu dạng MÃMÀN:mã-mẫu');

/**
 * Zod schema for print overrides: optional title, copies (1-5), paper, signature blocks, form note and footer, with length limits.
 * @bizcity-role CTR GRD UIX
 */
export const printOverridesSchema = z.object({
  title: z.string().trim().max(120).optional(),
  copies: z.number().int().min(1).max(5).optional(),
  paper: z.enum(PRINT_PAPERS).optional(),
  signs: z.array(z.object({ title: z.string().trim().min(1).max(60), note: z.string().trim().max(60).optional(), name: z.string().trim().max(80).optional() })).max(8).optional(),
  formNote: z.string().trim().max(200).optional(),
  footer: z.string().trim().max(500).optional(),
  showLogo: z.boolean().optional(),
}).strict();
/**
 * Per-template print overrides (title, copies, paper, signature blocks, form note, footer), inferred from `printOverridesSchema`.
 * @bizcity-role CTR UIX
 */
export type PrintOverrides = z.infer<typeof printOverridesSchema>;

/**
 * Zod schema for a print template setting: template code, scope and scope ref, enabled and default flags, and overrides.
 * @bizcity-role CTR GRD UIX
 */
export const printSettingInputSchema = z.object({
  templateCode: printTemplateCode,
  scope: z.enum(PRINT_SCOPES),
  scopeRef: z.string().trim().max(64).default(''),
  isEnabled: z.boolean().default(true),
  isDefault: z.boolean().default(false),
  overrides: printOverridesSchema.prefault({}),
});
/**
 * Print template setting input (template code, scope and scope ref, enabled/default flags, overrides), inferred from `printSettingInputSchema`.
 * @bizcity-role CTR UIX
 */
export type PrintSettingInput = z.infer<typeof printSettingInputSchema>;
/**
 * Stored print template setting: the validated input plus id, last updater and update time.
 * @bizcity-role CTR UIX
 */
export interface PrintSetting extends PrintSettingInput { id: string; updatedBy: string; updatedAt: string }

/**
 * Màn của một mã mẫu ("BH10:a5" → "BH10").
 * @bizcity-role FND UIX
 */
export const printScreenOf = (templateCode: string) => templateCode.split(':')[0] ?? '';

// ---------------------------------------------------------------- tuỳ chọn của app
/**
 * Branch reference used to resolve print settings: branch code and parent branch code (or `null`).
 * @bizcity-role CTR UIX
 */
export interface PrintBranch { code: string; parent: string | null }
/**
 * App options for print routes: print profile layer schema, merge and compaction functions, and a branch lookup by code.
 * @bizcity-role CTR UIX
 */
export interface PrintOptions {
  profile?: {
    /** Khuôn một lớp hồ sơ (phần khác mặc định). Mặc định: đối tượng JSON tự do. */
    schema?: z.ZodType<object>;
    /** Gộp các lớp (lớp sau thắng) thành hồ sơ áp dụng. Mặc định: gộp nông. */
    merge?: (...layers: (object | undefined)[]) => unknown;
    /** Lược phần rỗng trước khi lưu. Mặc định: giữ nguyên. */
    compact?: (p: object) => object;
  };
  /** Tra chi nhánh theo mã trong đơn vị (bảng chi nhánh của app). Mặc định: không có chi nhánh. */
  branch?: (trx: Db, tenantId: string, code: string) => Promise<PrintBranch | null>;
}

const branchQ = z.object({ branchCode: z.string().trim().max(64).default('') });
const tags = ['Mẫu in'];
const shallowMerge = (...layers: (object | undefined)[]) => Object.assign({}, ...layers.filter(Boolean));
const noBranch = async () => null;

type Ctx = Parameters<AnyActionDef['handler']>[0];
const actorName = (ctx: Ctx) => ctx.legacyAuth.actorName || ctx.legacyAuth.actor;

/**
 * Hai action ghi hồ sơ in: `core.print-profile.save`, `core.print-profile.delete`.
 * @bizcity-role UIX
 */
export function printProfileActions(o: PrintOptions = {}): AnyActionDef[] {
  const schema = o.profile?.schema ?? z.record(z.string(), z.unknown());
  const compact = o.profile?.compact ?? ((p: object) => p);
  const branch = o.branch ?? noBranch;
  return [
    defineAction({
      id: 'core.print-profile.save', title: 'Ghi hồ sơ in của cả đơn vị hoặc một chi nhánh', tags,
      permission: 'settings:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
      input: z.object({ branchCode: z.string().trim().max(64).default(''), profile: schema }), output: z.any(),
      expose: { http: { method: 'PUT', path: '/api/v1/print-profile' }, mcp: false, ai: 'deny' },
      evidence: { objectType: 'print_profile', objectId: (i) => i.branchCode || 'tenant' },
      handler: async (ctx, input) => {
        const trx = ctx.data.tx as unknown as Db;
        const auth = ctx.legacyAuth;
        const { branchCode } = input;
        if (branchCode && !(await branch(trx, auth.tenantId, branchCode))) throw Errors.validation(`Không có chi nhánh ${branchCode}`);
        const profile = compact(input.profile as object);
        await trx.insertInto('print_profiles').values({ tenant_id: auth.tenantId, branch_code: branchCode, profile: JSON.stringify(profile), updated_by: actorName(ctx) })
          .onConflict((oc) => oc.columns(['tenant_id', 'branch_code']).doUpdateSet({ profile: JSON.stringify(profile), updated_by: actorName(ctx), updated_at: new Date() }))
          .execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'print_profile.update', objectType: 'print_profile', objectId: branchCode || 'tenant', after: profile });
        return { branchCode, profile };
      },
    }),
    defineAction({
      id: 'core.print-profile.delete', title: 'Bỏ hồ sơ in riêng của một chi nhánh (về theo cả đơn vị)', tags,
      permission: 'settings:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
      input: branchQ, output: z.any(),
      expose: { http: { method: 'DELETE', path: '/api/v1/print-profile', query: branchQ }, mcp: false, ai: 'deny' },
      evidence: { objectType: 'print_profile', objectId: (i) => i.branchCode || 'tenant' },
      handler: async (ctx, input) => {
        const trx = ctx.data.tx as unknown as Db;
        const auth = ctx.legacyAuth;
        if (!input.branchCode) throw Errors.validation('Chỉ bỏ được hồ sơ riêng của chi nhánh');
        await trx.deleteFrom('print_profiles').where('tenant_id', '=', auth.tenantId).where('branch_code', '=', input.branchCode).execute();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'print_profile.delete', objectType: 'print_profile', objectId: input.branchCode });
        return { branchCode: input.branchCode };
      },
    }),
  ] as AnyActionDef[];
}

// ---------------------------------------------------------------- mẫu in
const selfId = (auth: AuthContext) => (auth.kind === 'user' ? auth.actor.replace(/^user:/, '') : '');

/** Phạm vi đơn vị / chi nhánh / người khác cần quyền cấu hình; người dùng tự đặt cho mình thì được. */
function checkWrite(auth: AuthContext, scope: string, scopeRef: string) {
  if (scope === 'user' && scopeRef && scopeRef === selfId(auth)) return;
  if (!auth.permissions.has('settings:write')) throw Errors.forbidden('Cần quyền cấu hình hệ thống để đặt mẫu in cho cả đơn vị, chi nhánh hoặc người khác.');
}

function checkScope(scope: string, scopeRef: string) {
  if (scope === 'tenant' && scopeRef) throw Errors.validation('Phạm vi cả đơn vị không có mã chi nhánh / người dùng');
  if (scope !== 'tenant' && !scopeRef) throw Errors.validation(scope === 'branch' ? 'Chưa chọn chi nhánh' : 'Chưa chọn người dùng');
}

type Row = { id: string; template_code: string; scope: string; scope_ref: string; is_enabled: boolean; is_default: boolean; overrides: unknown; updated_by: string; updated_at: Date };
const dto = (r: Row): PrintSetting => ({
  id: String(r.id), templateCode: r.template_code, scope: r.scope as PrintSetting['scope'], scopeRef: r.scope_ref, isEnabled: r.is_enabled, isDefault: r.is_default,
  overrides: (r.overrides ?? {}) as PrintSetting['overrides'], updatedBy: r.updated_by, updatedAt: new Date(r.updated_at).toISOString(),
});
const COLS = ['id', 'template_code', 'scope', 'scope_ref', 'is_enabled', 'is_default', 'overrides', 'updated_by', 'updated_at'] as const;
const scopeKey = z.object({ templateCode: printTemplateCode, scope: z.enum(PRINT_SCOPES), scopeRef: z.string().trim().max(64).default('') });

/**
 * Gắn hồ sơ in + cấu hình mẫu in (route đọc, 2 action ghi hồ sơ, 2 route ghi mẫu in tự phục vụ).
 * @bizcity-role UIX
 */
// [2026-12-08 11:45 PM Johnny Chu - Chu Hoàng Anh] S046-14 — nhận bộ action tạo sẵn (cùng lý do mountHelpRoutes): const P = printProfileActions(o); mountPrintRoutes(app, o, P).
export async function mountPrintRoutes(app: FastifyInstance, o: PrintOptions = {}, actions: readonly AnyActionDef[] = printProfileActions(o)): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  const branch = o.branch ?? noBranch;
  const merge = o.profile?.merge ?? shallowMerge;

  r.get('/api/v1/print-profile', {
    preHandler: requireAuthenticated(),
    schema: { tags, summary: 'Hồ sơ in áp tại một chi nhánh (thông tin đơn vị trên bản in, người ký) và các lớp đã lưu', querystring: branchQ },
    handler: async (req) => {
      const auth = authOf(req);
      // Chuỗi chi nhánh: cha trước, chi nhánh đang in sau (lớp sau thắng).
      const chain: string[] = [];
      if (req.query.branchCode) {
        const b = await branch(db, auth.tenantId, req.query.branchCode);
        if (b) chain.push(...(b.parent ? [b.parent] : []), b.code);
      }
      const rows = await db.selectFrom('print_profiles').select(['branch_code', 'profile', 'updated_by', 'updated_at'])
        .where('tenant_id', '=', auth.tenantId).where('branch_code', 'in', ['', ...chain]).execute();
      const layer = (code: string) => rows.find((x) => x.branch_code === code)?.profile as object | undefined;
      const own = rows.find((x) => x.branch_code === req.query.branchCode);
      return ok({
        effective: merge(layer(''), ...chain.map(layer)),
        tenant: layer('') ?? {},
        branch: req.query.branchCode ? (layer(req.query.branchCode) ?? null) : null,
        updatedBy: own?.updated_by ?? null,
        updatedAt: own ? new Date(own.updated_at).toISOString() : null,
      });
    },
  });
  mountActions(app, [...actions]);

  r.get('/api/v1/print-templates/effective', {
    preHandler: requireAuthenticated(),
    schema: { tags, summary: 'Cấu hình mẫu in áp cho người đang dùng tại một chi nhánh (đơn vị, chi nhánh cha, chi nhánh, người dùng)', querystring: branchQ },
    handler: async (req) => {
      const auth = authOf(req);
      const branches: string[] = [];
      if (req.query.branchCode) {
        const b = await branch(db, auth.tenantId, req.query.branchCode);
        if (b) branches.push(b.code, ...(b.parent ? [b.parent] : []));
      }
      const me = selfId(auth);
      const rows = await db.selectFrom('print_template_settings').select(COLS).where('tenant_id', '=', auth.tenantId)
        .where((eb) => eb.or([
          eb('scope', '=', 'tenant'),
          ...(branches.length ? [eb.and([eb('scope', '=', 'branch'), eb('scope_ref', 'in', branches)])] : []),
          ...(me ? [eb.and([eb('scope', '=', 'user'), eb('scope_ref', '=', me)])] : []),
        ]))
        .orderBy('template_code').execute();
      // Thứ tự chi nhánh để giao diện xếp ưu tiên: chi nhánh trước, chi nhánh cha sau.
      return ok({ userId: me, branches, settings: rows.map((x) => dto(x as Row)) });
    },
  });

  r.get('/api/v1/print-templates/settings', {
    preHandler: requireAuthenticated(),
    schema: {
      tags, summary: 'Danh sách cấu hình mẫu in (lọc theo phạm vi, mã màn)',
      querystring: z.object({ scope: z.enum(PRINT_SCOPES).optional(), scopeRef: z.string().trim().max(64).optional(), screen: z.string().trim().max(32).optional() }),
    },
    handler: async (req) => {
      const auth = authOf(req);
      const q = req.query;
      let sel = db.selectFrom('print_template_settings').select(COLS).where('tenant_id', '=', auth.tenantId);
      if (q.scope) sel = sel.where('scope', '=', q.scope);
      if (q.scopeRef !== undefined) sel = sel.where('scope_ref', '=', q.scopeRef);
      if (q.screen) sel = sel.where('template_code', 'like', `${q.screen}:%`);
      // Người không có quyền cấu hình chỉ xem được cấu hình chung và của chính mình.
      if (!auth.permissions.has('settings:write')) sel = sel.where((eb) => eb.or([eb('scope', '!=', 'user'), eb('scope_ref', '=', selfId(auth))]));
      const rows = await sel.orderBy('template_code').orderBy('scope').orderBy('scope_ref').limit(20000).execute();
      return ok(rows.map((x) => dto(x as Row)));
    },
  });

  // @bizcity-route: tự phục vụ — người dùng tự đặt mẫu in của mình; phạm vi đơn vị cần settings:write, kiểm trong handler
  r.put('/api/v1/print-templates/settings', {
    preHandler: requireUser(),
    schema: { tags, summary: 'Thêm / sửa cấu hình một mẫu in theo phạm vi', body: printSettingInputSchema },
    handler: async (req) => {
      const auth = authOf(req);
      const b = req.body;
      checkScope(b.scope, b.scopeRef);
      checkWrite(auth, b.scope, b.scopeRef);
      if (b.scope === 'branch' && !(await branch(db, auth.tenantId, b.scopeRef))) throw Errors.validation(`Không có chi nhánh ${b.scopeRef}`);
      if (b.scope === 'user') {
        const u = /^[1-9][0-9]{0,18}$/.test(b.scopeRef)
          ? await db.selectFrom('users').select('id').where('tenant_id', '=', auth.tenantId).where('id', '=', b.scopeRef).executeTakeFirst()
          : undefined;
        if (!u) throw Errors.validation(`Không có người dùng ${b.scopeRef}`);
      }
      if (b.isDefault && !b.isEnabled) throw Errors.validation('Mẫu đã tắt thì không đặt làm mặc định được');
      const saved = await db.transaction().execute(async (trx) => {
        const before = await trx.selectFrom('print_template_settings').select(COLS).where('tenant_id', '=', auth.tenantId)
          .where('template_code', '=', b.templateCode).where('scope', '=', b.scope).where('scope_ref', '=', b.scopeRef).executeTakeFirst();
        if (b.isDefault) {
          // Mỗi màn một mẫu mặc định trong cùng phạm vi.
          await trx.updateTable('print_template_settings').set({ is_default: false, updated_by: auth.actorName, updated_at: new Date() })
            .where('tenant_id', '=', auth.tenantId).where('scope', '=', b.scope).where('scope_ref', '=', b.scopeRef)
            .where('template_code', 'like', `${printScreenOf(b.templateCode)}:%`).where('template_code', '!=', b.templateCode).where('is_default', '=', true).execute();
        }
        const row = await trx.insertInto('print_template_settings')
          .values({ tenant_id: auth.tenantId, template_code: b.templateCode, scope: b.scope, scope_ref: b.scopeRef, is_enabled: b.isEnabled, is_default: b.isDefault, overrides: JSON.stringify(b.overrides), updated_by: auth.actorName })
          .onConflict((oc) => oc.constraint('print_template_settings_uniq').doUpdateSet({ is_enabled: b.isEnabled, is_default: b.isDefault, overrides: JSON.stringify(b.overrides), updated_by: auth.actorName, updated_at: new Date() }))
          .returning(COLS).executeTakeFirstOrThrow();
        await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'settings.print-template', objectType: 'print_template', objectId: `${b.templateCode}@${b.scope}:${b.scopeRef}`, before: before ? dto(before as Row) : null, after: b });
        return row;
      });
      return ok(dto(saved as Row));
    },
  });

  // @bizcity-route: tự phục vụ — người dùng tự bỏ mẫu in của mình; phạm vi đơn vị cần settings:write, kiểm trong handler
  r.delete('/api/v1/print-templates/settings', {
    preHandler: requireUser(),
    schema: { tags, summary: 'Bỏ cấu hình một mẫu in ở một phạm vi (về như mặc định)', querystring: scopeKey },
    handler: async (req) => {
      const auth = authOf(req);
      const q = req.query;
      checkScope(q.scope, q.scopeRef);
      checkWrite(auth, q.scope, q.scopeRef);
      const removed = await db.transaction().execute(async (trx) => {
        const row = await trx.deleteFrom('print_template_settings').where('tenant_id', '=', auth.tenantId).where('template_code', '=', q.templateCode)
          .where('scope', '=', q.scope).where('scope_ref', '=', q.scopeRef).returning(COLS).executeTakeFirst();
        if (row) await writeAudit(trx, { tenantId: auth.tenantId, actor: auth.actor, action: 'settings.print-template.reset', objectType: 'print_template', objectId: `${q.templateCode}@${q.scope}:${q.scopeRef}`, before: dto(row as Row), after: null });
        return Boolean(row);
      });
      return ok({ removed });
    },
  });
}
