#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-28 05:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 S002-1 — khớp LƯỢC ĐỒ bảng lõi giữa CSDL chỉ có migration lõi và CSDL của app
//   (mặc định open-ketoan, dãy riêng 0001…0186 + ketoanLegacyHooks). Mọi CSDL dùng chung open-core phải có cùng hình bảng lõi (PHASE-002 §0).
//   Khác biệt CÓ CHỦ Ý ghi trong DA_BIET (kèm lý do); khác biệt khác ⇒ KHÔNG ĐẠT. Cần Postgres: TEST_DATABASE_URL (CSDL quản trị, tạo / xoá CSDL *_test).
// [2026-12-03 10:39 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 (Trust Engine DB Doctor DB-02, TE0-3, TE-AT-08) — dùng ảnh chụp lược đồ chung (db/schema-snapshot.ts):
//   thêm kiểu kèm độ chính xác, mặc định, chỉ mục, thân trigger, chính sách RLS; DA_BIET khớp theo DẤU VÂN định nghĩa (khác lạ mới ở cùng tên vẫn bị bắt — §6.4);
//   tên CSDL thử theo worktree + chỉ DROP / CREATE tên dạng oc_*_test (trước: tên cố định, chạy song song / trỏ nhầm là xoá CSDL khác).
// Dùng: pnpm run -s build && TEST_DATABASE_URL=postgres://… node tools/kiem-luoc-do.mjs --app-migrations <okt>/db/migrations [--hooks ketoan|none] [--hooks-module <tệp>] [--json]
// [2026-12-06 03:15 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.6: hook kế toán (ketoanLegacyHooks) đã về open-ketoan (@ketoan/legacy) ⇒ `--hooks ketoan` nạp từ CÂY APP:
//   mặc định <app-migrations>/../../packages/ketoan-legacy/dist/migrate-hooks.js (cần build app), hoặc --hooks-module <tệp .js xuất ketoanLegacyHooks>.
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { existsSync } from 'node:fs';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : undefined; };
const ADMIN = process.env.TEST_DATABASE_URL;
const APP = arg('app-migrations');
if (!ADMIN || !APP) { console.error('Cần TEST_DATABASE_URL và --app-migrations <thư mục db/migrations của app>'); process.exit(2); }
process.env.DATABASE_URL ??= ADMIN;
const dist = (p) => pathToFileURL(path.join(CORE, 'packages/platform/dist', p)).href;
const pg = (await import(pathToFileURL(path.join(CORE, 'packages/platform/node_modules/pg/lib/index.js')).href)).default;
const { runMigrations } = await import(dist('db/migrate.js'));
const { PLATFORM_MIGRATIONS_DIR } = await import(dist('db/paths.js'));
const { schemaSnapshot, diffSchemas, schemaFingerprint, itemFingerprint } = await import(dist('db/schema-snapshot.js'));
// [2026-12-03 10:51 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 — `--hooks ketoan` (mặc định, hành vi cũ) | `none` (app khác: không gộp gốc / hoãn của open-ketoan)
const HOOKS = arg('hooks') ?? 'ketoan';
if (!['ketoan', 'none'].includes(HOOKS)) { console.error('--hooks chỉ nhận ketoan | none'); process.exit(2); }
// [2026-12-06 03:15 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — nạp hook kế toán từ cây app (lõi không còn chở bản riêng của open-ketoan — R-PLAT-1)
const HOOKS_MODULE = path.resolve(arg('hooks-module') ?? path.join(APP, '../../packages/ketoan-legacy/dist/migrate-hooks.js'));
let ketoanLegacyHooks;
if (HOOKS === 'ketoan') {
  if (!existsSync(HOOKS_MODULE)) { console.error(`--hooks ketoan: không thấy ${HOOKS_MODULE} — build open-ketoan (npm run build) hoặc chỉ --hooks-module <tệp>; app khác: --hooks none`); process.exit(2); }
  ({ ketoanLegacyHooks } = await import(pathToFileURL(HOOKS_MODULE).href));
  if (!ketoanLegacyHooks) { console.error(`${HOOKS_MODULE} không xuất ketoanLegacyHooks`); process.exit(2); }
}
const appHooks = HOOKS === 'ketoan' ? ketoanLegacyHooks : undefined;
const deferHooks = HOOKS === 'ketoan' ? { deferred: ketoanLegacyHooks.deferred } : undefined;

/**
 * Khác biệt có chủ ý (lõi bỏ phần riêng của kế toán — R-PLAT-1). Khoá = `<bên> <loại> <bảng> <tên>`; giá trị = lý do.
 * Thêm `#<dấu vân 12 ký tự>` vào khoá để chỉ chấp nhận ĐÚNG định nghĩa đó (định nghĩa đổi ⇒ lại bị bắt). Khoá không dấu vân: chấp nhận mọi định nghĩa (mục cũ).
 */
const DA_BIET = {
  'okt constraint document_signatures document_signatures_event_id_fkey': 'khoá ngoại tới accounting_events (bảng kế toán) — bỏ ở 0001',
  'okt constraint tenant_roles tenant_roles_base_role_check': 'open-ketoan giữ danh sách vai kế toán (lõi 0002 coveredBy)',
  'okt constraint tenant_roles tenant_roles_code_check': 'như trên',
  'okt constraint user_role_assignments user_role_assignments_role_check': 'như trên',
  'okt constraint users users_role_check': 'như trên',
  'okt trigger business_documents business_documents_unit_ids': 'đơn vị kế toán của chứng từ — trigger kế toán, bỏ ở 0001',
  'okt trigger tenants tenants_seed_unit_names': 'gieo tên ĐVT — kế toán',
  'okt trigger tenants tenants_seed_warehouse_types': 'gieo loại kho — kế toán',
  // [2026-12-03 10:53 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 — L-153: lõi 0006 mở khuôn bậc cài đặt; open-ketoan cố ý không chạy 0006 (CORE_COVERED_BY_KETOAN, PHASE-004 Q-P4-4).
  //   Công cụ cũ chỉ so TÊN ràng buộc nên chưa từng thấy; nay chấp nhận đúng định nghĩa danh sách cũ (dấu vân) — danh sách đổi ⇒ lại bị bắt.
  'okt constraint setting_values setting_values_scope_type_check#4c85b963323f': 'open-ketoan giữ danh sách bậc cũ (không chạy lõi 0006 — PHASE-004 Q-P4-4); bậc accounting_unit khai bằng registerSettingScopes',
};

// TE0-3: chỉ tạo / xoá CSDL đúng dạng oc_<…>_test, tên theo worktree (hai worktree chạy song song không xoá CSDL của nhau)
const SAFE = /^oc_[a-z0-9_]+_test$/;
const wt = createHash('sha256').update(CORE).digest('hex').slice(0, 6);
// [2026-12-03 10:49 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 3 — CSDL thứ ba "lõi trừ tệp app HOÃN" (hook deferred, R-FLOW): app so với CSDL này (chấm ĐẠT / KHÔNG ĐẠT);
//   phần lõi đầy đủ có mà bản trừ-hoãn chưa có ⇒ in riêng "chờ: app hoãn" (không phải lệch). Trước: bảng của migration hoãn bị báo lẫn với lệch thật.
const names = [`oc_luoc_do_loi_${wt}_test`, `oc_luoc_do_app_${wt}_test`, `oc_luoc_do_hoan_${wt}_test`];
const guard = (n) => { if (!SAFE.test(n)) throw new Error(`Từ chối tạo / xoá CSDL "${n}": chỉ tên dạng oc_*_test`); return n; };
const mk = async (n) => { const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); await a.query(`DROP DATABASE IF EXISTS ${guard(n)} WITH (FORCE)`); await a.query(`CREATE DATABASE ${guard(n)}`); await a.end(); return ADMIN.replace(/\/[^/?]+(\?|$)/, `/${n}$1`); };
const drop = async (list) => { const a = new pg.Client({ connectionString: ADMIN }); await a.connect(); for (const n of list) await a.query(`DROP DATABASE IF EXISTS ${guard(n)} WITH (FORCE)`); await a.end(); };
const snap = async (url, tables) => { const c = new pg.Client({ connectionString: url }); await c.connect(); try { return await schemaSnapshot(c, { tables }); } finally { await c.end(); } };

try {
  const core = await mk(names[0]);
  await runMigrations(() => {}, { connectionString: core, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }] });
  const c = new pg.Client({ connectionString: core }); await c.connect();
  const tables = (await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public' AND tablename <> 'schema_migrations' ORDER BY 1")).rows.map((r) => r.tablename);
  await c.end();
  const app = await mk(names[1]);
  await runMigrations(() => {}, { connectionString: app, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }, { name: 'app', dir: path.resolve(APP) }], ...(appHooks ? { hooks: appHooks } : {}) });
  const hoan = await mk(names[2]);
  await runMigrations(() => {}, { connectionString: hoan, sources: [{ name: 'platform', dir: PLATFORM_MIGRATIONS_DIR }], ...(deferHooks ? { hooks: deferHooks } : {}) });
  const full = await snap(core, tables);
  const A = await snap(hoan, tables), B = await snap(app, tables);
  const cho = diffSchemas(full, A); // lõi đầy đủ có, bản trừ-hoãn chưa có / khác ⇒ việc app còn hoãn
  const choBang = new Map(); for (const i of [...cho.onlyA, ...cho.changed.map((x) => ({ table: x.key.split(' ')[1] }))]) choBang.set(i.table, (choBang.get(i.table) ?? 0) + 1);
  const d = diffSchemas(A, B);
  const key = (side, i) => `${side} ${i.kind} ${i.table} ${i.name}`;
  const items = [...d.onlyB.map((i) => ['okt', i, 'chỉ okt']), ...d.onlyA.map((i) => ['lõi', i, 'chỉ lõi']),
    ...d.changed.map((x) => { const [kind, table, name] = x.key.split(' '); return ['okt', { kind, table, name, def: x.b, was: x.a }, 'khác định nghĩa']; })];
  const accepted = (side, i) => DA_BIET[`${key(side, i)}#${itemFingerprint(i)}`] ?? DA_BIET[key(side, i)];
  const known = items.filter(([s, i]) => accepted(s, i));
  const bad = items.filter(([s, i]) => !accepted(s, i));
  if (process.argv.includes('--json')) {
    console.log(JSON.stringify({ tables: tables.length, items: A.length, fingerprint: { core: schemaFingerprint(full), coreMinusDeferred: schemaFingerprint(A), app: schemaFingerprint(B) },
      pendingByApp: Object.fromEntries(choBang),
      known: known.map(([s, i]) => ({ key: key(s, i), why: accepted(s, i) })), unexpected: bad.map(([s, i, how]) => ({ key: key(s, i), how, def: i.def, was: i.was ?? null, fp: itemFingerprint(i) })) }, null, 2));
  } else {
    console.log(`bảng lõi: ${tables.length} · mục so: ${A.length} · khác có chủ ý: ${known.length} · khác LẠ: ${bad.length} · chờ (app hoãn migration lõi): ${[...choBang.values()].reduce((a, b) => a + b, 0)} mục / ${choBang.size} bảng`);
    for (const [t, n] of choBang) console.log(`  … chờ: ${t} (${n} mục) — migration lõi app đang hoãn (deferred), không phải lệch`);
    for (const [s, i] of known) console.log(`  ~ ${key(s, i)} — ${accepted(s, i)}`);
    for (const [s, i, how] of bad) console.log(`  ✗ ${how}: ${key(s, i)}#${itemFingerprint(i)} — ${String(i.def).slice(0, 200)}${i.was ? ` (lõi: ${String(i.was).slice(0, 120)})` : ''}`);
    const unused = Object.keys(DA_BIET).filter((k) => !items.some(([s, i]) => k === key(s, i) || k === `${key(s, i)}#${itemFingerprint(i)}`));
    for (const k of unused) console.log(`  ! DA_BIET thừa (đã hết khác): ${k}`);
    console.log(`KẾT LUẬN: ${bad.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  }
  process.exitCode = bad.length ? 1 : 0;
} finally { await drop(names); }
