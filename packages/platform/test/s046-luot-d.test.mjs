// [2026-12-08 10:00 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1 app mỏng: Bàn điều tra (10 action core.devtools.*) và Công cụ & giám sát
//   (core.system.cong-cu.save + 2 route đọc) rút từ open-ketoan giữ đúng hợp đồng; câu chữ phụ thuộc app (mã sổ tay, tầng K, nơi khai địa chỉ),
//   số đo và bảng Grafana nghiệp vụ đi qua DevtoolsOptions. Nguồn quan sát giả bằng node:http; HTTP thật trên Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import pg from 'pg';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s046d-'));
const url = await csdlMoi('oc_t_s046_luot_d');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { devtoolsActions, mountDevtoolsRoutes } = await import('../dist/core/devtools/actions.js');
const { CONG_CU_ACTIONS, mountCongCuRoutes } = await import('../dist/core/devtools/cong-cu.js');
const { CORE_PROBES, CORE_DASHBOARDS, resetQuota, sourceOverrides, unavailable } = await import('../dist/core/devtools/sources.js');
const { summarize, moduleErrorLines } = await import('../dist/core/devtools/trace.js');
const { setDevtoolsText, devtoolsText, DEFAULT_DEVTOOLS_TEXT } = await import('../dist/core/devtools/text.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { env } = await import('../dist/config/env.js');
const { db } = await import('../dist/db/client.js');

const PATHS = [
  ['core.devtools.status', '/api/v1/system/devtools/status'], ['core.devtools.trace', '/api/v1/system/devtools/traces/:traceId'],
  ['core.devtools.request', '/api/v1/system/devtools/requests/:requestId'], ['core.devtools.evidence', '/api/v1/system/devtools/evidence'],
  ['core.devtools.logs', '/api/v1/system/devtools/logs'], ['core.devtools.traces', '/api/v1/system/devtools/traces'],
  ['core.devtools.summary', '/api/v1/system/devtools/summary'], ['core.devtools.module-errors', '/api/v1/system/devtools/module-errors'],
  ['core.devtools.ops.health', '/api/v1/system/devtools/ops/health'], ['core.devtools.ops.alerts', '/api/v1/system/devtools/ops/alerts'],
];

test('hợp đồng: 10 action core.devtools.* giữ mã / đường; đều GET, devtools:read, không MCP, AI cấm; cong-cu.save PUT settings:write', () => {
  const a = devtoolsActions();
  assert.deepEqual(a.map((x) => [x.id, x.expose.http.path]), PATHS);
  assert.ok(a.every((x) => x.expose.http.method === 'GET' && x.permission === 'devtools:read' && x.expose.mcp === false && x.expose.ai === 'deny' && x.effect === 'read'));
  assert.deepEqual(CONG_CU_ACTIONS.map((x) => [x.id, x.expose.http.method, x.expose.http.path, x.permission, x.expose.ai, x.expose.mcp]),
    [['core.system.cong-cu.save', 'PUT', '/api/v1/system/cong-cu', 'settings:write', 'deny', false]]);
});

// Câu chữ là trạng thái của tiến trình (một app gắn một lần): test thuần đổi rồi trả lại câu app đã gắn ở before().
const giuCau = (fn) => () => { const truoc = devtoolsText(); try { fn(); } finally { setDevtoolsText(truoc); } };

test('lõi trung tính: số đo / bảng mặc định không có số đo sổ cái; câu mặc định không nhắc sổ tay của app', giuCau(() => {
  setDevtoolsText();
  assert.deepEqual(CORE_PROBES.map((p) => p.key), ['api-up', 'error-rate', 'p95', 'pg-up', 'pool', 'outbox-dead', 'outbox-age']);
  assert.ok(!CORE_DASHBOARDS.some((d) => /so-cai|toan-ven|kpi/.test(d.uid)));
  assert.ok(CORE_PROBES.every((p) => CORE_DASHBOARDS.some((d) => d.uid === p.dashboard)), 'mỗi số đo trỏ một bảng có trong danh sách');
  assert.match(unavailable('loki', 'off').message, /DEVTOOLS_LOKI_URL \(vd http:\/\/loki:3100\)/);
  assert.doesNotMatch(unavailable('tempo', 'down').message, /TH-|HT13/);
}));

const sp = (id, parent, name, extra = {}) => ({ spanId: id, parentId: parent, name, kind: parent ? 'internal' : 'server', startMs: 0, durationMs: 10, outcome: 'ok', attributes: {}, events: [], ...extra });

test('trace: luật tóm tắt giữ nguyên; câu tầng K, mã sổ tay, gợi ý cuối do app khai (open-ketoan: TH-xx, "sổ không đổi")', giuCau(() => {
  const spans = [
    sp('a', null, 'POST /x', { outcome: 'rejected', attributes: { 'http.route': '/x', 'http.response.status_code': 422 } }),
    sp('b', 'a', 'action quy.pay', { outcome: 'rejected', attributes: { 'bizcity.module': 'quy', 'bizcity.error.code': 'PERIOD_LOCKED' } }),
  ];
  setDevtoolsText();
  const d = summarize(spans);
  assert.equal(d.playbook, null);
  assert.deepEqual(d.lines, ['/x → 422, bị từ chối đúng luật.', 'Dừng ở action quy.pay (module quy), mã PERIOD_LOCKED.', 'Kernel không được gọi.', 'Chậm nhất: action quy.pay 10 ms (100% thời gian).']);
  setDevtoolsText({
    layerK: { notCalled: 'Kernel không được gọi — sổ không đổi.' },
    playbook: (f) => (f.errorCode === 'PERIOD_LOCKED' ? 'TH-04' : f.outcome === 'rejected' ? 'TH-01' : null),
    playbookLine: (c) => `Giống ${c} trong Sổ tay điều tra lỗi.`,
  });
  const k = summarize(spans);
  assert.equal(k.playbook, 'TH-04');
  assert.equal(k.lines[2], 'Kernel không được gọi — sổ không đổi.');
  assert.equal(k.lines.at(-1), 'Giống TH-04 trong Sổ tay điều tra lỗi.');
  assert.deepEqual({ ...k, lines: undefined, playbook: undefined }, { ...d, lines: undefined, playbook: undefined }, 'phần dữ liệu tóm tắt không phụ thuộc câu chữ');

  const groups = [{ module: 'quy', count: 2, places: [{ kind: 'step', place: 'step quy.tinh', count: 2, codes: [], via: null, lastAt: '', traceId: 'x' }] }];
  setDevtoolsText();
  assert.equal(moduleErrorLines(groups, { outcome: 'error', window: '1 giờ qua', truncated: false }).at(-1), 'Lỗi trong mã của module quy — sửa trong thư mục của module.');
  setDevtoolsText({ moduleHint: () => 'Xem Sổ tay TH-11.' });
  assert.equal(moduleErrorLines(groups, { outcome: 'error', window: '1 giờ qua', truncated: false }).at(-1), 'Xem Sổ tay TH-11.');
  setDevtoolsText();
  assert.equal(DEFAULT_DEVTOOLS_TEXT.moduleHint({ outcome: 'error', kind: 'request', module: null }), null);
}));

// ------------------------------------------------------------------ HTTP ----

const TRACE = 'ab'.repeat(16);
const TRACE_B = 'cd'.repeat(16);
let app, fake, base, t1, t2, c;
const seen = [];
const otlp = (tenant) => ({ batches: [{ scopeSpans: [{ spans: [
  { spanId: Buffer.from('0102030405060708', 'hex').toString('base64'), name: 'GET /api/v1/x', kind: 'SPAN_KIND_SERVER', startTimeUnixNano: '1000000000', endTimeUnixNano: '1005000000',
    attributes: [{ key: 'bizcity.tenant', value: { stringValue: String(tenant) } }, { key: 'http.route', value: { stringValue: '/api/v1/x' } }, { key: 'bizcity.outcome', value: { stringValue: 'error' } },
      { key: 'user.email', value: { stringValue: 'bi-mat@x.vn' } }], status: { code: 2, message: 'bí mật' } },
] }] }] });

before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 's046d-a');
  t2 = await themDonVi(url, 's046d-b');
  fake = createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    seen.push(`${u.pathname}?${u.searchParams.get('query') ?? u.searchParams.get('q') ?? ''}`);
    const json = (b, s = 200) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(b)); };
    if (u.pathname === `/api/traces/${TRACE}`) return json(otlp(t1));
    if (u.pathname === `/api/traces/${TRACE_B}`) return json(otlp(t2));
    if (u.pathname.startsWith('/api/traces/')) return json({}, 404);
    if (u.pathname === '/loki/api/v1/query_range') return json({ data: { result: [{ values: [
      ['2', JSON.stringify({ time: 2, level: 50, msg: 'hỏng', tenant: String(t1), reqId: 'req-1', traceId: TRACE, err: { type: 'Error', message: 'bí mật', stack: 's' }, password: 'x' })],
      ['1', JSON.stringify({ time: 1, level: 30, msg: 'khác đơn vị', tenant: String(t2), reqId: 'req-1' })],
    ] }] } });
    if (u.pathname === '/api/v1/query') return json({ status: 'success', data: { result: [{ value: [0, '1'] }] } });
    if (u.pathname === '/api/v2/alerts') return json([{ labels: { alertname: 'ApiDown', severity: 'critical', secret: 'x' }, annotations: { summary: 's', dashboard: '/d/bizcity-tong-quan' }, status: { state: 'active' }, startsAt: 't' }]);
    if (u.pathname === '/api/echo' || u.pathname === '/loki/api/v1/status/buildinfo' || u.pathname === '/-/ready') return json({});
    json({}, 404);
  });
  await new Promise((r) => fake.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${fake.address().port}`;
  c = new pg.Client({ connectionString: url }); await c.connect();
  await c.query(`INSERT INTO audit_logs (tenant_id, actor, action, object_type, object_id, trace_id, request_id, before_data, after_data)
                 VALUES ($1, 'user:1', 'core.x', 'x', '1', $2, 'req-1', '{"bi":"mat"}', '{"bi":"mat"}'), ($3, 'user:9', 'core.x', 'x', '2', $2, 'req-1', null, null)`, [t1, TRACE, t2]);
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  app.decorateRequest('auth', undefined);
  // Phiên giả: x-thu = "<a|b>|<người>|<vai>|<quyền,quyền>".
  app.addHook('onRequest', async (req) => {
    const h = req.headers['x-thu'];
    if (h) { const [dv, who, role, perms] = String(h).split('|'); req.auth = { ...nguoi(dv === 'b' ? t2 : t1, Number(who), ...perms.split(',').filter(Boolean)), role: role || null }; }
  });
  await mountDevtoolsRoutes(app, { text: { layerK: { notCalled: 'Kernel không được gọi — sổ không đổi.' } } });
  await mountCongCuRoutes(app);
  await app.ready();
});
after(async () => { await c?.end(); await app?.close(); fake?.close(); await db.destroy(); });

const DEV = 'a|1|owner|devtools:read';
const go = async (path, who = DEV, method = 'GET', payload) => {
  const r = await app.inject({ method, url: path, headers: who ? { 'x-thu': who } : {}, ...(payload ? { payload } : {}) });
  return { s: r.statusCode, b: r.json() };
};
const withSources = async (fn) => {
  env.DEVTOOLS_TEMPO_URL = base; env.DEVTOOLS_LOKI_URL = base;
  try { return await fn(); } finally { env.DEVTOOLS_TEMPO_URL = ''; env.DEVTOOLS_LOKI_URL = ''; }
};

test('quyền: không devtools:read → 403; có quyền → 200', { skip }, async () => {
  resetQuota();
  assert.equal((await go('/api/v1/system/devtools/status', 'a|2||documents:read')).s, 403);
  const r = await go('/api/v1/system/devtools/status');
  assert.equal(r.s, 200);
  assert.deepEqual(r.b.data.sources, { tempo: 'off', loki: 'off', prometheus: null, alertmanager: null });
  assert.equal(r.b.data.mode, 'unit');
});

test('trace của đơn vị: cây đã lọc + tóm tắt (câu app khai); trace của đơn vị khác → 404 giống hệt mã không có', { skip }, async () => withSources(async () => {
  resetQuota();
  const r = await go(`/api/v1/system/devtools/traces/${TRACE}`);
  assert.equal(r.s, 200);
  assert.equal(r.b.data.spans[0].attributes['user.email'], undefined, 'thuộc tính ngoài danh sách bị bỏ');
  assert.equal(r.b.data.spans[0].outcome, 'error');
  assert.ok(r.b.data.summary.lines.includes('Kernel không được gọi — sổ không đổi.'), JSON.stringify(r.b.data.summary.lines));
  const khac = await go(`/api/v1/system/devtools/traces/${TRACE_B}`);
  const khong = await go(`/api/v1/system/devtools/traces/${'ef'.repeat(16)}`);
  assert.equal(khac.s, 404);
  const bo = (b) => ({ ...b, error: { ...b.error, requestId: undefined } });
  assert.deepEqual(bo(khac.b), bo(khong.b), 'khác nhau chỉ ở mã yêu cầu');
}));

test('nguồn chưa bật → NOT_READY có backend / reason, không 500', { skip }, async () => {
  resetQuota();
  const r = await go(`/api/v1/system/devtools/traces/${TRACE}`);
  assert.equal(r.s, 503);
  assert.equal(r.b.error.code, 'NOT_READY');
  assert.deepEqual(r.b.error.details, { backend: 'tempo', reason: 'off' });
});

test('nhật ký: LogQL theo mẫu, đơn vị do máy chủ gắn; dòng đơn vị khác bị bỏ; trường ngoài danh sách bỏ; chế độ Đơn vị không thấy thông điệp lỗi', { skip }, async () => withSources(async () => {
  resetQuota(); seen.length = 0;
  const r = await go('/api/v1/system/devtools/logs?window=1h&errCode=PERIOD_LOCKED');
  assert.equal(r.s, 200);
  assert.equal(r.b.data.lines.length, 1);
  assert.deepEqual(r.b.data.lines[0].err, { type: 'Error' });
  assert.equal(r.b.data.lines[0].password, undefined);
  assert.equal(seen[0], `/loki/api/v1/query_range?{service="api"} | json | __error__="" | tenant="${t1}" | errCode="PERIOD_LOCKED"`);
  assert.equal((await go('/api/v1/system/devtools/logs?errCode=a"}|x')).s, 400, 'giá trị sai khuôn bị chặn trước khi tới Loki');
}));

test('bằng chứng: chỉ cột mô tả, chỉ của đơn vị', { skip }, async () => {
  resetQuota();
  const r = await go(`/api/v1/system/devtools/evidence?traceId=${TRACE}`);
  assert.equal(r.s, 200);
  assert.equal(r.b.data.length, 1);
  assert.deepEqual(Object.keys(r.b.data[0]).sort(), ['action', 'actor', 'at', 'id', 'module', 'object', 'requestId', 'result', 'traceId']);
  assert.equal((await go('/api/v1/system/devtools/evidence')).s, 400);
});

test('Vận hành: bản cài nhiều đơn vị → 403 kèm lý do dù DEVTOOLS_OPS=true; không truy vấn nào tới Prometheus', { skip }, async () => {
  resetQuota(); seen.length = 0;
  env.DEVTOOLS_OPS = 'true'; env.DEVTOOLS_PROMETHEUS_URL = base;
  try {
    const r = await go('/api/v1/system/devtools/ops/health');
    assert.equal(r.s, 403);
    assert.match(r.b.error.message, /nhiều đơn vị/);
    assert.ok(!seen.some((x) => x.startsWith('/api/v1/query')));
    assert.match((await go('/api/v1/system/devtools/status', 'a|1|staff|devtools:read')).b.data.opsBlocked, /chủ đơn vị/);
  } finally { env.DEVTOOLS_OPS = ''; env.DEVTOOLS_PROMETHEUS_URL = ''; }
});

test('giới hạn: quá 30 truy vấn / phút / người → 429; người khác không bị ảnh hưởng', { skip }, async () => {
  resetQuota();
  for (let i = 0; i < 30; i++) assert.equal((await go('/api/v1/system/devtools/status')).s, 200);
  const r = await go('/api/v1/system/devtools/status');
  assert.equal(r.s, 429);
  assert.equal((await go('/api/v1/system/devtools/status', 'a|3|owner|devtools:read')).s, 200);
  resetQuota();
});

test('Công cụ & giám sát: ghi giữ tuSua, nhật ký chỉ tên trường, áp ngay địa chỉ Loki / Tempo cho Bàn điều tra; links không lộ mật khẩu', { skip }, async () => {
  await c.query(`UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{cong_cu}', '{"tuSua": true}'::jsonb, true) WHERE id = $1`, [t1]);
  const W = 'a|1|owner|settings:write';
  const r = await go('/api/v1/system/cong-cu', W, 'PUT', { grafanaUrl: 'http://g:3000/', grafanaPassword: 'mk', lokiUrl: base, tempoUrl: base, ketNoiIps: '10.0.0.1, ::1' });
  assert.equal(r.s, 200, JSON.stringify(r.b));
  const s = (await c.query(`SELECT settings->'cong_cu' AS c FROM tenants WHERE id = $1`, [t1])).rows[0].c;
  assert.equal(s.tuSua, true);
  assert.equal(s.ketNoiIps, '10.0.0.1, ::1');
  assert.deepEqual([sourceOverrides.loki, sourceOverrides.tempo], [base, base]);
  // Trong action, writeAudit gộp vào bản ghi bằng chứng của chính action (cùng cơ chế ở open-ketoan).
  const ev = JSON.stringify((await c.query(`SELECT * FROM audit_logs WHERE tenant_id = $1 AND action = 'core.system.cong-cu.save'`, [t1])).rows);
  assert.match(ev, /grafanaPassword/, 'nhật ký ghi tên trường đã đổi');
  assert.doesNotMatch(ev, /"mk"/, 'không ghi mật khẩu');
  const links = await go('/api/v1/system/cong-cu/links', 'a|2||');
  assert.deepEqual(links.b.data, { grafanaUrl: 'http://g:3000', prometheusUrl: null, alertmanagerUrl: null });
  assert.equal((await go('/api/v1/system/cong-cu', 'a|2||documents:read')).s, 403);
  assert.equal((await go('/api/v1/system/cong-cu', W, 'PUT', { ketNoiIps: 'abc;rm' })).s, 400);
  resetQuota();
  assert.equal((await go(`/api/v1/system/devtools/traces/${TRACE}`)).s, 200, 'Bàn điều tra dùng địa chỉ vừa khai, không cần biến môi trường');
  sourceOverrides.loki = ''; sourceOverrides.tempo = '';
});
