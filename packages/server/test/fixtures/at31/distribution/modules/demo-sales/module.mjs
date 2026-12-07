// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — Distribution module: reports its own version.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineModule, defineAction, z } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
const info = defineAction({
  id: 'demo-sales.info.get', title: 'Distribution info', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ module: z.string(), version: z.string() }),
  expose: { http: { method: 'GET', path: '/api/v1/demo-sales/info' } },
  async handler() { return { module: manifest.key, version: manifest.version }; },
});
export default { ...defineModule({ manifest, actions: [info] }), dir: fileURLToPath(new URL('.', import.meta.url)) };
