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

/** Dựng biên nhận (thuần, trừ phần băm tgz). result: 'ĐẠT' | chữ khác của công cụ. */
export function makeReceipt({ app, ref, appCommit, coreCommit, result, applied, tgz, at = new Date().toISOString() }) {
  return { schema: RECEIPT_SCHEMA, at, app, ref, appCommit, coreCommit, result, applied: applied ?? null, tgz };
}

/** Migration lõi mới của bộ: tệp trong migrations.meta.json (lõi + control) của gói platform có since === version. */
export function newCoreMigrations(dir, manifest) {
  const pkg = (manifest?.packages ?? []).find((p) => p.name === '@bizcity/platform');
  if (!pkg) return [];
  const tgz = path.join(dir, pkg.file);
  if (!existsSync(tgz)) return [];
  const out = [];
  for (const inner of META) {
    // [2026-12-22 09:56 PM Johnny Chu - Chu Hoàng Anh] BIEN-NHAN-MIG — tgz hỏng: checkRelease đã báo lỗi, ở đây không ném (CLI phải in được kết quả)
    let body = null; try { body = readFromTgz(tgz, inner); } catch { return out; }
    if (!body) continue;
    let meta; try { meta = JSON.parse(body.toString('utf8')); } catch { continue; }
    for (const f of meta.files ?? []) if (f?.since === manifest.version) out.push(`${inner.includes('control') ? 'control/' : ''}${f.file}`);
  }
  return out;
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
  if (receipt.schema !== RECEIPT_SCHEMA) return `${head}: ${receiptPath} sai schema (${receipt.schema ?? 'không có'}, cần ${RECEIPT_SCHEMA})`;
  if (receipt.result !== 'ĐẠT') return `${head}: biên nhận ${receiptPath} ghi "${receipt.result}" (${receipt.app ?? '?'} @ ${String(receipt.appCommit ?? '?').slice(0, 10)}) — cần ĐẠT`;
  const lech = [];
  for (const p of manifest.packages ?? []) {
    const got = receipt.tgz?.[p.file];
    if (got !== p.sha256) lech.push(`${p.file} ${got ? 'khác sha256' : 'không có'}`);
  }
  if (lech.length) return `${head}: biên nhận ${receiptPath} không phải của bộ này (${lech.join('; ')}). Chạy lại: ${cmd}`;
  return null;
}

/** Đọc biên nhận (đường dẫn cho sẵn, hoặc <dir>/migration-app-receipt.json). Trả { receipt, path, error }. */
export function readReceipt(dir, file) {
  const p = file ? path.resolve(file) : path.join(dir, RECEIPT);
  if (!existsSync(p)) return { receipt: null, path: p, error: null };
  try { return { receipt: JSON.parse(readFileSync(p, 'utf8')), path: p, error: null }; } catch (e) { return { receipt: null, path: p, error: `${p} không đọc được: ${e.message}` }; }
}
