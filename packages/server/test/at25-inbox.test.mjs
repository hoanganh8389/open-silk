// [2026-12-06 08:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-25 (phần sổ nhận) — sổ nhận đồng bộ KHÔNG MẤT, KHÔNG TRÙNG khi dừng giữa chừng, bằng TIẾN TRÌNH THẬT.
//   Lõi hứa (core/sync-inbox.ts): khoá dòng sổ nhận → handler với ctx.tx → trạng thái + biên nhận, MỘT giao dịch.
//   Gói vào sổ qua ĐÚNG điểm nhận đã ký (receiveDelivery), như packages/platform/test/sync-inbox.test.mjs. Ca handler NÉM LỖI trong một tiến trình đã có ở test đó (T06).
//   Ca 1: hai tiến trình cùng chạy vòng sổ nhận, 30 gói ⇒ mỗi gói đúng một hiệu ứng, cả 30 processed.
//   Ca 2: tiến trình chết (SIGKILL) GIỮA handler ⇒ hiệu ứng chưa commit bị huỷ, gói vẫn chờ, không đếm lần thử.
//   Ca 3: bản khác xử lý ⇒ gói đó processed ĐÚNG MỘT lần.
//   Đột biến đã thử (2026-12-06), đều phân biệt được: bỏ FOR UPDATE SKIP LOCKED ở sync-inbox ⇒ ca 1 đỏ (trùng); handler ghi bằng kết nối tự commit thay ctx.tx ⇒ ca 2, 3 đỏ.
//   Đo tranh chấp thật: hai bản con xử lý 15 / 15 gói.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

process.env.BIZCITY_INSTANCE = 'oc-nhan'; // trước khi nạp lõi (env đọc lúc import)
const { csdlMoi, themDonVi, skip } = await import('../../platform/test/_csdl.mjs');
const url = await csdlMoi('oc_t_at25_inbox');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const WORKER = fileURLToPath(new URL('./fixtures/at25-inbox-worker.mjs', import.meta.url));
const R = await import('@bizcity/platform/core/sync-inbound');
const X = await import('@bizcity/platform/core/sync-inbox');
const W = await import('@bizcity/platform/core/sync-wire');
const { db } = await import('@bizcity/platform/db/client');
const { sql } = await import('kysely');

const K = 'khoa-cap-at25';
const TYPE = 'at25.goi.da-gui';
R.registerPeerSource({ instance: 'oc-gui', on: [TYPE], keys: async () => ({ active: { k: K } }) });
// handler của tiến trình test: chỉ chạy ở ca 3
X.registerInboxHandler({ type: TYPE, module: 'at25', async handle(ctx, e) {
  await sql`INSERT INTO at25_inbox_effects (goi, pid) VALUES (${e.id}::uuid, ${process.pid})`.execute(ctx.tx);
  return { outcome: 'processed' };
} });

const children = new Set();
after(async () => { for (const c of children) c.kill('SIGKILL'); await db.destroy().catch(() => {}); });

async function q(text, values = []) {
  const c = new pg.Client({ connectionString: url }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}
const wait = async (cond, ms = 30_000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await cond()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

let n = 0;
const goi = () => ({ id: `0193a4b2-7c1e-7b4a-9d2e-${String(++n).padStart(12, '0')}`, type: TYPE, version: 1, tenant: 'at25-a', occurredAt: '2026-12-06T08:00:00Z',
  source: { module: 'at25', instance: 'oc-gui' }, subject: `at25.doc:${n}`, actor: { kind: 'system', id: 'at25' }, correlationId: null, causationId: null, data: {} });
async function nhan(e) {
  const raw = JSON.stringify({ contract: 'bizcity_sync@1', event: e, target: { instance: 'oc-nhan', tenant: e.tenant } });
  const r = await R.receiveDelivery({ headers: { 'bizcity-source-instance': 'oc-gui', 'bizcity-key-id': 'k', 'bizcity-signature': W.signHmac(K, raw) }, rawBody: raw });
  assert.equal(r.status, 202, JSON.stringify(r));
  return e.id;
}

function worker(mode) {
  const child = spawn(process.execPath, [WORKER], { env: { ...process.env, DATABASE_URL: url, BIZCITY_INSTANCE: 'oc-nhan', AT25_MODE: mode }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.add(child);
  let out = '';
  const ready = new Promise((ok, no) => {
    child.stdout.on('data', (b) => { out += b; if (out.includes('READY')) ok(); });
    child.on('exit', (code) => no(new Error(`worker ${mode} exited before READY (code ${code}): ${out.slice(-400)}`)));
  });
  child.stderr.on('data', (b) => { out += b; });
  const exited = new Promise((ok) => child.on('exit', (code, sig) => { children.delete(child); ok({ code, sig }); }));
  return { child, ready, exited, log: () => out };
}

test('chuẩn bị: bảng hiệu ứng + đơn vị', { skip, timeout: 30_000 }, async () => {
  await q('CREATE TABLE at25_inbox_effects (goi uuid NOT NULL, pid int NOT NULL, at timestamptz NOT NULL DEFAULT now())');
  await themDonVi(url, 'at25-a');
});

test('AT-25 sổ nhận ca 1: hai tiến trình cùng chạy vòng sổ nhận, 30 gói ⇒ mỗi gói đúng một hiệu ứng, cả 30 processed', { skip, timeout: 120_000 }, async () => {
  const a = worker('normal'), b = worker('normal');
  try {
    await Promise.all([a.ready, b.ready]);
    const ids = [];
    for (let i = 0; i < 30; i += 1) ids.push(await nhan(goi()));
    assert.ok(await wait(async () => (await q("SELECT count(*)::int AS n FROM event_inbox WHERE event_id = ANY($1::uuid[]) AND conflict_of IS NULL AND state = 'processed'", [ids]))[0].n === 30, 60_000),
      'cả 30 gói processed');
    assert.deepEqual(await q('SELECT goi, count(*)::int AS n FROM at25_inbox_effects WHERE goi = ANY($1::uuid[]) GROUP BY goi HAVING count(*) <> 1', [ids]), [], 'không gói nào có 0 hay 2 hiệu ứng');
    assert.equal((await q('SELECT count(*)::int AS n FROM at25_inbox_effects WHERE goi = ANY($1::uuid[])', [ids]))[0].n, 30);
    const pids = (await q('SELECT DISTINCT pid FROM at25_inbox_effects WHERE goi = ANY($1::uuid[])', [ids])).map((r) => r.pid);
    assert.ok(pids.every((p) => p === a.child.pid || p === b.child.pid), 'chỉ hai bản con xử lý');
    // không khẳng định CẢ HAI cùng xử lý (tuỳ lịch chạy); số đo ghi ở docs/uar/50
  } finally { a.child.kill('SIGKILL'); b.child.kill('SIGKILL'); await Promise.all([a.exited, b.exited]); }
});

let crashedId;
test('AT-25 sổ nhận ca 2: tiến trình chết GIỮA handler (SIGKILL) ⇒ hiệu ứng chưa commit bị huỷ, gói vẫn chờ, không đếm lần thử', { skip, timeout: 60_000 }, async () => {
  const w = worker('crash');
  try {
    await w.ready;
    crashedId = await nhan(goi());
    // [2026-12-06 11:20 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 — huỷ bộ hẹn giờ khi con đã thoát: trước đây bộ hẹn 30 giây giữ tiến trình test sống thêm (tệp 67 s, ca con 22 s)
    let timer; const ex = await Promise.race([w.exited, new Promise((r) => { timer = setTimeout(() => r(null), 30_000); })]).finally(() => clearTimeout(timer));
    assert.ok(ex, `tiến trình con phải tự chết trong handler: ${w.log().slice(-300)}`);
    assert.match(w.log(), /CRASHING/);
  } finally { w.child.kill('SIGKILL'); }
  assert.ok(await wait(async () => (await q('SELECT count(*)::int AS n FROM at25_inbox_effects WHERE goi = $1::uuid', [crashedId]))[0].n === 0), 'hiệu ứng chưa commit đã bị huỷ');
  const [s] = await q('SELECT state, attempts, business_receipt FROM event_inbox WHERE event_id = $1::uuid AND conflict_of IS NULL', [crashedId]);
  assert.notEqual(s.state, 'processed', 'gói chưa xong — không mất');
  assert.equal(s.attempts, 0, 'lần thử không bị đếm (giao dịch đã huỷ)');
  assert.equal(s.business_receipt, null, 'chưa có biên nhận nghiệp vụ');
});

test('AT-25 sổ nhận ca 3: bản khác xử lý ⇒ gói của bản đã chết processed ĐÚNG MỘT lần', { skip, timeout: 60_000 }, async () => {
  for (let i = 0; i < 10; i += 1) { const r = await X.processInboxOnce(); if (!Object.values(r).some((v) => v > 0)) break; }
  const [s] = await q('SELECT state FROM event_inbox WHERE event_id = $1::uuid AND conflict_of IS NULL', [crashedId]);
  assert.equal(s.state, 'processed');
  const rows = await q('SELECT pid FROM at25_inbox_effects WHERE goi = $1::uuid', [crashedId]);
  assert.equal(rows.length, 1, 'đúng một dòng hiệu ứng');
  assert.equal(rows[0].pid, process.pid);
});
