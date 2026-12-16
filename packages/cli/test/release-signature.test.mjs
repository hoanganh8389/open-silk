// [2026-12-16 03:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — chữ ký người phát hành: khoá TẠM sinh trong test (không đụng khoá thật);
//   ký đúng ⇒ VERIFIED; manifest sửa sau khi ký ⇒ BAD_SIGNATURE; khoá khác ⇒ BAD_SIGNATURE; thiếu chữ ký: bắt buộc từ 0.9.1, bản cũ chỉ ghi chú;
//   không chạy được ssh-keygen ⇒ UNKNOWN, và chặn khi bắt buộc. Không có ssh-keygen trên máy test ⇒ BỎ QUA có lý do (bỏ qua KHÔNG phải đạt).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NAMESPACE, PRINCIPAL, SIGNERS, signatureProblem, signatureRequired, verifyReleaseSignature } from '../src/release-signature.mjs';

const work = mkdtempSync(path.join(tmpdir(), 'uiu01b-'));
test.after(() => rmSync(work, { recursive: true, force: true }));
const hasKeygen = !spawnSync('ssh-keygen', ['-?'], { encoding: 'utf8' }).error;
const skip = hasKeygen ? false : 'ssh-keygen not available — SKIP, not PASS';

function keypair(name) {
  const key = path.join(work, name);
  execFileSync('ssh-keygen', ['-q', '-t', 'ed25519', '-N', '', '-C', '', '-f', key]);
  const signers = path.join(work, `${name}.signers`);
  writeFileSync(signers, `${PRINCIPAL} namespaces="${NAMESPACE}" ${readFileSync(`${key}.pub`, 'utf8').trim()}\n`);
  return { key, signers };
}
function release(name, version) {
  const dir = path.join(work, name);
  execFileSync('git', ['init', '-q', dir]); // chỉ để có thư mục
  writeFileSync(path.join(dir, 'release-manifest.json'), JSON.stringify({ schema: 'bizcity_release_manifest@1', version }));
  return dir;
}
const sign = (dir, key) => execFileSync('ssh-keygen', ['-Y', 'sign', '-f', key, '-n', NAMESPACE, path.join(dir, 'release-manifest.json')], { stdio: 'pipe' });

test('signature required from 0.9.1 on (pre-releases of it too), not before', () => {
  assert.equal(signatureRequired('0.9.0'), false); assert.equal(signatureRequired('0.8.2'), false);
  assert.equal(signatureRequired('0.9.1'), true); assert.equal(signatureRequired('0.10.0'), true); assert.equal(signatureRequired('0.9.1-beta.1'), true);
  assert.equal(signatureRequired(null), false);
  assert.match(readFileSync(SIGNERS, 'utf8'), new RegExp(`^${PRINCIPAL} namespaces="${NAMESPACE}" ssh-ed25519 \\S+$`, 'm'), 'the CLI ships the trusted public key');
});

test('UIU-01b signed manifest ⇒ VERIFIED; edited after signing or signed by another key ⇒ BAD_SIGNATURE (always blocks)', { skip }, () => {
  const { key, signers } = keypair('k1');
  const dir = release('r1', '0.9.1'); sign(dir, key);
  const ok = verifyReleaseSignature(dir, { version: '0.9.1', signers });
  assert.equal(ok.state, 'VERIFIED', ok.reason); assert.equal(signatureProblem(ok), null);

  appendFileSync(path.join(dir, 'release-manifest.json'), ' ');
  const edited = verifyReleaseSignature(dir, { version: '0.9.1', signers });
  assert.equal(edited.state, 'BAD_SIGNATURE'); assert.match(signatureProblem(edited), /does not verify/);

  const other = keypair('k2');
  const dir2 = release('r2', '0.8.2'); sign(dir2, other.key);
  const wrong = verifyReleaseSignature(dir2, { version: '0.8.2', signers });
  assert.equal(wrong.state, 'BAD_SIGNATURE'); assert.ok(signatureProblem(wrong), 'a bad signature blocks even when not required');
});

test('UIU-01b unsigned: blocks from 0.9.1, only noted before; ssh-keygen missing ⇒ UNKNOWN, blocks when required', () => {
  const dir = release('r3', '0.9.1');
  const req = verifyReleaseSignature(dir, { version: '0.9.1' });
  assert.equal(req.state, 'UNSIGNED'); assert.match(signatureProblem(req), /required from 0\.9\.1 on: UNSIGNED/);
  assert.equal(signatureProblem(verifyReleaseSignature(dir, { version: '0.9.0' })), null, 'old releases were never signed');
  writeFileSync(path.join(dir, 'release-manifest.json.sig'), 'x');
  const noTool = verifyReleaseSignature(dir, { version: '0.9.1', exec: () => ({ error: Object.assign(new Error('spawn ssh-keygen ENOENT'), { code: 'ENOENT' }) }) });
  assert.equal(noTool.state, 'UNKNOWN'); assert.ok(signatureProblem(noTool), 'cannot verify ⇒ not trusted');
  assert.equal(signatureProblem(verifyReleaseSignature(dir, { version: '0.9.0', exec: () => ({ error: new Error('x') }) })), null);
});

test('UIU-01b wired into upgrade plan: an unsigned 0.9.1 release folder is invalid (BLOCKED); an unsigned 0.9.0 one has no signature error', async () => {
  const { readRelease } = await import('../src/upgrade.mjs');
  const r = readRelease(release('r4', '0.9.1'), '0.9.1');
  assert.ok(r.errors.some((e) => /release signature required from 0\.9\.1 on: UNSIGNED/.test(e)), r.errors.join('\n'));
  assert.equal(r.signature.state, 'UNSIGNED');
  const old = readRelease(release('r5', '0.9.0'), '0.9.0');
  assert.ok(!old.errors.some((e) => /signature/.test(e)), old.errors.join('\n'));
});
