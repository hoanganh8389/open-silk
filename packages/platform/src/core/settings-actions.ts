// @bizcity-layer P view
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-02 08:48 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 (3) màn Cài đặt — đường HTTP của bizcity_settings@1 1.2 §2.4 ở lõi (lane I nhờ, LANES 2026-12-02):
//   core.settings.values   GET  /api/v1/settings/values             (đăng nhập) mọi khoá có valueType: nhãn, lớp, phạm vi, kiểu, mặc định, quyền ghi,
//                                                                    căn cứ, nơi dùng, giá trị hiện hành ở phạm vi đơn vị + nguồn, ghi được không, configVersion
//   core.settings.get      GET  /api/v1/settings/values/:key        giá trị hiệu lực theo ?branchId&userId&date&scope.<bậc> + nguồn (userId người khác ⇒ settings:write)
//   core.settings.history  GET  /api/v1/settings/values/:key/history mọi phiên bản (người, lúc, lý do, hiệu lực, phạm vi, căn cứ)
//   core.settings.set      PUT  /api/v1/settings/values/:key        ghi một phiên bản (settings:write + quyền riêng của khoá); ai: deny, mcp: false
// [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview —
//   core.settings.overview GET  /api/v1/settings/overview           (1.2) MỌI khoá của sổ cho màn tổng quan: lớp, nhóm, phạm vi, nơi lưu, có phiên bản không,
//                                                                    giá trị hiện hành (chỉ khoá có valueType và không phải bí mật), số phiên bản, thay đổi gần nhất,
//                                                                    bản sắp hiệu lực, căn cứ đang áp (phiên bản / sổ / thiếu), nơi dùng, sức khoẻ cấu hình.
//                                                                    Cùng khuôn với open-ketoan settings-overview.routes.ts (S030-39); nhóm = miền của khoá.
// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — cho open-ketoan bỏ route cài đặt riêng:
//   core.settings.impact   GET  /api/v1/settings/values/:key/impact  xem trước tác động một lần đổi (settingImpact; settings:write; không ghi, không chặn)
//   core.settings.get / values nhận `scope` + `scopeId` (bậc nền hoặc bậc app khai, vd accounting_unit — app chuyển ?accountingUnitId=12 thành ?scope=accounting_unit&scopeId=12)
//   nhóm ở values / overview theo registerSettingsGroups (app khai), không thì miền của khoá
// Một đường đọc (getSetting), một đường ghi (setSetting) — action chỉ là cửa HTTP. Khoá chưa có valueType (có bí mật / lưu riêng) không bao giờ hiện giá trị ở đây.
// App gắn: mountActions(app, SETTINGS_ACTIONS) — lõi không tự mở đường.
import { z } from 'zod';
import { defineAction, type AnyActionDef } from './actions.js';
import type { Db } from '../db/client.js';
import { Errors } from './errors.js';
import { sql } from 'kysely';
import { addDays, verifySeals, vnToday } from './evidence-export.js';
import { getSetting, setSetting, settingGroupOf, settingHistory, settingImpact, settingScopeKeys, settingsRegistry, settingsToday, type SettingBasis, type SettingEntry, type SettingRead, type SettingScope } from './settings.js';

const Key = z.string().regex(/^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/, 'khoá dạng bizcity.<miền>.<tên>');
const DateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ngày dạng YYYY-MM-DD');
const Basis = z.object({ doc: z.string(), article: z.string().optional(), clause: z.string().optional(), point: z.string().optional(), url: z.string().optional(), effectiveFrom: z.string().optional() });
const Source = z.union([z.object({ scope: z.string(), scopeId: z.string(), validFrom: z.string(), version: z.number() }), z.literal('legacy'), z.literal('default')]);
const Read = z.object({ key: z.string(), value: z.unknown(), source: Source, configVersion: z.number(), basis: Basis.nullable().optional() });
const Item = z.object({
  key: z.string(), label: z.string(), group: z.string(), owner: z.string(), class: z.enum(['A', 'B', 'C']).nullable(), scopes: z.array(z.string()),
  valueType: z.string(), default: z.string().nullable(), permission: z.string().nullable(), basis: Basis.nullable(),
  usedBy: z.array(z.object({ kind: z.string(), ref: z.string() })), value: z.unknown(), source: Source, canWrite: z.boolean(),
});

/** Nhóm = theo app khai (registerSettingsGroups), không thì miền của khoá (`bizcity.<miền>.…`, khoá app `<app>.<miền>.…`). Nhãn: `label` của mục sổ nếu có, không thì chính khoá. */
// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — nhóm qua settingGroupOf (app khai được)
const groupOf = (e: SettingEntry): string => settingGroupOf(e.key, e);
const labelOf = (e: SettingEntry): string => (e as SettingEntry & { label?: string }).label ?? e.key;
const userIdOf = (actorId: string): string | undefined => /^user:(\d+)$/.exec(actorId)?.[1];
const canWriteKey = (can: (p: string) => boolean, e: SettingEntry): boolean => can('settings:write') && (!e.permission || can(e.permission));
// [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — khoá có tên kiểu bí mật: không bao giờ trả giá trị, kể cả khi có valueType (D030-13; cùng luật open-ketoan isSecretKey)
/**
 * Return true when a setting key has a segment such as `connections`, `secret`, `password`, `token` or `apikey`, marking its value as secret.
 * @bizcity-role GRD
 */
export const isSecretSettingKey = (key: string): boolean => /(^|\.)(connections|secret|password|token|apikey|api_key)(\.|$)/i.test(key);
/**
 * Số ngày tính "đổi gần đây" ở sức khoẻ cấu hình.
 * @bizcity-role TRS
 */
export const SETTINGS_RECENT_DAYS = 30;
// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — `scope` + `scopeId` phẳng (chuỗi truy vấn không chở được `scopes` lồng): bậc phải có trong thang; user người khác ⇒ settings:write
const ScopeKey = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/);
const ScopeId = z.string().regex(/^\d+$/, 'định danh số');
function readScope(can: (p: string) => boolean, self: string | undefined, i: { branchId?: string; userId?: string; date?: string; scopes?: Record<string, string>; scope?: string; scopeId?: string }): SettingScope {
  const extra: Record<string, string> = { ...(i.scopes ?? {}) };
  let branchId = i.branchId; let userId = i.userId;
  if (i.scope !== undefined && i.scope !== 'tenant') {
    if (!settingScopeKeys().includes(i.scope)) throw Errors.validation(`Bậc cài đặt "${i.scope}" chưa có (có: ${settingScopeKeys().join(', ')})`, { field: 'scope' });
    if (i.scopeId === undefined) throw Errors.validation(`Bậc ${i.scope} cần scopeId`, { field: 'scopeId' });
    if (i.scope === 'branch') branchId = i.scopeId; else if (i.scope === 'user') userId = i.scopeId; else extra[i.scope] = i.scopeId;
  } else if (i.scopeId !== undefined && i.scope === undefined) throw Errors.validation('scopeId cần đi cùng scope', { field: 'scope' });
  if (userId !== undefined && userId !== self && !can('settings:write')) throw Errors.forbidden('Xem cài đặt của người khác cần quyền settings:write');
  const user = userId ?? self;
  return { ...(branchId ? { branchId } : {}), ...(user ? { userId: user } : {}), ...(i.date ? { date: i.date } : {}), ...(Object.keys(extra).length ? { scopes: extra } : {}) };
}
const asRead = (r: SettingRead) => ({ key: r.key, value: r.value, source: r.source, configVersion: r.configVersion, basis: r.basis ?? null });

/**
 * Action `core.settings.values` (GET /api/v1/settings/values): list setting keys and their current values for an optional scope, with the config version.
 * @bizcity-role DAT
 */
export const settingsValuesAction = defineAction({
  id: 'core.settings.values', title: 'Cài đặt: các khoá và giá trị hiện hành', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  // [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — giá trị hiện hành đọc ở phạm vi cho trước (không cho ⇒ phạm vi đơn vị như trước)
  input: z.object({ scope: ScopeKey.optional(), scopeId: ScopeId.optional() }),
  output: z.object({ items: z.array(Item), configVersion: z.number() }),
  expose: { http: { method: 'GET', path: '/api/v1/settings/values' }, mcp: true, ai: 'read' },
  async handler(ctx, input) {
    const tx = ctx.data.tx as Db;
    const scoped = input.scope !== undefined || input.scopeId !== undefined;
    const scope: SettingScope = scoped ? readScope((p) => ctx.can(p as never), undefined, input) : {};
    // [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — bỏ cả khoá có tên kiểu bí mật (trước đây chỉ lọc theo valueType)
    const entries = [...settingsRegistry().values()].filter((e) => !!e.valueType && !isSecretSettingKey(e.key)).sort((a, b) => a.key.localeCompare(b.key));
    const items = [];
    let configVersion = 0;
    for (const e of entries) {
      const r = await getSetting(tx, ctx.tenant.id, e.key, scope);
      configVersion = r.configVersion;
      items.push({
        key: e.key, label: labelOf(e), group: groupOf(e), owner: e.owner, class: e.class ?? null, scopes: [...e.scopes], valueType: e.valueType!,
        default: e.default ?? null, permission: e.permission ?? null, basis: e.basis ?? null, usedBy: [...(e.usedBy ?? [])],
        value: r.value, source: r.source, canWrite: canWriteKey((p) => ctx.can(p as never), e),
      });
    }
    return { items, configVersion };
  },
});

/**
 * Action `core.settings.get` (GET /api/v1/settings/values/:key): resolve the effective value of one setting key for an optional branch, user, date or custom scopes.
 * @bizcity-role DAT
 */
export const settingsGetAction = defineAction({
  id: 'core.settings.get', title: 'Cài đặt: giá trị hiệu lực của một khoá', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ key: Key, branchId: z.string().regex(/^\d+$/).optional(), userId: z.string().regex(/^\d+$/).optional(), date: DateStr.optional(),
    scopes: z.record(z.string().regex(/^[a-z][a-z0-9_]{0,39}$/), z.string().regex(/^\d+$/)).optional(),
    // [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — bậc phẳng cho chuỗi truy vấn
    scope: ScopeKey.optional(), scopeId: ScopeId.optional() }),
  output: Read,
  expose: { http: { method: 'GET', path: '/api/v1/settings/values/:key' }, mcp: true, ai: 'read' },
  async handler(ctx, { key, ...input }) {
    const e = settingsRegistry().get(key);
    // [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — khoá bí mật không đọc qua đường chung
    if (!e || !e.valueType || isSecretSettingKey(key)) throw Errors.notFound(`khoá cài đặt "${key}" (hoặc khoá không đọc qua đường chung)`);
    const scope = readScope((p) => ctx.can(p as never), userIdOf(ctx.actor.id), input);
    return asRead(await getSetting(ctx.data.tx as Db, ctx.tenant.id, key, scope));
  },
});

/**
 * Action `core.settings.history`: list every stored version of one setting key with scope, value, valid-from date, version, reason and basis.
 * @bizcity-role DAT TRS
 */
export const settingsHistoryAction = defineAction({
  id: 'core.settings.history', title: 'Cài đặt: lịch sử phiên bản của một khoá', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({ key: Key }),
  output: z.object({ items: z.array(z.object({ scope: z.string(), scopeId: z.string(), value: z.unknown(), validFrom: z.string(), version: z.number(), reason: z.string().nullable(), basis: Basis.nullable(), by: z.string(), at: z.string() })) }),
  expose: { http: { method: 'GET', path: '/api/v1/settings/values/:key/history' }, mcp: true, ai: 'read' },
  async handler(ctx, { key }) {
    const e = settingsRegistry().get(key);
    // [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview — lịch sử của khoá bí mật cũng không lộ giá trị
    if (!e || !e.valueType || isSecretSettingKey(key)) throw Errors.notFound(`khoá cài đặt "${key}" (hoặc khoá không đọc qua đường chung)`);
    return { items: await settingHistory(ctx.data.tx as Db, ctx.tenant.id, key) };
  },
});

// [2026-12-10 06:50 PM Johnny Chu - Chu Hoàng Anh] S046-5c (open-silk #580) — xem trước tác động (D030-12 bước 2): kỳ khoá (chặn khi lưu), phiên bản muộn hơn, mục chờ nạp, thiếu căn cứ. Không ghi gì.
/**
 * Action `core.settings.impact`: preview a setting change without writing, flagging retroactive dates, locked periods, later versions and pending intake items.
 * @bizcity-role DAT GRD
 */
export const settingsImpactAction = defineAction({
  id: 'core.settings.impact', title: 'Cài đặt: xem trước tác động của một lần đổi', permission: 'settings:write', effect: 'read', idempotency: 'natural',
  description: 'Không ghi, không chặn: ngày hiệu lực lùi (retroactive), kỳ đã khoá chứa ngày hiệu lực (lưu sẽ bị PERIOD_LOCKED), phiên bản cùng phạm vi hiệu lực muộn hơn, số mục chờ nạp, khoá loại A thiếu căn cứ.',
  input: z.object({ key: Key, scope: ScopeKey.optional(), scopeId: ScopeId.optional(), validFrom: DateStr.optional() }),
  output: z.object({
    key: z.string(), class: z.enum(['A', 'B', 'C']).nullable(), scope: z.string(), scopeId: z.string(), validFrom: z.string(), today: z.string(), retroactive: z.boolean(),
    periodLocked: z.object({ year: z.number(), month: z.number() }).nullable(), laterVersions: z.array(z.object({ version: z.number(), validFrom: z.string() })),
    pendingIntake: z.number(), missingBasis: z.boolean(),
  }),
  expose: { http: { method: 'GET', path: '/api/v1/settings/values/:key/impact' }, mcp: false, ai: 'deny' },
  async handler(ctx, { key, ...input }) {
    const e = settingsRegistry().get(key);
    if (!e || !e.valueType || isSecretSettingKey(key)) throw Errors.notFound(`khoá cài đặt "${key}" (hoặc khoá không đọc qua đường chung)`);
    return settingImpact(ctx.data.tx as Db, ctx.tenant.id, key, input);
  },
});

/**
 * Action `core.settings.set`: write a new version of a setting value for a scope with optional valid-from date, reason and basis; returns the result and the prior value.
 * @bizcity-role DAT
 */
export const settingsSetAction = defineAction({
  id: 'core.settings.set', title: 'Cài đặt: ghi một phiên bản', permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
  input: z.object({ key: Key, value: z.unknown(), scope: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).optional(), scopeId: z.string().max(40).optional(),
    validFrom: DateStr.optional(), reason: z.string().max(500).optional(), basis: Basis.nullable().optional() }),
  output: Read.extend({ before: z.unknown() }),
  expose: { http: { method: 'PUT', path: '/api/v1/settings/values/:key' }, mcp: false, ai: 'deny' },
  evidence: { objectType: 'setting', objectId: (i) => i.key },
  async handler(ctx, { key, ...input }) {
    if (input.value === undefined) throw Errors.validation('Thiếu giá trị (value)', { field: 'value' });
    const r = await setSetting(ctx.data.tx as Db, { tenantId: ctx.tenant.id, actor: ctx.actor.id, can: (p) => ctx.can(p as never) }, key, input);
    return { ...asRead(r), before: r.before };
  },
});

// [2026-12-02 09:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 overview
const Overview = z.object({
  key: z.string(), label: z.string(), group: z.string(), class: z.enum(['A', 'B', 'C']).nullable(), owner: z.string(), scopes: z.array(z.string()), storage: z.string(),
  valueType: z.string().nullable(), permission: z.string().nullable(), versioned: z.boolean(), secret: z.boolean(),
  basis: Basis.nullable(), basisFrom: z.enum(['version', 'registry']).nullable(), usedBy: z.array(z.object({ kind: z.string(), ref: z.string() })),
  current: z.object({ value: z.unknown(), source: Source }).nullable(), versions: z.number(),
  lastChange: z.object({ version: z.number(), by: z.string(), at: z.string(), reason: z.string().nullable(), validFrom: z.string() }).nullable(),
  upcoming: z.object({ validFrom: z.string(), version: z.number() }).nullable(),
});
const Health = z.object({ total: z.number(), missingBasis: z.number(), withBasis: z.number(), changedRecently: z.number(), changedRecentlyClassA: z.number(),
  upcoming: z.number(), versioned: z.number(), sealMissing: z.number().nullable(), recentDays: z.number() });
/**
 * Action `core.settings.overview` (GET /api/v1/settings/overview): every setting key with current state plus configuration health and config version.
 * @bizcity-role DAT TRS
 */
export const settingsOverviewAction = defineAction({
  id: 'core.settings.overview', title: 'Cài đặt: tổng quan mọi khoá + sức khoẻ cấu hình', permission: 'documents:read', effect: 'read', idempotency: 'natural',
  input: z.object({}),
  output: z.object({ configVersion: z.number(), today: z.string(), health: Health, items: z.array(Overview) }),
  expose: { http: { method: 'GET', path: '/api/v1/settings/overview' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    const tx = ctx.data.tx as Db; const t = ctx.tenant.id; const today = settingsToday();
    const entries = [...settingsRegistry().values()].sort((a, b) => a.key.localeCompare(b.key));
    const stat = new Map((await sql<{ key: string; versions: number; recent: boolean }>`
      SELECT key, count(*)::int AS versions, bool_or(created_at >= now() - make_interval(days => ${SETTINGS_RECENT_DAYS})) AS recent
        FROM setting_values WHERE tenant_id = ${t} GROUP BY key`.execute(tx)).rows.map((r) => [r.key, r]));
    const last = new Map((await sql<{ key: string; version: number; reason: string | null; created_by: string; created_at: Date; valid_from: string }>`
      SELECT DISTINCT ON (key) key, version, reason, created_by, created_at, to_char(valid_from, 'YYYY-MM-DD') AS valid_from
        FROM setting_values WHERE tenant_id = ${t} ORDER BY key, created_at DESC, id DESC`.execute(tx)).rows.map((r) => [r.key, r]));
    const up = new Map((await sql<{ key: string; valid_from: string; version: number }>`
      SELECT DISTINCT ON (key) key, to_char(valid_from, 'YYYY-MM-DD') AS valid_from, version
        FROM setting_values WHERE tenant_id = ${t} AND valid_from > ${today}::date ORDER BY key, valid_from ASC, version ASC`.execute(tx)).rows.map((r) => [r.key, r]));
    let configVersion = Number((await sql<{ v: string }>`SELECT config_version AS v FROM tenants WHERE id = ${t}`.execute(tx)).rows[0]?.v ?? 0);
    const items = [];
    for (const e of entries) {
      const secret = isSecretSettingKey(e.key); const versioned = !!e.valueType;
      let current: { value: unknown; source: SettingRead['source'] } | null = null; let vb: SettingBasis | null = null;
      if (versioned && !secret) { const r = await getSetting(tx, t, e.key); current = { value: r.value, source: r.source }; vb = r.basis ?? null; configVersion = r.configVersion; }
      const l = last.get(e.key); const u = up.get(e.key);
      items.push({
        key: e.key, label: labelOf(e), group: groupOf(e), class: e.class ?? null, owner: e.owner, scopes: [...e.scopes], storage: e.storage,
        valueType: e.valueType ?? null, permission: e.permission ?? null, versioned, secret,
        basis: vb ?? e.basis ?? null, basisFrom: vb ? 'version' as const : e.basis ? 'registry' as const : null, usedBy: [...(e.usedBy ?? [])],
        current, versions: stat.get(e.key)?.versions ?? 0,
        lastChange: l ? { version: Number(l.version), by: l.created_by, at: new Date(l.created_at).toISOString(), reason: l.reason, validFrom: l.valid_from } : null,
        upcoming: u ? { validFrom: u.valid_from, version: Number(u.version) } : null,
      });
    }
    // ngày đã đóng chưa niêm phong bằng chứng (EVIDENCE_SEAL_MISSING); không đọc được ⇒ null, không làm hỏng màn
    let sealMissing: number | null = null;
    try { const d = vnToday(); sealMissing = (await verifySeals(tx, t, addDays(d, -31), addDays(d, -1), d)).findings.filter((x) => x.code === 'EVIDENCE_SEAL_MISSING').length; }
    catch { sealMissing = null; }
    const recent = (k: string) => !!stat.get(k)?.recent;
    const health = {
      total: items.length, missingBasis: items.filter((i) => i.basis === null).length, withBasis: items.filter((i) => i.basis !== null).length,
      changedRecently: items.filter((i) => recent(i.key)).length, changedRecentlyClassA: items.filter((i) => i.class === 'A' && recent(i.key)).length,
      upcoming: items.filter((i) => i.upcoming).length, versioned: items.filter((i) => i.versioned).length, sealMissing, recentDays: SETTINGS_RECENT_DAYS,
    };
    return { configVersion, today, health, items };
  },
});

/**
 * Settings actions an app mounts: values, get, history, impact preview, set and overview (`core.settings.*`).
 * @bizcity-role DAT RNT
 */
export const SETTINGS_ACTIONS: readonly AnyActionDef[] = [settingsValuesAction, settingsGetAction, settingsHistoryAction, settingsImpactAction, settingsSetAction, settingsOverviewAction] as AnyActionDef[];
