// [2026-12-10 11:51 PM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — một thao tác xuất / khôi phục trong MỘT tiến trình (như lệnh của người vận hành):
//   DATABASE_URL chọn nơi chạy (self-host / môi trường thử). pg_dump / pg_restore chạy TRONG container máy thử (TEST_PG_CONTAINER).
//   argv[2] = JSON { op: 'export' | 'restore', file, lock?, allowOtherArtifact?, chenKhiXuat? }. In JSON { ok, data | error } rồi thoát 0 / 1.
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

const arg = JSON.parse(process.argv[2]);
const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); };
const inCt = (conn) => {
  const u = new URL(conn);
  return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] };
};
const tmp = `/tmp/oc_at32_${process.pid}.dump`;
const tools = {
  async dump(conn, file) {
    if (arg.chenKhiXuat) { // giả một lần ghi chen giữa lúc xuất (sau lần đo đầu, trước pg_dump)
      const pg = createRequire(new URL('../../../platform/package.json', import.meta.url))('pg');
      const c = new pg.Client({ connectionString: conn }); await c.connect();
      try { await c.query('INSERT INTO at32_hang (ten) VALUES ($1)', ['chen giua']); } finally { await c.end(); }
    }
    const c = inCt(conn);
    try { chay(docker('exec', ...c.env, CT, 'pg_dump', '--format=custom', `--file=${tmp}`, ...c.args, c.db), 'pg_dump'); chay(docker('cp', `${CT}:${tmp}`, file), 'docker cp ra'); }
    finally { docker('exec', CT, 'rm', '-f', tmp); }
  },
  async restore(conn, file) {
    const c = inCt(conn);
    chay(docker('cp', file, `${CT}:${tmp}`), 'docker cp vào');
    try { chay(docker('exec', ...c.env, CT, 'pg_restore', '--exit-on-error', '--no-owner', '--no-acl', `--dbname=${c.db}`, ...c.args, tmp), 'pg_restore'); }
    finally { docker('exec', CT, 'rm', '-f', tmp); }
  },
};

const S = await import('../../dist/index.js');
let out;
try {
  const data = arg.op === 'export'
    ? await S.exportInstance({ file: arg.file, lock: arg.lock ?? null, tools })
    : await S.restoreInstance({ file: arg.file, lock: arg.lock ?? null, tools, allowOtherArtifact: Boolean(arg.allowOtherArtifact) });
  out = { ok: true, data };
} catch (e) {
  out = { ok: false, error: { code: e.code ?? e.name, message: e.message, details: e.details ?? [] } };
}
await S.closeDatabase().catch(() => {});
process.stdout.write(JSON.stringify(out));
process.exit(out.ok ? 0 : 1);
