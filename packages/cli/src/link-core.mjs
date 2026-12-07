// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 10:11 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 3 (ADR-0014 D1, PHASE-005 · 95 §2 ③, S005-BX-2) — `bizcity dev link-core <open-silk>`:
//   chế độ core-dev CHỈ Ở MÁY DEV. Thay các mục node_modules/@bizcity/<gói> mà app đã cài bằng liên kết (junction) tới packages/<gói> của bản open-silk cạnh bên:
//   sửa lõi ⇒ app chạy ngay. KHÔNG đổi package.json / lockfile / tệp nào git theo dõi (CI và bản phát hành vẫn dùng tgz ghim, LANES §7).
//   Bản cũ dời vào node_modules/.bizcity-link-core/ để `--undo` trả lại y nguyên; `pnpm install` cũng trả lại bản ghim. CI / production ⇒ từ chối.
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import path from 'node:path';

export const LINK_DIR = '.bizcity-link-core';
const STATE = 'state.json';
const fail = (code, message, { remedy, exit = 1, details } = {}) => Object.assign(new Error(message), { code, remedy, exit, details });
const readJson = (f) => JSON.parse(readFileSync(f, 'utf8'));
const truthy = (v) => v !== undefined && v !== '' && v !== '0' && String(v).toLowerCase() !== 'false';

/** Từ chối ngoài máy dev: CI hay production không bao giờ chạy lõi chưa phát hành. */
export function assertDevMachine(env) {
  if (truthy(env.CI)) throw fail('CLI_LINK_CORE_REFUSED', 'dev link-core is for a developer machine; CI is set', { remedy: 'CI and releases use the pinned core tarballs — do not link in CI', exit: 2 });
  if (env.NODE_ENV === 'production') throw fail('CLI_LINK_CORE_REFUSED', 'dev link-core refused with NODE_ENV=production', { remedy: 'unset NODE_ENV (or use development) on your own machine', exit: 2 });
}

/** Gói của bản open-silk: tên @bizcity/* ⇒ thư mục packages/<x>. Thư mục không phải open-silk ⇒ lỗi dùng sai. */
export function corePackages(coreDir) {
  const root = path.resolve(coreDir);
  const pk = path.join(root, 'packages');
  if (!existsSync(path.join(pk, 'server', 'package.json')) || readJson(path.join(pk, 'server', 'package.json')).name !== '@bizcity/server') {
    throw fail('CLI_CORE_NOT_FOUND', `${root} is not an open-silk checkout (no packages/server named @bizcity/server)`, { remedy: 'bizcity dev link-core <path to your open-silk clone>', exit: 2 });
  }
  const map = new Map();
  for (const d of readdirSync(pk)) {
    const pj = path.join(pk, d, 'package.json');
    if (!existsSync(pj)) continue;
    const p = readJson(pj);
    if (typeof p.name === 'string' && p.name.startsWith('@bizcity/')) map.set(p.name, { dir: path.join(pk, d), version: p.version, pkg: p });
  }
  return { root, map };
}

/** Gói khai lối vào ./dist/… mà chưa build ⇒ liên kết sẽ hỏng lúc chạy: báo trước. */
function unbuilt(entry) {
  const targets = JSON.stringify(entry.pkg.exports ?? {}) + (entry.pkg.main ?? '');
  return /\.\/dist\//.test(targets) && !existsSync(path.join(entry.dir, 'dist'));
}

/** Các thư mục node_modules/@bizcity từ app đi lên tới gốc repo (có .git hoặc pnpm-workspace.yaml) — workspace có thể cài ở nhiều tầng. */
export function scopeDirs(appDir) {
  const out = [];
  for (let d = path.resolve(appDir); ; d = path.dirname(d)) {
    const s = path.join(d, 'node_modules', '@bizcity');
    if (existsSync(s)) out.push(s);
    if (existsSync(path.join(d, '.git')) || existsSync(path.join(d, 'pnpm-workspace.yaml')) || path.dirname(d) === d) break;
  }
  return out;
}

const isLink = (p) => { try { return lstatSync(p).isSymbolicLink(); } catch { return false; } };
const real = (p) => { try { return realpathSync(p); } catch { return null; } };
const removeLink = (p) => { try { unlinkSync(p); } catch { rmdirSync(p); } }; // junction trên Windows: unlink có thể EPERM ⇒ rmdir gỡ liên kết, không đụng đích
const versionAt = (dir) => { try { return readJson(path.join(dir, 'package.json')).version ?? null; } catch { return null; } };

/** Nối lõi. Trả { core, linked, already, skipped, scopes }. Chạy lại được (đã nối ⇒ "already"). */
export function linkCore({ appDir, coreDir, env }) {
  assertDevMachine(env);
  const core = corePackages(coreDir);
  const scopes = scopeDirs(appDir);
  if (!scopes.length) throw fail('CLI_APP_NOT_FOUND', `no installed @bizcity packages under ${appDir}`, { remedy: 'pnpm install in the app first, then link', exit: 2 });
  const plan = [];
  const skipped = [];
  for (const scope of scopes) for (const name of readdirSync(scope)) {
    const full = `@bizcity/${name}`;
    const entry = core.map.get(full);
    if (!entry) { skipped.push(full); continue; }
    plan.push({ scope, name, full, entry });
  }
  if (!plan.length) throw fail('CLI_LINK_CORE_NOTHING', 'none of the installed @bizcity packages exists in this open-silk checkout', { details: { skipped } });
  const notBuilt = [...new Set(plan.filter((p) => unbuilt(p.entry)).map((p) => p.full))];
  if (notBuilt.length) throw fail('CLI_LINK_CORE_NOT_BUILT', `open-silk packages not built: ${notBuilt.join(', ')}`, { remedy: `pnpm -C ${core.root} install && pnpm -C ${core.root} run build`, details: notBuilt });

  const linked = []; const already = [];
  for (const { scope, name, full, entry } of plan) {
    const at = path.join(scope, name);
    const target = realpathSync(entry.dir);
    if (real(at) === target) { already.push(full); continue; }
    const store = path.join(path.dirname(scope), LINK_DIR);
    mkdirSync(store, { recursive: true });
    const statePath = path.join(store, STATE);
    const state = existsSync(statePath) ? readJson(statePath) : { core: null, packages: {} };
    const backup = path.join(store, name);
    const from = versionAt(at);
    if (state.packages[full] && existsSync(backup)) removeLink(at); // đã nối tới bản lõi khác: giữ bản ghim cũ đã cất, chỉ đổi liên kết
    else { if (existsSync(backup)) rmSync(backup, { recursive: true, force: true }); renameSync(at, backup); }
    symlinkSync(target, at, 'junction');
    state.core = core.root; state.at = new Date().toISOString(); state.packages[full] = { from, to: entry.version, target };
    writeFileSync(statePath, `${JSON.stringify(state, null, 2)}\n`);
    linked.push({ name: full, from, to: entry.version, target, at: at.split(path.sep).join('/') });
  }
  return { core: core.root, linked, already, skipped: [...new Set(skipped)], scopes: scopes.map((s) => s.split(path.sep).join('/')),
    note: 'only node_modules changed: package.json and the lockfile are untouched. Undo: bizcity dev link-core --undo (or pnpm install).' };
}

/** Gỡ nối: trả mục đã cất về chỗ cũ. Mục đã bị `pnpm install` thay rồi ⇒ để nguyên, bỏ bản cất. */
export function unlinkCore({ appDir }) {
  const restored = []; const reinstalled = [];
  for (const scope of scopeDirs(appDir)) {
    const store = path.join(path.dirname(scope), LINK_DIR);
    const statePath = path.join(store, STATE);
    if (!existsSync(statePath)) continue;
    const state = readJson(statePath);
    for (const [full, info] of Object.entries(state.packages ?? {})) {
      const name = full.slice('@bizcity/'.length);
      const at = path.join(scope, name);
      const backup = path.join(store, name);
      const stillLinked = isLink(at) && real(at) === real(info.target);
      if (stillLinked) {
        removeLink(at);
        if (existsSync(backup) || isLink(backup)) renameSync(backup, at);
        restored.push({ name: full, version: versionAt(at) });
      } else {
        if (existsSync(backup) || isLink(backup)) rmSync(backup, { recursive: true, force: true });
        reinstalled.push(full);
      }
    }
    rmSync(store, { recursive: true, force: true });
  }
  return { restored, reinstalled, note: restored.length || reinstalled.length ? 'pinned core packages are back' : 'nothing was linked' };
}
