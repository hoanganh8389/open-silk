// [2026-12-07 12:20 AM Johnny Chu - Chu Hoàng Anh] UAR AT-09 — tiến trình con: khai MỘT LẦN (module, thực thể, màn + menu, action mở HTTP / MCP), createServer thật,
//   rồi đọc mọi mặt mà app / UI / trợ lý thấy: core.meta.registry (snapshot), core.meta.entities / screens / menu, bảng route Fastify, cờ MCP của action.
//   In một dòng `JSON <…>` cho cha so; tiến trình KẾT THÚC TỰ NHIÊN.
//   Hai module: `rsx` ĐÃ CÀI (nạp), `rsy` CHƯA CÀI (dev: server bỏ qua, chỉ cảnh báo) — cả hai đều khai thực thể + màn lúc import (như module thật).
//   AT09_ORDER=rev ⇒ khai theo thứ tự ngược (digest phải như cũ). AT09_OFF=rsx ⇒ tắt rsx ở đơn vị trước khi đọc.
process.env.OTEL_SDK_DISABLED = 'true';
const { createRequire } = await import('node:module');
const S = await import('../../dist/index.js');
const A = await import('@bizcity/platform/core/auth');
const AC = await import('@bizcity/platform/core/actions');
const EN = await import('@bizcity/platform/entity/entity');
const SC = await import('@bizcity/platform/entity/screen');
const L = await import('@bizcity/platform/core/module-lifecycle');
const SE = await import('@bizcity/platform/core/search');
const { db } = await import('@bizcity/platform/db/client');
const { z } = createRequire(new URL('../../../platform/package.json', import.meta.url))('zod');
const out = (s) => process.stdout.write(`${s}\n`);

const TENANT = process.env.AT09_TENANT;
const PERMS = ['devtools:read', 'documents:read', 'documents:write', 'settings:read'];
A.registerApiKeyResolver({
  prefix: 'at09_',
  resolve: async (_req, key) => (/^at09_[a-z0-9]{20,}$/.test(key)
    ? { tenantId: TENANT, actor: 'install:at09', actorName: 'at09', kind: 'apikey', role: null, permissions: new Set(PERMS) } : null),
});

function declare(key) {
  const E = EN.defineEntity({ key: `${key}.item`, label: `Mục ${key}`, class: 'record', storage: { table: `${key}_items` }, lifecycle: 'archive',
    permissions: { read: 'documents:read', write: 'documents:write' }, fields: { name: EN.field.text('Tên', { search: true }) } });
  SC.defineScreen({ key: `${key}.items`, entity: `${key}.item`, views: ['list', 'form'], actions: ['create'], menu: { group: 'main', label: `Màn ${key}` } });
  const xem = AC.defineAction({ id: `${key}.thu.xem`, title: `Xem ${key}`, permission: 'documents:read', effect: 'read', idempotency: 'natural', input: z.object({}),
    output: z.object({ ok: z.boolean() }), expose: { http: { method: 'GET', path: `/api/v1/${key}/xem` }, mcp: true, ai: 'read' }, async handler() { return { ok: true }; } });
  return { manifest: { key, version: '1.0.0' }, actions: [...Object.values(E.actions), xem] };
}
const keys = process.env.AT09_ORDER === 'rev' ? ['rsy', 'rsx'] : ['rsx', 'rsy'];
const mods = Object.fromEntries(keys.map((k) => [k, declare(k)]));

const inst = await L.installModules([mods.rsx], { by: 'at09', hashOf: L.hashOfIdentity, connectionString: process.env.DATABASE_URL });
if (inst.errors.length) throw new Error(`cài rsx lỗi: ${inst.errors.join('; ')}`);
L.resetModules();

const server = await S.createServer({ profile: 'dev', modules: keys.map((k) => mods[k]), actions: [SE.searchAction] });
if (process.env.AT09_OFF) await db.transaction().execute((trx) => L.setModuleEnabled(trx, { tenantId: TENANT, key: process.env.AT09_OFF, enabled: false, by: 'at09' }));
const get = async (url) => {
  const r = await server.app.inject({ method: 'GET', url, headers: { 'x-api-key': 'at09_aaaaaaaaaaaaaaaaaaaaaaaa' } });
  return { status: r.statusCode, body: r.json() };
};
const reg = await get('/api/v1/meta/registry');
const ents = await get('/api/v1/meta/entities');
const scr = await get('/api/v1/meta/screens');
const menu = await get('/api/v1/meta/menu');
const search = await get(`/api/v1/search?q=${encodeURIComponent('bàn')}`);
const routes = [];
for (const k of keys) for (const p of [`/api/v1/${k}/xem`]) routes.push([p, (await get(p)).status]);
const mcp = AC.listActions().filter((a) => a.expose?.mcp === true && a.expose?.ai !== 'deny').map((a) => a.id).sort();
out(`JSON ${JSON.stringify({
  status: server.status().modules, digest: reg.body.data?.digest, statusDigest: server.status().registry, regStatus: reg.status,
  registry: (reg.body.data?.items ?? []).filter((i) => /^rs[xy]/.test(i.key)).map((i) => `${i.kind}:${i.key}:${i.visibility}`),
  entities: (ents.body.data?.entities ?? []).map((e) => e.key).filter((k) => /^rs[xy]/.test(k)),
  screens: (scr.body.data?.screens ?? []).map((s) => s.key).filter((k) => /^rs[xy]/.test(k)),
  screenActions: (scr.body.data?.screens ?? []).filter((s) => /^rs[xy]/.test(s.key)).flatMap((s) => [s.list?.action, ...(s.actions ?? []).map((a) => a.action ?? a.id)]).filter(Boolean),
  menu: (menu.body.data?.groups ?? []).flatMap((g) => g.items.map((m) => m.screen)).filter((k) => /^rs[xy]/.test(k)),
  search: search.status === 200 ? (search.body.data?.groups ?? []).map((g) => g.source) : `${search.status} ${search.body.error?.code ?? ''} ${String(search.body.error?.message ?? '').slice(0, 160)}`,
  disabledScreens: (scr.body.data?.disabled ?? []).map((d) => d.key),
  routes, mcp: mcp.filter((id) => /^rs[xy]/.test(id)),
  mounted: AC.listActions().map((a) => a.id).filter((id) => /^rs[xy]/.test(id)).sort(),
})}`);
await server.close();
out('END');
