// [2026-12-06 06:40 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-16 — hai đơn vị / hai site chạy SONG SONG không lẫn dữ liệu: server thật (tiến trình con), HTTP thật, Postgres thật,
//   vai runtime KHÔNG đặc quyền (superuser vượt RLS ⇒ test vô nghĩa — ca đầu tự kiểm điều kiện này).
//   Ca 1 (đơn vị, một site): hai đơn vị, 400 yêu cầu xen kẽ, 40 yêu cầu cùng lúc trên pool 10 kết nối ⇒ kết nối quay vòng giữa hai đơn vị. Route thử không lọc tenant_id.
//     Mỗi phản hồi chỉ thấy dòng của đúng đơn vị mình (ngoài và trong giao dịch), ghi đơn vị mình được, ghi sang đơn vị khác bị RLS từ chối.
//   Ca 2 (site, SITE_MODE=multi): hai site — hai database, CÙNG mã đơn vị, cùng khoá — nhận theo tên miền qua Site Registry; pool mỗi site 4 kết nối.
//     Mỗi phản hồi chỉ thấy database và dữ liệu của đúng site của tên miền.
//   Ca 3 (việc nền): 60 sự kiện của hai đơn vị xen kẽ; subscriber đọc không lọc trong ctx.tx ⇒ mỗi lần giao chỉ thấy đơn vị của sự kiện (lõi tự gắn, events.ts deliverOne).
//   Kiểm (2026-12-06), mỗi đột biến trên dist rồi khôi phục: pool không đặt lại bizcity.tenant_id khi kết nối đổi đơn vị ⇒ ca 1 đỏ (318/400 lẫn);
//   poolOf trả pool site A cho site B ⇒ ca 2 đỏ (150/300 lẫn); bỏ tenantId khỏi ngữ cảnh giao sự kiện ⇒ ca 3 đỏ.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { csdlMoi, csdlTrong, skip, HAU_TO } from '../../platform/test/_csdl.mjs';

const url = await csdlMoi('oc_t_at16');
const siteA = url && await csdlMoi('oc_t_at16_sa');
const siteB = url && await csdlMoi('oc_t_at16_sb');
const ctl = url && await csdlTrong('oc_t_at16_ctl');
const pg = createRequire(new URL('../../platform/package.json', import.meta.url))('pg');
const FIX = fileURLToPath(new URL('./fixtures/at16-server.mjs', import.meta.url));
const APP = `at16_${HAU_TO || 'x'}_app`;
const PASS = 'at16-thu';
// lõi không mang migration của database điều khiển (của app) — dùng bộ tối thiểu của test lõi, cho cả tiến trình này lẫn server con
process.env.CONTROL_MIGRATIONS_DIR = fileURLToPath(new URL('../../platform/test/fixtures/control-migrations', import.meta.url));
const SECRET = 'at16-khoa-bi-mat-chi-de-test-0123456789';
const asApp = (u) => { const x = new URL(u); x.username = APP; x.password = PASS; return x.toString(); };
const dbName = (u) => new URL(u).pathname.slice(1);
const children = new Set();
const T1 = '7101', T2 = '7102';
const key = (t) => `at16_${t}_${'k'.repeat(24)}`;

async function q(u, text, values = []) {
  const c = new pg.Client({ connectionString: u }); await c.connect();
  try { return (await c.query(text, values)).rows; } finally { await c.end(); }
}
/** Dữ liệu mẫu: `rows` dòng audit_logs (actor 'at16') cho mỗi đơn vị trong `tenants`; quyền DML cho APP. */
async function seed(u, tenants) {
  await q(u, `GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${APP}`);
  await q(u, `GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO ${APP}`);
  let id = 1;
  for (const [t, n] of tenants) {
    await q(u, 'INSERT INTO tenants (id, code, name) VALUES ($1, $2, $2) ON CONFLICT DO NOTHING', [t, `at16-${t}`]);
    for (let i = 0; i < n; i += 1) await q(u, "INSERT INTO audit_logs (id, tenant_id, actor, action, object_type) VALUES ($1, $2, 'at16', 'thu', 'at16')", [800_000 + (id += 1), t]);
  }
}

before(async () => {
  if (skip) return;
  await q(url, `DO $$ BEGIN IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP}') THEN EXECUTE 'DROP OWNED BY ${APP}'; EXECUTE 'DROP ROLE ${APP}'; END IF; END $$`);
  await q(url, `CREATE ROLE ${APP} LOGIN PASSWORD '${PASS}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB`);
  await q(url, 'CREATE TABLE at16_su_kien (event_id uuid PRIMARY KEY, event_tenant text NOT NULL, seen_tenants text[] NOT NULL, seen_n int NOT NULL)'); // ca 3, không RLS
  await seed(url, [[T1, 3], [T2, 5]]);
  await seed(siteA, [[T1, 2]]);
  await seed(siteB, [[T1, 6]]);
  // Site Registry: hai site, vai riêng (mật khẩu mã hoá như bản cài thật), mỗi site một tên miền
  const Reg = await import('@bizcity/platform/db/site-registry');
  await Reg.configureSiteRegistryForTest(ctl, SECRET);
  await Reg.ensureControlSchema();
  const ver = (await q(siteA, "SELECT max(name) v FROM schema_migrations WHERE name ~ '^[0-9]{4}_'"))[0].v;
  const enc = Reg.encryptSiteSecret(PASS);
  const port = Number(new URL(url).port);
  for (const [id, u, host] of [['at16sa', siteA, 'a.at16.test'], ['at16sb', siteB, 'b.at16.test']]) {
    await q(ctl, "INSERT INTO sites (id, slug, status, db_host, db_port, db_name, db_app_role, db_secrets_enc, schema_version) VALUES ($1, $1, 'active', '127.0.0.1', $2, $3, $4, $5, $6)", [id, port, dbName(u), APP, enc, ver]);
    await q(ctl, 'INSERT INTO site_domains (domain, site_id) VALUES ($1, $2)', [host, id]);
  }
  await Reg.configureSiteRegistryForTest(undefined);
});
after(async () => {
  for (const c of children) c.kill('SIGKILL');
  if (skip) return;
  for (const u of [url, siteA, siteB]) await q(u, `DROP OWNED BY ${APP}`).catch(() => {});
  await q(url, `DROP ROLE IF EXISTS ${APP}`).catch(() => {});
});

/** Khởi động server con với `env`; trả { port, child }. */
function startServer(env) {
  return new Promise((resolve, reject) => {
    const e = { ...process.env, ...env };
    delete e.DB_SET_ROLE;
    const child = spawn(process.execPath, [FIX], { env: e, stdio: ['ignore', 'pipe', 'pipe'] });
    children.add(child);
    let out = '';
    const timer = setTimeout(() => reject(new Error(`server không lên:\n${out.slice(-800)}`)), 30_000);
    const onData = (b) => { out += b; const m = /PORT (\d+)/.exec(out); if (m) { clearTimeout(timer); resolve({ port: Number(m[1]), child, log: () => out }); } };
    child.stdout.on('data', onData);
    child.stderr.on('data', (b) => { out += b; });
    child.on('exit', (code) => { children.delete(child); clearTimeout(timer); reject(new Error(`server thoát ${code}:\n${out.slice(-800)}`)); });
  });
}
const stop = (s) => new Promise((r) => { s.child.once('exit', r); s.child.kill('SIGKILL'); });

const agent = new http.Agent({ keepAlive: true, maxSockets: 40 });
after(() => agent.destroy());
function get(port, path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path, headers, agent }, (res) => {
      let body = ''; res.setEncoding('utf8'); res.on('data', (c) => { body += c; });
      res.on('end', () => { try { resolve({ status: res.statusCode, json: JSON.parse(body) }); } catch { resolve({ status: res.statusCode, body }); } });
    });
    req.on('error', reject); req.end();
  });
}
/** `n` lời gọi do `make(i)` sinh, tối đa `conc` cùng lúc. */
async function burst(n, conc, make) {
  const out = new Array(n); let next = 0;
  await Promise.all(Array.from({ length: conc }, async () => { while (next < n) { const i = next; next += 1; out[i] = await make(i); } }));
  return out;
}

test('AT-16 ca 1: hai đơn vị song song (400 yêu cầu, 40 cùng lúc, pool 10) ⇒ mỗi phản hồi chỉ thấy / ghi được đơn vị mình', { skip, timeout: 120_000 }, async () => {
  const s = await startServer({ DATABASE_URL: asApp(url), SITE_MODE: 'single' });
  try {
    const role = (await q(asApp(url), 'SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user'))[0];
    assert.deepEqual(role, { rolsuper: false, rolbypassrls: false }, 'điều kiện: vai runtime không vượt được RLS');
    const want = { [T1]: 3, [T2]: 5 };
    const res = await burst(400, 40, (i) => {
      const [me, other] = i % 2 ? [T1, T2] : [T2, T1];
      return get(s.port, `/api/v1/at16/thay?other=${other}`, { 'x-api-key': key(me) }).then((r) => ({ me, other, ...r }));
    });
    const bad = res.filter((r) => r.status !== 200 || r.json.auth !== r.me
      || JSON.stringify(r.json.a.t) !== JSON.stringify([r.me]) || r.json.a.n !== want[r.me]
      || JSON.stringify(r.json.b.t) !== JSON.stringify([r.me]) || r.json.b.n !== want[r.me]
      || r.json.b.own !== 'ok' || r.json.b.cross !== 'rls');
    assert.deepEqual(bad.slice(0, 3), [], `${bad.length}/400 phản hồi lẫn đơn vị`);
    // kết nối có quay vòng giữa hai đơn vị không: chứng minh bằng đột biến (đầu tệp) — không đặt lại đơn vị ⇒ 318/400 phản hồi lẫn
    // ngoài yêu cầu (không đơn vị) KHÔNG qua được route: thiếu khoá ⇒ 401
    assert.equal((await get(s.port, '/api/v1/at16/thay', {})).status, 401);
  } finally { await stop(s); }
});

test('AT-16 ca 2: hai site (SITE_MODE=multi, hai database, CÙNG mã đơn vị) song song ⇒ mỗi phản hồi chỉ thấy database của tên miền mình', { skip, timeout: 120_000 }, async () => {
  const s = await startServer({ DATABASE_URL: asApp(url), SITE_MODE: 'multi', CONTROL_DATABASE_URL: ctl, SITE_SECRET_KEY: SECRET });
  try {
    const site = { 'a.at16.test': [dbName(siteA), 2], 'b.at16.test': [dbName(siteB), 6] };
    const res = await burst(300, 40, (i) => {
      const host = i % 2 ? 'a.at16.test' : 'b.at16.test';
      return get(s.port, '/api/v1/at16/thay', { host, 'x-api-key': key(T1) }).then((r) => ({ host, ...r }));
    });
    const bad = res.filter((r) => r.status !== 200 || r.json.a.d !== site[r.host][0] || r.json.b.d !== site[r.host][0]
      || r.json.a.n !== site[r.host][1] || r.json.b.n !== site[r.host][1] || r.json.b.own !== 'ok');
    assert.deepEqual(bad.slice(0, 3), [], `${bad.length}/300 phản hồi lẫn site`);
    const la = await get(s.port, '/api/v1/at16/thay', { host: 'c.at16.test', 'x-api-key': key(T1) });
    assert.equal(la.status, 404, 'tên miền lạ ⇒ SITE_NOT_FOUND, không rơi về site ngầm định');
  } finally { await stop(s); }
});

test('AT-16 ca 3: việc nền — sự kiện của hai đơn vị xen kẽ, subscriber đọc KHÔNG lọc ⇒ mỗi lần giao chỉ thấy đơn vị của sự kiện', { skip, timeout: 120_000 }, async () => {
  const s = await startServer({ DATABASE_URL: asApp(url), SITE_MODE: 'single', AT16_EVENTS: '1' });
  try {
    const sent = await burst(60, 20, (i) => {
      const me = i % 2 ? T1 : T2;
      return new Promise((resolve, reject) => {
        const req = http.request({ host: '127.0.0.1', port: s.port, path: '/api/v1/at16/phat', method: 'POST', headers: { 'x-api-key': key(me), 'content-type': 'application/json' }, agent }, (res) => {
          let body = ''; res.setEncoding('utf8'); res.on('data', (c) => { body += c; }); res.on('end', () => resolve({ me, status: res.statusCode, body }));
        });
        req.on('error', reject); req.end('{}');
      });
    });
    assert.deepEqual(sent.filter((r) => r.status !== 200).slice(0, 2), [], 'phát sự kiện');
    const t0 = Date.now();
    let rows = [];
    while (Date.now() - t0 < 60_000) {
      rows = await q(url, 'SELECT event_tenant, seen_tenants, seen_n FROM at16_su_kien');
      if (rows.length >= 60) break;
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(rows.length, 60, `đã giao hết 60 sự kiện (${rows.length}):\n${s.log().slice(-600)}`);
    const want = { [T1]: 3, [T2]: 5 };
    const bad = rows.filter((r) => JSON.stringify(r.seen_tenants) !== JSON.stringify([r.event_tenant]) || r.seen_n !== want[r.event_tenant]);
    assert.deepEqual(bad.slice(0, 3), [], `${bad.length}/60 lần giao thấy đơn vị khác`);
    assert.deepEqual([...new Set(rows.map((r) => r.event_tenant))].sort(), [T1, T2]);
  } finally { await stop(s); }
});
