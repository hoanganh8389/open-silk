// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — a Distribution: its own version, modules and migrations. The customer extension builds on it; the core comes separately.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import demoSales from './modules/demo-sales/module.mjs';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
export const distribution = { id: 'opensilk-demo', version: pkg.version, dir: fileURLToPath(new URL('.', import.meta.url)) };
export const modules = [demoSales];
export const migrations = [{ name: 'opensilk-demo', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
