// [2026-12-08 09:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 — fixture app: static module list + app migration source (same shape as templates/tarball-app).
import { fileURLToPath } from 'node:url';
import hello from './modules/hello/module.mjs';
import greet from './modules/greet/module.mjs';

export const modules = [hello, greet];
export const migrations = [{ name: 'cli-fixture', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
