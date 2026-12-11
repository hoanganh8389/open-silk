// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — tìm và nạp check, chuyển từ open-ketoan tests/conformance/lib/discover.mjs (thư mục do app chỉ định)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CheckDef, DiscoveredCheck, Lane } from './types.js';

export const CHECK_FILE = /\.(check|diag)\.mjs$/;

/** Nạp một tệp check: `checks` (mảng) hoặc `default` (một check). */
export async function loadChecks(url: string): Promise<CheckDef<any>[]> {
  const mod = await import(url);
  const list = mod.checks ?? (mod.default ? [mod.default] : []);
  if (!Array.isArray(list)) throw new Error(`${url}: "checks" phải là mảng`);
  return list as CheckDef<any>[];
}

export interface CheckDir { dir: string; lane?: Lane }

/**
 * Tìm check trong các thư mục (đệ quy). Lane: check tự khai > lane của thư mục > theo đuôi tệp (`.diag.mjs` ⇒ diagnostics).
 * Trùng id ⇒ lỗi (một id chỉ một chủ). Kết quả sắp theo id (số tự nhiên).
 */
export async function discoverChecks(dirs: CheckDir[]): Promise<DiscoveredCheck[]> {
  const out: DiscoveredCheck[] = [];
  const owner = new Map<string, string>();
  for (const { dir, lane } of dirs) {
    for (const file of walk(dir)) {
      if (!CHECK_FILE.test(file)) continue;
      for (const c of await loadChecks(pathToFileURL(file).href)) {
        if (!c || typeof c.id !== 'string' || !c.id || typeof c.run !== 'function') throw new Error(`${file}: check thiếu id hoặc run()`);
        const prev = owner.get(c.id);
        if (prev) throw new Error(`trùng id check ${c.id}: ${prev} và ${file}`);
        owner.set(c.id, file);
        const byExt: Lane = file.endsWith('.diag.mjs') ? 'diagnostics' : 'selfcheck';
        out.push({ ...c, lane: (c.lane as Lane | undefined) ?? lane ?? byExt, file });
      }
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => { const p = path.join(dir, e.name); return e.isDirectory() ? walk(p) : [p]; })
    .sort();
}
