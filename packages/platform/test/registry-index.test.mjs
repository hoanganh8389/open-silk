// [2026-12-05 08:20 PM Johnny Chu - Chu Hoàng Anh] UAR-02b (ADR-0012 D8) — facade registry chỉ đọc: mô tả gom từ registry sẵn có, snapshot canonical
//   (cùng registry ⇒ cùng digest, thứ tự đăng ký không đổi digest), diff thêm / bớt / đổi, kiểm namespace module (UAR-AT-08 phần lõi), action core.meta.registry.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';

process.env.DATABASE_URL ??= 'postgres://x@localhost/x'; // không chạm CSDL — chỉ để nạp lõi
process.env.OTEL_SDK_DISABLED = 'true';
const R = await import('../dist/core/registry-index.js');
const { defineAction, registerActions } = await import('../dist/core/actions.js');
const L = await import('../dist/core/module-lifecycle.js');
const { registerHooks, defineHook } = await import('../dist/core/hooks.js');
const { definePort, providePort } = await import('../dist/core/ports.js');

const act = (id, permission = 'settings:read') => defineAction({
  id, title: id, permission, effect: 'read', idempotency: 'natural', input: z.object({}), output: z.object({}),
  expose: { http: { method: 'GET', path: `/t/${id.replaceAll('.', '/')}` } }, async handler() { return {}; },
});
after(() => L.resetModules());

test('describeRegistry: gom action / module / hook / port; chủ theo tiền tố, phiên bản theo module, phạm vi tenant cho module đã đăng ký', () => {
  const a1 = act('rgx.item.list'), a2 = act('rgx.item.get');
  const mod = { manifest: { key: 'rgx', version: '2.3.4' }, requires: { modules: { 'rgx-base': '^1' } }, actions: [a1, a2] };
  const base = { manifest: { key: 'rgx-base', version: '1.0.0' } };
  L.registerModules([base, mod]);
  registerActions([a1, a2]);
  registerHooks([defineHook({ id: 'rgx.ref', module: 'rgx', hook: 'masterdata.referenceCheck', async handle() { return null; } })]);
  providePort(definePort('rgx.port'), () => ({}));
  const items = R.describeRegistry({ kinds: ['module', 'action', 'hook', 'port'] });
  const by = (k, key) => items.find((i) => i.kind === k && i.key === key);
  assert.deepEqual(by('module', 'rgx'), { kind: 'module', key: 'rgx', ownerModule: 'rgx', version: '2.3.4', visibility: 'internal', dependencies: ['rgx-base'], requiredPermissions: [], lifecycleScope: 'tenant' });
  assert.deepEqual(by('action', 'rgx.item.list'), { kind: 'action', key: 'rgx.item.list', ownerModule: 'rgx', version: '2.3.4', visibility: 'public', dependencies: [], requiredPermissions: ['settings:read'], lifecycleScope: 'tenant' });
  assert.equal(by('hook', 'rgx.ref').ownerModule, 'rgx');
  assert.equal(by('port', 'rgx.port').kind, 'port');
  const kinds = items.map((i) => i.kind);
  assert.deepEqual(kinds, [...kinds].sort((x, y) => R.REGISTRY_KINDS.indexOf(x) - R.REGISTRY_KINDS.indexOf(y)), 'thứ tự ổn định theo kind');
  for (const i of items) for (const v of Object.values(i)) assert.notEqual(typeof v, 'function', 'không nhét hàm vào mô tả');
});

test('registrySnapshot: canonical — gọi lại cùng digest; canonicalJson không phụ thuộc thứ tự khoá', () => {
  const s1 = R.registrySnapshot(), s2 = R.registrySnapshot();
  assert.match(s1.digest, /^sha256:[0-9a-f]{64}$/);
  assert.equal(s1.digest, s2.digest);
  assert.equal(s1.schema, 'bizcity_registry_snapshot@1');
  assert.equal(s1.counts.action, s1.items.filter((i) => i.kind === 'action').length);
  assert.equal(R.canonicalJson({ b: 1, a: [{ d: 2, c: 3 }] }), R.canonicalJson({ a: [{ c: 3, d: 2 }], b: 1 }));
});

test('diffRegistry: thêm action ⇒ added; đổi quyền ⇒ changed; digest khác', () => {
  const before = R.registrySnapshot({ kinds: ['action'] });
  registerActions([act('rgx.item.export')]);
  const after1 = R.registrySnapshot({ kinds: ['action'] });
  assert.notEqual(before.digest, after1.digest);
  assert.deepEqual(R.diffRegistry(before, after1), { added: ['action:rgx.item.export'], removed: [], changed: [] });
  const edited = { ...after1, items: after1.items.map((i) => (i.key === 'rgx.item.list' ? { ...i, requiredPermissions: ['settings:write'] } : i)) };
  assert.deepEqual(R.diffRegistry(after1, edited).changed, ['action:rgx.item.list']);
});

test('checkRegistry: action mang tiền tố module nhưng module không khai ⇒ UAR_REGISTRY_FOREIGN; module khai mà chưa gắn ⇒ UAR_REGISTRY_UNMOUNTED', () => {
  // rgx.item.export (test trước) được đăng ký hộ vào namespace "rgx" — rgx không khai
  const f = R.checkRegistry();
  assert.ok(f.some((x) => /^UAR_REGISTRY_FOREIGN action rgx\.item\.export:/.test(x)), f.join('\n'));
  L.registerModules([{ manifest: { key: 'rgy', version: '1.0.0' }, actions: [act('rgy.thing.list')] }]);
  assert.ok(R.checkRegistry().some((x) => /^UAR_REGISTRY_UNMOUNTED action rgy\.thing\.list:/.test(x)));
});

test('core.meta.registry: quyền devtools:read, không mở MCP / AI, đọc', () => {
  const a = R.registryMetaAction;
  assert.equal(a.id, 'core.meta.registry');
  assert.equal(a.permission, 'devtools:read');
  assert.equal(a.effect, 'read');
  assert.equal(a.expose.mcp, false);
  assert.equal(a.expose.ai, 'deny');
  assert.equal(a.expose.http.path, '/api/v1/meta/registry');
});

// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — loại vật phẩm + loại sự kiện bước vào facade registry.
test('registry: item-type + item-event — khoá, chủ theo tiền tố, không lộ trường / năng lực; lọc theo kind; digest đổi khi đăng thêm', async () => {
  const T = await import('../dist/core/item-types.js');
  const E = await import('../dist/core/item-events.js');
  T.clearItemTypes(); E.clearItemStepEvents();
  const before = R.registrySnapshot({ kinds: ['item-type', 'item-event'] });
  assert.deepEqual(before.items, []);
  const p = T.listItemProfiles().find((x) => x.id === 'tool');
  T.defineItemType({ key: 'rgi.display_equipment', extends: 'tool', capabilities: [...p.required], transitions: p.transitions.filter((t) => !t.optional).map((t) => t.id), keys: [...p.keys] });
  const ev = E.registerItemStepEvent('rgi');
  const s = R.registrySnapshot({ kinds: ['item-type', 'item-event'] });
  assert.deepEqual(s.items.map((i) => [i.kind, i.key, i.ownerModule]), [['item-type', 'rgi.display_equipment', 'rgi'], ['item-event', ev, 'rgi']]);
  assert.equal(ev, 'rgi.item.stepped');
  for (const i of s.items) assert.deepEqual(Object.keys(i).sort(), ['dependencies', 'key', 'kind', 'lifecycleScope', 'ownerModule', 'requiredPermissions', 'version', 'visibility'], 'cùng khuôn mô tả, không trường lạ');
  assert.notEqual(s.digest, before.digest);
  assert.equal(s.counts['item-type'], 1);
  assert.deepEqual(R.diffRegistry(before, s).added, ['item-event:rgi.item.stepped', 'item-type:rgi.display_equipment']);
  T.clearItemTypes(); E.clearItemStepEvents();
});
