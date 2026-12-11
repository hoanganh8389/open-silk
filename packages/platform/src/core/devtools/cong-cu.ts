// @bizcity-layer P module-sdk
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 10:00 PM Johnny Chu - Chu Hoàng Anh] S046-15 — lượt D1 app mỏng: cấu hình Công cụ & giám sát rút từ open-ketoan
//   (apps/api/src/modules/system/cong-cu.routes.ts — mã gốc đóng góp của Nguyễn Văn Thủy, 2026-11-25 / 2026-12-05), cùng mã action, cùng đường.
//   Khuôn lưu (tenants.settings.cong_cu, CongCuConfig) đã ở lõi từ trước (core/security/tool-password.ts).
/**
 * Mật khẩu công cụ, đường dẫn + tài khoản Grafana / Loki / Tempo / Prometheus / Alertmanager, khoá kết nối — khai trên màn cấu hình của app,
 * không phải đặt biến môi trường rồi khởi động lại API. Lưu ở tenants.settings.cong_cu; mỗi lần ghi có nhật ký (tên trường đổi, không ghi mật khẩu).
 *   GET /api/v1/system/cong-cu         cấu hình đầy đủ (settings:write — có mật khẩu)
 *   GET /api/v1/system/cong-cu/links   chỉ đường dẫn giám sát (mọi người đăng nhập)
 *   PUT /api/v1/system/cong-cu         ghi (settings:write)   core.system.cong-cu.save
 */
import type { FastifyInstance } from 'fastify';
import { sql } from 'kysely';
import { z } from 'zod';
import { db } from '../../db/client.js';
import { authOf, requireAuthenticated, requirePermission } from '../auth.js';
import { ok } from '../http.js';
import { env } from '../../config/env.js';
import { congCuOf, type CongCuConfig } from '../security/tool-password.js';
import { defineAction, mountActions } from '../actions.js';
import { writeAudit } from '../audit.js';
import { sourceOverrides } from './sources.js';

const tags = ['Cấu hình'];
const s = (n = 500) => z.string().trim().max(n).optional();
const input = z.object({
  wipePassword: s(200), seedPassword: s(200), costingPassword: s(200),
  grafanaUrl: s(), grafanaUser: s(200), grafanaPassword: s(200),
  prometheusUrl: s(), alertmanagerUrl: s(), note: s(2000), lokiUrl: s(), tempoUrl: s(), ketNoiKey: z.string().trim().max(200).regex(/^[A-Za-z0-9_-]*$/, 'Khoá chỉ gồm chữ, số, - _').optional(),
  ketNoiIps: z.string().trim().max(500).regex(/^[0-9a-fA-F.:,\s]*$/, 'Chỉ ghi địa chỉ IP, cách nhau dấu phẩy').optional(),
});

/**
 * Nạp địa chỉ Loki / Tempo khai ở cấu hình đơn vị vào Bàn điều tra (đơn vị nào khai trước thì dùng — địa chỉ hạ tầng chung của máy chủ).
 * @bizcity-role DEV TRS
 */
export async function loadDevtoolsSources(): Promise<void> {
  const rows = (await sql<{ c: CongCuConfig | null }>`SELECT settings->'cong_cu' AS c FROM tenants WHERE settings ? 'cong_cu' ORDER BY id`.execute(db)).rows;
  const pick = (k: 'lokiUrl' | 'tempoUrl') => rows.map((r) => r.c?.[k]?.trim()).find(Boolean) ?? '';
  sourceOverrides.loki = pick('lokiUrl'); sourceOverrides.tempo = pick('tempoUrl');
}

/**
 * Đường dẫn Grafana dùng thật: khai ở cấu hình đơn vị, chưa khai thì biến môi trường DEVTOOLS_GRAFANA_URL.
 * @bizcity-role DEV TRS
 */
export async function grafanaUrlOf(tenantId: string): Promise<string | null> {
  const c = await congCuOf(db, tenantId);
  const u = (c.grafanaUrl || env.DEVTOOLS_GRAFANA_URL || '').trim().replace(/\/+$/, '');
  return u || null;
}

/**
 * Action `core.system.cong-cu.save` (PUT /api/v1/system/cong-cu): store tool passwords and Grafana/Loki settings in the tenant's `settings.cong_cu`, keeping the self-repair switch; blanks fall back to env.
 * @bizcity-role DEV TRS
 */
export const congCuSaveAction = defineAction({
  id: 'core.system.cong-cu.save', title: 'Lưu cấu hình công cụ & giám sát (mật khẩu công cụ, Grafana / Loki)', tags,
  description: 'Ghi mật khẩu công cụ (xoá hết danh mục, nạp dữ liệu, đổi công thức giá vốn) và đường dẫn, tài khoản các công cụ giám sát vào cấu hình đơn vị. '
    + 'Trống = dùng biến môi trường cũ (nếu có).',
  permission: 'settings:write', effect: 'write', sideEffects: ['settings'], idempotency: 'natural',
  input, output: z.object({ saved: z.boolean() }),
  expose: { http: { method: 'PUT', path: '/api/v1/system/cong-cu' }, mcp: false, ai: 'deny' },
  handler: async (ctx, i) => {
    const tx = ctx.data.tx;
    const truoc = await congCuOf(tx, ctx.tenant.id);
    // Công tắc Tự sửa (tuSua) do màn khác ghi — giữ nguyên khi ghi khối này.
    const moi: CongCuConfig = { ...(truoc.tuSua !== undefined ? { tuSua: truoc.tuSua } : {}), ...(Object.fromEntries(Object.entries(i).filter(([, v]) => v !== undefined && v !== '')) as CongCuConfig) };
    await sql`UPDATE tenants SET settings = jsonb_set(COALESCE(settings, '{}'::jsonb), '{cong_cu}', ${JSON.stringify(moi)}::jsonb, true) WHERE id = ${ctx.tenant.id}`.execute(tx);
    // Nhật ký: ghi tên trường đã đổi (không ghi mật khẩu vào nhật ký).
    const doi = (Object.keys({ ...truoc, ...moi }) as (keyof CongCuConfig)[]).filter((k) => (truoc[k] ?? '') !== (moi[k] ?? ''));
    await writeAudit(tx, { tenantId: ctx.tenant.id, actor: ctx.legacyAuth.actor, action: 'system.cong_cu.save', objectType: 'tenant_settings', objectId: 'cong_cu', after: { changed: doi } });
    // Áp ngay cho Bàn điều tra (giao dịch chưa xong nên không đọc lại CSDL)
    sourceOverrides.loki = moi.lokiUrl ?? ''; sourceOverrides.tempo = moi.tempoUrl ?? '';
    return { saved: true };
  },
});

/**
 * Actions of the tools & monitoring settings screen; currently only `congCuSaveAction`.
 * @bizcity-role DEV TRS
 */
export const CONG_CU_ACTIONS = [congCuSaveAction];

/**
 * Gắn action ghi + hai route đọc; nạp địa chỉ nguồn của Bàn điều tra từ cấu hình đơn vị (lỗi lúc khởi động thì dùng biến môi trường).
 * @bizcity-role DEV RNT
 */
export async function mountCongCuRoutes(app: FastifyInstance): Promise<void> {
  mountActions(app, CONG_CU_ACTIONS);
  // nuot-loi: chưa có cột / CSDL chưa sẵn lúc khởi động — Bàn điều tra vẫn dùng biến môi trường
  void loadDevtoolsSources().catch(() => undefined);
  app.get('/api/v1/system/cong-cu', {
    preHandler: requirePermission('settings:write'),
    schema: { tags, summary: 'Cấu hình công cụ & giám sát (có mật khẩu) + giá trị biến môi trường đang dùng thay khi chưa khai' },
    handler: async (req) => {
      const c = await congCuOf(db, authOf(req).tenantId);
      return ok({ ...c, envDefaults: { grafanaUrl: env.DEVTOOLS_GRAFANA_URL || '', wipeFromEnv: Boolean(process.env.CATALOG_WIPE_PASSWORD), seedFromEnv: Boolean(process.env.PURCHASE_SEED_PASSWORD) } });
    },
  });
  app.get('/api/v1/system/cong-cu/links', {
    preHandler: requireAuthenticated(),
    schema: { tags, summary: 'Đường dẫn giám sát (Grafana / Loki, Prometheus, Alertmanager) — không có mật khẩu' },
    handler: async (req) => {
      const c = await congCuOf(db, authOf(req).tenantId);
      return ok({ grafanaUrl: await grafanaUrlOf(authOf(req).tenantId), prometheusUrl: c.prometheusUrl || null, alertmanagerUrl: c.alertmanagerUrl || null });
    },
  });
}
