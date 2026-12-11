// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-09 12:20 AM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D2 app mỏng: tạo site kèm chủ site rút từ open-ketoan (apps/api/src/db/site-create.ts,
//   PHASE-039 B4b / B5a / B8). Lõi không biết dữ liệu nghiệp vụ của app: bước khởi tạo (đơn vị đầu + chủ site, dữ liệu mẫu) là MÓC app đăng ký
//   bằng registerSiteSeeder — app kế toán gọi seed() của Kernel ở đó. Chưa có móc ⇒ từ chối trước khi tạo database (không để site không chủ).
/**
 * TẠO SITE KÈM CHỦ SITE — lệnh `site create` và Provisioning API (`POST /_sites/v1/sites`) cùng gọi.
 *
 *   registerSiteSeeder(fn)        app khai bước khởi tạo dữ liệu của site mới (chạy trong ngữ cảnh site tạm, kết nối quản trị)
 *   createSiteWithOwner(opts)     createSite() + móc; mật khẩu ban đầu của chủ site sinh ở đây, trả MỘT lần
 *   listSites()                   các site trong Site Registry (lệnh `site list`)
 */
import { randomBytes } from 'node:crypto';
import { createSite, SiteProvisionError, type SiteStepKey } from './site-provisioner.js';
import { controlPool, ensureControlSchema } from './site-registry.js';

/**
 * Mật khẩu ban đầu của chủ site: 16+ ký tự đủ chữ hoa / thường / số / ký hiệu; chỉ trả về một lần, không ghi nhật ký.
 * @bizcity-role GRD
 */
export const ownerPassword = (): string => `Bc${randomBytes(12).toString('base64url')}#7`;

/**
 * Kết quả nạp dữ liệu mẫu: `loaded` = có đơn vị mẫu; `failed` = site vẫn dùng được, chỉ thiếu dữ liệu mẫu.
 * @bizcity-role CTR RNT
 */
export type SampleOutcome = { status: 'loaded'; tenantCode: string; presetId: string } | { status: 'failed'; presetId: string; why: string };
/**
 * Bước của việc tạo site: bốn bước của createSite + `load_sample` (chỉ khi có dữ liệu mẫu, do móc của app báo).
 * @bizcity-role CTR RNT
 */
export type CreateStepKey = SiteStepKey | 'load_sample';
/**
 * Progress callback for site creation, called with a step key and `running` / `done` / `failed` status.
 * @bizcity-role CTR RNT
 */
export type CreateStepReport = (key: CreateStepKey, status: 'running' | 'done' | 'failed') => void | Promise<void>;

/**
 * Đầu vào của móc khởi tạo: site vừa có database (đang ở ngữ cảnh site tạm — `db` trỏ tới database mới, vai trò quản trị).
 * @bizcity-role CTR RNT
 */
export interface SiteSeedInput {
  siteId: string;
  slug: string;
  dbName: string;
  /** Tên hiển thị (trống = slug). */
  name: string;
  ownerEmail: string;
  /** Mật khẩu ban đầu của chủ site — móc đặt cho tài khoản chủ site; không ghi nhật ký. */
  ownerPassword: string;
  /** Phía gọi xin dữ liệu mẫu (trang dùng thử). Móc tự báo bước `load_sample` qua onStep. */
  sample: boolean;
  onStep?: CreateStepReport;
}
/**
 * Result returned by the app's site seeder: created tenant id and optional sample-data outcome.
 * @bizcity-role CTR RNT
 */
export interface SiteSeedResult { tenantId?: string; sample?: SampleOutcome }
/**
 * App hook that seeds a newly created site database (owner account, tenant, optional sample data).
 * @bizcity-role CTR RNT
 */
export type SiteSeeder = (input: SiteSeedInput) => Promise<SiteSeedResult>;

let seeder: SiteSeeder | undefined;

/**
 * App đăng ký bước khởi tạo site (một lần lúc khởi động / trong lệnh `site`). Truyền undefined để bỏ (test).
 * @bizcity-role RNT
 */
export function registerSiteSeeder(fn: SiteSeeder | undefined): void {
  seeder = fn;
}

/**
 * Result of `createSiteWithOwner`: site id, slug, domain, database name, owner email and one-time password, tenant id and optional sample-data outcome.
 * @bizcity-role CTR RNT
 */
export interface SiteCreateResult { siteId: string; slug: string; domain: string; dbName: string; ownerEmail: string; ownerPassword: string; tenantId: string; sample?: SampleOutcome }

/**
 * Tạo site và khởi tạo bằng móc của app. Không in bí mật, không tự tạo khoá API.
 * @bizcity-role RNT DAT
 */
export async function createSiteWithOwner(opts: {
  siteId?: string; slug: string; domain: string; name?: string; email?: string;
  externalRef?: string; sample?: boolean; onStep?: CreateStepReport;
}): Promise<SiteCreateResult> {
  const seed = seeder;
  if (!seed) throw new SiteProvisionError('SITE_PROVISION_FAILED', 'Ứng dụng chưa khai bước khởi tạo site (registerSiteSeeder): không tạo site không có chủ');
  const domain = opts.domain.trim().toLowerCase();
  const ownerEmail = (opts.email ?? `admin@${domain}`).trim().toLowerCase();
  const password = ownerPassword();
  const created = await createSite(
    {
      ...(opts.siteId ? { siteId: opts.siteId } : {}), slug: opts.slug, domain, displayName: opts.name ?? '', ownerEmail,
      ...(opts.externalRef ? { externalRef: opts.externalRef } : {}),
      ...(opts.onStep ? { onStep: opts.onStep } : {}),
    },
    ({ siteId, slug, dbName }) => seed({
      siteId, slug, dbName, name: opts.name || slug, ownerEmail, ownerPassword: password, sample: opts.sample === true,
      ...(opts.onStep ? { onStep: opts.onStep } : {}),
    }),
  );
  const r = created.initialized;
  return {
    siteId: created.siteId, slug: created.slug, domain: created.domain, dbName: created.dbName,
    ownerEmail, ownerPassword: password, tenantId: r?.tenantId ?? '',
    ...(r?.sample ? { sample: r.sample } : {}),
  };
}

/**
 * Các site trong Site Registry: mã, slug, trạng thái, database, tên miền (tên miền chính đứng đầu).
 * @bizcity-role DAT
 */
export async function listSites(): Promise<Array<{ id: string; slug: string; status: string; db_name: string; domains: string }>> {
  await ensureControlSchema();
  const r = await controlPool().query(
    `SELECT s.id, s.slug, s.status, s.db_name, coalesce(string_agg(d.domain, ', ' ORDER BY d.is_primary DESC, d.domain), '') AS domains
       FROM sites s LEFT JOIN site_domains d ON d.site_id = s.id
      GROUP BY s.id ORDER BY s.created_at`,
  );
  return r.rows;
}
