// [2026-12-07 06:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-21 — staging KHÔNG gửi hoá đơn / thanh toán / tin / thư / webhook thật, trên tiến trình thật + Postgres thật.
//   Cha dựng hai "dịch vụ ngoài" HTTP cục bộ (ngoài = đích thật, sandbox = đích được cho phép) và đếm mọi lần chạm. Tiến trình con (fixtures/at21-staging.mjs)
//   là một app có đủ đường gửi thật: thư giao dịch, kênh zalo, giao peer, fetch (thanh toán), http.request (hoá đơn), `import { request }` từ node:http.
//   ① ĐỐI CHỨNG (không staging): mọi đường đều chạm dịch vụ ngoài — chứng minh phép thử thấy được gửi thật.
//   ② STAGING (OPENSILK_ENV=staging, OPENSILK_EGRESS_ALLOW=peer:<sandbox>): dịch vụ ngoài KHÔNG nhận lần nào; luồng app vẫn chạy (thư "gửi" xong không lỗi);
//      thông báo không ghi dòng gửi; việc giao peer GIỮ lại (pending, 0 lần thử, 0 lần nhận, hẹn lại ≥ 5 phút) — không tiến tới dead; đích sandbox vẫn nhận;
//      mã module gọi mạng ⇒ UAR_EGRESS_NEUTRALIZED trước khi mở kết nối; readiness / status báo `neutral`; log không lộ người nhận / liên kết.
//   ③ STAGING đòi gửi thật (OPENSILK_EGRESS=live) / danh sách cho phép sai ⇒ không khởi động (UAR_EGRESS_STAGING_LIVE / UAR_EGRESS_INVALID), không chạm ngoài.
//   Đột biến đã thử (2026-12-07): bỏ chặn kênh thông báo · bỏ trung hoà bộ gửi thư · bỏ giữ việc giao peer · không gắn chặn fetch / http ·
//   bỏ syncBuiltinESMExports · cho staging ghi đè live ⇒ đều đỏ.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { csdlMoi, skip } from '../../platform/test/_csdl.mjs';

const urlLive = await csdlMoi('oc_t_at21_live');
const urlStaging = await csdlMoi('oc_t_at21_staging');
const urlBoot = await csdlMoi('oc_t_at21_boot');
const CHILD = fileURLToPath(new URL('./fixtures/at21-staging.mjs', import.meta.url));

const hits = { ext: [], sandbox: [] };
const mk = (bucket) => http.createServer((req, res) => { req.resume(); req.on('end', () => { hits[bucket].push(req.url); res.writeHead(202, { 'content-type': 'application/json' }); res.end('{}'); }); });
const ext = mk('ext'); const sandbox = mk('sandbox');
await new Promise((ok) => ext.listen(0, '127.0.0.1', ok));
await new Promise((ok) => sandbox.listen(0, '127.0.0.1', ok));
const EXT = `http://127.0.0.1:${ext.address().port}`;
const SANDBOX_HOST = `127.0.0.1:${sandbox.address().port}`;
after(() => { ext.close(); sandbox.close(); });

function run(url, env) {
  const base = { ...process.env };
  for (const k of ['OPENSILK_ENV', 'OPENSILK_EGRESS', 'OPENSILK_EGRESS_ALLOW']) delete base[k];
  const child = spawn(process.execPath, [CHILD], { env: { ...base, DATABASE_URL: url, AT21_EXT: EXT, AT21_SANDBOX: `http://${SANDBOX_HOST}`, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let stdout = ''; let stderr = '';
  child.stdout.setEncoding('utf8').on('data', (d) => { stdout += d; });
  child.stderr.setEncoding('utf8').on('data', (d) => { stderr += d; });
  return new Promise((ok) => {
    const kill = setTimeout(() => child.kill(), 90_000);
    child.on('exit', (code) => {
      clearTimeout(kill);
      const line = stdout.split('\n').find((l) => l.startsWith('RESULT '));
      ok({ code, stdout, stderr, result: line ? JSON.parse(line.slice(7)) : null });
    });
  });
}
const reset = () => { hits.ext.length = 0; hits.sandbox.length = 0; };

test('AT-21 ① đối chứng (không staging): mọi đường gửi đều chạm dịch vụ ngoài', { skip, timeout: 150_000 }, async () => {
  reset();
  const r = await run(urlLive, {});
  assert.equal(r.code, 0, r.stderr.slice(-1500));
  assert.ok(r.result, r.stdout + r.stderr.slice(-1500));
  assert.equal(r.result.status, 'live');
  assert.equal(r.result.readyEgress, null);
  assert.equal(r.result.mail, 'ok');
  assert.equal(r.result.notifyRows, 1);
  assert.equal(r.result.pay, 'sent');
  assert.equal(r.result.invoice, 'sent');
  assert.equal(r.result.named, 'sent');
  assert.equal(r.result.peerOut.neutralized, 0);
  assert.deepEqual([...hits.ext].sort(), ['/invoice', '/mail', '/named', '/pay', '/peer', '/zalo']);
  assert.deepEqual(hits.sandbox, ['/peer']);
});

test('AT-21 ② staging: không gì chạm dịch vụ ngoài; luồng app vẫn chạy; peer giữ lại; sandbox được phép vẫn nhận', { skip, timeout: 150_000 }, async () => {
  reset();
  const r = await run(urlStaging, { OPENSILK_ENV: 'staging', OPENSILK_EGRESS_ALLOW: `peer:${SANDBOX_HOST}` });
  assert.equal(r.code, 0, r.stderr.slice(-1500));
  assert.ok(r.result, r.stdout + r.stderr.slice(-1500));
  assert.deepEqual(hits.ext, [], `staging đã gửi ra ngoài: ${hits.ext.join(', ')}`);
  assert.equal(r.result.status, 'neutral');
  assert.match(r.result.readyEgress, /^pass: neutral \(staging\) — .*allowed: peer:127\.0\.0\.1:\d+$/);
  assert.equal(r.result.mail, 'ok', 'luồng đặt lại mật khẩu không vỡ ở staging');
  assert.equal(r.result.notifyRows, 0, 'không ghi "đã gửi" cho tin không gửi');
  assert.equal(r.result.peerOut.neutralized, 1);
  assert.equal(r.result.peerOut.done + r.result.peerOut.retry + r.result.peerOut.dead, 0);
  assert.deepEqual(r.result.peerRow, { status: 'pending', attempts: 0, started_attempts: 0, held: true }, 'việc giao giữ nguyên, không tiêu lần thử');
  assert.deepEqual(hits.sandbox, ['/peer'], 'đích sandbox trong OPENSILK_EGRESS_ALLOW vẫn nhận');
  for (const k of ['pay', 'invoice', 'named']) assert.equal(r.result[k], 'UAR_EGRESS_NEUTRALIZED', `${k}: ${r.result[k]}`);
  const host = `127.0.0.1:${ext.address().port}`;
  assert.deepEqual(r.result.stats, { 'mail:': 1, 'notify:zalo': 1, [`peer:${host}`]: 1, [`http:${host}`]: 3 });
  assert.match(r.stderr, /\[egress\] neutralized: blocked mail/);
  assert.doesNotMatch(r.stderr, /nhan-that@khach\.vn|ma-bi-mat-at21|amount|invoice"/, 'log không lộ người nhận / liên kết / nội dung');
});

test('AT-21 ③ staging đòi gửi thật hoặc cho phép sai ⇒ không khởi động, không chạm ngoài', { skip, timeout: 150_000 }, async () => {
  reset();
  const a = await run(urlBoot, { OPENSILK_ENV: 'staging', OPENSILK_EGRESS: 'live' });
  assert.equal(a.code, 2, a.stdout + a.stderr.slice(-800));
  assert.match(a.stdout, /^BOOT_FAILED UAR_EGRESS_STAGING_LIVE/m);
  const b = await run(urlBoot, { OPENSILK_ENV: 'staging', OPENSILK_EGRESS_ALLOW: 'payment:cong-thanh-toan.vn' });
  assert.equal(b.code, 2, b.stdout + b.stderr.slice(-800));
  assert.match(b.stdout, /^BOOT_FAILED UAR_EGRESS_INVALID/m);
  assert.deepEqual(hits.ext, []);
});
