// [2026-12-08 08:23 PM Johnny Chu - Chu Hoàng Anh] S046-4 phần 3 — bí danh mã action (ActionDef.aliases) trên Postgres thật:
//   khoá Idempotency-Key đã dùng với MÃ CŨ ⇒ mã mới phát lại (không chạy lần hai, cùng biên nhận); cùng khoá khác đầu vào ⇒ xung đột; khoá mới ⇒ chạy;
//   callAction theo mã cũ; MCP tools/call theo tên cũ chạy, tools/list chỉ có tên mới; luật trùng mã lúc khai / đăng ký.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { csdlMoi, themDonVi, nguoi, ma, skip } from './_csdl.mjs';

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'oc-s0464-bidanh-'));
const url = await csdlMoi('oc_t_s046_4_bi_danh');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { mountMcpRoutes } = await import('../dist/core/mcp.js');
const { defineAction, mountActions, registerActions, runAction, callAction, findAction } = await import('../dist/core/actions.js');
const { registerErrorHandler } = await import('../dist/core/http.js');
const { db } = await import('../dist/db/client.js');

let chay = 0;
const khung = { title: 'Ghi thử', permission: 'documents:write', effect: 'write', idempotency: 'required', sideEffects: ['masterdata'],
  input: z.object({ ten: z.string().min(1) }), output: z.object({ lan: z.number(), ten: z.string() }), evidence: { objectType: 'thu' },
  handler: async (_ctx, i) => ({ lan: ++chay, ten: i.ten }) };
const cu = defineAction({ id: 'thu-bd.thong-bao.ghi', ...khung, expose: {} });
const moi = defineAction({ id: 'thu-bd.notify.ghi', aliases: ['thu-bd.thong-bao.ghi'], ...khung, expose: { mcp: true, ai: 'propose' } });
const docMoi = defineAction({ id: 'thu-bd.notify.xem', aliases: ['thu-bd.thong-bao.xem'], title: 'Xem thử', permission: 'reports:read', effect: 'read', idempotency: 'none',
  input: z.object({}), output: z.object({ so: z.number() }), expose: { http: { method: 'GET', path: '/api/v1/thu-bd/xem' }, mcp: true, ai: 'read' }, handler: async () => ({ so: 7 }) });

let app, t;
before(async () => {
  if (!url) return;
  t = await themDonVi(url, 's0464-bd');
  app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  app.decorateRequest('auth', undefined);
  app.addHook('onRequest', async (req) => { req.auth = nguoi(t, 1, 'reports:read', 'documents:write'); });
  mountActions(app, [moi, docMoi]);
  await mountMcpRoutes(app, { name: 'thu', title: 'thử', mode: { read: 'read', write: 'write' } });
  await app.ready();
});
after(async () => { await app?.close(); await db.destroy(); });

test('S046-4 bí danh: gửi lặp qua ranh giới đổi mã được phát lại, không chạy hai lần', { skip }, async () => {
  const who = nguoi(t, 1, 'documents:write');
  const r1 = await runAction(cu, { ten: 'A' }, { auth: who, requestId: 'bd-1', idempotencyKey: 'bd-key-0001' });
  assert.equal(r1.data.lan, 1);
  const r2 = await runAction(moi, { ten: 'A' }, { auth: who, requestId: 'bd-2', idempotencyKey: 'bd-key-0001' });
  assert.deepEqual(r2.data, { lan: 1, ten: 'A' });
  assert.equal(r2.meta.idempotency, 'replayed');
  assert.equal(r2.meta.receipt?.evidenceId, r1.meta.receipt?.evidenceId);
  assert.equal(chay, 1, 'handler không chạy lần hai');
  // cùng khoá, khác đầu vào ⇒ xung đột; người khác cùng khoá ⇒ xung đột
  assert.match(await ma(runAction(moi, { ten: 'B' }, { auth: who, requestId: 'bd-3', idempotencyKey: 'bd-key-0001' })), /IDEMPOTENCY/);
  assert.match(await ma(runAction(moi, { ten: 'A' }, { auth: nguoi(t, 2, 'documents:write'), requestId: 'bd-4', idempotencyKey: 'bd-key-0001' })), /IDEMPOTENCY/);
  // khoá mới ⇒ chạy bằng mã mới
  assert.equal((await runAction(moi, { ten: 'C' }, { auth: who, requestId: 'bd-5', idempotencyKey: 'bd-key-0002' })).data.lan, 2);
});

test('S046-4 bí danh: callAction / findAction theo mã cũ; MCP gọi được tên cũ, tools/list chỉ tên mới', { skip }, async () => {
  assert.equal(findAction('thu-bd.thong-bao.xem'), docMoi);
  assert.deepEqual(await callAction('thu-bd.thong-bao.xem', {}, nguoi(t, 1, 'reports:read')), { so: 7 });
  const rpc = async (method, params) => (await app.inject({ method: 'POST', url: '/mcp', payload: { jsonrpc: '2.0', id: 1, method, params } })).json().result;
  const names = (await rpc('tools/list', {})).tools.map((x) => x.name);
  assert.ok(names.includes('thu_bd.notify.xem'));
  assert.equal(names.includes('thu_bd.thong_bao.xem'), false);
  const out = await rpc('tools/call', { name: 'thu_bd.thong_bao.xem', arguments: {} });
  assert.equal(out.isError ?? false, false);
  assert.equal(out.structuredContent.success, true); assert.equal(out.structuredContent.data.so, 7);
});

test('S046-4 bí danh: khai sai dạng / trùng mã chính / trùng action khác ⇒ lỗi', () => {
  assert.throws(() => defineAction({ ...khung, id: 'thu-bd.x.ghi', aliases: ['thu-bd.x.ghi'], expose: {} }), /bí danh/);
  assert.throws(() => defineAction({ ...khung, id: 'thu-bd.x.ghi', aliases: ['sai dang'], expose: {} }), /bí danh/);
  const khac = defineAction({ ...khung, id: 'thu-bd.khac.ghi', aliases: ['thu-bd.notify.ghi'], expose: {} });
  assert.throws(() => registerActions([khac]), /trùng action khác/);
  const trungCu = defineAction({ ...khung, id: 'thu-bd.thong-bao.xem', expose: {} });
  assert.throws(() => registerActions([trungCu]), /đang là bí danh/);
});
