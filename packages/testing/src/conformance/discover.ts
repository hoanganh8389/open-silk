// @bizcity-layer P testing
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — tìm và nạp check, chuyển từ open-ketoan tests/conformance/lib/discover.mjs (thư mục do app chỉ định)
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { CheckDef, DiscoveredCheck, Lane } from './types.js';

/**
 * File name pattern of a check module: `*.check.mjs` or `*.diag.mjs`.
 * @bizcity-role TST CTR
 */
export const CHECK_FILE = /\.(check|diag)\.mjs$/;

/**
 * Nạp một tệp check: `checks` (mảng) hoặc `default` (một check).
 * @bizcity-role TST
 */
export async function loadChecks(url: string): Promise<CheckDef<any>[]> {
  const mod = await import(url);
  const list = mod.checks ?? (mod.default ? [mod.default] : []);
  if (!Array.isArray(list)) throw new Error(`${url}: "checks" phải là mảng`);
  return list as CheckDef<any>[];
}

/**
 * A directory to search for checks, with an optional default lane.
 * @bizcity-role TST CTR
 */
export interface CheckDir { dir: string; lane?: Lane }

/**
 * Tìm check trong các thư mục (đệ quy). Lane: check tự khai > lane của thư mục > theo đuôi tệp (`.diag.mjs` ⇒ diagnostics).
 * Trùng id ⇒ lỗi (một id chỉ một chủ). Kết quả sắp theo id (số tự nhiên).
 * @bizcity-role TST
 */
// [2026-12-11 06:09 PM Johnny Chu - Chu Hoàng Anh] S046-6 / T09 — tách hàm cho dưới ngưỡng độ phức tạp (lean code), không đổi hành vi
export async function discoverChecks(dirs: CheckDir[]): Promise<DiscoveredCheck[]> {
  const out: DiscoveredCheck[] = [];
  const owner = new Map<string, string>();
  const files = dirs.flatMap(({ dir, lane }) => walk(dir).filter((f) => CHECK_FILE.test(f)).map((file) => ({ file, lane })));
  for (const { file, lane } of files) {
    for (const c of await loadChecks(pathToFileURL(file).href)) out.push(admit(c, file, lane, owner));
  }
  return out.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
}

/** Kiểm một check vừa nạp (có id + run, id chưa ai giữ) và gắn lane: check tự khai > thư mục > đuôi tệp. */
function admit(c: CheckDef<any>, file: string, lane: Lane | undefined, owner: Map<string, string>): DiscoveredCheck {
  if (!c || typeof c.id !== 'string' || !c.id || typeof c.run !== 'function') throw new Error(`${file}: check thiếu id hoặc run()`);
  const prev = owner.get(c.id);
  if (prev) throw new Error(`trùng id check ${c.id}: ${prev} và ${file}`);
  owner.set(c.id, file);
  const byExt: Lane = file.endsWith('.diag.mjs') ? 'diagnostics' : 'selfcheck';
  return { ...c, lane: (c.lane as Lane | undefined) ?? lane ?? byExt, file };
}

function walk(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap((e) => { const p = path.join(dir, e.name); return e.isDirectory() ? walk(p) : [p]; })
    .sort();
}
