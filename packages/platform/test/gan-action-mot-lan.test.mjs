// [2026-12-08 11:45 PM Johnny Chu - Chu Hoàng Anh] S046-14 — mountHelpRoutes / mountPrintRoutes nhận bộ action tạo sẵn: dựng app hai lần trong một tiến trình
//   (bộ test của app, đường UAR chạy cạnh đường cũ) không còn ném "Trùng mã action". Sổ action là của tiến trình; cùng ĐỐI TƯỢNG thì gắn lại được.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { csdlMoi, skip } from './_csdl.mjs';

const url = await csdlMoi('oc_t_gan_mot_lan');
const Fastify = (await import('fastify')).default;
const { validatorCompiler, serializerCompiler } = await import('fastify-type-provider-zod');
const { helpActions, mountHelpRoutes } = await import('../dist/core/help.js');
const { printProfileActions, mountPrintRoutes } = await import('../dist/core/print.js');
const { db } = await import('../dist/db/client.js');

const apps = [];
const moi = () => { const a = Fastify(); a.setValidatorCompiler(validatorCompiler); a.setSerializerCompiler(serializerCompiler); apps.push(a); return a; };
after(async () => { for (const a of apps) await a.close().catch(() => {}); await db.destroy(); });

test('bộ action tạo một lần: gắn vào hai app trong cùng tiến trình không lỗi, cả hai có đủ route', { skip: !url && skip }, async () => {
  const oH = { read: 'catalog:read', write: 'catalog:read' };
  const H = helpActions(oH); const P = printProfileActions({});
  for (let i = 0; i < 2; i++) {
    const app = moi();
    await mountHelpRoutes(app, oH, H);
    await mountPrintRoutes(app, {}, P);
    await app.ready();
    for (const [m, u] of [['POST', '/api/v1/help/cards'], ['GET', '/api/v1/help/cards'], ['PUT', '/api/v1/print-profile'], ['GET', '/api/v1/print-templates/settings']]) assert.equal(app.hasRoute({ method: m, url: u }), true, `${i} ${m} ${u}`);
  }
});

test('không truyền bộ tạo sẵn (cách cũ): app thứ hai ném "Trùng mã action" — lý do phải tạo một lần', { skip: !url && skip }, async () => {
  await assert.rejects(async () => { const a = moi(); await mountHelpRoutes(a, {}); await a.ready(); }, /Trùng mã action: core\.help\./);
});
