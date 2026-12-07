// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:38 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 4 (ADR-0014 D1, D2) — `bizcity template list | check | digest | create`: gom công cụ TẠM của lane I
//   (tools/opensilk-template.mjs, TPL-0.1, bizcity_template@1) vào CLI của lõi. KHÔNG viết lại, KHÔNG sửa công cụ: nạp hàm xuất của nó từ bản open-silk
//   (như `doctor --tim` nạp tools/tim-loi.mjs) ⇒ cùng luật TPL-1…7, cùng kết quả. CLI chỉ thêm: khuôn JSON / mã thoát chung, --param lặp, đường dẫn theo thư mục gọi.
//   Không chạy một dòng mã nào của khuôn (R-TPL-1) — đó là việc của công cụ, giữ nguyên.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const TEMPLATE_TOOL = path.join('tools', 'opensilk-template.mjs');
const fail = (code, message, { remedy, exit = 1, details } = {}) => Object.assign(new Error(message), { code, remedy, exit, details });

/** Nạp công cụ khuôn của bản open-silk. Bản chưa build (module-sdk/dist) ⇒ lỗi rõ lệnh build khi công cụ cần tới. */
export async function loadTemplateTool(coreDir) {
  const file = path.join(coreDir, TEMPLATE_TOOL);
  if (!existsSync(file)) throw fail('CLI_CORE_NOT_FOUND', `${coreDir} has no ${TEMPLATE_TOOL}`, { remedy: 'pass --core <open-silk checkout> (0.8.0-beta.4 or later)', exit: 2 });
  return import(pathToFileURL(file).href);
}

/** Lỗi TPL-* của công cụ ⇒ lỗi CLI (thoát 1, giữ mã / lý do / cách sửa / chỗ). */
const asCli = (T, e) => {
  if (e instanceof T.TemplateError) return fail(e.code, e.message, { remedy: e.remedy, details: e.where === undefined ? undefined : { where: e.where } });
  if (e?.code === 'ERR_MODULE_NOT_FOUND' && /module-sdk[\\/]dist/.test(e.message)) return fail('CLI_CORE_NOT_BUILT', 'the open-silk checkout is not built (module-sdk/dist missing)', { remedy: 'pnpm install && pnpm run build in the open-silk checkout' });
  return e;
};

/** `--param k=v` (lặp được) ⇒ { k: v }. Sai khuôn ⇒ TPL-7 như công cụ. */
export function paramsOf(list) {
  const out = {};
  for (const kv of list ?? []) {
    const i = kv.indexOf('=');
    if (i < 1) throw fail('TPL-7', `--param "${kv}" must be k=v`, { remedy: 'e.g. --param title="My assets"' });
    out[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return out;
}

/**
 * Chạy một lệnh template. `sub`: list | check | digest | create. Trả dữ liệu cho khuôn { ok, data }; khuôn hỏng / không khớp lõi ⇒ ném lỗi thoát 1
 * kèm báo cáo trong details (giống công cụ: `list` có khuôn hỏng ⇒ thoát 1).
 */
export async function template(sub, pos, flags, { coreDir, cwd, by }) {
  const T = await loadTemplateTool(coreDir);
  const dirArg = () => {
    if (!pos[0]) throw fail('CLI_USAGE', `template ${sub} needs a template folder`, { remedy: `bizcity template ${sub} <folder>`, exit: 2 });
    return path.resolve(cwd, pos[0]);
  };
  try {
    if (sub === 'list') {
      const roots = T.registryRoots();
      const all = (await T.listTemplates(roots)).map((t) => ({ ...t, dir: t.dir.split(path.sep).join('/') }));
      const data = { core: coreDir, roots: roots.map((r) => r.split(path.sep).join('/')), templates: all };
      const bad = all.filter((t) => !t.ok);
      if (bad.length) throw fail('CLI_TEMPLATE_INVALID', `${bad.length} template(s) not usable: ${bad.map((t) => t.id).join(', ')}`, { details: data });
      return data;
    }
    if (sub === 'check') {
      const c = await T.checkTemplate(dirArg());
      const data = { id: c.manifest.id, version: c.manifest.version, files: c.files.length, digest: c.digest, core: c.core, coreRange: c.manifest.compat.core, compatible: c.compatible };
      if (!c.compatible) throw fail('TPL-3', `template ${c.manifest.id}@${c.manifest.version} needs core ${c.manifest.compat.core}, the checkout is ${c.core}`, { remedy: 'use a matching core, or a template version made for this core', details: data });
      return data;
    }
    if (sub === 'digest') {
      const dir = dirArg();
      const m = T.readManifest(dir);
      const digest = T.computeDigest(dir, T.listFiles(dir, m));
      // cùng cách ghi như `opensilk-template digest --write`: chỉ đổi trường digest của manifest
      if (flags.write && digest !== m.digest) { const raw = JSON.parse(readFileSync(path.join(dir, T.MANIFEST), 'utf8')); raw.digest = digest; writeFileSync(path.join(dir, T.MANIFEST), `${JSON.stringify(raw, null, 2)}\n`); }
      return { id: m.id, digest, previous: m.digest, written: Boolean(flags.write) && digest !== m.digest };
    }
    if (sub === 'create') {
      const name = pos[0];
      if (!name || !flags.template) throw fail('CLI_USAGE', 'template create needs <name> and --template <id|folder>', { remedy: 'bizcity template create my-assets --template personal-assets', exit: 2 });
      const tpl = /[\\/]/.test(flags.template) || flags.template.startsWith('.') ? path.resolve(cwd, flags.template) : flags.template;
      const r = await T.createApp({ name, template: tpl, to: path.resolve(cwd, flags.to ?? name), params: paramsOf(flags.param), by, dryRun: Boolean(flags['dry-run']) });
      return { ...r, from: r.from.split(path.sep).join('/'), to: r.to.split(path.sep).join('/') };
    }
    throw fail('CLI_USAGE', `unknown command "template ${sub ?? ''}"`, { remedy: 'bizcity template list | check <folder> | digest <folder> [--write] | create <name> --template <id|folder>', exit: 2 });
  } catch (e) { throw asCli(T, e); }
}
