// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// @bizcity-layer P config
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 08:44 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — chủ: "open-cake, open-ketoan, các repo khác dùng Open Silk sẽ có thông tin phiên bản ở footer"
/**
 * Thông tin bản đang chạy cho CHÂN TRANG của mọi app dùng Open Silk (một nguồn, không app nào tự ghép chuỗi phiên bản).
 *
 *   readAbout()        hàm thuần đọc được trong test: app (bizcity.app.json ở gốc app) + Open Silk (package.json của chính gói lõi)
 *   core.meta.about    GET /api/v1/meta/about — công khai, chỉ đọc (như core.meta.menu): trang đăng nhập cũng hiện được chân trang
 *
 * Vì sao không dùng BUILD_VERSION.kernel: BUILD_VERSION đọc package.json ở GỐC APP, nên khi lõi nằm trong node_modules của open-cake
 * thì "kernel" ra phiên bản của open-cake. Ở đây phiên bản Open Silk đọc từ gói @bizcity/platform đang chạy (PACKAGE_DIR).
 *
 * Không trả gì nhạy cảm: không đường dẫn, không biến môi trường ngoài mã commit rút gọn (BIZCITY_GIT_SHA, như dòng log R-LOG-5).
 */
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { defineAction } from './actions.js';
import { appRoot, PACKAGE_DIR } from './app-root.js';
import { BUILD_VERSION } from './version.js';

/**
 * Build information returned by `core.meta.about`: running app id/name/version, Open Silk core version, declared Standard version and short commit hash.
 * @bizcity-role CTR TRS
 */
export interface AboutInfo {
  /** App đang chạy: id + tên hiển thị + phiên bản (bizcity.app.json; thiếu ⇒ package.json gốc app). */
  app: { id: string; name: string; version: string };
  /** Lõi Open Silk thật sự đang chạy (gói @bizcity/platform). */
  openSilk: { version: string };
  /** Phiên bản Bizcity Framework Standard app khai (null nếu không có tệp). */
  standard: string | null;
  /** 12 ký tự đầu mã commit của bản dựng, nếu có. */
  commit: string | null;
}

function readJson(file: string): Record<string, unknown> | null {
  try { return JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>; } catch { return null; }
}
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/**
 * Đọc thông tin bản đang chạy. Tham số cho test; mặc định là gốc app và gói lõi thật.
 * @bizcity-role TRS
 */
export function readAbout(o: { appDir?: string; coreDir?: string; sha?: string } = {}): AboutInfo {
  const appDir = o.appDir ?? appRoot();
  const manifest = readJson(path.join(appDir, 'bizcity.app.json'));
  const pkg = readJson(path.join(appDir, 'package.json'));
  const core = readJson(path.join(o.coreDir ?? PACKAGE_DIR, 'package.json'));
  const sha = (o.sha ?? process.env.BIZCITY_GIT_SHA ?? '').trim();
  const id = str(manifest?.id) ?? str(pkg?.name) ?? 'app';
  return {
    app: { id, name: str(manifest?.name) ?? id, version: str(manifest?.version) ?? str(pkg?.version) ?? '0.0.0' },
    openSilk: { version: str(core?.version) ?? '0.0.0' },
    standard: BUILD_VERSION.standard,
    commit: /^[0-9a-f]{7,40}$/i.test(sha) ? sha.slice(0, 12).toLowerCase() : null,
  };
}

let cached: AboutInfo | undefined;

// [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — rủi ro "lộ phiên bản": người CHƯA đăng nhập chỉ nhận phiên bản Open Silk (đủ cho chân trang);
// phiên bản app, chuẩn, mã commit chỉ trả cho người đã đăng nhập — bớt dữ liệu cho người dò đúng bản để khai thác.
const Out = z.object({
  openSilk: z.object({ version: z.string() }),
  app: z.object({ id: z.string(), name: z.string(), version: z.string() }).optional(),
  standard: z.string().nullable().optional(),
  commit: z.string().nullable().optional(),
});

/**
 * Phần trả cho người chưa đăng nhập. Hàm thuần để test.
 * @bizcity-role TRS GRD
 */
export function publicAbout(a: AboutInfo): Pick<AboutInfo, 'openSilk'> {
  return { openSilk: { version: a.openSilk.version } };
}

/**
 * `core.meta.about` — GET /api/v1/meta/about. Chưa đăng nhập: chỉ `{ openSilk }`. Đã đăng nhập: thêm app, chuẩn, commit.
 * Đọc tệp một lần mỗi tiến trình.
 * @bizcity-role TRS
 */
export const aboutMetaAction = defineAction({
  id: 'core.meta.about', title: 'Thông tin phiên bản', permission: 'public', effect: 'read', idempotency: 'natural',
  input: z.object({}), output: Out,
  expose: { http: { method: 'GET', path: '/api/v1/meta/about' }, mcp: true, ai: 'read' },
  async handler(ctx) {
    cached ??= readAbout();
    return ctx.actor.id === 'public' ? publicAbout(cached) : cached;
  },
});
