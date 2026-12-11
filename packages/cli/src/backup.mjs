// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — lệnh instance backup | check | verify (sao lưu dùng chung trên instance export / restore)
//   Cấu hình của app: package.json "bizcity": { "backup": { "dir": "backups", "keep": 14, "prefix": "<tên app>", "verify": "<lệnh kiểm sau khôi phục>" } }.
//   Cờ thắng cấu hình. verify chạy qua shell với DATABASE_URL trỏ vào CSDL tạm (vd open-ketoan: node tests/conformance/selfcheck.mjs --lane diagnostics).
import path from 'node:path';

/** Cấu hình sao lưu của app + cờ. */
// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 / T09 — gộp mặc định một lần (độ phức tạp ≤ 10)
const DEFAULTS = { dir: 'backups', keep: 14 };
export function backupConfig(pkg, flags, dir) {
  const c = { ...DEFAULTS, prefix: pkg?.name ?? 'instance', ...(pkg?.bizcity?.backup ?? {}) };
  const pick = (k) => flags[k] ?? c[k];
  const verify = String(c.verify ?? '').trim();
  return { dir: path.resolve(dir, pick('dir')), keep: Number(pick('keep')), prefix: pick('prefix'), verify: verify ? { command: verify, cwd: dir } : null };
}

/** Tệp được chỉ, hoặc bản mới nhất với --latest. */
async function fileOf({ S, cfg, pos, flags, cwd, usage }) {
  if (flags.latest) return S.latestInstanceBackup(cfg.dir, S.backupPrefixOf(cfg.prefix));
  if (pos.length !== 1) throw usage('needs one backup file or --latest', 'bizcity instance check <file.dump> | --latest');
  return path.resolve(cwd, pos[0]);
}

export const BACKUP_COMMANDS = {
  async 'instance backup'({ S, pkg, flags, dir, lock }) {
    const cfg = backupConfig(pkg, flags, dir);
    const r = await S.createBackup({ dir: cfg.dir, keep: cfg.keep, prefix: cfg.prefix, lock });
    return { file: r.file, tables: Object.keys(r.manifest.rows).length, rows: Object.values(r.manifest.rows).reduce((a, n) => a + n, 0), bytes: r.manifest.dump.bytes, removed: r.removed, keep: cfg.keep };
  },
  async 'instance check'({ S, pkg, pos, flags, dir, cwd, usage }) {
    const cfg = backupConfig(pkg, flags, dir);
    return S.checkBackup(await fileOf({ S, cfg, pos, flags, cwd, usage }));
  },
  async 'instance verify'({ S, pkg, pos, flags, dir, cwd, env, lock, usage, fail }) {
    const cfg = backupConfig(pkg, flags, dir);
    const adminUrl = flags['admin-url'] ?? env.BACKUP_ADMIN_URL;
    if (!adminUrl) throw usage('instance verify needs a connection that may CREATE DATABASE', 'pass --admin-url postgres://… or set BACKUP_ADMIN_URL');
    const file = await fileOf({ S, cfg, pos, flags, cwd, usage });
    const r = await S.verifyBackup({ file, adminUrl, verify: cfg.verify, lock, allowOtherArtifact: Boolean(flags['allow-other-artifact']), keepDatabase: Boolean(flags['keep-db']) });
    if (r.verify.ran && r.verify.exitCode !== 0) throw fail(`the app's verify command failed on the restored copy (exit ${r.verify.exitCode})`, r);
    return r;
  },
};

export const BACKUP_RENDER = {
  'instance backup': (d) => `backed up ${d.tables} table(s), ${d.rows} row(s) → ${d.file} (+ .manifest.json)${d.removed.length ? `; removed ${d.removed.length} old backup(s), keeping ${d.keep}` : ''}`,
  'instance check': (d) => `✓ ${d.file}: ${d.tables} table(s), ${d.rows} row(s), ${d.bytes} bytes, made ${d.createdAt}; dump matches its manifest`,
  'instance verify': (d) => [`✓ restored ${d.restoredTables} table(s), ${d.restoredRows} row(s) into a scratch database; schema and row counts match the backup`,
    d.verify.ran ? `✓ app verify passed (exit 0)` : '  no verify command (package.json bizcity.backup.verify) — only schema and row counts were checked',
    d.dropped ? '  scratch database dropped' : `  scratch database kept: ${d.database}`].join('\n'),
};
