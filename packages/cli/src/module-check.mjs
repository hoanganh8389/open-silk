// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 (ADR-0014 D1: module new / CHECK / list) — `bizcity module check <khoá|thư mục>`, không cần CSDL.
//   Không viết luật thứ hai: luật manifest = inspectModuleDir của @bizcity/module-sdk mà APP đã cài (cùng luật lúc cài); nạp module.mjs để lõi tự chặn
//   (defineModule: STD-MOD-2 / STD-ACT-6); CLI chỉ thêm phần đối chiếu manifest ↔ mã mà lõi chưa so (action khai mà không định nghĩa, khoá khác nhau, thiếu dir)
//   và cảnh báo khi module chưa có trong danh sách module của app. Rút ý từ open-ketoan packages/cli moduleCheck @ 3fce2964 (module mới phải ĐẠT trước khi viết thêm).
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const KEY_RE = /^[a-z][a-z0-9-]{1,31}$/;
const MODULES_DIR = 'modules';
const readJson = (f) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return null; } };

/** Module đã có trong `modules/` của app (đọc manifest, không nạp mã). */
export function appModuleManifests(appDir) {
  const root = path.join(appDir, MODULES_DIR);
  if (!existsSync(root)) return [];
  const out = [];
  for (const d of readdirSync(root, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const m = readJson(path.join(root, d.name, 'bizcity.module.json'));
    if (m) out.push({ folder: d.name, manifest: m });
  }
  return out;
}

/** Thư mục module từ đối số: khoá ⇒ modules/<key>, còn lại coi là đường dẫn. */
export function moduleDirOf(appDir, arg) {
  if (KEY_RE.test(arg) && !existsSync(path.resolve(appDir, arg))) return path.join(appDir, MODULES_DIR, arg);
  return path.resolve(appDir, arg);
}

/**
 * Kiểm một module của app, không CSDL: luật bizcity_module@1 (inspectModuleDir của module-sdk app đã cài)
 * + nạp module.mjs: export mặc định có manifest cùng khoá, action khai ↔ action định nghĩa khớp nhau, có `dir`
 * + đã có trong danh sách module của app chưa (cảnh báo).
 * deps: { sdk, loadApp } — sdk = @bizcity/module-sdk của app; loadApp() = { modules } của app (có thể ném).
 */
export async function moduleCheck(appDir, arg, { sdk, dropInSdk, loadApp }) {
  const dir = moduleDirOf(appDir, arg);
  const others = appModuleManifests(appDir).filter((e) => path.join(appDir, MODULES_DIR, e.folder) !== dir);
  const takenActions = others.flatMap((e) => (Array.isArray(e.manifest.actions) ? e.manifest.actions : []));
  const takenPermissions = others.flatMap((e) => (Array.isArray(e.manifest.permissions) ? e.manifest.permissions.map((p) => p?.key).filter(Boolean) : []));
  const r = sdk.inspectModuleDir(dir, { root: appDir, takenActions, takenPermissions });
  const errors = [...r.errors]; const warnings = [...r.warnings];
  const rel = path.relative(appDir, dir).split(path.sep).join('/');
  let code = 'skip'; let shape = null;
  if (r.manifest && existsSync(path.join(dir, 'module.mjs')) && lstatSync(path.join(dir, 'module.mjs')).isFile()) {
    try {
      const entry = (await import(pathToFileURL(path.join(dir, 'module.mjs')).href)).default;
      // hai khuôn của lõi: module tĩnh (export default { ...defineModule(…), dir }) hoặc module thả vào (export default (sdk) => defineModule(…)) —
      // khuôn thả vào gọi đúng như bộ nạp dev của module-sdk: entry(DROP_IN_SDK)
      shape = typeof entry === 'function' ? 'drop-in' : 'static';
      const mod = shape === 'drop-in' ? entry(await dropInSdk()) : entry;
      if (!mod || typeof mod !== 'object') errors.push('module.mjs: no module in the default export (export default { ...defineModule({ manifest, actions }), dir }, or export default (sdk) => sdk.defineModule(…))');
      else {
        if (mod.manifest?.key !== r.manifest.key) errors.push(`module.mjs: default export manifest key "${mod.manifest?.key ?? ''}" ≠ bizcity.module.json key "${r.manifest.key}"`);
        const declared = new Set(r.plan?.actions ?? []);
        // action sinh cho thực thể của module cũng tính là đã định nghĩa (cùng cách defineModule tính, MOD-1.7)
        const generated = (mod.entities ?? []).flatMap((e) => Object.values(e?.actions ?? {}).map((a) => a?.id));
        const defined = new Set([...(mod.actions ?? []).map((a) => a?.id), ...generated].filter(Boolean));
        // ngược lại (định nghĩa mà chưa khai) defineModule của lõi đã chặn lúc nạp (STD-MOD-2) — không viết luật thứ hai
        for (const a of declared) if (!defined.has(a)) errors.push(`action "${a}" is listed in bizcity.module.json but module.mjs does not define it`);
        if (shape === 'static' && !mod.dir) warnings.push('module.mjs: default export has no `dir` — its code hash cannot be recorded at install');
        code = errors.length ? 'fail' : 'pass';
      }
    } catch (e) {
      errors.push(`module.mjs failed to load: ${e?.message ?? e}`);
      code = 'fail';
    }
  }
  let registered = null;
  if (r.manifest) {
    try {
      const app = await loadApp();
      registered = app.modules.some((m) => m?.manifest?.key === r.manifest.key);
      if (!registered) warnings.push(`"${r.manifest.key}" is not in the app's module list yet — ${shape === 'drop-in' ? "the app's drop-in loader must pick up its folder" : 'import it in modules.mjs'}, or install will not see it`);
    } catch (e) {
      warnings.push(`app module list not loaded: ${e?.message ?? e}`);
    }
  }
  return {
    ok: errors.length === 0, dir: rel,
    ...(r.manifest ? { module: { id: r.manifest.id, key: r.manifest.key, version: r.manifest.version } } : {}),
    errors, warnings, code, shape, registered,
    ...(r.plan ? { actions: r.plan.actions, migrations: r.plan.migrations } : {}),
    ...(r.hash ? { hash: r.hash } : {}),
    notChecked: [...r.notChecked, 'database: run `bizcity module install --dry-run` or `bizcity doctor` for the installed state'],
  };
}
