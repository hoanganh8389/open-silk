// @bizcity-layer P permissions
// [2026-12-20 09:19 PM Johnny Chu - Chu Hoàng Anh] L1-06 — che trường ở máy chủ cho màn, báo cáo và tệp ngoài engine danh sách (chứng từ có dòng hàng, API tự viết)
import type { Permission } from './auth.js';

/**
 * Remove the values the viewer may not see from a record, a list of records or a nested document, before it leaves the server.
 * `rules` maps a path to the permission needed to see it; `*` walks every element of an array (`lines.*.price`), and a top-level array is walked automatically.
 * A hidden value becomes `null` (never partially shown). The input is not modified; `masked` lists the paths hidden from this viewer.
 * Without a viewer (system call) nothing is hidden. Compute totals only from fields the viewer may see: a total of a hidden column must be listed in `rules` too.
 * @bizcity-role GRD
 */
export function maskFields<T>(value: T, rules: Record<string, Permission>, viewer: { can(p: Permission): boolean } | undefined): { value: T; masked: string[] } {
  const masked = viewer ? Object.keys(rules).filter((path) => !viewer.can(rules[path]!)) : [];
  let out: unknown = value;
  for (const path of masked) out = hide(out, path.split('.'));
  return { value: out as T, masked };
}

function hide(node: unknown, path: string[]): unknown {
  if (Array.isArray(node)) return node.map((x) => hide(x, path[0] === '*' ? path.slice(1) : path));
  const [head, ...rest] = path;
  if (!node || typeof node !== 'object' || !Object.hasOwn(node, head!)) return node;
  const rec = node as Record<string, unknown>;
  return { ...rec, [head!]: rest.length ? hide(rec[head!], rest) : null };
}
