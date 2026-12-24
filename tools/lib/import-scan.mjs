// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 03:16 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 10 (Trust T01) — MỘT bộ quét import của app vào lõi, tách từ tools/ma-tran-app.mjs (khớp tên) để
//   tools/be-mat.mjs (bề mặt công khai) dùng chung — không lập bộ quét thứ hai. Hành vi giữ nguyên bản trong ma-tran-app.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';

/** Mọi tệp mã (.ts .tsx .mts .mjs) dưới `d`, bỏ node_modules / dist. */
export function walk(d, out = []) {
  if (!existsSync(d)) return out;
  for (const n of readdirSync(d)) { if (n === 'node_modules' || n === 'dist') continue; const p = path.join(d, n); if (statSync(p).isDirectory()) walk(p, out); else if (/\.(ts|tsx|mts|mjs)$/.test(n)) out.push(p); }
  return out;
}
// [2026-12-22 03:50 PM Võ Hoàng] VFER-024 (ADR-0025 D5b) — web-shell viết bằng .tsx ⇒ tìm cả .tsx (đóng góp)
/** `<base>.ts` / `.tsx` hoặc `<base>/index.ts` / `index.tsx`. */
export const resolveTs = (base) => [base + '.ts', base + '.tsx', path.join(base, 'index.ts'), path.join(base, 'index.tsx')].find((c) => existsSync(c)) ?? null;

/** Bộ đọc tên export (theo chữ, theo `export *` tương đối và `export * from '@bizcity/contracts'`) của lõi ở `core`. */
export function makeExportNames(core) {
  const cache = new Map();
  const exportNames = (file, seen = new Set()) => {
    if (cache.has(file)) return cache.get(file);
    if (seen.has(file)) return new Set(); seen.add(file);
    const s = readFileSync(file, 'utf8'); const names = new Set();
    for (const m of s.matchAll(/export\s+(?:declare\s+)?(?:async\s+)?(?:const|let|function\*?|class|type|interface|enum|abstract class)\s+([A-Za-z0-9_$]+)/g)) names.add(m[1]);
    for (const m of s.matchAll(/export\s+(?:type\s+)?\{([^}]+)\}/g)) for (const x of m[1].split(',')) { const n = x.trim().split(/\s+as\s+/).pop().replace(/^type\s+/, '').trim(); if (n) names.add(n); }
    for (const m of s.matchAll(/export\s+\*\s+from\s+['"](\.[^'"]+)['"]/g)) { const t = resolveTs(path.resolve(path.dirname(file), m[1].replace(/\.js$/, ''))); if (t) for (const n of exportNames(t, seen)) names.add(n); }
    if (/export\s+\*\s+from\s+['"]@bizcity\/contracts['"]/.test(s)) for (const n of exportNames(resolveTs(path.join(core, 'packages/contracts/src/index')), seen)) names.add(n);
    cache.set(file, names); return names;
  };
  return exportNames;
}

// [2026-12-10 08:58 PM Johnny Chu - Chu Hoàng Anh] L-167 (DK-080 D11) — `@ketoan/contracts` là gói CỦA open-ketoan (packages/accounting-contracts trong repo app) từ 0.8.0-beta.3, lõi thôi phát hành
//   `@bizcity/accounting-contracts`. Coi nó là gói lõi làm be-mat báo 62 tên "app dùng tên lõi không còn" giả (đo trên open-ketoan dev 96904ee1).
/** Gói lõi mà một import trỏ tới. */
// [2026-12-22 03:50 PM Võ Hoàng] VFER-024 (ADR-0025 D5b) — quét cả import `@bizcity/web-shell` để gói giao diện vào ảnh bề mặt công khai (trước đây 0 tên web-shell; đổi props không bị bắt) (đóng góp)
export const corePkgOf = (spec) => (spec === '@bizcity/platform' ? 'platform' : spec === '@bizcity/web-shell' ? 'web-shell' : 'contracts');
const IMPORT_RE = /import\s+(?:type\s+)?(\{[^}]*\})?[^'"]*?from\s+['"](@bizcity\/platform|@bizcity\/contracts|@bizcity\/web-shell)(\/[^'"]*)?['"]/g;

/**
 * Mọi import của app vào lõi: [{ spec, pkg, sub, names[], from }] — `sub` không có đuôi .js, 'index' khi import gốc gói.
 * Bắt cả kiểu `core('platform/dist/<đường>.js')` của khuôn app (TPL-5, examples/*): đường dẫn đó ⇒ pkg platform, sub <đường>, tên lấy từ
 * `const { a, b } = await import(core(...))` ngay trên dòng.
 */
export function scanImports(root, dirs) {
  const out = [];
  for (const d of dirs) for (const f of walk(path.join(root, d))) {
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(IMPORT_RE)) {
      const sub = (m[3] ?? '').replace(/^\//, '').replace(/\.js$/, '') || 'index';
      const names = (m[1] ?? '').replace(/[{}]/g, '').split(',').map((raw) => raw.trim().replace(/^type\s+/, '').split(/\s+as\s+/)[0].trim()).filter(Boolean);
      out.push({ spec: m[2], pkg: corePkgOf(m[2]), sub, names, from: path.relative(root, f) });
    }
    // core('<gói>/dist/<đường>.js') ⇒ gói là đoạn đầu (platform, module-sdk, web-shell…); P('<đường>.js') của app mẫu cũ = platform/dist
    for (const m of src.matchAll(/const\s*\{([^}]*)\}\s*=\s*await\s+import\(\s*(core|P)\(\s*['"`]([a-z0-9/_-]+)\.js['"`]\s*\)\s*\)/g)) {
      const names = m[1].split(',').map((raw) => raw.trim().split(/\s*:\s*/)[0].trim()).filter(Boolean);
      const dm = /^([a-z0-9-]+)\/dist\/(.+)$/.exec(m[3]);
      const [pkg, sub] = m[2] === 'core' && dm ? [dm[1], dm[2]] : ['platform', m[3]];
      out.push({ spec: pkg === 'platform' ? '@bizcity/platform' : `@bizcity/${pkg}`, pkg, sub, names, from: path.relative(root, f) });
    }
  }
  return out;
}

/** Khớp tên: mỗi import trỏ đúng tệp + tên export có ở lõi `core`. Trả { n, miss[] } như bản cũ của ma-tran-app. */
export function nameCheck(core, root, dirs) {
  const exportNames = makeExportNames(core);
  const all = scanImports(root, dirs).filter((x) => !x.from.includes('core.mjs'));
  const miss = [];
  for (const x of all) {
    const file = resolveTs(path.join(core, 'packages', x.pkg, 'src', x.sub));
    if (!file) { miss.push(`${x.spec}/${x.sub} (không có tệp) ← ${x.from}`); continue; }
    for (const name of x.names) if (!exportNames(file).has(name)) miss.push(`${x.spec}/${x.sub} → ${name} ← ${x.from}`);
  }
  return { n: all.length, miss };
}
