// @bizcity-layer P permissions
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-08 07:09 PM Johnny Chu - Chu Hoàng Anh] S046-12 — lượt A app mỏng: người đang mở phần mềm theo (site, đơn vị), rút nguyên từ open-ketoan (modules/system/presence.ts, R-SITE-6)
/**
 * NGƯỜI DÙNG ĐANG ONLINE — mỗi tab đang mở (và đang hiện) báo về ~1 phút / lần:
 *   POST /api/v1/presence/ping { deviceId, tabId, path, screen, leave? }
 * deviceId: mã riêng của TRÌNH DUYỆT — nhiều tab cùng máy = 1 thiết bị; đếm theo THIẾT BỊ để tài khoản dùng chung vẫn ra đúng số người thật.
 * Online = có tab báo trong PRESENCE_ONLINE_MS gần nhất; tab đóng / ẩn thì gửi leave (hoặc tự hết hạn).
 *
 *   GET /api/v1/presence   mọi người đăng nhập: số thiết bị online, số tài khoản, số tab, đã vào hôm nay;
 *                          người có quyền users:write xem thêm danh sách theo tài khoản → từng thiết bị.
 *
 * Lưu trong bộ nhớ tiến trình (một tiến trình API): khởi động lại thì danh sách tự đầy lại sau ~1 phút. Không ghi CSDL, không lưu IP;
 * chỉ giữ tên trình duyệt / hệ điều hành rút từ User-Agent. Khoá API không tính. App gắn: mountPresenceRoutes(app) — lõi không tự mở đường.
 */
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { authOf, requireAuthenticated } from './auth.js';
import { ok } from './http.js';
import { todayVN } from './date-rules.js';
import { siteScopedKey } from '../db/site.js';

/**
 * 2,5 phút: tab báo mỗi 60 giây, lỡ một nhịp vẫn còn online.
 * @bizcity-role UIX
 */
export const PRESENCE_ONLINE_MS = 150_000;
interface Tab { path: string; screen: string; seen: number }
interface Device { agent: string; since: number; tabs: Map<string, Tab> }
interface UserPresence { name: string; role: string | null; devices: Map<string, Device> }

const tenants = new Map<string, Map<string, UserPresence>>();
/** Đã vào trong ngày (giờ Việt Nam): tài khoản + thiết bị. */
const today = new Map<string, { day: string; users: Set<string>; devices: Set<string> }>();

/**
 * "Chrome · Windows", "Safari · iPhone"… — chỉ để phân biệt các máy dùng chung tài khoản.
 * @bizcity-role UIX FND
 */
export function agentLabel(ua: string): string {
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Mac OS X|Macintosh/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  const br = /Edg\//.test(ua) ? 'Edge' : /OPR\/|Opera/.test(ua) ? 'Opera' : /coc_coc|CocCoc/i.test(ua) ? 'Cốc Cốc' : /Firefox\//.test(ua) ? 'Firefox' : /Chrome\//.test(ua) ? 'Chrome' : /Safari\//.test(ua) ? 'Safari' : '';
  return [br, os].filter(Boolean).join(' · ') || 'Trình duyệt khác';
}

function sweep(users: Map<string, UserPresence>, now: number) {
  for (const [id, u] of users) {
    for (const [did, d] of u.devices) {
      for (const [tid, t] of d.tabs) if (now - t.seen > PRESENCE_ONLINE_MS) d.tabs.delete(tid);
      if (!d.tabs.size) u.devices.delete(did);
    }
    if (!u.devices.size) users.delete(id);
  }
}

/**
 * Presence ping from one browser tab: device id, tab id, current path and screen, and whether the tab is leaving.
 * @bizcity-role CTR UIX
 */
export interface PresenceTab { deviceId: string; tabId: string; path: string; screen: string; leave?: boolean }

/**
 * Record a presence ping for a user's tab in the in-memory, site-scoped presence map (removing it on `leave`) and update today's counters.
 * @bizcity-role UIX
 */
export function touchPresence(tenantId: string, actor: string, name: string, role: string | null, agent: string, tab: PresenceTab, now = Date.now()): void {
  const key = siteScopedKey(tenantId);
  let users = tenants.get(key);
  if (!users) { users = new Map(); tenants.set(key, users); }
  sweep(users, now);
  // Trình duyệt cũ chưa gửi deviceId: coi mỗi tab là một thiết bị (không gộp nhầm nhiều máy).
  const deviceId = tab.deviceId || `tab:${tab.tabId}`;
  let u = users.get(actor);
  if (tab.leave) {
    const d = u?.devices.get(deviceId);
    d?.tabs.delete(tab.tabId);
    if (u && d && !d.tabs.size) u.devices.delete(deviceId);
    if (u && !u.devices.size) users.delete(actor);
    return;
  }
  if (!u) { u = { name, role, devices: new Map() }; users.set(actor, u); }
  u.name = name; u.role = role;
  let d = u.devices.get(deviceId);
  if (!d) { d = { agent, since: now, tabs: new Map() }; u.devices.set(deviceId, d); }
  d.agent = agent;
  d.tabs.set(tab.tabId, { path: tab.path, screen: tab.screen, seen: now });
  const day = todayVN(new Date(now));
  let t = today.get(key);
  if (!t || t.day !== day) { t = { day, users: new Set(), devices: new Set() }; today.set(key, t); }
  t.users.add(actor);
  t.devices.add(`${actor}|${deviceId}`);
}

/**
 * Return the tenant's in-memory presence summary (online devices, accounts, tabs, today's counts) and, when `withList`, the per-user device list.
 * @bizcity-role UIX TRS
 */
export function readPresence(tenantId: string, withList: boolean, now = Date.now()) {
  const key = siteScopedKey(tenantId);
  const users = tenants.get(key) ?? new Map<string, UserPresence>();
  sweep(users, now);
  const all = [...users.values()];
  const devices = all.reduce((s, u) => s + u.devices.size, 0);
  const t = today.get(key);
  const fresh = t && t.day === todayVN(new Date(now));
  const list = withList ? all.map((u) => ({
    name: u.name, role: u.role,
    devices: [...u.devices.values()].map((d) => {
      const last = [...d.tabs.values()].sort((a, b) => b.seen - a.seen)[0]!;
      return { agent: d.agent, since: new Date(d.since).toISOString(), lastSeen: new Date(last.seen).toISOString(), screen: last.screen, path: last.path, tabs: d.tabs.size };
    }).sort((a, b) => a.since.localeCompare(b.since)),
  })).sort((a, b) => b.devices.length - a.devices.length || a.name.localeCompare(b.name, 'vi')) : undefined;
  return {
    /** Số hiện trên thanh trên cùng = số THIẾT BỊ đang online. */
    online: devices, devices, accounts: users.size,
    tabs: all.reduce((s, u) => s + [...u.devices.values()].reduce((x, d) => x + d.tabs.size, 0), 0),
    today: fresh ? t.devices.size : devices, todayAccounts: fresh ? t.users.size : users.size,
    users: list,
  };
}

/**
 * Chỉ để test: xoá mọi trạng thái online.
 * @bizcity-role TST
 */
export function _resetPresence(): void { tenants.clear(); today.clear(); }

/**
 * Mount the authenticated presence routes, including `POST /api/v1/presence/ping` that open tabs call about once a minute to report they are online.
 * @bizcity-role UIX
 */
export async function mountPresenceRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<ZodTypeProvider>();
  // @bizcity-route: nhịp "đang online" mỗi phút — không phải thao tác nghiệp vụ
  r.post('/api/v1/presence/ping', {
    preHandler: requireAuthenticated(),
    schema: {
      tags: ['Hệ thống'], summary: 'Tab đang mở báo còn online (≈1 phút / lần); deviceId = mã trình duyệt (đếm theo thiết bị); leave = tab đóng / ẩn',
      body: z.object({ deviceId: z.string().max(64).default(''), tabId: z.string().min(1).max(64), path: z.string().max(300).default(''), screen: z.string().max(200).default(''), leave: z.boolean().default(false) }),
    },
    handler: async (req) => {
      const a = authOf(req);
      if (a.kind === 'user') touchPresence(a.tenantId, a.actor, a.actorName, a.role, agentLabel(String(req.headers['user-agent'] ?? '')), req.body);
      return ok(readPresence(a.tenantId, false));
    },
  });
  r.get('/api/v1/presence', {
    preHandler: requireAuthenticated(),
    schema: { tags: ['Hệ thống'], summary: 'Thiết bị / tài khoản đang online, số tab, đã vào hôm nay; danh sách theo tài khoản → thiết bị cho người có quyền quản trị người dùng' },
    handler: async (req) => {
      const a = authOf(req);
      return ok(readPresence(a.tenantId, a.permissions.has('users:write')));
    },
  });
}
