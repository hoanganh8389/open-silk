// [2026-12-19 07:23 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-9 — `bizcity tool run silk.evolve` qua parser THẬT (main) tới Platform đã ghim (#299):
//   thêm quy tắc mới vào một sợi có sẵn, nâng minor, ghi công nhiều người, nguồn phải có ở HEAD; nguồn sai ⇒ thoát khác 0 và tệp sợi không đổi.
//   Không có checkout Platform đúng ghim ⇒ BỎ QUA có lý do, bỏ qua KHÔNG phải đạt.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { main } from '../src/cli.mjs';
import { locatePlatform } from '../src/toolchain.mjs';
import { OPERATIONS } from '../src/inheritance.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PLATFORM = process.env.BIZCITY_PLATFORM_DIR ?? path.resolve(HERE, '../../../../bizcity-platform');
const work = mkdtempSync(path.join(tmpdir(), 'scg9-'));
const env = { ...process.env, OPENSILK_CACHE_DIR: path.join(work, 'cache') };
const loc = (() => { try { return locatePlatform({ appDir: work, env, platformDir: PLATFORM }); } catch (e) { return { state: 'UNAVAILABLE', tried: [e.message] }; } })();
const skip = loc.state === 'READY' ? false : `pinned bizcity-platform not available (${loc.tried?.join('; ') || PLATFORM}) — SKIP, not PASS`;
test.after(() => rmSync(work, { recursive: true, force: true }));

async function cli(argv) {
  let out = ''; let err = '';
  const code = await main(argv, { env, cwd: work, stdout: (s) => { out += s; }, stderr: (s) => { err += s; } });
  return { code, out, err };
}

test('silk.evolve is allowlisted: writes, value flags and repeatable credit flags', () => {
  const op = OPERATIONS['silk.evolve'];
  assert.ok(op, 'silk.evolve in OPERATIONS');
  assert.equal(op.writes, true);
  for (const f of ['--id', '--kind', '--origin', '--task']) assert.ok(op.options.includes(f), f);
  for (const f of ['--rule', '--contributor', '--from']) assert.ok(op.multiOptions.includes(f), f);
});

test('bizcity tool run silk.evolve: adds R02, bumps 0.1.0 → 0.2.0, credits both contributors; a missing source changes nothing', { skip }, async () => {
  const app = path.join(work, 'app');
  const git = (...a) => execFileSync('git', a, { cwd: app, encoding: 'utf8' }).trim();
  mkdirSync(path.join(app, 'src'), { recursive: true });
  git('init', '-q'); git('config', 'user.email', 't@example.invalid'); git('config', 'user.name', 't'); git('config', 'core.autocrlf', 'false');
  writeFileSync(path.join(app, 'package.json'), '{"name":"demo","private":true}\n');
  writeFileSync(path.join(app, 'src', 'gia.ts'), 'export function lamTronGia(x: number) { return Math.round(x / 100) * 100; }\n');
  git('add', '-A'); git('commit', '-qm', 'code');
  const made = await cli(['tool', 'run', 'silk.new', '--app', app, '--platform', PLATFORM, '--json', '--repo-name', 'local/demo', '--id', 'ban-hang.gia', '--title', 'Làm tròn giá', '--intent', 'Giá bán làm tròn tới 100 đồng', '--rule', 'Giá bán làm tròn tới 100 đồng|src/gia.ts#lamTronGia']);
  assert.equal(made.code, 0, made.out + made.err);
  writeFileSync(path.join(app, 'src', 'gia.ts'), readFileSync(path.join(app, 'src', 'gia.ts'), 'utf8') + 'export function giaToiThieu(x: number) { return Math.max(x, 1000); }\n');
  git('add', '-A'); git('commit', '-qm', 'silk + giá tối thiểu');
  const sha = git('rev-parse', 'HEAD');
  const file = path.join(app, 'docs', 'silk', 'ban-hang.gia.silk.md');

  const before = readFileSync(file, 'utf8');
  const bad = await cli(['tool', 'run', 'silk.evolve', '--app', app, '--platform', PLATFORM, '--json', '--id', 'ban-hang.gia', '--rule', 'Giá không dưới 1 000 đồng|src/khong-co.ts#x']);
  // tool run --json reports the tool's own refusal in data (status INVALID, exit 2), like every allowlisted operation.
  const refused = JSON.parse(bad.out).data;
  assert.equal(refused.status, 'INVALID', bad.out + bad.err);
  assert.equal(refused.exit, 2);
  assert.match(refused.stderr, /src\/khong-co\.ts/, 'the refusal names the missing source');
  assert.equal(readFileSync(file, 'utf8'), before, 'the Silk file is unchanged after a refusal');

  const ok = await cli(['tool', 'run', 'silk.evolve', '--app', app, '--platform', PLATFORM, '--json', '--id', 'ban-hang.gia', '--rule', 'Giá không dưới 1 000 đồng|src/gia.ts#giaToiThieu', '--origin', 'retrospective', '--contributor', 'gh:alice', '--contributor', 'gh:bob', '--from', `@${sha}`]);
  assert.equal(ok.code, 0, ok.out + ok.err);
  assert.equal(JSON.parse(ok.out).data.status, 'OK', ok.out);
  const body = readFileSync(file, 'utf8');
  assert.match(body, /^version: 0\.2\.0$/m, 'minor bump');
  assert.match(body, /R02/, 'next rule id');
  assert.match(body, /src\/gia\.ts#giaToiThieu/, 'new source cited');
  assert.match(body, /alice/); assert.match(body, /bob/, 'repeated --contributor reaches the tool');
  assert.match(body, new RegExp(`^commit: ${sha}$`, 'm'), 'commit = HEAD');
});
