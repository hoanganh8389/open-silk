// [2026-12-07 11:20 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-33 — bộ phát hành (dong-goi) có SHA256SUMS + release-manifest.json + SBOM CycloneDX, và `kiem-ban-phat-hanh` bắt được tệp bị đổi.
//   Đóng gói THẬT nguồn hiện tại hai lần (thư mục khác nhau, cùng --goc tương đối không được: URL khác ⇒ so phần không phụ thuộc thư mục):
//   ① tự kiểm ĐẠT, CLI thoát 0; manifest đúng commit HEAD, đủ 7 gói, sổ migration lõi = các tệp 00xx (checksum như db/migrate.ts), vân bề mặt API;
//   ② SBOM: có mọi gói @bizcity cùng phiên bản + phụ thuộc chạy thật với ĐÚNG phiên bản đang cài (pg, fastify, kysely, zod…), đồ thị platform → pg;
//   ③ dựng lại được: hai lần đóng gói cho cùng sha256 với gói không trỏ gói khác (contracts) và cùng SBOM;
//   ④ hỏng: đổi một byte .tgz · xoá một .tgz · sửa SHA256SUMS · bỏ một phụ thuộc khỏi SBOM · sửa manifest sau khi ghi SHA256SUMS ⇒ KHÔNG ĐẠT, nêu đúng tệp; CLI thoát 1; thiếu tham số thoát 2.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const VER = JSON.parse(readFileSync(path.join(REPO, 'packages', 'server', 'package.json'), 'utf8')).version;
const B = await import(new URL('../../../tools/ban-phat-hanh.mjs', import.meta.url).href);
const CLI = path.join(REPO, 'tools', 'kiem-ban-phat-hanh.mjs');
// [2026-12-07 10:54 AM Johnny Chu - Chu Hoàng Anh] S005-ML-3 (cll:0002) — phát hành 0.8.0-beta.10 — bộ phát hành có thêm @bizcity/cli (không build: tgz mang bin + src, có lệnh bizcity / opensilk)
const PKGS = ['contracts', 'platform', 'module-sdk', 'server', 'testing', 'catalog', 'web-shell', 'cli'];
const tmp = realpathSync(mkdtempSync(path.join(tmpdir(), 'oc-at33c-')));
const pack = (name) => {
  const out = path.join(tmp, name);
  const r = spawnSync(process.execPath, [path.join(REPO, 'tools', 'dong-goi.mjs'), VER, out, '--goc', `file:${out.split(path.sep).join('/')}/`], { cwd: REPO, encoding: 'utf8', timeout: 400_000 });
  assert.equal(r.status, 0, (r.stdout + r.stderr).slice(-1500));
  return out;
};
const cli = (dir, ...a) => spawnSync(process.execPath, [CLI, ...(dir ? [dir] : []), ...a], { encoding: 'utf8' });
const copy = (from, name) => { const d = path.join(tmp, name); cpSync(from, d, { recursive: true }); return d; };
const installed = (pkgDir, dep) => JSON.parse(readFileSync(realpathSync(path.join(REPO, pkgDir, 'node_modules', dep, 'package.json')), 'utf8')).version;

let A;
test('AT-33 ① bộ phát hành tự kiểm ĐẠT; manifest đúng commit, đủ gói, sổ migration lõi, vân API', { timeout: 600_000 }, () => {
  A = pack('a');
  assert.deepEqual(readdirSync(A).filter((f) => !f.endsWith('.tgz')).sort(), ['SHA256SUMS', 'release-manifest.json', 'sbom.cdx.json']);
  assert.deepEqual(B.checkRelease(A, { expect: PKGS }), []);
  // [2026-12-16 03:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — bộ vừa đóng chưa ký: kiểm trước khi ký (--chua-ky) ĐẠT; không cờ ⇒ từ 0.9.1 thiếu chữ ký là lỗi duy nhất
  // [2026-12-22 09:52 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG — bộ vừa đóng chưa chạy cổng migration app ⇒ --chua-mig (bản có migration lõi mới đòi biên nhận)
  const ok = cli(A, '--json', '--chua-ky', '--chua-mig');
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.equal(JSON.parse(ok.stdout).signature.state, 'UNSIGNED');
  const unsigned = cli(A, '--json', '--chua-mig');
  assert.equal(unsigned.status, 1, unsigned.stdout + unsigned.stderr);
  assert.deepEqual(JSON.parse(unsigned.stdout).errors, ['release signature required from 0.9.1 on: UNSIGNED — no release-manifest.json.sig']);
  const m = JSON.parse(readFileSync(path.join(A, 'release-manifest.json'), 'utf8'));
  assert.equal(m.schema, 'bizcity_release_manifest@1');
  assert.equal(m.version, VER);
  assert.equal(m.source.commit, execFileSync('git', ['rev-parse', 'HEAD'], { cwd: REPO, encoding: 'utf8' }).trim());
  assert.deepEqual(m.packages.map((p) => p.name).sort(), PKGS.map((p) => `@bizcity/${p}`).sort());
  const migDir = path.join(REPO, 'packages', 'platform', 'db', 'migrations');
  assert.deepEqual(m.migrations.map((x) => x.file), readdirSync(migDir).filter((f) => /^\d{4}_.*\.sql$/.test(f)).sort());
  assert.equal(m.migrations[0].sha256, B.sha256(readFileSync(path.join(migDir, m.migrations[0].file), 'utf8').replace(/\r\n/g, '\n')));
  assert.equal(m.apiSurface.sha256, B.sha256(readFileSync(path.join(REPO, 'docs', 'scoreboard', 'api-surface.json'))));
  const sums = B.parseSums(readFileSync(path.join(A, 'SHA256SUMS'), 'utf8'));
  assert.equal(sums.size, PKGS.length + 2, 'SHA256SUMS: 8 .tgz + SBOM + manifest');
  const cliPj = JSON.parse(B.readFromTgz(path.join(A, `bizcity-cli-${VER}.tgz`), 'package/package.json').toString('utf8'));
  assert.equal(cliPj.private, undefined, 'cli phát hành được');
  assert.deepEqual(cliPj.bin, { bizcity: './bin/bizcity.mjs', opensilk: './bin/bizcity.mjs' });
  assert.equal(cliPj.dependencies['@bizcity/server'], `file:${A.split(path.sep).join('/')}/bizcity-server-${VER}.tgz`, 'cli → server cùng bản');
  const cliFiles = B.tgzEntries(path.join(A, `bizcity-cli-${VER}.tgz`)).map((e) => e.name);
  for (const f of ['package/bin/bizcity.mjs', 'package/src/cli.mjs', 'package/src/template.mjs']) assert.ok(cliFiles.includes(f), f);
  assert.ok(!cliFiles.some((f) => f.startsWith('package/test/')), 'không mang test');
});

test('AT-33 ② SBOM CycloneDX: gói @bizcity + phụ thuộc chạy thật đúng phiên bản đang cài; đồ thị phụ thuộc', { timeout: 60_000 }, () => {
  const s = JSON.parse(readFileSync(path.join(A, 'sbom.cdx.json'), 'utf8'));
  assert.equal(s.bomFormat, 'CycloneDX'); assert.equal(s.specVersion, '1.5');
  const ver = new Map(s.components.map((c) => [c.name, c.version]));
  for (const p of PKGS) assert.equal(ver.get(`@bizcity/${p}`), VER);
// [2026-12-10 09:59 PM Johnny Chu - Chu Hoàng Anh] DK-080 D4 — fastify / kysely / zod / pg thành peer (app tự cài) ⇒ không còn trong SBOM như react; kiểm bằng phụ thuộc thật còn lại (jose, yaml, fastify-plugin)
  for (const [dir, dep] of [['packages/platform', 'jose'], ['packages/platform', 'yaml'], ['packages/platform', 'fastify-plugin']]) {
    assert.equal(ver.get(dep), installed(dir, dep), `${dep} trong SBOM = bản đang cài`);
  }
  const plat = s.dependencies.find((d) => d.ref === `pkg:npm/%40bizcity/platform@${VER}`);
  assert.ok(plat.dependsOn.some((r) => r.startsWith('pkg:npm/jose@')), 'platform → jose');
  assert.ok(!plat.dependsOn.some((r) => /^pkg:npm\/(pg|fastify|kysely|zod)@/.test(r)), 'platform không phụ thuộc trực tiếp vào peer (D4)');
  assert.ok(plat.dependsOn.includes(`pkg:npm/%40bizcity/contracts@${VER}`));
  assert.ok(s.components.every((c) => c.purl && c['bom-ref'] === c.purl));
  assert.ok(!s.components.some((c) => c.name === 'react'), 'peer (react của web-shell) không tính là phụ thuộc chạy thật');
});

test('AT-33 ③ dựng lại được: đóng gói lần hai ⇒ cùng sha256 với gói không trỏ gói khác, cùng SBOM', { timeout: 600_000 }, () => {
  const A2 = pack('a2');
  const s1 = B.parseSums(readFileSync(path.join(A, 'SHA256SUMS'), 'utf8')); const s2 = B.parseSums(readFileSync(path.join(A2, 'SHA256SUMS'), 'utf8'));
  assert.equal(s1.get(`bizcity-contracts-${VER}.tgz`), s2.get(`bizcity-contracts-${VER}.tgz`));
  assert.equal(s1.get('sbom.cdx.json'), s2.get('sbom.cdx.json'));
  rmSync(A2, { recursive: true, force: true });
});

test('AT-33 ④ tệp bị đổi / thiếu / SBOM thiếu phụ thuộc / manifest sửa ⇒ KHÔNG ĐẠT, nêu đúng chỗ; CLI thoát 1, dùng sai thoát 2', { timeout: 120_000 }, () => {
  const plat = `bizcity-platform-${VER}.tgz`;
  const d1 = copy(A, 'byte');
  const buf = readFileSync(path.join(d1, plat)); buf[buf.length - 40] ^= 0xff; writeFileSync(path.join(d1, plat), buf);
  const e1 = B.checkRelease(d1);
  assert.ok(e1.some((e) => e.startsWith(`${plat}: sha256`)), e1.join('\n'));
  assert.ok(e1.some((e) => e.startsWith(`${plat}: không giải nén được`)), `tgz hỏng ⇒ báo lỗi, không ném: ${e1.join('\n')}`);
  const c1 = cli(d1, '--json'); assert.equal(c1.status, 1); assert.equal(JSON.parse(c1.stdout).ok, false);

  const d2 = copy(A, 'thieu'); rmSync(path.join(d2, `bizcity-server-${VER}.tgz`));
  assert.ok(B.checkRelease(d2).includes(`bizcity-server-${VER}.tgz: thiếu tệp`));

  const d3 = copy(A, 'sums');
  writeFileSync(path.join(d3, 'SHA256SUMS'), readFileSync(path.join(d3, 'SHA256SUMS'), 'utf8').replace(/^[0-9a-f]{64}( \*bizcity-contracts)/m, `${'0'.repeat(64)}$1`));
  assert.ok(B.checkRelease(d3).some((e) => e === `bizcity-contracts-${VER}.tgz: không khớp SHA256SUMS`));

  const d4 = copy(A, 'sbom');
  const sb = JSON.parse(readFileSync(path.join(d4, 'sbom.cdx.json'), 'utf8'));
  sb.components = sb.components.filter((c) => c.name !== 'jose'); // D4: kysely là peer, không còn trong SBOM
  writeFileSync(path.join(d4, 'sbom.cdx.json'), JSON.stringify(sb));
  const e4 = B.checkRelease(d4);
  assert.ok(e4.some((e) => e.includes('sha256 của sbom.cdx.json')), 'SBOM đổi ⇒ lệch checksum');
  assert.ok(e4.some((e) => /thiếu phụ thuộc jose/.test(e)), e4.join('\n'));

  const d5 = copy(A, 'manifest');
  const m = JSON.parse(readFileSync(path.join(d5, 'release-manifest.json'), 'utf8'));
  m.source.commit = 'f'.repeat(40);
  writeFileSync(path.join(d5, 'release-manifest.json'), JSON.stringify(m, null, 2) + '\n');
  assert.deepEqual(B.checkRelease(d5), ['SHA256SUMS: sha256 của release-manifest.json không khớp tệp']);

  assert.equal(cli(null).status, 2);
  const old = path.join(tmp, 'cu'); cpSync(A, old, { recursive: true }); rmSync(path.join(old, 'release-manifest.json'));
  assert.deepEqual(B.checkRelease(old), ['thiếu release-manifest.json'], 'bản phát hành cũ (chỉ SHA256SUMS) ⇒ báo thiếu manifest');
});
