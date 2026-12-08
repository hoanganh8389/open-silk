// [2026-12-08 08:05 PM Johnny Chu - Chu Hoàng Anh] S046-13 — lượt B app mỏng: mountMcpRoutes giữ hành vi của bản open-ketoan — công cụ sinh từ action, lọc theo quyền,
//   phần theo app (serverInfo, mode, tiền tố bí danh) đi qua tuỳ chọn; ghi luôn qua xem trước + confirm_token một lần, đổi tham số / người khác ⇒ từ chối; trên Postgres thật.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s046b-mcp-'));
const url = await csdlMoi('oc_t_s046_luot_b_mcp');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { mountMcpRoutes, zodToJson } = await import('../dist/core/mcp.js');
const { defineAction, mountActions } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { db } = await import('../dist/db/client.js');

let ghiLan = 0;
const doc = defineAction({
  id: 'thu-mcp.so-du.xem', title: 'Số dư thử', permission: 'reports:read', effect: 'read', idempotency: 'none',
  input: z.object({ ky: z.string().default('2026-12') }), output: z.object({ ky: z.string(), so: z.number() }),
  expose: { http: { method: 'GET', path: '/api/v1/thu-mcp/so-du' }, mcp: true, ai: 'read' },
  handler: async (_ctx, i) => ({ ky: i.ky, so: 42 }),
});
const ghi = defineAction({
  id: 'thu-mcp.nhap.lap', title: 'Lập nháp thử', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
  input: z.object({ ten: z.string().min(1) }), output: z.object({ id: z.number(), ten: z.string() }),
  expose: { http: { method: 'POST', path: '/api/v1/thu-mcp/nhap' }, mcp: true, ai: 'propose' },
  evidence: { objectType: 'thu', objectId: (_i, o) => String(o.id) },
  handler: async (_ctx, i) => ({ id: ++ghiLan, ten: i.ten }),
});
const an = defineAction({
  id: 'thu-mcp.an.xem', title: 'Không cho trợ lý', permission: 'reports:read', effect: 'read', idempotency: 'none',
  input: z.object({}), output: z.object({}), expose: { http: { method: 'GET', path: '/api/v1/thu-mcp/an' }, mcp: false, ai: 'deny' }, handler: async () => ({}),
});

let app, t1;
before(async () => {
  if (!url) return;
  t1 = await themDonVi(url, 's046b-mcp');
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  app.decorateRequest('auth', undefined);
  // Phiên giả: header x-thu = "<người>|<quyền,quyền>"; không header ⇒ chưa đăng nhập.
  app.addHook('onRequest', async (req) => {
    const h = req.headers['x-thu'];
    if (h) { const [who, perms] = String(h).split('|'); req.auth = nguoi(t1, Number(who), ...perms.split(',')); }
  });
  mountActions(app, [doc, ghi, an]);
  await mountMcpRoutes(app, { name: 'bizcity-core-ketoan', title: 'Kế toán thử', instructions: 'Lời dẫn của app', mode: { read: 'accounting', write: 'accounting_entry' }, aliasPrefix: 'kt_' });
  await app.ready();
});
after(async () => { await app?.close(); await db.destroy(); });

let n = 0;
const rpc = (method, params, who = '1|reports:read,documents:write') => app.inject({ method: 'POST', url: '/mcp', headers: who ? { 'x-thu': who } : {}, payload: { jsonrpc: '2.0', id: ++n, method, params } });
const goi = async (name, args, meta, who) => (await rpc('tools/call', { name, arguments: args, _meta: meta }, who)).json().result;

test('chưa đăng nhập ⇒ 401; initialize trả serverInfo + lời dẫn của app; thông báo không có id ⇒ 202', { skip }, async () => {
  assert.equal((await rpc('ping', {}, null)).statusCode, 401);
  const init = (await rpc('initialize', {})).json().result;
  assert.equal(init.serverInfo.name, 'bizcity-core-ketoan'); assert.equal(init.serverInfo.title, 'Kế toán thử'); assert.equal(init.instructions, 'Lời dẫn của app');
  const note = await app.inject({ method: 'POST', url: '/mcp', headers: { 'x-thu': '1|reports:read' }, payload: { jsonrpc: '2.0', method: 'notifications/initialized' } });
  assert.equal(note.statusCode, 202);
  assert.equal((await app.inject({ method: 'POST', url: '/mcp', headers: { 'x-thu': '1|reports:read' }, payload: [{ jsonrpc: '2.0', id: 1, method: 'ping' }] })).json().error.code, -32600, 'không nhận batch');
  assert.equal((await rpc('resources/list', {})).json().error.code, -32601);
});

test('tools/list: chỉ action có expose.mcp + ai read / propose và người gọi có quyền; _meta theo tuỳ chọn app', { skip }, async () => {
  const tools = (await rpc('tools/list', {})).json().result.tools;
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  assert.ok(byName['thu_mcp.so_du.xem'] && byName['thu_mcp.nhap.lap'], 'tên công cụ đổi - thành _');
  assert.equal(byName['thu_mcp.an.xem'], undefined);
  assert.deepEqual(byName['thu_mcp.so_du.xem']._meta.bizcity, { contract: 'bizcity-mcp-tool@1.0.0', profile: 'bizcity_mcp@1', action: 'thu-mcp.so-du.xem', mode: 'accounting', confirm: 'never', llm_alias: 'kt_so_du_xem', since: '1.0' });
  assert.equal(byName['thu_mcp.nhap.lap']._meta.bizcity.mode, 'accounting_entry');
  assert.equal(byName['thu_mcp.so_du.xem'].annotations.readOnlyHint, true);
  assert.equal(byName['thu_mcp.so_du.xem'].inputSchema.properties.ky.type, 'string');
  const chiDoc = (await rpc('tools/list', {}, '2|reports:read')).json().result.tools.map((t) => t.name);
  assert.ok(chiDoc.includes('thu_mcp.so_du.xem') && !chiDoc.includes('thu_mcp.nhap.lap'), 'không quyền ghi ⇒ không thấy công cụ ghi');
});

test('đọc chạy ngay, phong bì có as_of; công cụ lạ / không quyền ⇒ NOT_FOUND; tham số sai ⇒ VALIDATION_ERROR', { skip }, async () => {
  const r = await goi('thu_mcp.so_du.xem', { ky: '2026-11' });
  assert.equal(r.structuredContent.success, true); assert.equal(r.structuredContent.data.so, 42); assert.ok(r.structuredContent.data.as_of);
  assert.equal((await goi('khong_co', {})).structuredContent.code, 'NOT_FOUND');
  assert.equal((await goi('thu_mcp.nhap.lap', { ten: 'x' }, {}, '2|reports:read')).structuredContent.code, 'NOT_FOUND');
  assert.equal((await goi('thu_mcp.so_du.xem', { ky: 5 })).structuredContent.code, 'VALIDATION_ERROR');
});

test('ghi: xem trước cấp token, xác nhận ghi một lần; đổi tham số / người khác / dùng lại ⇒ từ chối; gọi lại cùng idempotency_key ⇒ kết quả cũ', { skip }, async () => {
  const truoc = ghiLan;
  const p = await goi('thu_mcp.nhap.lap', { ten: 'Phiếu A' });
  assert.equal(p.structuredContent.complete, false);
  assert.equal(p.structuredContent.data.status, 'needs_confirmation');
  assert.equal(ghiLan, truoc, 'xem trước không ghi');
  const tok = p.structuredContent.data.confirm_token;
  assert.equal((await goi('thu_mcp.nhap.lap', { ten: 'Phiếu B' }, { confirm_token: tok })).structuredContent.code, 'MCP_CONFIRM_ARGS_CHANGED');
  assert.equal((await goi('thu_mcp.nhap.lap', { ten: 'Phiếu A' }, { confirm_token: tok }, '3|reports:read,documents:write')).structuredContent.code, 'MCP_CONFIRM_INVALID');
  const ok = await goi('thu_mcp.nhap.lap', { ten: 'Phiếu A' }, { confirm_token: tok, idempotency_key: 'k-1' });
  assert.equal(ok.structuredContent.data.status, 'done'); assert.equal(ok.structuredContent.data.result.ten, 'Phiếu A');
  assert.equal(ghiLan, truoc + 1);
  assert.ok(ok.structuredContent.meta.receipt, 'có biên nhận bằng chứng');
  assert.equal((await goi('thu_mcp.nhap.lap', { ten: 'Phiếu A' }, { confirm_token: tok })).structuredContent.code, 'MCP_CONFIRM_INVALID', 'token một lần');
  const lai = await goi('thu_mcp.nhap.lap', { ten: 'Phiếu A' }, { confirm_token: tok, idempotency_key: 'k-1' });
  assert.equal(lai.structuredContent.meta.replayed, true); assert.equal(ghiLan, truoc + 1, 'gọi lại không ghi thêm');
});

test('zodToJson: trường có mặc định không bắt buộc ở phía vào', () => {
  const j = zodToJson(z.object({ a: z.string(), b: z.number().default(1) }));
  assert.deepEqual(j.required, ['a']);
  assert.equal(j.$schema, undefined);
});
