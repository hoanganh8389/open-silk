// [2026-11-29 02:49 PM Johnny Chu - Chu Hoàng Anh] S006-I0-3 / S006-I1-2 — Bàn soi: vector che dữ liệu, dấu vân, nơi gọi, cấm INSPECTOR=dev ở bản thật. Không cần CSDL.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const { normalizeSql, fingerprintSql, callerOf, isControlSql, SQL_TEXT_MAX } = await import('../dist/inspect/sql.js');
const V = JSON.parse(readFileSync(new URL('./inspect/sql-vectors.json', import.meta.url), 'utf8'));

test('vector: câu vào ⇒ câu đã chuẩn hoá', () => {
  for (const c of V.cases) assert.equal(normalizeSql(c.in), c.out, c.name);
});

test('vector: không ca nào còn dữ liệu cấm', () => {
  for (const c of V.cases) {
    const out = normalizeSql(c.in);
    for (const bad of V.forbidden) if (!(c.allow ?? []).includes(bad)) assert.ok(!out.includes(bad), `${c.name}: còn "${bad}" trong "${out}"`);
  }
});

test('dấu vân: 12 hex, cùng câu khác giá trị / khác độ dài danh sách ⇒ cùng dấu vân; khác câu ⇒ khác', () => {
  for (const [a, b] of V.sameFingerprint) assert.equal(fingerprintSql(normalizeSql(a)), fingerprintSql(normalizeSql(b)), `${a} ~ ${b}`);
  const f = fingerprintSql(normalizeSql('select a from t'));
  assert.match(f, /^[0-9a-f]{12}$/);
  assert.notEqual(f, fingerprintSql(normalizeSql('select b from t')));
});

test('cắt câu quá dài; câu điều khiển giao dịch bị bỏ', () => {
  const long = `select ${Array.from({ length: 800 }, (_, i) => `c${i}`).join(', ')} from t`;
  assert.equal(normalizeSql(long).length, SQL_TEXT_MAX + 1);
  for (const s of ['begin', 'COMMIT', 'rollback', 'savepoint sp1', "select set_config('bizcity.tenant_id', $1, true)"]) assert.ok(isControlSql(s), s);
  assert.ok(!isControlSql('select * from t'));
});

test('nơi gọi: bỏ khung thư viện / lớp CSDL / Bàn soi, trả tệp:dòng không đường dẫn tuyệt đối', () => {
  const stack = [
    'Error',
    '    at callerOf (file:///D:/w/packages/platform/dist/inspect/sql.js:10:5)',
    '    at inspectDbQuery (/w/packages/platform/dist/inspect/collector.js:1:1)',
    '    at log (/w/packages/platform/dist/db/client.js:77:5)',
    '    at #logQuery (/w/node_modules/kysely/dist/esm/driver/runtime-driver.js:1:1)',
    '    at process.processTicksAndRejections (node:internal/process/task_queues:105:5)',
    '    at async handler (/srv/apps/cake/src/crm/inbox.ts:84:11)',
    '    at async runAction (/w/packages/platform/dist/core/actions.js:500:1)',
  ].join('\n');
  assert.equal(callerOf(stack), 'src/crm/inbox.ts:84');
  assert.equal(callerOf('Error\n    at x (/w/node_modules/pg/lib/client.js:1:1)'), undefined);
  // gọi thật: khung đầu tiên ngoài Bàn soi là chính tệp test này
  assert.match(callerOf() ?? '', /inspect-sql\.test\.mjs:\d+$/);
});

// [2026-12-10 09:57 PM Johnny Chu - Chu Hoàng Anh] L-182 — env nạp lười: lỗi nổ ở assertEnv() (điểm vào gọi), không còn lúc import
test('INSPECTOR=dev bị cấm khi NODE_ENV=production (khởi động dừng, nêu tên biến)', () => {
  const envJs = fileURLToPath(new URL('../dist/config/env.js', import.meta.url));
  const run = (extra) => spawnSync(process.execPath, ['--input-type=module', '-e', `(await import(${JSON.stringify(`file:///${envJs.replace(/\\/g, '/')}`)})).assertEnv()`], {
    env: { ...process.env, NODE_ENV: 'production', DATABASE_URL: 'postgres://x@localhost/x', JWT_SECRET: 'khoa-rieng-cho-ca-kiem-0123456789abcdef', ...extra },
    encoding: 'utf8',
  });
  const bad = run({ INSPECTOR: 'dev' });
  assert.notEqual(bad.status, 0);
  assert.match(bad.stderr, /INSPECTOR=dev bị cấm ở bản thật/);
  const ok = run({ INSPECTOR: '' });
  assert.equal(ok.status, 0, ok.stderr);
});
