// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 09:50 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG (L-236, lặp L-203) — cổng L-203 (chạy migration THẬT của app trên gói ứng viên) chỉ
//   tự động trong .github/workflows/release.yml, mà CI đang khoá ⇒ 0.9.10 suýt phát hành khi 0034 hỏng trên CSDL kế toán. Từ nay:
//   tools/migration-app-tren-ung-vien.mjs --tgz <thư mục> ghi biên nhận `migration-app-receipt.json` vào thư mục đó, và kiem-ban-phat-hanh
//   đòi biên nhận ĐẠT khớp sha256 từng gói khi bộ có migration lõi mới (since = phiên bản của bộ). Biên nhận không nằm trong SHA256SUMS / manifest
//   (chạy sau khi đóng gói), nên không đổi chữ ký.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { readFromTgz, sha256 } from './release-check.mjs';

export const RECEIPT = 'migration-app-receipt.json';
export const RECEIPT_SCHEMA = 'opensilk_migration_app_receipt@1';
const META = ['package/db/migrations/migrations.meta.json', 'package/db/control-migrations/migrations.meta.json'];

/** sha256 của mọi bizcity-*.tgz trong thư mục: { tệp: sha256 }. */
export function tgzHashes(dir) {
  const out = {};
  for (const f of existsSync(dir) ? readdirSync(dir).sort() : []) if (/^bizcity-.+\.tgz$/.test(f)) out[f] = sha256(readFileSync(path.join(dir, f)));
  return out;
}

/** Dựng biên nhận (thuần, trừ phần băm tgz). result: 'ĐẠT' | chữ khác của công cụ. coreCommitFrom: 'ban-ke' | 'checkout' (xem coreCommitOf). */
export function makeReceipt({ app, ref, appCommit, coreCommit, coreCommitFrom, result, applied, tgz, at = new Date().toISOString() }) {
  return { schema: RECEIPT_SCHEMA, at, app, ref, appCommit, coreCommit, ...(coreCommitFrom ? { coreCommitFrom } : {}), result, applied: applied ?? null, tgz };
}

// [2026-12-24 10:31 AM Johnny Chu - Chu Hoàng Anh] RECEIPT-CORE (L-238) — biên nhận 0.9.11 ghi commit của checkout công cụ, không phải commit lõi
//   đã đóng gói ⇒ đọc biên nhận không biết lõi nào đã được kiểm. Bộ đã đóng gói có release-manifest.json ⇒ lấy source.commit của bộ.
/** Commit lõi cần ghi vào biên nhận: source.commit của <dir>/release-manifest.json nếu có, ngược lại sha checkout. */
export function coreCommitOf(dir, checkoutSha) {
  const p = path.join(dir, 'release-manifest.json');
  if (existsSync(p)) {
    try {
      const c = JSON.parse(readFileSync(p, 'utf8'))?.source?.commit;
      if (typeof c === 'string' && /^[0-9a-f]{7,40}$/.test(c)) return { coreCommit: c, coreCommitFrom: 'ban-ke' };
    } catch { /* manifest hỏng: checkRelease báo; ở đây dùng checkout */ }
  }
  return { coreCommit: checkoutSha, coreCommitFrom: 'checkout' };
}

/** Migration lõi mới của bộ: tệp trong migrations.meta.json (lõi + control) của gói platform có since === version. */
export function newCoreMigrations(dir, manifest) {
  const tgz = platformTgz(dir, manifest);
  if (!tgz) return [];
  const out = [];
  for (const inner of META) {
    const files = metaFiles(tgz, inner);
    if (files === BROKEN) return out;
    for (const f of files) if (f?.since === manifest.version) out.push(`${inner.includes('control') ? 'control/' : ''}${f.file}`);
  }
  return out;
}
// [2026-12-24 03:35 PM Johnny Chu - Chu Hoàng Anh] LEAN-L1 — tách đọc meta khỏi newCoreMigrations (độ phức tạp 14 → dưới ngưỡng), hành vi giữ nguyên
const BROKEN = Symbol('tgz hỏng');
/** Đường dẫn tgz của gói @bizcity/platform trong bộ, hoặc null khi manifest không có / tệp không có. */
function platformTgz(dir, manifest) {
  const pkg = (manifest?.packages ?? []).find((p) => p.name === '@bizcity/platform');
  const tgz = pkg ? path.join(dir, pkg.file) : null;
  return tgz && existsSync(tgz) ? tgz : null;
}
/** files[] của một migrations.meta.json trong tgz; [] khi không có / JSON hỏng; BROKEN khi tgz hỏng. */
function metaFiles(tgz, inner) {
  // [2026-12-22 09:56 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG — tgz hỏng: checkRelease đã báo lỗi, ở đây không ném (CLI phải in được kết quả)
  let body = null; try { body = readFromTgz(tgz, inner); } catch { return BROKEN; }
  if (!body) return [];
  try { return JSON.parse(body.toString('utf8')).files ?? []; } catch { return []; }
}

/**
 * Lỗi biên nhận (chuỗi) hoặc null. receipt = đối tượng đã đọc, hoặc null nếu không có.
 * Không có migration lõi mới ⇒ null (không đòi). Có ⇒ phải có biên nhận ĐẠT, mọi gói trong manifest khớp sha256.
 */
export function receiptProblem(manifest, fresh, receipt, receiptPath = RECEIPT) {
  if (!fresh.length) return null;
  const cmd = `TEST_DATABASE_URL=… node tools/migration-app-tren-ung-vien.mjs --tgz <thư mục bộ phát hành>`;
  const head = `bộ ${manifest.version} có migration lõi mới (${fresh.join(', ')}) — L-203/L-236`;
  if (!receipt) return `${head}: thiếu biên nhận ${receiptPath}. Chạy: ${cmd}`;
  const status = receiptStatusProblem(receipt, receiptPath);
  if (status) return `${head}: ${status}`;
  const lech = tgzMismatch(manifest, receipt);
  if (lech.length) return `${head}: biên nhận ${receiptPath} không phải của bộ này (${lech.join('; ')}). Chạy lại: ${cmd}`;
  const core = coreCommitMismatch(manifest, receipt);
  if (core) return `${head}: biên nhận ${receiptPath} ghi ${core}. Chạy lại: ${cmd}`;
  return null;
}
// [2026-12-24 03:35 PM Johnny Chu - Chu Hoàng Anh] LEAN-L1 — tách hai phép so khỏi receiptProblem (độ phức tạp 23 → dưới ngưỡng), chữ báo lỗi giữ nguyên
/** Biên nhận sai schema hoặc không ĐẠT: chữ lỗi (không có phần đầu), hoặc null. */
function receiptStatusProblem(receipt, receiptPath) {
  if (receipt.schema !== RECEIPT_SCHEMA) return `${receiptPath} sai schema (${receipt.schema ?? 'không có'}, cần ${RECEIPT_SCHEMA})`;
  if (receipt.result !== 'ĐẠT') return `biên nhận ${receiptPath} ghi "${receipt.result}" (${receipt.app ?? '?'} @ ${String(receipt.appCommit ?? '?').slice(0, 10)}) — cần ĐẠT`;
  return null;
}
/** Gói của manifest mà biên nhận thiếu hoặc khác sha256. */
function tgzMismatch(manifest, receipt) {
  const lech = [];
  for (const p of manifest.packages ?? []) {
    const got = receipt.tgz?.[p.file];
    if (got !== p.sha256) lech.push(`${p.file} ${got ? 'khác sha256' : 'không có'}`);
  }
  return lech;
}
// [2026-12-24 10:31 AM Johnny Chu - Chu Hoàng Anh] RECEIPT-CORE (L-238) — biên nhận mới (có coreCommitFrom) phải ghi đúng commit lõi của bộ; biên nhận cũ chỉ ràng bằng sha256.
/** Chữ lỗi khi biên nhận mới ghi commit lõi khác bộ; null khi khớp hoặc biên nhận cũ. */
function coreCommitMismatch(manifest, receipt) {
  const src = String(manifest.source?.commit ?? '');
  const got = String(receipt.coreCommit ?? '');
  if (!receipt.coreCommitFrom || !src || (got.length >= 7 && src.startsWith(got))) return null;
  return `commit lõi ${got || '(trống)'} (${receipt.coreCommitFrom}), bộ đóng gói từ ${src.slice(0, 10)}`;
}

/** Đọc biên nhận (đường dẫn cho sẵn, hoặc <dir>/migration-app-receipt.json). Trả { receipt, path, error }. */
export function readReceipt(dir, file) {
  const p = file ? path.resolve(file) : path.join(dir, RECEIPT);
  if (!existsSync(p)) return { receipt: null, path: p, error: null };
  try { return { receipt: JSON.parse(readFileSync(p, 'utf8')), path: p, error: null }; } catch (e) { return { receipt: null, path: p, error: `${p} không đọc được: ${e.message}` }; }
}
