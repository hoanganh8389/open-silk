// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-16 03:07 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-01b — xác thực người phát hành ngoài liên kết thẻ ↔ commit: chữ ký SSH (`ssh-keygen -Y`) của
//   release-manifest.json (manifest đã mang sha256 + integrity của mọi tệp, nên ký manifest = ký cả bộ). Khoá công khai nằm trong gói CLI (release-signers),
//   đổi khoá = PR. Từ bản FIRST_SIGNED trở đi chữ ký là BẮT BUỘC: thiếu, sai, hoặc không kiểm được (không có ssh-keygen) ⇒ lỗi; bản cũ hơn không ký chỉ được ghi chú.
//   CI đang khoá nên không có attestation của GitHub; chủ dự án chọn dùng khoá SSH hiện có (Q009-18).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const SIGNATURE = 'release-manifest.json.sig';
export const NAMESPACE = 'opensilk-release';
export const PRINCIPAL = 'hoanganh8389';
export const FIRST_SIGNED = '0.9.1';
export const SIGNERS = fileURLToPath(new URL('../release-signers', import.meta.url));

/** So phiên bản x.y.z (bỏ phần -pre): âm / 0 / dương. */
const cmp = (a, b) => {
  const n = (v) => String(v).split('-')[0].split('.').map((x) => Number(x) || 0);
  const [x, y] = [n(a), n(b)];
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
};
/** Bản này có bắt buộc ký không (pre-release của FIRST_SIGNED trở đi cũng bắt buộc). */
export const signatureRequired = (version) => Boolean(version) && cmp(version, FIRST_SIGNED) >= 0;

/**
 * Kiểm chữ ký của `<dir>/release-manifest.json`. Trả { state: VERIFIED | UNSIGNED | BAD_SIGNATURE | UNKNOWN, required, signer, reason }.
 * `exec` thay được trong test. Không bao giờ tự ký, không đọc khoá bí mật.
 */
export function verifyReleaseSignature(dir, { version, signers = SIGNERS, exec = spawnSync } = {}) {
  const required = signatureRequired(version);
  const sig = path.join(dir, SIGNATURE);
  const manifest = path.join(dir, 'release-manifest.json');
  if (!existsSync(sig)) return { state: 'UNSIGNED', required, signer: null, reason: `no ${SIGNATURE}` };
  if (!existsSync(signers)) return { state: 'UNKNOWN', required, signer: null, reason: `trusted signers file not found (${path.basename(signers)})` };
  const r = exec('ssh-keygen', ['-Y', 'verify', '-f', signers, '-I', PRINCIPAL, '-n', NAMESPACE, '-s', sig], { input: readOrNull(manifest), encoding: 'utf8', timeout: 30_000 });
  return { required, ...fromRun(r) };
}
/** Kết quả của `ssh-keygen -Y verify` ⇒ { state, signer, reason }. */
function fromRun(r) {
  if (r.error) return { state: 'UNKNOWN', signer: null, reason: `cannot run ssh-keygen to verify the signature (${r.error.code ?? r.error.message})` };
  if (r.status === 0) return { state: 'VERIFIED', signer: PRINCIPAL, reason: null };
  const said = String(r.stderr || r.stdout || '').trim().split('\n').pop();
  return { state: 'BAD_SIGNATURE', signer: null, reason: `signature does not verify for ${PRINCIPAL} (${said || `exit ${r.status}`})` };
}
function readOrNull(file) { try { return readFileSync(file); } catch { return ''; } }

/** Lỗi chặn từ kết quả kiểm chữ ký, hoặc null. Sai chữ ký luôn chặn; thiếu / không kiểm được chỉ chặn khi bản bắt buộc ký. */
export function signatureProblem(s) {
  if (s.state === 'BAD_SIGNATURE') return `release signature: ${s.reason}`;
  if (s.required && s.state !== 'VERIFIED') return `release signature required from ${FIRST_SIGNED} on: ${s.state} — ${s.reason}`;
  return null;
}
