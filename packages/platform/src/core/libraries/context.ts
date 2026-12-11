// @bizcity-layer P bizcity.config
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-09 11:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-030 — S030-51a (B5a, PHASE-030 · 26 §4.1 ①): ctx.libraries trong action — validate / require theo thư viện dùng chung, đã áp cấu hình đơn vị; ghi bằng chứng, đếm sử dụng, cảnh báo qua ctx.meta
// [2026-11-22 09:30 PM Johnny Chu - Chu Hoàng Anh] PHASE-038 — B5 (R-LOG-2): chú thích lý do cho chỗ bỏ qua lỗi có chủ ý
/**
 * `ctx.libraries` của action (bizcity_action@1 1.4.0-draft). Cùng bộ kiểm với POST /api/v1/libraries/:id/validate:
 *
 *   validate(id, input, { at?, field? })  → ValidateResult | null   không ném lỗi; handler tự quyết
 *   require(id, input, { at?, field? })   → ValidateResult | null   `block` → Errors.validation (LIB-*); `warn` → ctx.meta('libraryWarnings')
 *
 * `null` = đơn vị đã tắt thư viện tuỳ chọn này (bỏ qua, ghi outcome 'off'). `at` bắt buộc khi manifest của module khai
 * `libraries[].at = "docDate"` (không đoán ngày chứng từ); không khai thì mặc định hôm nay. Mọi lần gọi ghi `ctx.evidence.note('libraries', […])`
 * (chỉ mã mục và giá trị thư viện — không ghi giá trị người nhập) và đếm một lượt (nguồn `modules/<key>`), trừ khi chạy thử (dryRun).
 */
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Db } from '../../db/client.js';
import { env } from '../../config/env.js';
import { Errors } from '../errors.js';
import { getLibrary, validateInLibrary } from './index.js';
import { flushLibraryUsage, recordLibraryUsage, shouldFlush } from './usage.js';
import { currentLibraryConfig, type LibraryConfig } from './settings.js';
import type { LibraryFinding, LibraryInput, ValidateResult } from './types.js';
import { appRoot } from '../app-root.js';
import { defineCache } from '../../cache/cache.js';

/**
 * Library usage declared in a module's `bizcity.module.json` `libraries[]`: id, fields, date basis (`docDate` or `today`) and whether it is required.
 * @bizcity-role CTR GRD
 */
export interface LibraryDecl { id: string; fields?: string[]; at?: 'docDate' | 'today'; required?: boolean }
/**
 * Options for a `ctx.libraries` call: effective date `at` (`YYYY-MM-DD`) and the input field name being checked.
 * @bizcity-role CTR GRD
 */
export interface LibraryCallOpts { at?: string; field?: string }
/**
 * `ctx.libraries` API for actions: `validate` checks input against a reference library and records evidence; `require` also throws on blocking findings.
 * @bizcity-role CTR GRD
 */
export interface ActionLibraries {
  validate(id: string, input: LibraryInput, opts?: LibraryCallOpts): Promise<ValidateResult | null>;
  require(id: string, input: LibraryInput, opts?: LibraryCallOpts): Promise<ValidateResult | null>;
}
/**
 * Evidence row of one library check in an action: library id, version, hash, date, field, matched code/value, value source and outcome (pass, warn, block, off).
 * @bizcity-role CTR TRS
 */
export interface LibraryEvidenceRow {
  library: string; version: string; hash: string; at: string; field?: string; code?: string; value?: unknown;
  valueSource: 'library' | 'tenant'; outcome: 'pass' | 'warn' | 'block' | 'off';
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
// Cùng cách tính gốc repo với index.ts (core/libraries → core → src|dist → platform → packages → gốc).
// [2026-11-28 04:54 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-2 — gốc app qua appRoot() (đúng cả khi gói nằm trong node_modules)
const REPO = appRoot();
const modulesDir = (): string => (env.BIZCITY_MODULES_DIR ? path.resolve(env.BIZCITY_MODULES_DIR) : path.join(REPO, 'modules'));

// [2026-12-02 08:24 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 — đệm khai báo thư viện dời sang defineCache (ADR-0007, R-STD-CACHE-1): phạm vi 'global'
//   (tệp manifest của mã, không thuộc site / đơn vị nào), hạn 5 phút ⇒ sửa manifest có hiệu lực không cần khởi động lại; hiện ở listCaches / Bàn soi; CACHE=off đọc thẳng tệp.
const declCache = defineCache<LibraryDecl[]>({ name: 'core.libraries.module-decls', scope: 'global', max: 500,
  invalidatedBy: ['bizcity.module.json của module đổi (hết hạn 5 phút)', 'resetModuleLibraryDecls (test)'] });
/**
 * `libraries[]` trong bizcity.module.json của module (theo thư mục modules/<key>); module không có manifest → [].
 * @bizcity-role GRD
 */
export function moduleLibraryDecls(moduleKey: string): LibraryDecl[] {
  const dir = modulesDir();
  return declCache.wrapSync(`${dir}\u0001${moduleKey}`, {}, () => {
    let out: LibraryDecl[] = [];
    const file = path.join(dir, moduleKey, 'bizcity.module.json');
    if (/^[a-z][a-z0-9-]{1,31}$/.test(moduleKey) && existsSync(file)) {
      try {
        const m = JSON.parse(readFileSync(file, 'utf8')) as { libraries?: LibraryDecl[] };
        if (Array.isArray(m.libraries)) out = m.libraries.filter((d) => d && typeof d.id === 'string');
      } catch { /* nuot-loi: manifest hỏng đã bị bộ kiểm khởi động / SC-MOD chặn; ở đây coi như không khai */ }
    }
    return out;
  });
}
/**
 * Nạp lại (test).
 * @bizcity-role TST
 */
export function resetModuleLibraryDecls(): void {
  declCache.forgetAll();
}

/** Mã chuẩn của mục đã khớp (sau bí danh); không có khi mã lạ. Không bao giờ ghi giá trị người nhập. */
function itemCodeOf(r: ValidateResult, input: LibraryInput): string | undefined {
  if (r.findings.some((f) => f.code === 'LIB-UNKNOWN-001' || (f.code === 'LIB-SCHEMA-001' && f.path === 'code'))) return undefined;
  if (r.resolved) return r.resolved;
  const code = typeof input === 'string' ? input : input?.code;
  return typeof code === 'string' && code.trim() ? code.trim().slice(0, 80) : undefined;
}

const today = (): string => new Date().toISOString().slice(0, 10);

/**
 * Dependencies for `makeLibraryContext`: transaction, tenant, action id (module prefix), dry-run flag and callbacks to add evidence notes and response meta.
 * @bizcity-role CTR GRD
 */
export interface LibraryContextDeps {
  trx: Db;
  tenantId: string;
  /** Mã action `<module>.<việc>` — module = tiền tố. */
  actionId: string;
  dryRun: boolean;
  note: (key: string, value: unknown) => void;
  meta: (key: string, value: unknown) => void;
}

/**
 * Build `ctx.libraries` for one action call: validates input against reference libraries using tenant config, records evidence notes, and in `require` mode throws validation on block findings.
 * @bizcity-role GRD
 */
export function makeLibraryContext(deps: LibraryContextDeps): ActionLibraries {
  const moduleKey = deps.actionId.split('.')[0]!;
  const rows: LibraryEvidenceRow[] = [];
  const warnings: { library: string; code: string; path: string; message: string; field?: string }[] = [];
  const configs = new Map<string, LibraryConfig | undefined>();

  async function run(mode: 'validate' | 'require', id: string, input: LibraryInput, opts: LibraryCallOpts = {}): Promise<ValidateResult | null> {
    const lib = getLibrary(id);
    if (!lib) throw Errors.notFound(`thư viện ${id} (xem GET /api/v1/libraries)`);
    if (opts.at !== undefined && !DATE_RE.test(opts.at)) throw Errors.validation(`ctx.libraries: at "${opts.at}" phải là YYYY-MM-DD`);
    const decl = moduleLibraryDecls(moduleKey).find((d) => d.id === id);
    if (!configs.has(id)) configs.set(id, (await currentLibraryConfig(deps.trx, deps.tenantId, id))?.config);
    const config = configs.get(id);
    // Đơn vị chọn "đọc theo hôm nay" (atPolicy) thì thắng ngày chứng từ — cùng quy tắc với POST /api/v1/libraries/:id/validate.
    if (opts.at === undefined && decl?.at === 'docDate' && config?.atPolicy !== 'today') {
      throw Errors.validation(`ctx.libraries: ${deps.actionId} dùng ${id} theo ngày chứng từ (libraries[].at = docDate) — truyền { at: <ngày chứng từ> }`);
    }
    const at = config?.atPolicy === 'today' ? today() : (opts.at ?? today());
    if (config?.enabled === false) {
      rows.push({ library: id, version: lib.version, hash: lib.contentHash, at, ...(opts.field ? { field: opts.field } : {}), valueSource: 'library', outcome: 'off' });
      deps.note('libraries', rows);
      return null;
    }
    const result = validateInLibrary(id, input, { at, config })!;
    if (!deps.dryRun) recordLibraryUsage(deps.tenantId, result, input, `modules/${moduleKey}`);
    const worst = result.findings.find((f) => f.level === 'block') ?? result.findings.find((f) => f.level === 'warn');
    rows.push({
      library: id, version: result.library.version, hash: result.library.hash, at, ...(opts.field ? { field: opts.field } : {}),
      ...(itemCodeOf(result, input) ? { code: itemCodeOf(result, input) } : {}), ...(result.value !== undefined ? { value: result.value } : {}),
      valueSource: result.valueSource ?? 'library', outcome: worst ? (worst.level === 'block' ? 'block' : 'warn') : 'pass',
    });
    deps.note('libraries', rows);
    if (mode === 'require') {
      const block = result.findings.find((f) => f.level === 'block');
      if (block) throw Errors.validation(`${block.code}: ${block.message}`, { library: id, code: block.code, path: block.path, ...(opts.field ? { field: opts.field } : {}), suggestions: block.suggestions });
      const warns: LibraryFinding[] = result.findings.filter((f) => f.level === 'warn');
      if (warns.length) {
        for (const w of warns) warnings.push({ library: id, code: w.code, path: w.path, message: w.message, ...(opts.field ? { field: opts.field } : {}) });
        deps.meta('libraryWarnings', warnings);
      }
    }
    return result;
  }

  return {
    validate: (id, input, opts) => run('validate', id, input, opts),
    require: (id, input, opts) => run('require', id, input, opts),
  };
}

/**
 * Ghi bộ đếm sử dụng khi đủ 30 giây / 200 dòng (SC-EVT-1: không hẹn giờ — gom theo lượt). Lỗi ghi: bỏ lô, không làm hỏng action.
 * @bizcity-role TRS DAT
 */
export async function flushLibraryUsageIfDue(db: Db): Promise<void> {
  if (!shouldFlush()) return;
  // nuot-loi: bộ đếm dùng thư viện là số quan sát; lượt ghi sau ghi tiếp, không làm hỏng yêu cầu
  await flushLibraryUsage(db).catch(() => undefined);
}
