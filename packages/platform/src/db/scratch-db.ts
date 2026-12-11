// @bizcity-layer P data
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — CSDL tạm cho kiểm khôi phục (verifyBackup của @bizcity/server): tạo, trả URL, xoá
/**
 * `createScratchDatabase(adminUrl)` tạo một database mới, rỗng (`template0`), tên `bizcity_kiem_<ngẫu nhiên>`, bằng kết nối có quyền
 * CREATE DATABASE; trả URL trỏ vào nó và `drop()` (DROP … WITH (FORCE), gọi nhiều lần vô hại). Không bao giờ chạm database khác.
 */
import { randomBytes } from 'node:crypto';
import pg from 'pg';
import { guardClient } from './site.js';

export interface ScratchDatabase { name: string; url: string; drop(): Promise<boolean> }

const quoteIdent = (n: string) => `"${n.replace(/"/g, '""')}"`;

export async function createScratchDatabase(adminUrl: string, prefix = 'bizcity_kiem'): Promise<ScratchDatabase> {
  if (!/^[a-z][a-z0-9_]{0,30}$/.test(prefix)) throw new Error(`scratch database prefix must be lowercase letters, digits or _ (got ${prefix})`);
  const name = `${prefix}_${randomBytes(6).toString('hex')}`;
  const run = async (sql: string) => {
    const c = guardClient(new pg.Client({ connectionString: adminUrl }));
    await c.connect();
    try { await c.query(sql); } finally { await c.end().catch(() => {}); }
  };
  await run(`CREATE DATABASE ${quoteIdent(name)} TEMPLATE template0`);
  const u = new URL(adminUrl);
  u.pathname = `/${name}`;
  let dropped = false;
  return {
    name, url: u.toString(),
    async drop() {
      if (dropped) return true;
      dropped = await run(`DROP DATABASE IF EXISTS ${quoteIdent(name)} WITH (FORCE)`).then(() => true, () => false);
      return dropped;
    },
  };
}
