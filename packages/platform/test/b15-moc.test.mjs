// [2026-11-29 01:09 AM Johnny Chu - Chu Hoàng Anh] S004-W2-10 (B-15) — lõi không đọc bảng kế toán bằng SQL ở cài đặt / sao lưu:
//   kỳ khoá + bể chờ nạp do app đăng ký (registerSettingImpactSource); bậc cài đặt branch xác nhận qua cổng MASTERDATA (thiếu ⇒ từ chối);
//   bảng bắt buộc của bản sao lưu do app khai (registerBackupRequiredTables). Bản của open-ketoan (khu cách ly) = đúng SQL cũ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { sql } from 'kysely';
import { csdlMoi, themDonVi, skip } from './_csdl.mjs';

const root = mkdtempSync(path.join(tmpdir(), 'b15-'));
mkdirSync(path.join(root, 'docs/contracts'), { recursive: true });
writeFileSync(path.join(root, 'docs/contracts/bizcity-settings.registry.json'), JSON.stringify({
  settings: [{ key: 'bizcity.thu.b15', owner: 'thu', scopes: ['tenant', 'branch'], storage: 'setting_values', class: 'A', valueType: 'integer', default: '1', basis: 'thử' },
    { key: 'bizcity.thu.alias', owner: 'thu', scopes: ['tenant', 'don_vi_y'], storage: 'setting_values', class: 'B', valueType: 'integer', default: '1' }],
}));
process.env.BIZCITY_APP_ROOT = root;

const url = await csdlMoi('oc_t_b15');
const S = await import('../dist/core/settings.js');
const { clearPorts } = await import('../dist/core/ports.js');
// [2026-12-05 05:19 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 (0.8.0-beta.3) — khu ketoan-legacy của lõi đã xoá: nguồn kỳ khoá / bể chờ kiểu open-ketoan chép vào test (ĐÚNG câu SQL của bản cũ).
const ketoanSettingImpact = {
  async lockedPeriodAt(trx, tenantId, date, branchId) {
    const r = await sql`
      SELECT p.year::int AS year, p.month::int AS month FROM fiscal_periods p
      JOIN period_locks l ON l.period_id = p.id AND l.tenant_id = p.tenant_id AND l.doc_type = '*'
      WHERE p.tenant_id = ${tenantId} AND ${date}::date BETWEEN p.start_date AND p.end_date
        AND (l.branch_id IS NULL OR l.branch_id = ${branchId}::bigint) LIMIT 1`.execute(trx);
    return r.rows[0] ?? null;
  },
  async pendingIntake(trx, tenantId) {
    return (await sql`SELECT count(*)::int AS n FROM intake_inbox WHERE tenant_id = ${tenantId} AND status IN ('open', 'trial')`.execute(trx)).rows[0]?.n ?? 0;
  },
};
const { registerBackupRequiredTables } = await import('../dist/db/site-backup.js');
const { db } = await import('../dist/db/client.js');

let t;
before(async () => {
  if (!url) return;
  t = await themDonVi(url, 'b15-1');
  // bảng của open-ketoan (bản thu gọn): kỳ kế toán + khoá kỳ + bể chờ nạp
  await sql`CREATE TABLE fiscal_periods (id bigint PRIMARY KEY, tenant_id bigint, year int, month int, start_date date, end_date date)`.execute(db);
  await sql`CREATE TABLE period_locks (id bigint PRIMARY KEY, tenant_id bigint, period_id bigint, doc_type text, branch_id bigint)`.execute(db);
  await sql`CREATE TABLE intake_inbox (id bigint PRIMARY KEY, tenant_id bigint, status text)`.execute(db);
  await sql.raw(`INSERT INTO fiscal_periods VALUES (1, ${t}, 2026, 10, '2026-10-01', '2026-10-31'), (2, ${t}, 2026, 11, '2026-11-01', '2026-11-30');
    INSERT INTO period_locks VALUES (1, ${t}, 1, '*', NULL);
    INSERT INTO intake_inbox VALUES (1, ${t}, 'open'), (2, ${t}, 'trial'), (3, ${t}, 'done')`).execute(db);
});
after(async () => { S.resetSettingImpactSource(); clearPorts(); await db.destroy(); });
const tx = (fn) => db.transaction().execute(fn);

test('chưa đăng ký nguồn: không có kỳ khoá, bể chờ 0 — lõi không đọc fiscal_periods / intake_inbox', { skip }, async () => {
  S.resetSettingImpactSource();
  assert.equal(await tx((trx) => S.lockedPeriodAt(trx, t, '2026-10-15', null)), null);
  const imp = await tx((trx) => S.settingImpact(trx, t, 'bizcity.thu.b15', { validFrom: '2026-10-15' }));
  assert.equal(imp.periodLocked, null); assert.equal(imp.pendingIntake, 0);
});

test('nguồn open-ketoan (khu cách ly) = đúng SQL cũ: kỳ 10/2026 khoá, kỳ 11 mở; bể chờ đếm open + trial', { skip }, async () => {
  S.registerSettingImpactSource(ketoanSettingImpact);
  assert.deepEqual(await tx((trx) => S.lockedPeriodAt(trx, t, '2026-10-15', null)), { year: 2026, month: 10 });
  assert.equal(await tx((trx) => S.lockedPeriodAt(trx, t, '2026-11-15', null)), null);
  const imp = await tx((trx) => S.settingImpact(trx, t, 'bizcity.thu.b15', { validFrom: '2026-10-15' }));
  assert.deepEqual(imp.periodLocked, { year: 2026, month: 10 }); assert.equal(imp.pendingIntake, 2);
});

test('bậc cài đặt branch: chưa có nhà cấp MASTERDATA ⇒ từ chối (không xác nhận được chi nhánh)', { skip }, async () => {
  clearPorts();
  const who = { tenantId: t, actor: 'user:1', can: () => true };
  await assert.rejects(tx((trx) => S.setSetting(trx, who, 'bizcity.thu.b15', { value: 2, scope: 'branch', scopeId: '7', validFrom: '2026-11-15', reason: 'thử b15' })), (e) => e.code === 'NOT_FOUND' && /branch 7/.test(e.message));
});

test('registerBackupRequiredTables: tên bảng sai khuôn bị chặn', () => {
  assert.throws(() => registerBackupRequiredTables([{ table: 'Bảng Lạ', label: 'x' }]), /sai khuôn/);
  registerBackupRequiredTables([{ table: 'ledger_entries', label: 'sổ cái' }]);
});

// [2026-11-29 01:29 AM Johnny Chu - Chu Hoàng Anh] S004-W2-4c — biến môi trường của app (extendEnv), phạm vi khoá app mở (registerAppScopes), trường tương thích của bậc cài đặt (alias)
test('extendEnv: app thêm biến (kiểm zod), trùng biến lõi bị chặn, sai giá trị ⇒ EnvError', async () => {
  const { env, extendEnv, EnvError } = await import('../dist/config/env.js');
  const { z } = await import('zod');
  process.env.BIZ_THU_SO = 'tax';
  extendEnv({ BIZ_THU_SO: z.enum(['internal', 'tax']).default('internal') });
  assert.equal(env.BIZ_THU_SO, 'tax');
  assert.throws(() => extendEnv({ DATABASE_URL: z.string() }), /trùng biến của lõi/);
  process.env.BIZ_THU_SAI = 'khong-hop-le';
  assert.throws(() => extendEnv({ BIZ_THU_SAI: z.enum(['a', 'b']) }), (e) => e instanceof EnvError && /BIZ_THU_SAI/.test(e.message));
  assert.equal('BOOK_MODE' in env, false, 'lõi không còn BOOK_MODE');
});

test('registerAppScopes: chỉ nhận quyền đọc <module>:read; lõi chỉ có phạm vi chung', async () => {
  const A = await import('../dist/core/apps.js');
  assert.deepEqual([...A.APP_SCOPES], ['documents:read', 'documents:write', 'reports:read']);
  assert.throws(() => A.registerAppScopes(['ledger:write']), /quyền đọc/);
  A.registerAppScopes(['ledger:read']);
  assert.ok(A.appScopes().includes('ledger:read'));
});

test('bậc cài đặt app có trường tương thích (alias): ghi theo bậc, đọc bằng trường cũ', { skip }, async () => {
  S.resetSettingScopes();
  S.registerSettingScopes([{ key: 'don_vi_y', alias: 'donViId', exists: async () => true }]);
  const who = { tenantId: t, actor: 'user:1', can: () => true };
  await tx((trx) => S.setSetting(trx, who, 'bizcity.thu.alias', { value: 7, scope: 'don_vi_y', scopeId: '5', reason: 'thử alias' }));
  assert.equal((await tx((trx) => S.getSetting(trx, t, 'bizcity.thu.alias', { donViId: '5' }))).value, 7);
  assert.equal((await tx((trx) => S.getSetting(trx, t, 'bizcity.thu.alias', { scopes: { don_vi_y: '5' } }))).value, 7);
  S.resetSettingScopes();
});
