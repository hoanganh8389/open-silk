// [2026-12-10 08:55 AM Johnny Chu - Chu Hoàng Anh] L-202 — kết nối CSDL rơi (pg_terminate_backend / CSDL khởi động lại) không được thành uncaughtException làm
//   tiến trình API thoát (open-ketoan B4c-2: ngắt kết nối giữa giao dịch ghi sổ ⇒ "Connection terminated unexpectedly" không ai bắt).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sql } from 'kysely';
import pg from 'pg';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_l202');
const { db } = await import('../dist/db/client.js');

/** Chạy fn, gom mọi uncaughtException trong lúc chạy (và 200 ms sau đó). */
async function batUncaught(fn) {
  const bat = [];
  const on = (e) => bat.push(String(e?.message ?? e));
  process.on('uncaughtException', on);
  try {
    await fn();
    await new Promise((ok) => setTimeout(ok, 200));
  } finally {
    process.off('uncaughtException', on);
  }
  return bat;
}

async function voiQuanTri(fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try { return await fn(c); } finally { await c.end(); }
}

test('kết nối ĐANG MƯỢN bị ngắt giữa giao dịch ⇒ giao dịch báo lỗi, không uncaughtException, pool phục vụ tiếp', { skip }, async () => {
  const bat = await batUncaught(async () => {
    const dangChay = db.transaction().execute(async (trx) => {
      await sql`SELECT 1`.execute(trx);
      await sql`SELECT pg_sleep(10)`.execute(trx);
    });
    const loi = dangChay.then(() => null, (e) => e);
    await voiQuanTri(async (c) => {
      let pid;
      for (let i = 0; i < 200 && !pid; i++) {
        pid = (await c.query(`SELECT pid FROM pg_stat_activity WHERE datname = current_database() AND query LIKE '%pg_sleep(10)%' AND pid <> pg_backend_pid()`)).rows[0]?.pid;
        if (!pid) await new Promise((ok) => setTimeout(ok, 20));
      }
      assert.ok(pid, 'phải thấy câu pg_sleep đang chạy');
      assert.equal((await c.query('SELECT pg_terminate_backend($1) AS ok', [pid])).rows[0].ok, true);
    });
    assert.ok(await loi, 'giao dịch bị ngắt phải báo lỗi');
  });
  assert.deepEqual(bat, []);
  assert.equal(Number((await sql`SELECT 1 AS n`.execute(db)).rows[0].n), 1);
});

test('kết nối RẢNH trong pool bị ngắt (CSDL khởi động lại) ⇒ không uncaughtException, pool phục vụ tiếp', { skip }, async () => {
  await sql`SELECT 1`.execute(db); // có ít nhất một kết nối rảnh trong pool
  const bat = await batUncaught(async () => {
    await voiQuanTri(async (c) => {
      const r = await c.query(`SELECT count(pg_terminate_backend(pid))::int AS n FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid() AND state = 'idle'`);
      assert.ok(r.rows[0].n >= 1, 'phải ngắt được ít nhất một kết nối rảnh');
    });
  });
  assert.deepEqual(bat, []);
  assert.equal(Number((await sql`SELECT 1 AS n`.execute(db)).rows[0].n), 1);
});

test.after(async () => { await db.destroy(); });
