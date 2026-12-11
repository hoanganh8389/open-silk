// [2026-12-11 10:38 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 — InstancePgTools chạy pg_dump / pg_restore TRONG container máy thử (TEST_PG_CONTAINER):
//   máy chạy test không cần cài công cụ PostgreSQL. Cùng cách với fixtures/at32-op.mjs. Dùng làm `toolsModule` của verifyBackup.
import { spawnSync } from 'node:child_process';

const CT = process.env.TEST_PG_CONTAINER || 'oc-test-pg';
const docker = (...a) => spawnSync('docker', a, { encoding: 'utf8', maxBuffer: 64 << 20 });
const chay = (r, what) => { if (r.status !== 0) throw new Error(`${what} (mã ${r.status}): ${(r.stderr || r.stdout || '').trim().slice(0, 300)}`); };
const inCt = (conn) => {
  const u = new URL(conn);
  return { db: decodeURIComponent(u.pathname.slice(1)), env: ['-e', `PGPASSWORD=${decodeURIComponent(u.password)}`], args: ['--host=127.0.0.1', '--port=5432', `--username=${decodeURIComponent(u.username)}`] };
};
const tmp = () => `/tmp/oc_3c1_${process.pid}_${Date.now()}.dump`;

export default {
  async dump(conn, file) {
    const c = inCt(conn); const t = tmp();
    try { chay(docker('exec', ...c.env, CT, 'pg_dump', '--format=custom', `--file=${t}`, ...c.args, c.db), 'pg_dump'); chay(docker('cp', `${CT}:${t}`, file), 'docker cp ra'); }
    finally { docker('exec', CT, 'rm', '-f', t); }
  },
  async restore(conn, file) {
    const c = inCt(conn); const t = tmp();
    chay(docker('cp', file, `${CT}:${t}`), 'docker cp vào');
    try { chay(docker('exec', ...c.env, CT, 'pg_restore', '--exit-on-error', '--no-owner', '--no-acl', `--dbname=${c.db}`, ...c.args, t), 'pg_restore'); }
    finally { docker('exec', CT, 'rm', '-f', t); }
  },
};
