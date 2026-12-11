// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:40 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: bề mặt thư viện dùng chung rút từ open-ketoan (modules/system/libraries.routes.ts), cùng 13 mã action, cùng đường
/**
 *   GET  /api/v1/libraries                       core.library.list      GET  /api/v1/libraries/:id/items      core.library.items
 *   GET  /api/v1/libraries/:id                   core.library.get       POST /api/v1/libraries/:id/validate   core.library.validate (đếm lượt, không ghi sổ)
 *   GET  /api/v1/libraries/usage                 core.library.usage     GET  /api/v1/libraries/modules        core.library.modules
 *   POST /api/v1/libraries/:id/attest            core.library.attest    GET  /api/v1/libraries/:id/attestations core.library.attestations
 *   GET  /api/v1/libraries/:id/config            core.library.config    POST /api/v1/libraries/:id/config     core.library.configure
 *   GET  /api/v1/libraries/proposals             core.library.proposals POST /api/v1/libraries/:id/proposals  core.library.propose
 *   POST /api/v1/libraries/proposals/:pid/status core.library.proposal.update
 * Phần theo app (lõi không viết cứng — R-VAI, R-CORE-8), truyền qua libraryActions(o):
 *   read / write     quyền đọc / ghi phiếu đề xuất (mặc định documents:read / settings:write; open-ketoan: catalog:read / catalog:write)
 *   modules()        module khai libraries[] cho core.library.modules (open-ketoan: đọc bizcity.module.json của modules/<key>)
 *   basisLibrary     thư viện có mã + bí danh hợp lệ cho basisKey (open-ketoan: vn.can-cu-phap-ly); không khai ⇒ không kiểm basisKey
 * App gắn: mountLibraryRoutes(app, libraryActions(o)) — gắn action + ghi nốt số đếm khi máy chủ tắt. Lõi không tự mở đường.
 */
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { bindingsOfLibrary } from '@bizcity/contracts';
import {
  ATTEST_OBJECT, PROPOSAL_KINDS, PROPOSAL_STATUSES, createProposal, currentLibraryConfig, flushLibraryUsage, getLibrary, itemHash, libraryAttestations,
  libraryConfigHistory, libraryReadme, libraryUsage, listLibraries, listProposals, recordLibraryUsage, saveLibraryConfig, selectorRows, shouldFlush,
  tenantLibraryConfigs, updateProposal, validateInLibrary, type LibraryConfig,
} from './libraries/index.js';
import { db } from '../db/client.js';
import { Errors } from './errors.js';
import { defineAction, mountActions, type AnyActionDef } from './actions.js';
import type { Permission } from './auth.js';

const tags = ['Thư viện dùng chung'];
const id = z.string().trim().regex(/^[a-z0-9-]+\.[a-z0-9][a-z0-9-]{1,48}$/, 'id thư viện dạng <miền>.<tên>');
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ngày YYYY-MM-DD');
const need = (libId: string) => {
  const lib = getLibrary(libId);
  if (!lib) throw Errors.notFound(`thư viện ${libId} (xem GET /api/v1/libraries)`);
  return lib;
};

/** Thư viện + cấu hình hiện hành của đơn vị; thư viện đơn vị đã tắt → NOT_FOUND (26 §7.1). */
async function needFor(tx: Parameters<typeof currentLibraryConfig>[0], tenantId: string, libId: string): Promise<{ lib: ReturnType<typeof need>; config: LibraryConfig | undefined }> {
  const lib = need(libId);
  const cur = await currentLibraryConfig(tx, tenantId, lib.id);
  if (cur?.config.enabled === false) throw Errors.notFound(`thư viện ${libId} — đơn vị đã tắt (bật lại ở Kho thư viện → Cấu hình)`);
  return { lib, config: cur?.config };
}
// [2026-11-09 11:30 AM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51a (26 §4.1 ④): core.library.modules — module khai libraries[] và kết luận thời gian chạy (§9)
interface ModuleLibDecl { id: string; fields?: string[]; at?: 'docDate' | 'today'; required?: boolean }
/**
 * Runtime verdict of a module's library usage: `'dat'` (pass), `'co-dieu-kien'` (conditional) or `'khong-dat'` (fail).
 * @bizcity-role CTR TRS
 */
export type ModuleVerdictStatus = 'dat' | 'co-dieu-kien' | 'khong-dat';
/**
 * Kết luận thời gian chạy một module (26 §9): chỉ từ manifest, cấu hình đơn vị và số đếm 30 ngày. Phần tĩnh (mã cứng, khai mà không dùng) là của SC-LIB-2.
 * @bizcity-role TRS
 */
export function moduleVerdict(m: {
  decls: { id: string; required: boolean; exists: boolean; enabled: boolean; deprecatedOnly: boolean; calls: number }[];
  total: number; block: number; deprecated: number; undeclaredUse: string[];
}): { status: ModuleVerdictStatus; reasons: string[] } {
  const bad: string[] = [];
  const cond: string[] = [];
  for (const d of m.decls) {
    if (d.required && !d.exists) bad.push(`thư viện bắt buộc ${d.id} không có trong bản cài`);
    else if (d.required && !d.enabled) bad.push(`thư viện bắt buộc ${d.id} đã bị đơn vị tắt`);
    else if (d.required && d.deprecatedOnly) bad.push(`thư viện bắt buộc ${d.id} chỉ còn mục ngừng dùng`);
    else if (!d.exists) cond.push(`khai thư viện ${d.id} không có trong bản cài`);
    else if (d.calls === 0) cond.push(`${d.id}: chưa có lượt dùng trong 30 ngày`);
  }
  for (const u of m.undeclaredUse) cond.push(`dùng ${u} mà chưa khai libraries[]`);
  if (m.total > 0 && m.block / m.total >= 0.01) cond.push(`tỉ lệ chặn ${((m.block / m.total) * 100).toFixed(1)} % (≥ 1 %)`); // kiem-tien: bỏ qua — tỉ lệ phần trăm để hiện cho người đọc, không phải tiền
  if (m.deprecated > 0) cond.push(`${m.deprecated} lượt dùng mã ngừng`);
  return { status: bad.length ? 'khong-dat' : cond.length ? 'co-dieu-kien' : 'dat', reasons: [...bad, ...cond] };
}


/**
 * Module khai thư viện (bizcity.module.json › libraries[]).
 * @bizcity-role CTR
 */
export interface LibraryModuleSource { key: string; label: string; libraries?: readonly ModuleLibDecl[] }
/**
 * Options for `libraryActions`: read and write permissions, the module library declarations source and the legal-basis library id.
 * @bizcity-role CTR RNT
 */
export interface LibraryActionOptions {
  /** Quyền đọc (mặc định documents:read). */
  read?: Permission;
  /** Quyền gửi / đổi phiếu đề xuất (mặc định settings:write). */
  write?: Permission;
  /** Module khai libraries[] — cho core.library.modules. Không khai ⇒ chỉ module có lượt dùng (nguồn modules/<key>). */
  modules?: () => readonly LibraryModuleSource[];
  /** Thư viện căn cứ: mã + bí danh hợp lệ cho basisKey. */
  basisLibrary?: string;
}

let flushLogger: (msg: string) => void = () => undefined;

/**
 * 13 action thư viện dùng chung với phần theo app ở `o`. Gắn một bản duy nhất.
 * @bizcity-role RNT
 */
export function libraryActions(o: LibraryActionOptions = {}): readonly AnyActionDef[] {
  const read: Permission = o.read ?? 'documents:read';
  const write: Permission = o.write ?? 'settings:write';
  /** Khoá căn cứ hợp lệ cho basisKey: mã + bí danh của thư viện căn cứ app khai (o.basisLibrary); không khai ⇒ không kiểm. */
  const basisKeys = (): Set<string> | undefined => {
    const b = o.basisLibrary ? getLibrary(o.basisLibrary) : undefined;
    return b ? new Set(b.items.flatMap((x) => [x.code, ...(x.aliases ?? [])])) : undefined;
  };

  const suggestion = z.object({ value: z.unknown(), label: z.string(), why: z.string(), confidence: z.enum(['cao', 'vua', 'thap']) });
  const finding = z.object({
    code: z.string(), level: z.enum(['block', 'warn', 'info']), path: z.string(), message: z.string(),
    got: z.unknown().optional(), expected: z.unknown().optional(), suggestions: z.array(suggestion),
  });
  const result = z.object({
    ok: z.boolean(), library: z.object({ id: z.string(), version: z.string(), hash: z.string() }), at: z.string(),
    resolved: z.string().optional(), value: z.unknown().optional(), valueSource: z.enum(['library', 'tenant']).optional(), findings: z.array(finding),
  });
  const input = z.union([z.string().trim().min(1).max(120), z.record(z.string(), z.unknown())]);

  const list = defineAction({
    id: 'core.library.list', title: 'Danh sách thư viện dùng chung', tags,
    description: 'Mọi thư viện tham chiếu (bizcity_library@1): tham số pháp lý, ngày nghỉ, phân quyền mẫu… — id, loại, phiên bản, ngày phát hành, số mục, số mục đã duyệt.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({}),
    output: z.object({ items: z.array(z.object({
      id: z.string(), kind: z.string(), title: z.string(), version: z.string(), released: z.string(), contentHash: z.string(), owner: z.string(), count: z.number(), verified: z.number(),
      optional: z.boolean(), enabled: z.boolean(), configVersion: z.number().nullable(),
    })) }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries' }, mcp: true, ai: 'read' },
    handler: async (ctx) => {
      const cfgs = await tenantLibraryConfigs(ctx.data.tx, ctx.tenant.id);
      return {
        items: listLibraries().map((l) => {
          const lib = need(l.id);
          const c = cfgs.get(l.id);
          return {
            id: l.id, kind: l.kind, title: l.title, version: l.version, released: l.released, contentHash: l.contentHash, owner: l.owner, count: lib.items.length,
            verified: lib.items.filter((i) => i.verified).length, optional: !!lib.optional, enabled: c?.config.enabled !== false, configVersion: c?.version ?? null,
          };
        }),
      };
    },
  });

  const get = defineAction({
    id: 'core.library.get', title: 'Phong bì một thư viện', tags,
    description: 'Phong bì của thư viện (nguồn, phiên bản, changelog, khuôn dữ liệu, ô chọn, luật) và README hướng dẫn; không kèm danh sách mục (dùng core.library.items).',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ id }),
    output: z.object({ library: z.record(z.string(), z.unknown()), readme: z.string().nullable() }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/:id' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      const { lib } = await needFor(ctx.data.tx, ctx.tenant.id, i.id);
      const { items: _items, ...envelope } = lib;
      return { library: envelope, readme: libraryReadme(i.id) };
    },
  });

  const items = defineAction({
    id: 'core.library.items', title: 'Dòng ô chọn của thư viện', tags,
    description: 'Mục thư viện theo khuôn ô chọn (value, label, group, hint, deprecated, valueAt): tìm không dấu theo mã / tên / bí danh, lọc theo nhóm, '
      + 'tham số chỉ hiện mục có hiệu lực tại ngày `at` (mặc định hôm nay). Mặc định chỉ mục còn dùng.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({
      id, q: z.string().trim().max(120).optional(), at: date.optional(), group: z.string().trim().max(60).optional(),
      status: z.enum(['active', 'deprecated', 'removed', 'all']).optional(), limit: z.coerce.number().int().min(1).max(500).optional(),
    }),
    output: z.object({
      library: z.object({ id: z.string(), version: z.string(), hash: z.string() }), at: z.string(), total: z.number(),
      rows: z.array(z.object({ value: z.unknown(), label: z.string(), group: z.string().optional(), hint: z.string().optional(), deprecated: z.boolean(), verified: z.boolean(), valueAt: z.unknown().optional(), overridden: z.boolean().optional(), item: z.record(z.string(), z.unknown()) })),
    }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/:id/items' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      const { lib, config } = await needFor(ctx.data.tx, ctx.tenant.id, i.id);
      const at = (config?.atPolicy === 'today' ? undefined : i.at) ?? new Date().toISOString().slice(0, 10);
      const { rows, total } = selectorRows(lib, { q: i.q, at, group: i.group, status: i.status, limit: i.limit, config });
      return { library: { id: lib.id, version: lib.version, hash: lib.contentHash }, at, total, rows: rows as never };
    },
  });

  const validate = defineAction({
    id: 'core.library.validate', title: 'Kiểm ô nhập theo thư viện', tags,
    description: 'Chỉ đọc: kiểm một (input) hoặc nhiều (inputs) giá trị theo thư viện tại ngày `at` — mã có không, còn dùng không, có hiệu lực không, '
      + 'đúng khuôn không, giá trị có khớp thư viện không, luật riêng của thư viện. Mỗi phát hiện có mã LIB-* (hoặc mã luật) và gợi ý; Core không tự sửa.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({
      id, input: input.optional(), inputs: z.array(input).max(200).optional(), at: date.optional(),
      source: z.string().trim().max(80).optional().describe('module / action / kênh gọi (vd modules/luong) — để bảng đánh giá biết ai dùng; không gửi = api'),
    }),
    output: z.object({ results: z.array(result) }),
    expose: { http: { method: 'POST', path: '/api/v1/libraries/:id/validate' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      const { config } = await needFor(ctx.data.tx, ctx.tenant.id, i.id);
      if ((i.input === undefined) === (i.inputs === undefined)) throw Errors.validation('gửi đúng một trong input hoặc inputs');
      const list: (string | Record<string, unknown>)[] = i.inputs ?? (i.input === undefined ? [] : [i.input]);
      const at = config?.atPolicy === 'today' ? undefined : i.at;
      const results = list.map((x) => {
        const r = validateInLibrary(i.id, x, { at, config })!;
        recordLibraryUsage(ctx.tenant.id, r, x, i.source);
        return r;
      });
      // Gom theo lượt (26 §8): ghi khi đủ 30 giây / 200 dòng; số đếm là quan sát — lỗi ghi không làm hỏng lượt kiểm.
      if (shouldFlush()) await flushUsage();
      return { results };
    },
  });

  async function flushUsage(): Promise<void> {
    const r = await flushLibraryUsage(db);
    if (r.error) flushLogger(`library_usage_daily: bỏ một lô số đếm — ${r.error}`);
  }

  const usage = defineAction({
    id: 'core.library.usage', title: 'Lượt dùng thư viện', tags,
    description: 'Bảng đánh giá thư viện (HT14): trong khoảng ngày, số lượt qua / cảnh báo / chặn theo thư viện và theo nguồn (module, kênh), '
      + 'mã phát hiện nhiều nhất, số lượt mã lạ (ứng viên bổ sung thư viện). Chỉ đếm, không có giá trị người nhập.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ from: date.optional(), to: date.optional(), library: id.optional(), source: z.string().trim().max(80).optional() }),
    output: z.object({
      from: z.string(), to: z.string(),
      total: z.object({ pass: z.number(), warn: z.number(), block: z.number() }),
      byLibrary: z.array(z.object({ libraryId: z.string(), pass: z.number(), warn: z.number(), block: z.number() })),
      bySource: z.array(z.object({ source: z.string(), libraryId: z.string(), pass: z.number(), warn: z.number(), block: z.number(), deprecated: z.number() })),
      topFindings: z.array(z.object({ code: z.string(), libraryId: z.string(), outcome: z.enum(['pass', 'warn', 'block']), count: z.number() })),
      unknown: z.array(z.object({ libraryId: z.string(), source: z.string(), count: z.number() })),
    }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/usage' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      await flushUsage(); // số liệu gồm cả lượt còn trong bộ nhớ
      const to = i.to ?? new Date().toISOString().slice(0, 10);
      const from = i.from ?? new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
      if (from > to) throw Errors.validation('from phải trước hoặc bằng to');
      return libraryUsage(ctx.data.tx, ctx.tenant.id, { from, to, library: i.library, source: i.source });
    },
  });

  const modulesReport = defineAction({
    id: 'core.library.modules', title: 'Module dùng thư viện', tags,
    description: 'Bảng đánh giá lớp Module (HT14): module nào khai libraries[] trong bizcity.module.json, thư viện đó có thật / đơn vị đang bật không, '
      + 'số lượt qua / cảnh báo / chặn 30 ngày theo nguồn modules/<key>, và kết luận thời gian chạy (ĐẠT · ĐẠT có điều kiện · KHÔNG ĐẠT, 26 §9). '
      + 'Không đọc mã nguồn: mã cứng và khai mà không dùng là phần của SC-LIB-2 (npx bizcity module check).',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ to: date.optional() }),
    output: z.object({
      from: z.string(), to: z.string(),
      items: z.array(z.object({
        module: z.string(), label: z.string(),
        libraries: z.array(z.object({ id: z.string(), exists: z.boolean(), enabled: z.boolean(), required: z.boolean(), at: z.string(), fields: z.array(z.string()), calls: z.number() })),
        usage: z.object({ total: z.number(), pass: z.number(), warn: z.number(), block: z.number(), deprecated: z.number() }),
        verdict: z.object({ status: z.enum(['dat', 'co-dieu-kien', 'khong-dat']), reasons: z.array(z.string()) }),
      })),
    }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/modules' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      await flushUsage();
      const to = i.to ?? new Date().toISOString().slice(0, 10);
      const from = new Date(Date.parse(`${to}T00:00:00Z`) - 29 * 86_400_000).toISOString().slice(0, 10);
      const report = await libraryUsage(ctx.data.tx, ctx.tenant.id, { from, to });
      const cfgs = await tenantLibraryConfigs(ctx.data.tx, ctx.tenant.id);
      const mods = new Map<string, { label: string; decls: ModuleLibDecl[] }>();
      for (const m of o.modules?.() ?? []) mods.set(m.key, { label: m.label, decls: Array.isArray(m.libraries) ? [...m.libraries] : [] });
      for (const r of report.bySource) {
        const key = r.source.startsWith('modules/') ? r.source.slice('modules/'.length) : null;
        if (key && !mods.has(key)) mods.set(key, { label: key, decls: [] });
      }
      const items = [...mods.entries()].filter(([key, m]) => m.decls.length > 0 || report.bySource.some((r) => r.source === `modules/${key}`)).map(([key, m]) => {
        const rows = report.bySource.filter((r) => r.source === `modules/${key}`);
        const sum = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, r) => a + f(r), 0);
        const libraries = m.decls.map((d) => {
          const lib = getLibrary(d.id);
          const rs = rows.filter((r) => r.libraryId === d.id);
          return {
            id: d.id, exists: !!lib, enabled: cfgs.get(d.id)?.config.enabled !== false, required: d.required === true, at: d.at ?? 'today', fields: d.fields ?? [],
            calls: rs.reduce((a, r) => a + r.pass + r.warn + r.block, 0), deprecatedOnly: !!lib && lib.items.every((x) => x.status !== 'active'),
          };
        });
        const declared = new Set(m.decls.map((d) => d.id));
        const verdict = moduleVerdict({
          decls: libraries, total: sum((r) => r.pass + r.warn + r.block), block: sum((r) => r.block), deprecated: sum((r) => r.deprecated),
          undeclaredUse: [...new Set(rows.map((r) => r.libraryId))].filter((l) => !declared.has(l)),
        });
        return {
          module: key, label: m.label,
          libraries: libraries.map(({ deprecatedOnly: _d, ...l }) => l),
          usage: { total: sum((r) => r.pass + r.warn + r.block), pass: sum((r) => r.pass), warn: sum((r) => r.warn), block: sum((r) => r.block), deprecated: sum((r) => r.deprecated) },
          verdict,
        };
      });
      return { from, to, items };
    },
  });

  const attest = defineAction({
    id: 'core.library.attest', title: 'Xác nhận mục thư viện cho đơn vị', tags,
    description: 'Kế toán trưởng / chủ đơn vị xác nhận đã đối chiếu một mục thư viện (vd một văn bản căn cứ, một tham số pháp lý) cho đơn vị mình, '
      + 'hoặc gỡ xác nhận (revoke). Không đổi thư viện gốc, không đổi trạng thái duyệt của Nhóm Lõi. Lưu thành bằng chứng; '
      + 'xác nhận hết hiệu lực khi bản thư viện mới đổi nội dung mục đó.',
    permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
    input: z.object({
      id, code: z.string().trim().min(1).max(80),
      reason: z.string().trim().min(5, 'ghi lý do / nơi đã đối chiếu (ít nhất 5 ký tự)').max(500),
      revoke: z.boolean().optional(),
    }),
    output: z.object({ libraryId: z.string(), code: z.string(), version: z.string(), itemHash: z.string(), attested: z.boolean() }),
    expose: { http: { method: 'POST', path: '/api/v1/libraries/:id/attest' }, ai: 'deny' },
    evidence: { objectType: ATTEST_OBJECT, objectId: (i) => `${i.id}:${i.code}` },
    handler: async (ctx, i) => {
      const lib = need(i.id);
      const h = itemHash(lib, i.code);
      if (!h) throw Errors.notFound(`mục ${i.code} trong thư viện ${i.id} (dùng mã chuẩn, không dùng bí danh)`);
      const note = { libraryId: lib.id, code: i.code, version: lib.version, itemHash: h, attested: !i.revoke };
      ctx.evidence.note('attest', note); // libraryAttestations đọc từ after_data.notes.attest
      return note;
    },
  });

  const attestations = defineAction({
    id: 'core.library.attestations', title: 'Xác nhận mục thư viện của đơn vị', tags,
    description: 'Lần xác nhận (hoặc gỡ) mới nhất của từng mục trong thư viện cho đơn vị đang đăng nhập: ai, lúc nào, lý do, còn hiệu lực không '
      + '(hết hiệu lực khi bản thư viện mới đổi nội dung mục).',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ id }),
    output: z.object({
      library: z.object({ id: z.string(), version: z.string() }),
      items: z.array(z.object({ code: z.string(), attested: z.boolean(), valid: z.boolean(), version: z.string(), itemHash: z.string(), by: z.string(), at: z.string(), reason: z.string(), evidenceId: z.string() })),
    }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/:id/attestations' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      const lib = need(i.id);
      return { library: { id: lib.id, version: lib.version }, items: await libraryAttestations(ctx.data.tx, ctx.tenant.id, lib) };
    },
  });

  const overrideEntry = z.object({ from: date, value: z.unknown(), reason: z.string().trim().min(5).max(500), basisKey: z.string().trim().min(1).max(80).optional() });
  const libraryConfig = z.object({
    enabled: z.boolean().optional(),
    atPolicy: z.enum(['docDate', 'today']).optional(),
    ruleLevels: z.record(z.string(), z.enum(['warn', 'info'])).optional(),
    overrides: z.record(z.string(), z.array(overrideEntry).min(1).max(50)).optional(),
    // [2026-11-09 10:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51b (26 §4.2): hạ / tắt từng gắn trường ↔ thư viện của cửa nạp
    bindings: z.record(z.string(), z.enum(['off', 'info'])).optional(),
  }).strict();
  const configVersion = z.object({ version: z.number(), config: z.record(z.string(), z.unknown()), reason: z.string(), createdBy: z.string(), createdAt: z.string() });

  const config = defineAction({
    id: 'core.library.config', title: 'Cấu hình thư viện của đơn vị', tags,
    description: 'Cấu hình hiện hành của đơn vị cho một thư viện (bật / tắt, đọc theo ngày, mức luật đã hạ, giá trị ghi đè) và lịch sử các phiên bản.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ id }),
    output: z.object({ library: z.object({ id: z.string(), version: z.string(), optional: z.boolean() }), current: configVersion.nullable(), history: z.array(configVersion),
      // [2026-11-09 10:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51b: các gắn của cửa nạp trỏ tới thư viện này (đơn vị hạ / tắt ở `bindings`)
      bindings: z.array(z.object({ id: z.string(), path: z.string(), label: z.string() })) }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/:id/config' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => {
      const lib = need(i.id);
      const history = await libraryConfigHistory(ctx.data.tx, ctx.tenant.id, lib.id);
      return { library: { id: lib.id, version: lib.version, optional: !!lib.optional }, current: (history[0] as never) ?? null, history: history as never, bindings: bindingsOfLibrary(lib.id).map((b) => ({ id: b.id, path: b.path, label: b.label })) };
    },
  });

  const configure = defineAction({
    id: 'core.library.configure', title: 'Đổi cấu hình thư viện của đơn vị', tags,
    description: 'Ghi phiên bản cấu hình mới (chỉ thêm) cho một thư viện ở đơn vị: tắt thư viện tuỳ chọn, đọc giá trị theo ngày chứng từ / hôm nay, '
      + 'hạ mức luật của thư viện (không hạ mã LIB-* chuẩn), ghi đè giá trị mục có hiệu lực theo ngày (ngày rơi vào kỳ đã khoá thì bị chặn). '
      + 'Không đổi thư viện gốc. Lý do bắt buộc.',
    permission: 'settings:write', effect: 'write', idempotency: 'required', sideEffects: ['settings'],
    input: z.object({ id, config: libraryConfig, reason: z.string().trim().min(5, 'ghi lý do (ít nhất 5 ký tự)').max(500) }),
    output: configVersion,
    expose: { http: { method: 'POST', path: '/api/v1/libraries/:id/config' }, ai: 'deny' },
    evidence: { objectType: 'library-config', objectId: (i) => i.id },
    handler: async (ctx, i) => {
      const lib = need(i.id);
      return (await saveLibraryConfig(ctx.data.tx, ctx.tenant.id, lib, i.config as LibraryConfig, i.reason, ctx.actor.id, basisKeys())) as never;
    },
  });

  const proposal = z.object({
    id: z.string(), libraryId: z.string(), itemCode: z.string().nullable(), kind: z.enum(PROPOSAL_KINDS), content: z.string(), basisKey: z.string().nullable(),
    status: z.enum(PROPOSAL_STATUSES), resolvedVersion: z.string().nullable(), statusNote: z.string().nullable(),
    createdBy: z.string(), createdAt: z.string(), updatedBy: z.string().nullable(), updatedAt: z.string().nullable(),
  });

  const propose = defineAction({
    id: 'core.library.propose', title: 'Gửi đề xuất cập nhật thư viện', tags,
    description: 'Đơn vị đề xuất Nhóm Lõi cập nhật thư viện: thêm mục, sửa giá trị (khoảng hiệu lực mới), thêm / sửa căn cứ, báo sai, ngừng dùng mục. '
      + 'Không đổi thư viện gốc; vào bản mới qua PR. Không ghi dữ liệu khách / số tiền chứng từ.',
    permission: write, effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
    input: z.object({
      id, kind: z.enum(PROPOSAL_KINDS), content: z.string().trim().min(5).max(2000),
      itemCode: z.string().trim().min(1).max(80).optional(), basisKey: z.string().trim().min(1).max(80).optional(),
    }),
    output: proposal,
    expose: { http: { method: 'POST', path: '/api/v1/libraries/:id/proposals' }, ai: 'deny' },
    evidence: { objectType: 'library-proposal', objectId: (_i, o) => o.id },
    handler: async (ctx, i) => {
      const lib = need(i.id);
      if (i.itemCode && !lib.items.some((x) => x.code === i.itemCode)) throw Errors.validation(`mục ${i.itemCode} không có trong ${lib.id} (đề xuất thêm mục mới thì để trống mã)`);
      if (i.kind !== 'them-muc' && !i.itemCode) throw Errors.validation('đề xuất sửa / căn cứ / báo sai / ngừng dùng cần mã mục');
      const keys = basisKeys();
      if (i.basisKey && keys && !keys.has(i.basisKey)) throw Errors.validation(`căn cứ ${i.basisKey} không có trong ${o.basisLibrary}`);
      return createProposal(ctx.data.tx, ctx.tenant.id, { libraryId: lib.id, itemCode: i.itemCode, kind: i.kind, content: i.content, basisKey: i.basisKey }, ctx.actor.id);
    },
  });

  const proposals = defineAction({
    id: 'core.library.proposals', title: 'Phiếu đề xuất cập nhật thư viện', tags,
    description: 'Phiếu đề xuất của đơn vị (mới nhất trước), lọc theo thư viện / trạng thái.',
    permission: read, effect: 'read', idempotency: 'none',
    input: z.object({ library: id.optional(), status: z.enum(PROPOSAL_STATUSES).optional() }),
    output: z.object({ items: z.array(proposal) }),
    expose: { http: { method: 'GET', path: '/api/v1/libraries/proposals' }, mcp: true, ai: 'read' },
    handler: async (ctx, i) => ({ items: await listProposals(ctx.data.tx, ctx.tenant.id, { libraryId: i.library, status: i.status }) }),
  });

  const proposalUpdate = defineAction({
    id: 'core.library.proposal.update', title: 'Đổi trạng thái phiếu đề xuất', tags,
    description: 'Người gửi rút phiếu (rut). Người có quyền cấu hình ghi Nhóm Lõi đã nhận (nhan), đã vào bản (da-vao, kèm bản thư viện) hoặc từ chối (tu-choi). '
      + 'Sai vòng trạng thái → CONFLICT.',
    permission: write, effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
    input: z.object({ pid: z.string().regex(/^\d+$/), status: z.enum(PROPOSAL_STATUSES), resolvedVersion: z.string().regex(/^\d+\.\d+\.\d+$/).optional(), note: z.string().trim().max(500).optional() }),
    output: proposal,
    expose: { http: { method: 'POST', path: '/api/v1/libraries/proposals/:pid/status' }, ai: 'deny' },
    evidence: { objectType: 'library-proposal', objectId: (i) => i.pid },
    handler: async (ctx, i) => updateProposal(ctx.data.tx, ctx.tenant.id, i.pid, { status: i.status, resolvedVersion: i.resolvedVersion, note: i.note }, ctx.actor.id, ctx.can('settings:write')),
  });

  return [list, get, items, validate, usage, modulesReport, attest, attestations, config, configure, propose, proposals, proposalUpdate] as AnyActionDef[];
}

/**
 * Gắn action thư viện; máy chủ tắt thì ghi nốt số đếm còn trong bộ nhớ.
 * @bizcity-role RNT
 */
export async function mountLibraryRoutes(app: FastifyInstance, actions: readonly AnyActionDef[] = libraryActions()): Promise<void> {
  flushLogger = (msg) => app.log.warn(msg);
  mountActions(app, [...actions]);
  app.addHook('onClose', async () => {
    const r = await flushLibraryUsage(db);
    if (r.error) flushLogger(`library_usage_daily: bỏ một lô số đếm — ${r.error}`);
  });
}
