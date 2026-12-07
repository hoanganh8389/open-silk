#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 (Trust T02 — DB Lean v0) — chạy db/lean-check.ts trên CSDL chỉ có migration lõi.
//   Phát hiện đã biết nằm trong tools/kiem-lean.no.json (sổ nợ, khớp theo key#dấu vân — định nghĩa đổi ⇒ lại bị bắt; chỉ được GIẢM).
//   --check: có phát hiện MỚI ⇒ thoát 1. --ghi: ghi lại sổ nợ đúng bằng phát hiện hiện tại (chỉ khi giảm, hoặc khi chủ duyệt nợ mới).
//   Cần TEST_DATABASE_URL (quản trị, tạo / xoá CSDL oc_lean_<worktree>_test).
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN = process.env.TEST_DATABASE_URL;
if (!ADMIN) { console.error('Cần TEST_DATABASE_URL'); process.exit(2); }
process.env.DATABASE_URL ??= ADMIN;
const dist = (p) => pathToFileURL(path.join(CORE, 'packages/platform/dist', p)).href;
const pg = (await import(pathToFileURL(path.join(CORE, 'packages/platform/node_modules/pg/lib/index.js')).href)).default;
const { runMigrations } = await import(dist('db/migrate.js'));
const { PLATFORM_MIGRATIONS_DIR } = await import(dist('db/paths.js'));
const { leanCheck } = await import(dist('db/lean-check.js'));
// [2026-12-05 03:11 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 9 — `--no <tệp>`: sổ nợ khác (test dùng sổ riêng ⇒ không phụ thuộc lược đồ đang có trên main)
const NO = process.argv.includes('--no') ? path.resolve(process.argv[process.argv.indexOf('--no') + 1]) : path.join(CORE, 'tools/kiem-lean.no.json');

const name = `oc_lean_${createHash('sha256').update(CORE).digest('hex').slice(0, 6)}_test`;
if (!/^oc_[a-z0-9_]+_test$/.test(name)) throw new Error('tên CSDL thử sai khuôn');
const admin = async (sql) => { const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); try { await a.query(sql); } finally { await a.end(); } };
const url = ADMIN.replace(/\/[^/?]+(\?|$)/, `/${name}$1`);
try {
  await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`); await admin(`CREATE DATABASE ${name}`);
  await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }] });
  const c = new pg.Client({ connectionString: url }); await c.connect();
  let found; try { found = await leanCheck(c); } finally { await c.end(); }
  const debt = existsSync(NO) ? JSON.parse(readFileSync(NO, 'utf8')).known ?? [] : [];
  const tag = (f) => `${f.key}#${f.fp}`;
  const fresh = found.filter((f) => !debt.includes(tag(f)));
  const gone = debt.filter((k) => !found.some((f) => tag(f) === k));
  const by = (r) => found.filter((f) => f.rule === r).length;
  for (const f of found) console.log(`  ${fresh.includes(f) ? '✗ MỚI' : '~ đã biết'} ${f.key}#${f.fp} — ${f.detail.slice(0, 160)}`);
  if (gone.length) console.log(`  ↓ đã hết: ${gone.join(' · ')} (chạy --ghi để giảm sổ nợ)`);
  // [2026-12-05 02:27 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 — --strict: MỌI phát hiện (kể cả nợ đã biết) ⇒ không đạt — bảng điểm Trust dùng chế độ này (nợ chưa được chủ chấp nhận không thành PASS)
  const strict = process.argv.includes('--strict');
  const bad = strict ? found.length : fresh.length;
  console.log(`kiem-lean: ${found.length} phát hiện (trùng ${by('LEAN-1.trung')} · tiền tố ${by('LEAN-2.tien-to')} · khoá ngoại không chỉ mục ${by('LEAN-3.fk-khong-cm')} · không khoá chính ${by('LEAN-4.khong-pk')} · tenant_id NULL ${by('LEAN-5.tenant-null')}) · sổ nợ ${debt.length} · mới ${fresh.length}${strict ? ' · --strict' : ''} — ${bad ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  if (process.argv.includes('--ghi')) {
    writeFileSync(NO, JSON.stringify({ _note: 'Sổ nợ DB Lean v0 (tools/kiem-lean.mjs): phát hiện đã biết trên CSDL chỉ có migration lõi, khớp theo key#dấu vân. Chỉ được GIẢM; thêm nợ mới cần chủ duyệt.', known: found.map(tag) }, null, 2) + '\n');
    console.log(`đã ghi ${found.length} mục vào tools/kiem-lean.no.json`);
  }
  process.exitCode = (process.argv.includes('--check') || strict) && bad ? 1 : 0;
} finally { await admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`).catch(() => undefined); }
