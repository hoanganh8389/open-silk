// [2026-11-24 06:03 PM Johnny Chu - Chu Hoàng Anh] P2b-1 — kiểm trình chạy migration chung trên Postgres thật (node:test, không thêm phụ thuộc — R-PLAT-5).
// Chạy: TEST_DATABASE_URL=postgres://… node --test packages/platform/test/  (sau npm run build). Không có TEST_DATABASE_URL ⇒ bỏ qua.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import pg from 'pg';

// [2026-11-30 05:45 PM Johnny Chu - Chu Hoàng Anh] HOTFIX-TEST — CSDL trống riêng của worktree (không dùng CSDL quản trị chung)
const { csdlTrong } = await import('./_csdl.mjs');
const url = await csdlTrong('oc_t_migrate');
process.env.DATABASE_URL ??= url ?? 'postgres://x@localhost/x';
const { runMigrations, planMigrations, pendingMigrations, requiredSchemaVersion } = await import('../dist/db/migrate.js');

const dir = (files) => { const d = mkdtempSync(path.join(tmpdir(), 'mig-')); for (const [n, s] of Object.entries(files)) writeFileSync(path.join(d, n), s); return d; };
const platform = dir({ '0001_nen.sql': 'CREATE TABLE nen (id int);', 'README.md': 'không phải migration' });
const app = dir({ '0101_app.sql': 'CREATE TABLE app_a (id int);', '0102_app.sql': 'CREATE TABLE app_b (id int);' });
const sources = [{ name: 'platform', dir: platform }, { name: 'cake', dir: app }];

test('gộp nhiều nguồn theo tên, bỏ tệp không phải NNNN_*.sql', () => {
  assert.deepEqual(planMigrations({ sources }).map((m) => `${m.source}:${m.file}`), ['platform:0001_nen.sql', 'cake:0101_app.sql', 'cake:0102_app.sql']);
  assert.equal(requiredSchemaVersion({ sources }), '0102_app.sql');
});

// [2026-11-30 07:58 PM Johnny Chu - Chu Hoàng Anh] R-DB-3 — trùng SỐ trong một nguồn (khác tên) ⇒ dừng; giữa hai nguồn cùng số vẫn được
test('trùng số trong một nguồn ⇒ dừng; cùng số ở hai nguồn khác nhau ⇒ được', () => {
  const hai = dir({ '0012_a.sql': 'SELECT 1;', '0012_b.sql': 'SELECT 1;' });
  assert.throws(() => planMigrations({ sources: [{ name: 'platform', dir: hai }] }), /Nguồn "platform" có hai migration cùng số 0012: 0012_a.sql và 0012_b.sql/);
  const khac = dir({ '0001_goc.sql': 'SELECT 1;' });
  assert.equal(planMigrations({ sources: [{ name: 'platform', dir: platform }, { name: 'app', dir: khac }] }).length, 2, '0001_nen (lõi) cạnh 0001_goc (app)');
});

test('trùng tên giữa hai nguồn ⇒ dừng trước khi chạm DB (D-PLAT-5)', () => {
  const clash = dir({ '0101_app.sql': 'SELECT 1;' });
  assert.throws(() => planMigrations({ sources: [...sources, { name: 'khac', dir: clash }] }), /có ở cả nguồn "cake" và "khac"/);
});

test('áp một lần, chạy lại không áp nữa; hook được gọi; pending đúng', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const calls = [];
    const hooks = { beforeApply: async (_q, done) => { calls.push(`before:${done.size}`); }, afterApply: async () => { calls.push('after'); } };
    assert.deepEqual(await runMigrations(() => {}, { connectionString: url, sources, hooks }), ['0001_nen.sql', '0101_app.sql', '0102_app.sql']);
    assert.deepEqual(await runMigrations(() => {}, { connectionString: url, sources, hooks }), []);
    assert.deepEqual(calls, ['before:0', 'after', 'before:3', 'after']);
    mkdirSync(app, { recursive: true }); writeFileSync(path.join(app, '0103_app.sql'), 'CREATE TABLE app_c (id int);');
    assert.deepEqual(await pendingMigrations(c, { sources }), ['0103_app.sql']);
    assert.deepEqual(await pendingMigrations(c, { sources, hooks: { isApplied: (f) => f === '0103_app.sql' } }), []);
    // [2026-11-29 12:45 AM Johnny Chu - Chu Hoàng Anh] S004-W1-7a (E-1…E-4) — không truyền kết nối: tự mở tới DATABASE_URL / connectionString (chỗ gọi cũ của open-ketoan)
    assert.deepEqual(await pendingMigrations(undefined, { sources }), ['0103_app.sql']);
    assert.deepEqual(await pendingMigrations(undefined, { sources, connectionString: url }), ['0103_app.sql']);
  } finally { await c.end(); }
});

test('migration lỗi ⇒ quay lui, không ghi nhận, giữ lỗi gốc', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const bad = dir({ '0201_loi.sql': 'CREATE TABLE ok_truoc (id int); SELECT * FROM khong_co_bang;' });
  await assert.rejects(runMigrations(() => {}, { connectionString: url, sources: [...sources, { name: 'loi', dir: bad }] }), (e) => /0201_loi\.sql lỗi/.test(e.message) && e.cause?.code === '42P01');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    assert.equal((await c.query("SELECT to_regclass('ok_truoc') AS t")).rows[0].t, null);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM schema_migrations WHERE name = '0201_loi.sql'")).rows[0].n, 0);
  } finally { await c.end(); }
});

// [2026-12-06 03:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.6: phép thử riêng open-ketoan (hook gộp gốc / đổi tên, CORE_COVERED_BY_KETOAN phủ đủ migration lõi, 0012 sau event_deliveries) chuyển sang open-ketoan (apps/api/test/ketoan-legacy-ban-sao.test.ts) cùng ketoanLegacyHooks.

// [2026-11-28 05:08 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-3 — coveredBy: migration lõi mà app đã có sẵn nội dung ⇒ ghi nhận, không chạy (không tạo trùng bảng)
test('coveredBy: CSDL mới, lõi và app cùng tạo một bảng ⇒ chỉ chạy bản của app, lõi được ghi nhận; pending rỗng', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const core = dir({ '0001_core_nen.sql': 'CREATE TABLE nen_chung (id int);', '0002_core_moi.sql': 'CREATE TABLE core_moi (id int);' });
    const ketoan = dir({ '0001_goc.sql': 'CREATE TABLE nen_chung (id int, ten text);', '0183_x.sql': 'SELECT 1;' });
    const hooks = { coveredBy: (f) => (f === '0001_core_nen.sql' ? '0001_goc.sql' : null) };
    const log = [];
    const applied = await runMigrations((m) => log.push(m), { connectionString: url, sources: [{ name: 'platform', dir: core }, { name: 'app', dir: ketoan }], hooks });
    assert.deepEqual(applied, ['0001_goc.sql', '0002_core_moi.sql', '0183_x.sql']);
    assert.ok(log.some((l) => l.includes('0001_core_nen.sql (platform) đã có ở 0001_goc.sql')));
    const names = (await c.query('SELECT name FROM schema_migrations ORDER BY 1')).rows.map((r) => r.name);
    assert.deepEqual(names, ['0001_core_nen.sql', '0001_goc.sql', '0002_core_moi.sql', '0183_x.sql']);
    const cols = (await c.query("SELECT count(*)::int n FROM information_schema.columns WHERE table_name = 'nen_chung'")).rows[0].n;
    assert.equal(cols, 2, 'bảng là bản của app (2 cột), không bị bản lõi tạo trước');
    assert.deepEqual(await pendingMigrations(c, { sources: [{ name: 'platform', dir: core }, { name: 'app', dir: ketoan }], hooks }), []);
  } finally { await c.end(); }
});


// [2026-11-28 05:15 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-4 — cột source: bản cài cũ (bảng không có source / module) nâng lên vô hại; dòng mới ghi đúng nguồn
test('schema_migrations: thêm source + module vào bảng cũ; dòng cũ = app, dòng mới = tên nguồn, ghi nhận coveredBy cũng mang nguồn', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await c.query("CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()); INSERT INTO schema_migrations (name) VALUES ('0001_cu.sql')");
    const core = dir({ '0002_core.sql': 'CREATE TABLE c2 (id int);', '0003_core_co_san.sql': 'CREATE TABLE c3 (id int);' });
    const app = dir({ '0001_cu.sql': 'SELECT 1;', '0101_app.sql': 'CREATE TABLE a1 (id int);' });
    await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: core }, { name: 'app', dir: app }], hooks: { coveredBy: (f) => (f === '0003_core_co_san.sql' ? 'app' : null) } });
    const rows = (await c.query('SELECT name, source, module FROM schema_migrations ORDER BY name')).rows;
    assert.deepEqual(rows, [
      { name: '0001_cu.sql', source: 'app', module: null },
      { name: '0002_core.sql', source: 'platform', module: null },
      { name: '0003_core_co_san.sql', source: 'platform', module: null },
      { name: '0101_app.sql', source: 'app', module: null },
    ]);
    // chạy lại vô hại
    assert.deepEqual(await runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: core }, { name: 'app', dir: app }] }), []);
  } finally { await c.end(); }
});

// [2026-11-29 04:01 PM Johnny Chu - Chu Hoàng Anh] S004-W1-8 (G-1) — cấu hình mặc định: lời gọi KHÔNG THAM SỐ của open-ketoan đi đúng đường (nguồn lõi + app, hook kế toán); "chờ" = hoãn, không ghi sổ
test('mặc định của app: không đăng ký ⇒ như cũ; đăng ký ⇒ lời gọi không tham số dùng nguồn + hook; tham số tường minh thắng', async () => {
  const { registerMigrationDefaults, resetMigrationDefaults } = await import('../dist/db/migrate.js');
  try {
    registerMigrationDefaults({ sources });
    assert.equal(requiredSchemaVersion(), requiredSchemaVersion({ sources }));
    assert.notEqual(requiredSchemaVersion(), requiredSchemaVersion({ sources: [{ name: 'platform', dir: platform }] }));
    assert.equal(requiredSchemaVersion({ sources: [{ name: 'platform', dir: platform }] }), '0001_nen.sql');
  } finally { resetMigrationDefaults(); }
});

// [2026-12-06 03:14 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — 0.8.0-beta.6: bản chung (hook của app tự khai, không dùng hook kế toán đã chuyển về open-ketoan) — giữ độ phủ đường gọi KHÔNG THAM SỐ + đủ bốn loại hook.
test('CSDL cũ + runMigrations() không tham số sau registerMigrationDefaults: isApplied / coveredBy / deferred / runLast cùng lúc', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const { registerMigrationDefaults, resetMigrationDefaults } = await import('../dist/db/migrate.js');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  const core = dir({ '0001_core_nen.sql': 'CREATE TABLE nen (id int);', '0002_core_cho.sql': 'CREATE TABLE cho (id int);', '0012_core_sua_giao.sql': 'ALTER TABLE giao ADD COLUMN khoa timestamptz;' });
  const app = dir({ '0001_goc.sql': 'CREATE TABLE goc (id int);', '0050_giao.sql': 'CREATE TABLE giao (id int);', '0190_moi.sql': 'CREATE TABLE moi (id int);' });
  const hooks = {
    // [2026-12-06 04:12 PM Johnny Chu - Chu Hoàng Anh] S004-W2-7 — sửa test: runMigrations ghi nhận tệp gốc qua beforeApply (isApplied chỉ cho pendingMigrations) — như ketoanLegacyHooks
    beforeApply: async (q, done) => { if (done.has('0067_cu.sql') && !done.has('0001_goc.sql')) { await q.query("INSERT INTO schema_migrations (name) VALUES ('0001_goc.sql')"); done.add('0001_goc.sql'); } }, // tệp gốc: CSDL cũ đã có ⇒ ghi nhận, không chạy
    isApplied: (f, done) => f === '0001_goc.sql' && done.has('0067_cu.sql'), // pendingMigrations: như trên
    coveredBy: (f, s) => (s === 'platform' && f === '0001_core_nen.sql' ? '0001_goc.sql' : null),
    deferred: (f, s) => (s === 'platform' && f === '0002_core_cho.sql' ? 'chờ app' : null),
    runLast: (f, s) => s === 'platform' && f.startsWith('0012'),
  };
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await c.query("CREATE TABLE goc (id int); CREATE TABLE nen (id int); CREATE TABLE giao (id int); CREATE TABLE schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now()); INSERT INTO schema_migrations (name) VALUES ('0067_cu.sql'), ('0050_giao.sql')");
    registerMigrationDefaults({ sources: [{ name: 'platform', dir: core }, { name: 'app', dir: app }], hooks });
    assert.deepEqual(await runMigrations(() => {}), ['0190_moi.sql', '0012_core_sua_giao.sql'], 'tệp mới của app + tệp lõi runLast; gốc / coveredBy / hoãn không chạy');
    const names = new Set((await c.query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
    assert.ok(names.has('0001_goc.sql') && names.has('0001_core_nen.sql'), 'gốc và coveredBy được ghi nhận');
    assert.ok(!names.has('0002_core_cho.sql'), 'hoãn: không ghi nhận');
    assert.equal((await c.query("SELECT to_regclass('cho')::text AS t")).rows[0].t, null);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'giao' AND column_name = 'khoa'")).rows[0].n, 1);
    assert.deepEqual(await pendingMigrations(c), [], 'API khởi động được');
    assert.deepEqual(await runMigrations(() => {}), []);
  } finally { resetMigrationDefaults(); await c.end(); }
});

// [2026-12-01 07:56 PM Johnny Chu - Chu Hoàng Anh] K-12b (0.7.7) — runLast: tệp lõi sửa bảng do app tạo ở số lớn hơn phải áp SAU dãy chính (0.7.6: CSDL open-ketoan MỚI lỗi ở 0012 "relation event_deliveries does not exist")
test('runLast: tệp được đánh dấu áp sau mọi tệp còn lại, vẫn ghi sổ', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const p = dir({ '0012_sua_bang_app.sql': 'ALTER TABLE giao ADD COLUMN khoa timestamptz;' });
    const a = dir({ '0001_goc.sql': 'CREATE TABLE goc (id int);', '0099_tao_giao.sql': 'CREATE TABLE giao (id int);' });
    const run = (hooks) => runMigrations(() => {}, { connectionString: url, sources: [{ name: 'platform', dir: p }, { name: 'app', dir: a }], hooks });
    await assert.rejects(run({}), /0012_sua_bang_app\.sql lỗi: relation "giao" does not exist/, 'không runLast: chạy theo số ⇒ bảng chưa có');
    assert.deepEqual(await run({ runLast: (f, s) => s === 'platform' && f.startsWith('0012') }), ['0099_tao_giao.sql', '0012_sua_bang_app.sql']);
    assert.equal((await c.query("SELECT count(*)::int AS n FROM schema_migrations WHERE name = '0012_sua_bang_app.sql'")).rows[0].n, 1);
    assert.deepEqual(await run({ runLast: () => true }), [], 'lần sau không chạy lại');
  } finally { await c.end(); }
});


// [2026-12-03 09:07 PM Johnny Chu - Chu Hoàng Anh] TE-1 (Trust Engine, TE-AT-23) — dấu vân migration: sửa tệp đã áp ⇒ dừng trước khi áp gì;
//   CRLF / LF không tính là sửa (L-46); app chấp nhận có lý do qua hook; dòng cũ chưa có dấu vân ⇒ ghi lần đầu; phép kiểm MIGRATION_CHECKSUM (chỉ đọc) thấy đúng tệp.
test('dấu vân: cùng nội dung khác kiểu xuống dòng ⇒ bằng nhau; khác nội dung ⇒ khác', async () => {
  const { migrationChecksum } = await import('../dist/db/migrate.js');
  assert.equal(migrationChecksum('CREATE TABLE a (id int);\nSELECT 1;\n'), migrationChecksum('CREATE TABLE a (id int);\r\nSELECT 1;\r\n'));
  assert.notEqual(migrationChecksum('CREATE TABLE a (id int);'), migrationChecksum('CREATE TABLE a (id bigint);'));
  assert.match(migrationChecksum(''), /^[0-9a-f]{64}$/);
});

test('TE-AT-23: tệp đã áp bị sửa ⇒ dừng TRƯỚC khi áp tệp mới, nêu tên tệp; chấp nhận có lý do; dòng cũ ghi lần đầu; MIGRATION_CHECKSUM thấy đúng tệp', { skip: !url && 'không có TEST_DATABASE_URL' }, async () => {
  const { migrationChecksum, checkMigrationChecksums, registerMigrationDefaults, resetMigrationDefaults } = await import('../dist/db/migrate.js');
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try {
    await c.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    const d = dir({ '0001_a.sql': 'CREATE TABLE ck_a (id int);\n', '0002_b.sql': 'CREATE TABLE ck_b (id int);\n' });
    const src = [{ name: 'app', dir: d }];
    assert.deepEqual(await runMigrations(() => {}, { connectionString: url, sources: src }), ['0001_a.sql', '0002_b.sql']);
    const ghi = (await c.query('SELECT name, checksum FROM schema_migrations ORDER BY name')).rows;
    assert.deepEqual(ghi.map((r) => r.checksum), [migrationChecksum('CREATE TABLE ck_a (id int);\n'), migrationChecksum('CREATE TABLE ck_b (id int);\n')], 'áp ⇒ ghi dấu vân');

    // chỉ đổi kiểu xuống dòng ⇒ không phải sửa
    writeFileSync(path.join(d, '0002_b.sql'), 'CREATE TABLE ck_b (id int);\r\n');
    assert.deepEqual((await checkMigrationChecksums(c, { sources: src })).mismatched, []);

    // sửa thật một tệp đã áp + thêm tệp mới ⇒ dừng, tệp mới KHÔNG được áp
    writeFileSync(path.join(d, '0001_a.sql'), 'CREATE TABLE ck_a (id bigint);\n');
    writeFileSync(path.join(d, '0003_c.sql'), 'CREATE TABLE ck_c (id int);\n');
    assert.deepEqual((await checkMigrationChecksums(c, { sources: src })).mismatched, [{ file: '0001_a.sql', source: 'app' }]);
    await assert.rejects(runMigrations(() => {}, { connectionString: url, sources: src }),
      (e) => e.code === 'MIGRATION_CHECKSUM_MISMATCH' && e.files.join() === '0001_a.sql' && /0001_a\.sql/.test(e.message));
    assert.equal((await c.query("SELECT to_regclass('ck_c') IS NULL AS chua")).rows[0].chua, true, 'không áp tệp nào khi dấu vân lệch');

    // phép kiểm của sổ chẩn đoán (chỉ đọc) thấy đúng tệp — qua cấu hình migration mặc định của app
    registerMigrationDefaults({ sources: src });
    try {
      const { runDiagnostics } = await import('../dist/system/diagnostics.js');
      const kq = (await runDiagnostics({ tenantId: '1' }, { layer: 'L1', codes: ['MIGRATION_CHECKSUM'] })).checks[0];
      assert.deepEqual([kq.code, kq.level, kq.count, kq.sample], ['MIGRATION_CHECKSUM', 'error', 1, ['0001_a.sql']]);
      assert.equal(kq.remedy.verify.code, 'MIGRATION_CHECKSUM');
    } finally { resetMigrationDefaults(); }

    // app chấp nhận CÓ CHỦ Ý (có lý do) ⇒ ghi dấu vân mới, áp tiếp
    const logs = [];
    assert.deepEqual(await runMigrations((m) => logs.push(m), { connectionString: url, sources: src, hooks: { acceptChecksumChange: (f) => (f === '0001_a.sql' ? 'chỉ đổi kiểu cột trong tệp thử' : null) } }), ['0003_c.sql']);
    assert.ok(logs.some((m) => /0001_a\.sql \(app\) đổi nội dung sau khi áp — chấp nhận: chỉ đổi kiểu cột/.test(m)));
    assert.deepEqual((await checkMigrationChecksums(c, { sources: src })).mismatched, []);

    // bản cài trước TE-1: dòng chưa có dấu vân ⇒ không chặn, ghi lần đầu
    await c.query('UPDATE schema_migrations SET checksum = NULL');
    assert.deepEqual((await checkMigrationChecksums(c, { sources: src })).unrecorded, ['0001_a.sql', '0002_b.sql', '0003_c.sql']);
    const l2 = [];
    assert.deepEqual(await runMigrations((m) => l2.push(m), { connectionString: url, sources: src }), []);
    assert.ok(l2.some((m) => /Ghi dấu vân lần đầu cho 3 migration/.test(m)));
    const sau = await checkMigrationChecksums(c, { sources: src });
    assert.deepEqual([sau.checked, sau.unrecorded.length, sau.mismatched.length], [3, 0, 0]);
  } finally { await c.end(); }
});
