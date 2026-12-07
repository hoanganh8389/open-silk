// [2026-12-07 06:44 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — `bizcity --version` / `bizcity version`: thoát 0, in phiên bản CLI, lõi (@bizcity/server app đã cài), Node.
//   Trước đây `--version` in hướng dẫn và thoát 2 (open-kiot #13 / open-cake #25 phải dùng `help` để thử CLI có cài).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(HERE, '..', 'bin', 'bizcity.mjs');
const VER = JSON.parse(readFileSync(path.join(HERE, '..', 'package.json'), 'utf8')).version;
const app = mkdtempSync(path.join(tmpdir(), 'oc-ver-'));
after(() => rmSync(app, { recursive: true, force: true }));
const run = (args, cwd = app) => spawnSync(process.execPath, [BIN, ...args], { cwd, encoding: 'utf8' });

test('--version / version: thoát 0; CLI, lõi app đã cài, Node; --help vẫn thắng', () => {
  const bare = run(['--version']);
  assert.equal(bare.status, 0, bare.stdout + bare.stderr);
  assert.match(bare.stdout, new RegExp(`^bizcity ${VER.replace(/\./g, '\\.')} · core \\(no @bizcity/server installed here\\) · node v`));

  mkdirSync(path.join(app, 'node_modules', '@bizcity', 'server'), { recursive: true });
  writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'ver-app', private: true }));
  writeFileSync(path.join(app, 'node_modules', '@bizcity', 'server', 'package.json'), JSON.stringify({ name: '@bizcity/server', version: '9.9.9-beta.1' }));
  const j = run(['version', '--json']);
  assert.equal(j.status, 0);
  assert.deepEqual(JSON.parse(j.stdout), { ok: true, command: 'version', data: { cli: VER, core: '9.9.9-beta.1', node: process.version } });
  const sub = run(['--version', '--json'], path.join(app, 'node_modules')); // đi ngược lên tìm lõi như doctor
  assert.equal(JSON.parse(sub.stdout).data.core, '9.9.9-beta.1');

  const h = run(['--version', '--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /^bizcity <command>/);
  assert.match(h.stdout, /version {3}\(or --version\)/);
});
