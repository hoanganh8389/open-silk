// [2026-12-06 06:30 PM Johnny Chu - Chu Hoàng Anh] UAR AT-16 — tiến trình con: @bizcity/server thật, listen cổng ngẫu nhiên, in `PORT <n>`; chạy tới khi cha giết.
//   Khoá API `at16_<đơn vị>_…` (registerApiKeyResolver — đi đúng đường xác thực của lõi) ⇒ đơn vị của yêu cầu.
//   Route thử /api/v1/at16/thay CỐ Ý không lọc tenant_id: chỉ RLS + ngữ cảnh yêu cầu (pool đặt bizcity.tenant_id khi mượn kết nối) giữ ranh giới.
//   Mỗi yêu cầu: đọc ngoài giao dịch → nghỉ ngẫu nhiên → trong giao dịch (pg_sleep giữ kết nối lâu hơn ⇒ pool phải xếp hàng, kết nối quay vòng giữa
//   các đơn vị) đọc lại, ghi đúng đơn vị của mình (đối chứng: ghi được) và ghi sang đơn vị khác (phải bị RLS từ chối) — cả hai trong savepoint, huỷ.
process.env.OTEL_SDK_DISABLED = 'true';
const { createRequire } = await import('node:module');
const S = await import('../../dist/index.js');
const A = await import('@bizcity/platform/core/auth');
const { db } = await import('@bizcity/platform/db/client');
const { sql } = createRequire(new URL('../../../platform/package.json', import.meta.url))('kysely');

A.registerApiKeyResolver({
  prefix: 'at16_',
  resolve: async (_req, key) => {
    const m = /^at16_(\d+)_[a-z0-9]{20,}$/.exec(key);
    return m ? { tenantId: m[1], actor: `install:at16-${m[1]}`, actorName: 'at16', kind: 'apikey', role: null, permissions: new Set() } : null;
  },
});

// Ca 3 (AT16_EVENTS=1): subscriber đọc audit_logs KHÔNG lọc trong ctx.tx — việc nền, không có yêu cầu HTTP; lõi phải tự gắn đơn vị của sự kiện
//   (events.ts deliverOne ⇒ withRequestContext). Ghi điều thấy vào at16_su_kien (bảng không RLS) để cha đối chiếu.
const EV = process.env.AT16_EVENTS === '1';
const E = await import('@bizcity/platform/core/events');
if (EV) {
  E.registerSubscribers([E.defineSubscriber({
    id: 'at16.thay', module: 'at16', on: ['at16.ping.sent'], retry: { maxAttempts: 3, baseDelayMs: 50, maxDelayMs: 200 },
    async handle(ctx, e) {
      const r = await seen(ctx.tx);
      await sql`INSERT INTO at16_su_kien (event_id, event_tenant, seen_tenants, seen_n) VALUES (${e.id}::uuid, ${e.tenantId}, ${r.t}, ${r.n})`.execute(ctx.tx);
    },
  })]);
}

let seq = 0;
const seen = (q) => sql`SELECT current_database() AS d, coalesce(array_agg(DISTINCT tenant_id::text ORDER BY tenant_id::text), '{}') AS t, count(*)::int AS n
  FROM audit_logs WHERE actor = 'at16'`.execute(q).then((r) => r.rows[0]);
async function tryInsert(trx, tenant) {
  seq += 1;
  const id = 900_000_000 + process.pid % 10_000 * 10_000 + seq;
  await sql`SAVEPOINT at16`.execute(trx);
  try {
    await sql`INSERT INTO audit_logs (id, tenant_id, actor, action, object_type) VALUES (${id}, ${tenant}, 'at16-ghi', 'thu', 'at16')`.execute(trx);
    return 'ok';
  } catch (e) { return /row-level security/.test(e.message) ? 'rls' : `${e.code}:${e.message}`; } finally { await sql`ROLLBACK TO SAVEPOINT at16`.execute(trx); }
}

const server = await S.createServer({
  profile: 'dev',
  ...(EV ? { events: true, observability: false } : {}),
  extend(app) {
    app.post('/api/v1/at16/phat', async (req) => ({ id: await db.transaction().execute((trx) => E.emitEvent(trx, { tenantId: req.auth.tenantId, type: 'at16.ping.sent', subject: 'at16', source: 'at16', data: {}, actor: { kind: 'user', id: 'u1' } })) }));
    app.get('/api/v1/at16/thay', async (req) => {
      const other = String(req.query.other ?? '');
      const a = await seen(db);
      await new Promise((r) => setTimeout(r, Math.random() * 4));
      const b = await db.transaction().execute(async (trx) => {
        await sql`SELECT pg_sleep(0.002)`.execute(trx);
        const rows = await seen(trx);
        const own = await tryInsert(trx, req.auth.tenantId);
        const cross = other ? await tryInsert(trx, other) : null;
        return { ...rows, own, cross };
      });
      return { auth: req.auth.tenantId, a, b };
    });
  },
});
await server.start({ port: 0, host: '127.0.0.1' });
process.stdout.write(`PORT ${server.app.server.address().port}\n`);
process.on('SIGTERM', async () => { await server.close(); process.exit(0); });
