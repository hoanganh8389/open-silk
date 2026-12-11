// [2026-12-11 05:31 PM Johnny Chu - Chu Hoàng Anh] S046-6 — ngữ cảnh check: phần chung của lõi + phần riêng của app (mô-đun ngữ cảnh)
import type { CheckContextBase, Finding } from './types.js';

export interface ContextOptions {
  root: string;
  mode?: string;
  args?: Record<string, unknown>;
  db?: unknown;
  /** URL tệp (file://…) của mô-đun app xuất `createContext(base)` — trả ngữ cảnh riêng của app (vd. đọc repo, migration, chuẩn). */
  contextModule?: string;
}

/** Ngữ cảnh chung của lõi: gốc, chế độ, tham số, CSDL (diagnostics) và `finding()` dựng một phát hiện. */
export function baseContext({ root, mode = 'repo', args = {}, db }: ContextOptions): CheckContextBase {
  return {
    root, mode, args, ...(db === undefined ? {} : { db }),
    finding(file: string | null, line: number | null, message: string, key?: string | null): Finding {
      return { file: file ?? null, line: line ?? null, message, key: key ?? null };
    },
  };
}

/** Dựng ngữ cảnh: có mô-đun app ⇒ `createContext(base)` của app (thiếu hàm ⇒ lỗi rõ); không có ⇒ phần chung. */
export async function buildContext(opts: ContextOptions): Promise<unknown> {
  const base = baseContext(opts);
  if (!opts.contextModule) return base;
  const mod = await import(opts.contextModule);
  const make = mod.createContext ?? mod.default?.createContext;
  if (typeof make !== 'function') throw new Error(`${opts.contextModule}: không xuất createContext(base)`);
  return make(base);
}
