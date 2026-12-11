// @bizcity-layer P cli
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-10-29 11:31 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 — bộ kiểm chuẩn xanh, gia cố R-API-6, R-BOUND-2, R-SEC-11, R-REL-1.
// [2026-10-30 09:58 AM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nhãn lớp @bizcity-layer, đồ thị phụ thuộc mốc, bản nháp API module-sdk.
// [2026-10-30 10:29 AM Johnny Chu - Chu Hoàng Anh] PHASE-003 — tự chẩn đoán L1 / L3, diagnostic_runs, khoá kỳ chặn khi sổ lỗi (PHASES 2.10).
/**
 * Phiên bản của bản đang chạy (R-REL-1) — trả ở GET /api/v1/system/health để vận hành, bộ kiểm, Cell biết đang nói chuyện với bản nào.
 *   version   sản phẩm Bizcity Core = package.json GỐC (nguồn sự thật khi phát hành, tag vX.Y.Z)
 *   kernel    phiên bản Kernel (R-KER-10). Chưa tách gói packages/kernel (PHASES 2.3) nên tạm bằng version
 *   standard  Bizcity Framework Standard = docs/standard/bizcity-standard.json (image api chép kèm tệp này); không có thì null
 * Như db/paths.ts: chạy từ src (tsx) hay dist (node) thì <gốc repo> đều cách 4 cấp.
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { appRoot, PACKAGE_DIR } from './app-root.js';

// [2026-11-28 04:54 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 S001-2 — gốc app qua appRoot() (đúng cả khi gói nằm trong node_modules)
const root = appRoot();

function readJson(file: string): Record<string, unknown> | null {
  try {
    return JSON.parse(readFileSync(path.join(root, file), 'utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function readVersion(file: string): string | null {
  const v = readJson(file)?.version;
  return typeof v === 'string' ? v : null;
}

/**
 * Bảng năng lực Bizcity Standard (bizcity-standard.json) cho GET /api/v1/system/capabilities; không có tệp thì null.
 * @bizcity-role TRS
 */
export const STANDARD = readJson('docs/standard/bizcity-standard.json');
// [2026-11-04 02:00 AM Johnny Chu - Chu Hoàng Anh] PHASE-026 — bảng trụ cột × mức đạt (bizcity_pillars@1) cho HT10 và thẻ Trụ cột ở trang chủ phân hệ
/**
 * Bảng trụ cột × tiêu chí × mức đạt của Core (docs/standard/tru-cot.json); không có tệp thì null.
 * @bizcity-role TRS
 */
export const PILLARS = readJson('docs/standard/tru-cot.json');
// [2026-11-05 11:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-029 — E1 (S029-30): bản đồ sáu năng lực lõi × 17 trụ cột × tín hiệu kiểm (bizcity_foundations@1) cho thẻ Nền móng ở HT10
/**
 * Sáu năng lực lõi × bốn nhóm nền móng × 17 trụ cột (docs/standard/nen-mong.json); SC-CORE-1 giữ tệp khớp repo. Không có tệp thì null.
 * @bizcity-role TRS
 */
export const FOUNDATIONS = readJson('docs/standard/nen-mong.json');

const version = readVersion('package.json') ?? '0.0.0';

// [2026-12-01 12:15 AM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-12 — kernel = phiên bản GÓI LÕI đang chạy (lõi nằm trong node_modules của app thì version là của app, kernel là của lõi)
const kernel = (() => { try { const v = (JSON.parse(readFileSync(path.join(PACKAGE_DIR, 'package.json'), 'utf8')) as { version?: unknown }).version; return typeof v === 'string' ? v : version; } catch { return version; } })();

/**
 * Running build versions: app product version (root `package.json`), core package version (`kernel`) and declared Standard version (or `null`).
 * @bizcity-role TRS
 */
export const BUILD_VERSION = {
  version,
  kernel,
  standard: typeof STANDARD?.version === 'string' ? STANDARD.version : null,
} as const;
