// [2026-12-06 06:10 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-25 — outbox KHÔNG MẤT, KHÔNG TRÙNG khi dừng giữa chừng, bằng TIẾN TRÌNH THẬT trên Postgres thật.
//   Lõi hứa: mỗi lần giao là MỘT giao dịch (event_deliveries FOR UPDATE SKIP LOCKED), handler ghi qua ctx.tx chung giao dịch với dấu consumed / done.
//   Ca 1: hai tiến trình cùng chạy dispatcher, 30 sự kiện ⇒ mỗi sự kiện đúng một dòng hiệu ứng.
//   Ca 2: tiến trình chết (SIGKILL) GIỮA handler ⇒ dòng hiệu ứng chưa commit bị huỷ, việc giao còn chờ; bản khác lên ⇒ giao lại ĐÚNG MỘT lần.
//   Ca 3: close() êm khi handler đang chạy ⇒ chờ handler xong rồi mới đóng; hiệu ứng commit đúng một lần.
//   Hiệu ứng NGOÀI CSDL (HTTP, tin nhắn) vẫn là "ít nhất một lần" — không thuộc phạm vi lõi hứa; ghi rõ ở docs/uar/50.
//   Đột biến đã thử (2026-12-06), phân biệt được: bỏ FOR UPDATE SKIP LOCKED ở deliverInTenant ⇒ ca 1 đỏ (trùng); handler ghi bằng kết nối tự commit thay ctx.tx ⇒ ca 2, 3a đỏ.
//   KHÔNG phân biệt được: close() không `await stopEvents` ⇒ 3b vẫn xanh — đột biến tương đương: closeDb() ⇒ pool.end() tự chờ kết nối đang mượn (giao dịch của handler),
//   và stopEvents đặt cờ dừng đồng bộ. 3b chứng minh KẾT QUẢ (chờ việc đang chạy, commit một lần), không chứng minh THỨ TỰ bên trong close().
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, themDonVi, skip } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at25');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const WORKER = fileURLToPath(new URL('./fixtures/at25-worker.mjs', import.meta.url));
const S = await import('../dist/index.js');
const { defineSubscriber, registerSubscribers, emitEvent } = await import('@bizcity/platform/core/events');
const { db } = await import('@bizcity/platform/db/client');
const { sql } = await import('kysely');

// Bên PHÁT (tiến trình test) phải biết subscriber để emitEvent tạo việc giao; handler ở đây chỉ chạy ở ca 2–3 (server của tiến trình test).
const parent = { gate: null, entered: 0 };
registerSubscribers([defineSubscriber({
  id: 'at25.effect', module: 'at25', on: ['at25.thing.created'], retry: { maxAttempts: 5, baseDelayMs: 50, maxDelayMs: 200 },
  async handle(ctx, e) {
    await sql`INSERT INTO at25_effects (event_id, pid) VALUES (${e.id}::uuid, ${process.pid})`.execute(ctx.tx);
    parent.entered += 1;
    if (parent.gate) await parent.gate;
  },
})]);

let tenantId;
const children = new Set();
const handles = [];
after(async () => {
  for (const c of children) c.kill('SIGKILL');
  for (const h of handles) await h.close().catch(() => {});
});

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}
const wait = async (cond, ms = 20_000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const emit = (subject) => db.transaction().execute((trx) => emitEvent(trx, { tenantId, type: 'at25.thing.created', subject, source: 'at25', data: {}, actor: { kind: 'user', id: 'u1' } }));

/** Chạy một bản API con; trả tiến trình + promise "READY" và promise "đã thoát". */
function worker(mode) {
  const child = spawn(process.execPath, [WORKER], { env: { ...process.env, DATABASE_URL: url, AT25_MODE: mode }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let out = '';
  const ready = new Promise((ok, no) => {
    child.stdout.on('data', (b) => { out += b; if (out.includes('READY')) ok(); });
    child.on('exit', (code) => no(new Error(`worker ${mode} exited before READY (code ${code}): ${out.slice(-300)}`)));
  });
  child.stderr.on('data', (b) => { out += b; });
  const exited = new Promise((ok) => child.on('exit', (code, sig) => { children.delete(child); ok({ code, sig }); }));
  return { child, ready, exited, log: () => out };
}

test('chuẩn bị: bảng hiệu ứng + đơn vị', { skip, timeout: 30_000 }, async () => {
  await q('CREATE TABLE at25_effects (event_id uuid NOT NULL, pid int NOT NULL, at timestamptz NOT NULL DEFAULT now())');
  tenantId = await themDonVi(url, 'at25');
});

test('AT-25 ca 1: hai tiến trình cùng chạy dispatcher, 30 sự kiện ⇒ mỗi sự kiện đúng một dòng hiệu ứng, không mất', { skip, timeout: 120_000 }, async () => {
  const a = worker('normal'), b = worker('normal');
  try {
    await Promise.all([a.ready, b.ready]);
    const ids = [];
    for (let i = 0; i < 30; i += 1) ids.push(await emit(`c1-${i}`));
    assert.ok(await wait(async () => (await q("SELECT count(*)::int AS n FROM event_deliveries WHERE consumer = 'at25.effect' AND event_id = ANY($1::uuid[]) AND status = 'done'", [ids]))[0].n === 30, 60_000),
      'cả 30 việc giao xong');
    const dup = await q('SELECT event_id, count(*)::int AS n FROM at25_effects WHERE event_id = ANY($1::uuid[]) GROUP BY event_id HAVING count(*) <> 1', [ids]);
    assert.deepEqual(dup, [], 'không sự kiện nào có 0 hay 2 dòng hiệu ứng');
    assert.equal((await q('SELECT count(*)::int AS n FROM at25_effects WHERE event_id = ANY($1::uuid[])', [ids]))[0].n, 30);
    const pids = (await q('SELECT DISTINCT pid FROM at25_effects WHERE event_id = ANY($1::uuid[])', [ids])).map((r) => r.pid);
    assert.ok(pids.every((p) => p === a.child.pid || p === b.child.pid), 'chỉ hai bản con xử lý');
    // không khẳng định CẢ HAI cùng xử lý (tuỳ lịch chạy); lượt đo 2026-12-06: 16 / 14 — tranh chấp thật
  } finally { a.child.kill('SIGKILL'); b.child.kill('SIGKILL'); await Promise.all([a.exited, b.exited]); }
});

let crashedId;
test('AT-25 ca 2: tiến trình chết GIỮA handler (SIGKILL) ⇒ hiệu ứng chưa commit bị huỷ, việc giao vẫn chờ, không đếm lần thử', { skip, timeout: 60_000 }, async () => {
  const w = worker('crash');
  try {
    await w.ready;
    crashedId = await emit('c2-crash');
    // [2026-12-06 11:20 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 — huỷ bộ hẹn giờ khi con đã thoát: trước đây bộ hẹn 30 giây giữ tiến trình test sống thêm (tệp 67 s, ca con 22 s)
    let timer; const ex = await Promise.race([w.exited, new Promise((r) => { timer = setTimeout(() => r(null), 30_000); })]).finally(() => clearTimeout(timer));
    assert.ok(ex, `tiến trình con phải tự chết trong handler: ${w.log().slice(-300)}`);
    assert.match(w.log(), /CRASHING/);
  } finally { w.child.kill('SIGKILL'); }
  // Postgres huỷ giao dịch khi phiên đứt; đợi phiên của con biến mất hẳn
  assert.ok(await wait(async () => (await q("SELECT count(*)::int AS n FROM at25_effects WHERE event_id = $1::uuid", [crashedId]))[0].n === 0), 'hiệu ứng chưa commit đã bị huỷ');
  const [d] = await q("SELECT status, attempts, consumed_at FROM event_deliveries WHERE consumer = 'at25.effect' AND event_id = $1::uuid", [crashedId]);
  assert.equal(d.status, 'pending', 'việc giao vẫn chờ — không mất');
  assert.equal(d.attempts, 0, 'lần thử không bị đếm (giao dịch đã huỷ cả phần cập nhật)');
  assert.equal(d.consumed_at, null);
});

test('AT-25 ca 3a: bản khác lên ⇒ sự kiện của bản đã chết được giao lại ĐÚNG MỘT lần', { skip, timeout: 60_000 }, async () => {
  const s = await S.createServer({ profile: 'dev', events: true, observability: false });
  handles.push(s);
  await s.start({ port: 0, host: '127.0.0.1' });
  assert.ok(await wait(async () => (await q("SELECT status FROM event_deliveries WHERE consumer = 'at25.effect' AND event_id = $1::uuid", [crashedId]))[0].status === 'done'), 'giao lại xong');
  const rows = await q('SELECT pid FROM at25_effects WHERE event_id = $1::uuid', [crashedId]);
  assert.equal(rows.length, 1, 'đúng một dòng hiệu ứng');
  assert.equal(rows[0].pid, process.pid, 'do bản sống xử lý');
});

test('AT-25 ca 3b: close() êm khi handler đang chạy ⇒ CHỜ handler xong rồi mới đóng; hiệu ứng commit đúng một lần', { skip, timeout: 60_000 }, async () => {
  const s = handles[handles.length - 1];
  let open; parent.gate = new Promise((r) => { open = r; });
  const before = parent.entered;
  const id = await emit('c3-drain');
  try {
    assert.ok(await wait(() => parent.entered > before), 'handler đã vào');
    let closed = false;
    const closing = s.close().then(() => { closed = true; });
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(closed, false, 'close() chưa xong khi handler còn chạy');
    assert.equal((await q('SELECT count(*)::int AS n FROM at25_effects WHERE event_id = $1::uuid', [id]))[0].n, 0, 'hiệu ứng chưa commit trong lúc chờ');
    open();
    await closing;
    assert.equal(s.status().state, 'STOPPED');
  } finally { open?.(); parent.gate = null; }
  assert.equal((await q('SELECT count(*)::int AS n FROM at25_effects WHERE event_id = $1::uuid', [id]))[0].n, 1, 'commit đúng một lần');
  assert.equal((await q("SELECT status FROM event_deliveries WHERE consumer = 'at25.effect' AND event_id = $1::uuid", [id]))[0].status, 'done');
});
