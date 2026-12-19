// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-03 08:38 PM Johnny Chu - Chu Hoàng Anh] DX-P1 — "drop-in" module, bước KHÁM: đọc thư mục module + bizcity.module.json, KHÔNG import / chạy mã của module.
// [2026-12-19 06:04 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a — thư mục tệp này quét (cho bộ phân tích ảnh hưởng test, không đổi hành vi): @bizcity-impact scans caller sql
/**
 *   const r = inspectModuleDir('./modules/insurance', { installed: [{ id: 'personal.insurance', key: 'insurance', version: '1.0.0' }], takenActions, takenPermissions });
 *   r.ok · r.errors[] · r.warnings[] · r.plan (install | upgrade | unchanged, migration, quyền, action) · r.hash (đúng phép băm decideLoad / installModules dùng)
 *
 * Kiểm (đặc tả DX/AX §5.3 — chỉ những gì manifest cho kiểm; KHÔNG đoán):
 *   - đường dẫn: thư mục thật, nằm trong `root` (khi truyền), không có liên kết tượng trưng (hashModuleDir bỏ qua symlink ⇒ băm sẽ không phủ chúng),
 *     không quá MAX_FILES tệp / MAX_BYTES dung lượng;
 *   - manifest: tệp thường, ≤ 256 KB, JSON; trường bắt buộc + khuôn của bizcity_module@1 (contract, id, key, kind, version, label, description, owners, standard, requires);
 *   - khoá: id = `<ns>.<key>`; trùng khoá với module khác đã cài (id khác) ⇒ chặn; cùng module, bản thấp hơn ⇒ chặn hạ cấp;
 *   - action / quyền: đúng tiền tố khoá, không trùng action / quyền đã có của app;
 *   - phụ thuộc: requires.modules (theo id) phải có + thoả khoảng semver; vòng phụ thuộc ⇒ chặn (planModules của lõi);
 *   - mã đi kèm: có `module.mjs`; package.json không có script cài (preinstall / install / postinstall / prepare);
 *   - migration: tên NNNN_*.sql; câu phá huỷ (DROP / TRUNCATE / DELETE không WHERE / ALTER … TYPE) ⇒ cảnh báo cần duyệt.
 * KHÔNG kiểm ở đây: bản lõi tương thích (bizcity_module@1 bỏ requiresCore — `requires.core` khai trong mã, defineModule kiểm khi nạp sau khi cài),
 * năng lực (`requires.capabilities` — open-silk chưa có bảng năng lực). Báo cáo ghi rõ hai điều này trong `notChecked`.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { hashModuleDir } from '@bizcity/platform/core/module-registry';
import { planModules, satisfies, validRange, type PlannableModule } from '@bizcity/platform/core/module-plan';

/**
 * File name of a module manifest (`bizcity.module.json`).
 * @bizcity-role CTR
 */
export const MANIFEST_FILE = 'bizcity.module.json';
/**
 * File name of a drop-in module's entry point (`module.mjs`).
 * @bizcity-role CTR
 */
export const ENTRY_FILE = 'module.mjs';
const MAX_MANIFEST = 256 * 1024;
const MAX_FILES = 500;
const MAX_BYTES = 10 * 1024 * 1024;
const KEY_RE = /^[a-z][a-z0-9-]{1,31}$/;
const ID_RE = /^[a-z][a-z0-9-]*\.[a-z][a-z0-9-]{1,31}$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const ACTION_RE = /^[a-z][a-z0-9-]*(\.[a-z][a-z0-9-]*){1,3}$/;
const PERM_RE = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/;
const MIGRATION_RE = /^\d{4}_[a-z0-9_]+\.sql$/;
/** Câu phá huỷ / đổi kiểu (xét từng câu sau khi bỏ chú thích): cần người duyệt + sao lưu trước khi áp. */
const destructive = (stmt: string): boolean =>
  /\bDROP\s+(TABLE|COLUMN|SCHEMA|INDEX|VIEW)\b/i.test(stmt) || /\bTRUNCATE\b/i.test(stmt)
  || (/\bDELETE\s+FROM\b/i.test(stmt) && !/\bWHERE\b/i.test(stmt)) || /\bALTER\s+COLUMN\s+\S+\s+(SET\s+DATA\s+)?TYPE\b/i.test(stmt);
const INSTALL_SCRIPTS = ['preinstall', 'install', 'postinstall', 'prepare'];

/**
 * A module already installed in the app: id, key and version.
 * @bizcity-role CTR
 */
export interface InstalledModule { id: string; key: string; version: string }
/**
 * Context for inspecting a module folder: modules already installed, other modules inspected in the same pass, action ids and permissions the app already uses, and the drop folder the module must stay inside.
 * @bizcity-role CTR
 */
export interface InspectContext {
  /** Module đã cài (từ sổ cài của app / module_registry). */
  installed?: readonly InstalledModule[];
  /** Module khác đang được khám cùng lượt (để giải phụ thuộc giữa chúng). */
  candidates?: readonly { id: string; key: string; version: string; requires?: Record<string, string> }[];
  /** Mã action / quyền app đang có (không tính chính module này). */
  takenActions?: Iterable<string>;
  takenPermissions?: Iterable<string>;
  /** Thư mục "thả module": thư mục module phải nằm trong đây (chặn thoát ra ngoài bằng ../ hoặc symlink). */
  root?: string;
}
/**
 * What installing an inspected module would do (install, upgrade or nothing), with its migrations, actions, permissions and requirements.
 * @bizcity-role CTR
 */
export interface InspectPlan {
  action: 'install' | 'upgrade' | 'unchanged';
  from?: string;
  to: string;
  migrations: string[];
  actions: string[];
  permissions: string[];
  requires: Record<string, string>;
}
/**
 * Result of inspecting a module folder: errors, warnings, the install plan and the code hash. Only files are read; module code is never run.
 * @bizcity-role CTR
 */
export interface InspectReport {
  ok: boolean;
  dir: string;
  manifest?: { id: string; key: string; version: string; label: string; [k: string]: unknown };
  errors: string[];
  warnings: string[];
  plan?: InspectPlan;
  hash?: string;
  notChecked: string[];
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const keyOfId = (id: string): string => id.slice(id.indexOf('.') + 1);

/**
 * Khám một thư mục module. Không import, không chạy gì trong thư mục; chỉ đọc tệp.
 * @bizcity-role GRD
 */
export function inspectModuleDir(dirIn: string, ctx: InspectContext = {}): InspectReport {
  const errors: string[] = []; const warnings: string[] = [];
  const notChecked = ['bản lõi tương thích: kiểm khi nạp mã (defineModule, requires.core) sau khi cài', 'requires.capabilities: open-silk chưa có bảng năng lực'];
  const dir = path.resolve(dirIn);
  const out = (extra: Partial<InspectReport> = {}): InspectReport => ({ ok: errors.length === 0, dir, errors, warnings, notChecked, ...extra });

  // 1. Đường dẫn + tệp: thư mục thật, trong root, không symlink, có trần
  let st;
  try { st = lstatSync(dir); } catch { errors.push(`không có thư mục ${dir}`); return out(); }
  if (st.isSymbolicLink() || !st.isDirectory()) { errors.push(`${dir} không phải thư mục thật (liên kết tượng trưng hoặc tệp)`); return out(); }
  if (ctx.root) {
    const root = realpathSync(path.resolve(ctx.root));
    const real = realpathSync(dir);
    if (real !== root && !real.startsWith(root + path.sep)) { errors.push(`thư mục module nằm ngoài thư mục thả module (${root})`); return out(); }
  }
  let files = 0, bytes = 0;
  const walk = (d: string): void => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      const rel = path.relative(dir, p).split(path.sep).join('/');
      if (e.isSymbolicLink()) { errors.push(`${rel}: liên kết tượng trưng không được phép (băm mã không phủ được, có thể trỏ ra ngoài)`); continue; }
      if (e.isDirectory()) { if (e.name === 'node_modules') errors.push(`${rel}: không mang node_modules theo module — phụ thuộc đi theo app`); else walk(p); continue; }
      if (!e.isFile()) { errors.push(`${rel}: loại tệp lạ`); continue; }
      files += 1; bytes += lstatSync(p).size;
    }
  };
  walk(dir);
  if (files > MAX_FILES) errors.push(`quá ${MAX_FILES} tệp (${files})`);
  if (bytes > MAX_BYTES) errors.push(`quá ${MAX_BYTES / 1024 / 1024} MB (${Math.round(bytes / 1024)} KB)`);

  // 2. Manifest: tệp thường, cỡ, JSON, trường bắt buộc + khuôn (bizcity_module@1)
  const mf = path.join(dir, MANIFEST_FILE);
  if (!existsSync(mf)) { errors.push(`thiếu ${MANIFEST_FILE}`); return out(); }
  const ms = lstatSync(mf);
  if (!ms.isFile()) { errors.push(`${MANIFEST_FILE} không phải tệp thường`); return out(); }
  if (ms.size > MAX_MANIFEST) { errors.push(`${MANIFEST_FILE} quá 256 KB`); return out(); }
  let m: Record<string, unknown>;
  try { const j: unknown = JSON.parse(readFileSync(mf, 'utf8')); if (!isObj(j)) throw new Error('không phải đối tượng'); m = j; }
  catch (e) { errors.push(`${MANIFEST_FILE} không đọc được JSON: ${(e as Error).message}`); return out(); }
  const str = (k: string) => (typeof m[k] === 'string' ? (m[k] as string) : undefined);
  if (m.contract !== 'bizcity_module@1') errors.push(`contract phải là "bizcity_module@1"`);
  if (m.kind !== 'module') errors.push(`kind phải là "module"`);
  const key = str('key'), id = str('id'), version = str('version'), label = str('label');
  if (!key || !KEY_RE.test(key)) errors.push(`key "${key ?? ''}" sai khuôn (${KEY_RE})`);
  if (!id || !ID_RE.test(id)) errors.push(`id "${id ?? ''}" sai khuôn <ns>.<key>`);
  else if (key && keyOfId(id) !== key) errors.push(`id "${id}" phải kết thúc bằng ".${key}"`);
  if (!version || !SEMVER_RE.test(version)) errors.push(`version "${version ?? ''}" không phải semver x.y.z`);
  if (!label) errors.push('thiếu label');
  if (!str('description')) errors.push('thiếu description');
  if (!Array.isArray(m.owners) || !m.owners.length || !m.owners.every((o) => typeof o === 'string' && /^@[A-Za-z0-9_/-]+$/.test(o))) errors.push('owners phải là danh sách "@tên" (ít nhất một)');
  if (!str('standard') || !/^[\^~>=<]*\d+(\.\d+){0,2}/.test(str('standard')!)) errors.push('standard phải là khoảng phiên bản của Standard, vd "^1.0"');
  const req = isObj(m.requires) ? m.requires : undefined;
  if (!req || !Array.isArray(req.capabilities)) errors.push('requires.capabilities bắt buộc (có thể rỗng)');
  const reqModules: Record<string, string> = {};
  if (req && req.modules !== undefined) {
    if (!isObj(req.modules)) errors.push('requires.modules phải là { "<id>": "<khoảng semver>" }');
    else for (const [depId, range] of Object.entries(req.modules)) {
      if (!ID_RE.test(depId)) errors.push(`requires.modules: "${depId}" không phải id <ns>.<key>`);
      else if (typeof range !== 'string' || !validRange(range)) errors.push(`requires.modules.${depId}: "${String(range)}" không phải khoảng semver`);
      else reqModules[depId] = range;
    }
  }
  if (errors.length || !key || !id || !version || !label) return out({ ...(key && id && version ? { manifest: { ...m, id, key, version, label: label ?? '' } } : {}) });
  const manifest = { ...m, id, key, version, label };

  // 3. Action / quyền: tiền tố + không trùng với app
  const actions = Array.isArray(m.actions) ? m.actions.filter((a): a is string => typeof a === 'string') : [];
  const takenA = new Set(ctx.takenActions ?? []);
  for (const a of actions) {
    if (!ACTION_RE.test(a) || !a.startsWith(`${key}.`)) errors.push(`action "${a}" phải dạng "${key}.<…>" (STD-ACT-6)`);
    if (takenA.has(a)) errors.push(`action "${a}" trùng action đã có của app`);
  }
  if (new Set(actions).size !== actions.length) errors.push('actions có mã trùng');
  const perms = Array.isArray(m.permissions) ? m.permissions.map((p) => (isObj(p) ? String(p.key ?? '') : '')) : [];
  const takenP = new Set(ctx.takenPermissions ?? []);
  for (const p of perms) {
    if (!PERM_RE.test(p) || !p.startsWith(`${key}:`)) errors.push(`quyền "${p}" phải dạng "${key}:<việc>"`);
    if (takenP.has(p)) errors.push(`quyền "${p}" trùng quyền đã có`);
  }
  if (isObj(m.data) && m.data.schema !== undefined && m.data.schema !== `mod_${key.replace(/-/g, '_')}`) errors.push(`data.schema phải là "mod_${key.replace(/-/g, '_')}"`);

  // 4. Khoá trùng / hạ cấp với module đã cài
  const installed = ctx.installed ?? [];
  const same = installed.find((x) => x.key === key);
  if (same && same.id !== id) errors.push(`khoá "${key}" đã thuộc module khác (${same.id}) — đổi key`);
  const sameId = installed.find((x) => x.id === id && x.key !== key);
  if (sameId) errors.push(`id "${id}" đã cài với khoá khác (${sameId.key})`);
  let action: InspectPlan['action'] = 'install';
  if (same && same.id === id) {
    if (same.version === version) action = 'unchanged';
    else if (satisfies(version, `>${same.version}`, { includePrerelease: true })) action = 'upgrade'; // [2026-12-08 05:00 PM Johnny Chu - Chu Hoàng Anh] L-188 — so thứ tự thuần: 1.1.0-beta.1 vẫn là bản mới hơn 1.0.0
    else errors.push(`hạ cấp ${same.version} → ${version} không được phép (cài bản cao hơn, hoặc gỡ có sao lưu)`);
  }

  // 5. Phụ thuộc + vòng (planModules của lõi, theo khoá)
  const pool = new Map<string, PlannableModule & { id: string }>();
  for (const x of installed) pool.set(x.key, { id: x.id, manifest: { key: x.key, version: x.version } });
  for (const c of ctx.candidates ?? []) pool.set(c.key, { id: c.id, manifest: { key: c.key, version: c.version }, requires: { modules: Object.fromEntries(Object.entries(c.requires ?? {}).map(([d, r]) => [keyOfId(d), r])) } });
  for (const depId of Object.keys(reqModules)) {
    const have = [...pool.values()].find((p) => p.id === depId);
    if (!have) errors.push(`cần module ${depId} (${reqModules[depId]}) nhưng chưa cài`);
    else if (!satisfies(have.manifest.version, reqModules[depId]!)) errors.push(`cần ${depId} ${reqModules[depId]}, đang có ${have.manifest.version}`);
  }
  pool.set(key, { id, manifest: { key, version }, requires: { modules: Object.fromEntries(Object.entries(reqModules).map(([d, r]) => [keyOfId(d), r])) } });
  for (const e of planModules([...pool.values()]).errors) if (/vòng phụ thuộc/.test(e) && e.includes(key)) errors.push(e);

  // 6. Mã đi kèm + migration
  if (!existsSync(path.join(dir, ENTRY_FILE))) errors.push(`thiếu ${ENTRY_FILE} (điểm nạp module: defineModule + defineEntity / defineScreen)`);
  const pkg = path.join(dir, 'package.json');
  if (existsSync(pkg)) {
    try {
      const scripts = (JSON.parse(readFileSync(pkg, 'utf8')) as { scripts?: Record<string, string> }).scripts ?? {};
      for (const s of INSTALL_SCRIPTS) if (scripts[s]) errors.push(`package.json có script "${s}" — module không được chạy script lúc cài`);
    } catch { errors.push('package.json không đọc được JSON'); }
  }
  const migDir = path.join(dir, 'migrations');
  const migrations: string[] = [];
  if (existsSync(migDir) && lstatSync(migDir).isDirectory()) {
    for (const f of readdirSync(migDir).sort()) {
      if (!MIGRATION_RE.test(f)) { errors.push(`migrations/${f}: tên phải dạng NNNN_<tên>.sql`); continue; }
      migrations.push(f);
      const body = readFileSync(path.join(migDir, f), 'utf8').replace(/--[^\n]*/g, '');
      if (body.split(';').some(destructive)) warnings.push(`migrations/${f}: có câu phá huỷ / đổi kiểu dữ liệu — cần người duyệt và bản sao lưu trước khi áp`);
    }
  }
  if (!Array.isArray(m.permissions) || !perms.length) warnings.push('module không khai quyền riêng (permissions[]) — dùng quyền chung của app');

  const plan: InspectPlan = { action, ...(same && action !== 'install' ? { from: same.version } : {}), to: version, migrations, actions, permissions: perms, requires: reqModules };
  return out({ manifest, plan, hash: hashModuleDir(dir) });
}
