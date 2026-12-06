// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — the extension module. Declares the ranges it supports (core 0.8.x, demo-sales 1.x); never pins exact versions (the lock does).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineModule, defineAction, z } from '@bizcity/module-sdk';

const manifest = JSON.parse(readFileSync(new URL('./bizcity.module.json', import.meta.url), 'utf8'));
const status = defineAction({
  id: 'shop-ext.status.get', title: 'Extension status', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: z.object({ module: z.string(), version: z.string() }),
  expose: { http: { method: 'GET', path: '/api/v1/shop-ext/status' } },
  async handler() { return { module: manifest.key, version: manifest.version }; },
});
export default {
  ...defineModule({ manifest, actions: [status], requires: { core: '>=0.8.0-beta.7 <0.9.0', modules: { 'demo-sales': '^1.0.0' } } }),
  dir: fileURLToPath(new URL('.', import.meta.url)),
};
