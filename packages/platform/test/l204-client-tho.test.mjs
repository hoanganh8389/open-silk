// [2026-12-10 07:37 PM Johnny Chu - Chu Hoàng Anh] L-204 — `pg.Client` thô của lõi bị CSDL ngắt lúc rảnh (vd khôi phục site gọi pg_terminate_backend) không được
//   thành uncaughtException làm tiến trình thoát (open-ketoan site-provisioning-trial: 57P01 khi máy tải nặng). L-202 mới phủ pool site và kết nối mượn.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l204');
const { guardClient } = await import('../dist/db/site.js');

/** Chạy fn, gom mọi uncaughtException trong lúc chạy (và 300 ms sau đó). */
async function batUncaught(fn) {
  const bat = [];
  const on = (e) => bat.push(String(e?.message ?? e));
  process.on('uncaughtException', on);
  try {
    await fn();
    await new Promise((ok) => setTimeout(ok, 300));
  } finally {
    process.off('uncaughtException', on);
  }
  return bat;
}

/** Ngắt mọi kết nối rảnh khác vào CSDL test (như khôi phục site ngắt mọi kết nối vào CSDL site). */
async function ngatKetNoiRanh() {
  const c = new pg.Client({ connectionString: url });
  c.on('error', () => undefined);
  await c.connect();
  try {
    const r = await c.query(`SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state = 'idle'`);
    return r.rows[0].n;
  } finally { await c.end(); }
}

test('đối chứng: pg.Client thô KHÔNG bọc, bị ngắt lúc rảnh ⇒ phát `error` khi không có trình nghe (Node ném uncaughtException — đúng lỗi L-204)', { skip }, async () => {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query('SELECT 1');
  assert.equal(c.listenerCount('error'), 0, 'client thô mặc định không có trình nghe error');
  // Chỉ để quan sát trong test (không có trình nghe này thì tiến trình thật thoát): sự kiện error có phát khi CSDL ngắt lúc rảnh.
  const loi = [];
  const phat = new Promise((ok) => c.on('error', (e) => { loi.push(e); ok(e); }));
  assert.ok((await ngatKetNoiRanh()) >= 1);
  const e = await Promise.race([phat, new Promise((ok) => setTimeout(() => ok(null), 3000))]);
  assert.ok(e, 'client rảnh bị ngắt phải phát error');
  await new Promise((ok) => setTimeout(ok, 200));
  assert.ok(loi.length >= 1, String(loi.length));
  await c.end().catch(() => undefined);
});

test('pg.Client thô đã bọc guardClient, bị ngắt lúc rảnh ⇒ không uncaughtException; câu sau trên client đó báo lỗi qua promise', { skip }, async () => {
  const c = guardClient(new pg.Client({ connectionString: url }));
  assert.equal(c.listenerCount('error'), 1, 'guardClient gắn đúng một trình nghe');
  assert.equal(guardClient(c).listenerCount('error'), 1, 'bọc lại không gắn thêm');
  await c.connect();
  await c.query('SELECT 1');
  const bat = await batUncaught(async () => { assert.ok((await ngatKetNoiRanh()) >= 1); });
  assert.deepEqual(bat, []);
  await assert.rejects(c.query('SELECT 1'));
  await c.end().catch(() => undefined);
});

test('pool thô đã bọc guardClient (như pool điều khiển), kết nối rảnh bị ngắt ⇒ không uncaughtException, pool phục vụ tiếp', { skip }, async () => {
  const p = guardClient(new pg.Pool({ connectionString: url, max: 2 }));
  await p.query('SELECT 1');
  const bat = await batUncaught(async () => { assert.ok((await ngatKetNoiRanh()) >= 1); });
  assert.deepEqual(bat, []);
  assert.equal((await p.query('SELECT 1 AS n')).rows[0].n, 1);
  await p.end();
});

test('mọi `new pg.Client(` / `new pg.Pool(` trong mã lõi đều được bọc hoặc đăng ký có trình nghe (chặn hồi quy)', () => {
  const SRC = fileURLToPath(new URL('../src/', import.meta.url));
  const tep = (d) => readdirSync(d).flatMap((n) => { const p = path.join(d, n); return statSync(p).isDirectory() ? tep(p) : p.endsWith('.ts') ? [p] : []; });
  const thieu = [];
  for (const f of tep(SRC)) {
    readFileSync(f, 'utf8').split('\n').forEach((dong, i) => {
      if (!/new pg\.(Client|Pool)\(/.test(dong) || /^\s*(\/\/|\*)/.test(dong)) return;
      // Đã bọc, hoặc pool đăng ký vào bộ định tuyến site (registerSitePool gắn trình nghe — L-202), hoặc dòng kế tiếp gắn .on('error').
      const sau = readFileSync(f, 'utf8').split('\n').slice(i, i + 8).join('\n');
      if (/guardClient\(\s*new pg\./.test(dong) || /registerSitePool\(/.test(sau) || /\.on\('error'/.test(sau) || /watchPoolErrors\(/.test(sau)) return; // [2026-12-10 09:57 PM Johnny Chu - Chu Hoàng Anh] L-182 — pool lười của db/client.ts gắn trình nghe bằng watchPoolErrors lúc tạo
      thieu.push(`${path.relative(SRC, f)}:${i + 1}`);
    });
  }
  assert.deepEqual(thieu, [], 'pg.Client / pg.Pool chưa có trình nghe error');
});
