// [2026-12-08 02:00 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 — modules = the Distribution's + the extension's own. Each part keeps its own version.
import { fileURLToPath } from 'node:url';
import { modules as distModules, migrations as distMigrations, distribution } from 'opensilk-demo-distribution';
import shopExt from './modules/shop-ext/module.mjs';

export { distribution };
export const modules = [...distModules, shopExt];
export const migrations = [...distMigrations, { name: 'shop-ext', dir: fileURLToPath(new URL('./migrations', import.meta.url)) }];
