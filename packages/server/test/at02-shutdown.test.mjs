// [2026-12-07 02:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-02 — một lệnh start; shutdown giải phóng pool + worker, trên tiến trình thật + Postgres thật.
//   Tiến trình con (fixtures/at02-worker.mjs) start một server có vòng nền chạy bằng lease. Khi một lượt việc ĐANG chạy (lease đang giữ — thấy ở pg_locks
//   từ phiên khác), cha yêu cầu đóng. Kiểm: việc đang chạy chạy XONG trước khi close() trả về (không cắt ngang); không lượt mới nào bắt đầu sau yêu cầu đóng;
//   close() hai lần không lỗi, trạng thái STOPPED; lease đã nhả (khoá tư vấn biến mất); tiến trình TỰ thoát mã 0 trong 5 s mà không gọi process.exit —
//   pool CSDL / hẹn giờ / socket còn sót sẽ giữ nó sống (pool pg giữ kết nối rảnh 10 s); 300 ms sau close() không còn tài nguyên nào ngoài ống stdio.
//   Thêm một vòng KHÔNG lease, không chạm CSDL, lượt dài hơn: chỉ runtime sự kiện của lõi chờ được nó (vòng có lease giữ kết nối ⇒ pool.end() cũng chờ, che lỗi).
//   Đột biến đã thử (2026-12-07): bỏ closeDb · bỏ dừng runtime sự kiện · runtime không chờ lượt vòng đang chạy ⇒ đều đỏ.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at02_shutdown');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const WORKER = fileURLToPath(new URL('./fixtures/at02-worker.mjs', import.meta.url));
const LEASE_CLASS = 727002;

test('AT-02 close() khi việc nền đang chạy: chờ việc xong, nhả lease, đóng pool; tiến trình tự thoát', { skip, timeout: 180_000 }, async () => {
  const child = spawn(process.execPath, [WORKER], { env: { ...process.env, DATABASE_URL: url, AT02_JOB_MS: '1500' }, stdio: ['pipe', 'pipe', 'pipe'] });
  const lines = []; let err = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { for (const l of d.split('\n')) if (l.trim()) lines.push(l.trim()); });
  child.stderr.setEncoding('utf8').on('data', (d) => { err += d; });
  const exited = new Promise((ok) => child.on('exit', (code) => ok({ code, at: Date.now() })));
  const until = async (re, ms = 60_000) => { const t = Date.now(); while (Date.now() - t < ms) { const l = lines.find((x) => re.test(x)); if (l) return l; if (child.exitCode !== null) break; await new Promise((r) => setTimeout(r, 20)); } throw new Error(`không thấy ${re}: ${lines.join(' | ')} ${err.slice(-800)}`); };
  const spy = new pg.Client({ connectionString: url }); await spy.connect();
  const leases = async () => (await spy.query("SELECT count(*)::int AS n FROM pg_locks WHERE locktype = 'advisory' AND classid = $1", [LEASE_CLASS])).rows[0].n;
  try {
    assert.match(await until(/^READY /), /^READY (READY|DEGRADED) /); // dev + đăng nhập superuser ⇒ DEGRADED (vai, AT-17) — vẫn nhận việc
    // đợi lượt THỨ HAI bắt đầu (lượt đầu chứng minh vòng chạy lặp; đóng giữa lượt hai)
    await until(/^JOB_START 2 /);
    assert.equal(await leases(), 1, 'đang chạy việc ⇒ lease giữ (thấy từ phiên khác)');
    child.stdin.end('close\n');
    const closed = await until(/^CLOSED /, 30_000);
    const ms = (re) => Number(lines.find((x) => re.test(x))?.split(' ').pop());
    assert.match(closed, /^CLOSED STOPPED /, 'close() hai lần ⇒ STOPPED, không lỗi');
    assert.ok(lines.some((x) => /^JOB_DONE 2 /.test(x)), `việc đang chạy phải chạy xong: ${lines.join(' | ')}`);
    assert.ok(ms(/^JOB_DONE 2 /) <= ms(/^CLOSED /), 'close() trả về SAU khi việc đang chạy xong (không cắt ngang)');
    assert.ok(!lines.some((x) => /^JOB_START 3 /.test(x)), 'không lượt mới sau yêu cầu đóng');
    // vòng không lease: lượt đang chạy lúc yêu cầu đóng cũng phải xong trước close(); không lượt mới
    const plainOpen = lines.filter((x) => /^PLAIN_START /.test(x) && ms(/^PLAIN_START /) <= ms(/^CLOSE_REQUESTED /)).length;
    const lastPlain = Math.max(...lines.filter((x) => /^PLAIN_START /.test(x)).map((x) => Number(x.split(' ')[1])));
    assert.ok(lines.some((x) => x.startsWith(`PLAIN_DONE ${lastPlain} `)) && ms(new RegExp(`^PLAIN_DONE ${lastPlain} `)) <= ms(/^CLOSED /), `vòng không lease bị cắt ngang: ${lines.join(' | ')}`);
    assert.ok(plainOpen >= 1);
    assert.ok(!lines.some((x) => /^PLAIN_START /.test(x) && Number(x.split(' ').pop()) > ms(/^CLOSE_REQUESTED /)), 'vòng không lease: không lượt mới sau yêu cầu đóng');
    assert.match(await until(/^ACTIVE /, 5_000), /^ACTIVE - /, 'sau close(): không còn socket CSDL / HTTP, không hẹn giờ nào giữ tiến trình');
    const closedAt = Date.now();
    const ex = await Promise.race([exited, new Promise((ok) => setTimeout(() => ok(null), 5_000))]);
    assert.ok(ex, `tiến trình không tự thoát trong 5 s sau close() — còn pool / hẹn giờ / socket giữ nó sống. ${lines.join(' | ')}`);
    assert.equal(ex.code, 0, err.slice(-800));
    assert.ok(ex.at - closedAt < 5_000);
    assert.equal(await leases(), 0, 'lease đã nhả');
    const left = (await spy.query('SELECT count(*)::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid()')).rows[0].n;
    assert.equal(left, 0, 'không còn kết nối nào của tiến trình đã đóng');
    assert.doesNotMatch(err, /Error|unhandled/i, err.slice(-800));
  } finally {
    if (child.exitCode === null) child.kill();
    await spy.end();
  }
});
