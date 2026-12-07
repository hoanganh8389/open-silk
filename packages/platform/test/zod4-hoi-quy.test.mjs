// [2026-12-04 05:49 PM Johnny Chu - Chu Hoàng Anh] ZOD4-BETA2 — hồi quy zod 4 (lõi 0.8.0-beta.1, phát hiện khi open-ketoan lên beta.1):
//   (1) manual_journal không gửi invoice phải qua khuôn; (2) khuôn sửa thực thể không áp mặc định cho trường vắng.
//   (3) lỗi kiểm route qua fastify-type-provider-zod 7 vẫn ra câu tiếng Việt.
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x';
const { manualJournalDocumentSchema } = await import('../../contracts/dist/documents.js');
const { defineEntity, field } = await import('../dist/entity/entity.js');

test('manual_journal: không có invoice ⇒ qua khuôn trường invoice; gửi invoice ⇒ lỗi', () => {
  const shape = manualJournalDocumentSchema.shape;
  assert.equal(shape.invoice.safeParse(undefined).success, true);
  assert.equal(manualJournalDocumentSchema.pick({ invoice: true }).safeParse({}).success, true);
  assert.equal(manualJournalDocumentSchema.pick({ invoice: true }).safeParse({ invoice: { no: '1' } }).success, false);
});

test('sửa thực thể: trường có mặc định vắng mặt ⇒ không bị đặt lại mặc định', () => {
  const e = defineEntity({ key: 'tz4.ok', label: 'Thử', class: 'record', storage: { table: 't_z4' }, permissions: { read: 'documents:read', write: 'documents:write' }, path: '/api/v1/tz4/ok',
    fields: { name: field.text('Tên'), active: field.bool('Dùng', { default: true }), qty: field.number('SL', { default: 1 }) } });
  const p = e.schemas.patch.parse({ id: '1', name: 'A' });
  assert.deepEqual(p, { id: '1', name: 'A' });
  assert.equal(e.schemas.create.parse({ name: 'A' }).active, true); // khuôn tạo vẫn áp mặc định
});

test('lỗi kiểm của fastify-type-provider-zod 7 (không còn params.issue) ⇒ câu tiếng Việt, nhãn trường, fields', async () => {
  const Fastify = (await import('fastify')).default;
  const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
  const { z } = await import('zod');
  const { registerErrorHandler } = await import('../dist/core/http.js');
  const app = Fastify();
  app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);
  app.post('/t', { schema: { body: z.object({ name: z.string().max(5), lines: z.array(z.object({ code: z.string() })) }) } }, async () => ({ ok: true }));
  const r = await app.inject({ method: 'POST', url: '/t', payload: { name: 'X'.repeat(9), lines: [{}] } });
  const b = r.json();
  assert.equal(r.statusCode, 400);
  assert.ok(b.error.details.includes('Tên: tối đa 5 ký tự'), JSON.stringify(b.error.details));
  assert.ok(b.error.details.includes('Dòng phiếu › dòng 1 › Mã: thiếu'), JSON.stringify(b.error.details));
  assert.deepEqual(b.error.fields.find((f) => f.path === 'name'), { path: 'name', message: 'Tên: tối đa 5 ký tự' });
  await app.close();
});
