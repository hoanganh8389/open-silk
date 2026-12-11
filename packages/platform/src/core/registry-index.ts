// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 08:05 PM Johnny Chu - Chu Hoàng Anh] UAR-02b (ADR-0012 D8, docs/uar/20 §6) — Framework Registry = FACADE CHỈ ĐỌC trên các registry sẵn có:
//   một mô tả chung (RegistryDescriptor), snapshot JSON canonical + digest (vào artifact / lockfile, so diff giữa hai bản), kiểm namespace theo module,
//   action `core.meta.registry`. KHÔNG bảng CSDL, KHÔNG registry thứ hai — nguồn sự thật vẫn là từng registry chuyên biệt (adapter đọc bên dưới).
//   Không nhét hàm, SQL, bí mật, PII vào mô tả: chỉ khoá, chủ, quyền, phạm vi, phụ thuộc.
import { createHash } from 'node:crypto';
import { z } from 'zod';
import { listEntities } from '../entity/entity.js';
import { listScreens } from '../entity/screen.js';
import { listCaches } from '../cache/cache.js';
import { diagnosticOverrides, listDiagnostics } from '../system/diagnostics.js';
import { listActions, defineAction } from './actions.js';
import { listModulePermissions } from './auth.js';
import { listAxes } from './axes.js';
import { listDocumentTypes } from './document-spine.js';
import { listSubscribers } from './events.js';
import { listHooks } from './hooks.js';
import { listItemTypes } from './item-types.js';
import { listItemStepEventTypes } from './item-events.js';
import { listJobDefs } from './jobs.js';
import { registeredModules } from './module-lifecycle.js';
import { unloadedModules } from './module-registry.js';
import { listPorts, portOverrides } from './ports.js';
import { listRoles } from './roles.js';
import { settingsRegistry } from './settings.js';
import { BUILD_VERSION } from './version.js';

/**
 * Ordered list of registry kinds described by the registry facade (module, action, entity, screen, permission, role, document, hook, port, …).
 * @bizcity-role CTR TRS
 */
export const REGISTRY_KINDS = ['module', 'action', 'entity', 'screen', 'permission', 'role', 'document', 'hook', 'subscriber', 'job', 'settings', 'port', 'axis', 'cache', 'diagnostic', 'item-type', 'item-event'] as const;
/**
 * One of the `REGISTRY_KINDS`.
 * @bizcity-role CTR TRS
 */
export type RegistryKind = (typeof REGISTRY_KINDS)[number];

/**
 * Uniform description of one registry entry: kind, key, owner module, version, visibility, dependencies and required permissions.
 * @bizcity-role CTR TRS
 */
export interface RegistryDescriptor {
  kind: RegistryKind;
  /** Khoá trong registry chuyên biệt (mã action, tên thực thể, khoá cài đặt…). */
  key: string;
  /** Module chủ: tiền tố trước dấu chấm đầu (STD-ACT-6) — `core` cho của lõi. */
  ownerModule: string;
  /** Phiên bản module chủ nếu là module đã đăng ký vòng đời, không thì phiên bản lõi. */
  version: string;
  /** public = lộ ra ngoài tiến trình (HTTP / MCP / màn); internal = chỉ trong tiến trình. */
  visibility: 'public' | 'internal';
  dependencies: string[];
  requiredPermissions: string[];
  /** tenant = theo bật / tắt module ở đơn vị; application = cả bản cài. */
  lifecycleScope: 'application' | 'tenant';
}

const ownerOf = (key: string): string => key.split('.')[0] ?? key;
const sortStr = (a: string[]): string[] => [...new Set(a)].sort();

/**
 * Mô tả mọi mục của các registry đang nạp trong tiến trình (thứ tự ổn định: kind theo REGISTRY_KINDS, rồi key).
 * @bizcity-role TRS
 */
export function describeRegistry(opts: { kinds?: readonly RegistryKind[] } = {}): RegistryDescriptor[] {
  const mods = new Map(registeredModules().map((m) => [m.manifest.key, m]));
  const core = BUILD_VERSION.kernel;
  const d = (kind: RegistryKind, key: string, extra: Partial<RegistryDescriptor> = {}): RegistryDescriptor => {
    const owner = extra.ownerModule ?? ownerOf(key);
    const m = mods.get(owner);
    return {
      kind, key, ownerModule: owner, version: m?.manifest.version ?? core, visibility: 'internal',
      dependencies: [], requiredPermissions: [], lifecycleScope: m ? 'tenant' : 'application', ...extra,
    };
  };
  const want = new Set<RegistryKind>(opts.kinds ?? REGISTRY_KINDS);
  const out: RegistryDescriptor[] = [];
  const add = (kind: RegistryKind, f: () => RegistryDescriptor[]) => { if (want.has(kind)) out.push(...f()); };

  add('module', () => [...mods.values()].map((m) => d('module', m.manifest.key, {
    ownerModule: m.manifest.key, dependencies: sortStr(Object.keys(m.requires?.modules ?? {})), lifecycleScope: 'tenant',
  })));
  add('action', () => listActions().map((a) => d('action', a.id, {
    visibility: a.expose?.http || a.expose?.mcp ? 'public' : 'internal',
    requiredPermissions: a.permission === 'public' ? [] : [String(a.permission)],
  })));
  add('entity', () => listEntities().map((e) => d('entity', e.key, { visibility: 'public' })));
  add('screen', () => listScreens().map((s) => d('screen', s.key, { visibility: 'public' })));
  add('permission', () => listModulePermissions().map((p) => d('permission', p.key, { ownerModule: p.module })));
  add('role', () => listRoles().map((r) => d('role', String(r.key), { ownerModule: r.app })));
  add('document', () => listDocumentTypes().map((t) => d('document', t.type)));
  add('hook', () => listHooks().map((h) => d('hook', h.id, { ownerModule: h.module })));
  add('subscriber', () => listSubscribers().map((s) => d('subscriber', s.id, { ownerModule: s.module })));
  add('job', () => listJobDefs().map((j) => d('job', j.id, { ownerModule: j.module })));
  add('settings', () => [...settingsRegistry().keys()].map((k) => d('settings', k)));
  add('port', () => listPorts().map((p) => d('port', p)));
  add('axis', () => listAxes().map((x) => d('axis', x.axis, { ownerModule: 'core' })));
  add('cache', () => listCaches().map((x) => d('cache', x.name)));
  add('diagnostic', () => listDiagnostics().map((x) => d('diagnostic', x.code, { ownerModule: 'core' })));

  // [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 (chủ giao 2026-12-06) — loại vật phẩm + loại sự kiện bước vào facade (UIF-R… ; doc 32 §12 "chạm lane R"). Chỉ khoá / chủ / phiên bản — không trường, không năng lực.
  add('item-type', () => listItemTypes().map((t) => d('item-type', t.def.key, { visibility: 'public' })));
  add('item-event', () => listItemStepEventTypes().map((e) => d('item-event', e, { ownerModule: e.slice(0, e.indexOf('.')), visibility: 'public' })));

  const rank = new Map(REGISTRY_KINDS.map((k, i) => [k, i]));
  // [2026-12-07 12:50 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-09 L-179 — snapshot mô tả cái ĐANG CHẠY: mục của module có mã nhưng Runner không nạp (thực thể / màn / nguồn khai lúc import) bị bỏ.
  //   Trước đây snapshot nêu thực thể + màn của module chưa cài mà không có module / action của nó ⇒ digest phụ thuộc thứ được import, không phải thứ được gắn.
  const skip = unloadedModules();
  return out.filter((x) => x.key && !skip.has(x.ownerModule)).sort((a, b) => (rank.get(a.kind)! - rank.get(b.kind)!) || a.key.localeCompare(b.key));
}

/**
 * JSON canonical (khoá đối tượng sắp xếp) — cùng registry ⇒ cùng chuỗi ⇒ cùng digest.
 * @bizcity-role FND
 */
export function canonicalJson(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonicalJson).join(',')}]`;
  if (v && typeof v === 'object') return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson((v as Record<string, unknown>)[k])}`).join(',')}}`;
  return JSON.stringify(v);
}

/**
 * Snapshot `bizcity_registry_snapshot@1` of the loaded registries: canonical SHA-256 digest, counts per kind and all descriptors.
 * @bizcity-role CTR TRS
 */
export interface RegistrySnapshot { schema: 'bizcity_registry_snapshot@1'; digest: string; counts: Record<string, number>; items: RegistryDescriptor[] }

/**
 * Ảnh chụp registry: đưa vào artifact / lockfile (`registry` = digest), so hai bản bằng diffRegistry.
 * @bizcity-role TRS
 */
export function registrySnapshot(opts: { kinds?: readonly RegistryKind[] } = {}): RegistrySnapshot {
  const items = describeRegistry(opts);
  const counts: Record<string, number> = {};
  for (const i of items) counts[i.kind] = (counts[i.kind] ?? 0) + 1;
  return { schema: 'bizcity_registry_snapshot@1', digest: `sha256:${createHash('sha256').update(canonicalJson(items)).digest('hex')}`, counts, items };
}

/**
 * Khác nhau giữa hai ảnh chụp: thêm / bớt / đổi (theo kind + key).
 * @bizcity-role TRS
 */
export function diffRegistry(a: RegistrySnapshot, b: RegistrySnapshot): { added: string[]; removed: string[]; changed: string[] } {
  const idx = (s: RegistrySnapshot) => new Map(s.items.map((i) => [`${i.kind}:${i.key}`, canonicalJson(i)]));
  const A = idx(a), B = idx(b);
  return {
    added: [...B.keys()].filter((k) => !A.has(k)).sort(),
    removed: [...A.keys()].filter((k) => !B.has(k)).sort(),
    changed: [...B.keys()].filter((k) => A.has(k) && A.get(k) !== B.get(k)).sort(),
  };
}

/**
 * Kiểm namespace (UAR-AT-08 phần lõi làm được không cần sửa từng registry): action / hook mang tiền tố của một module ĐÃ ĐĂNG KÝ nhưng không
 * nằm trong khai báo của module đó ⇒ có người đăng ký hộ vào namespace của module khác (khi module tắt, cổng sẽ chặn nhầm / không chặn đúng).
 * Trả danh sách phát hiện (rỗng = sạch); Runner quyết định chặn hay cảnh báo.
 * @bizcity-role TRS GRD
 */
export function checkRegistry(): string[] {
  const out: string[] = [];
  const mods = new Map(registeredModules().map((m) => [m.manifest.key, m as { actions?: readonly { id: string }[] }]));
  for (const a of listActions()) {
    const m = mods.get(ownerOf(a.id));
    if (m && m.actions && !m.actions.some((x) => x.id === a.id)) out.push(`UAR_REGISTRY_FOREIGN action ${a.id}: prefix of module "${ownerOf(a.id)}" but not declared by it`);
  }
  for (const [key, m] of mods) for (const x of m.actions ?? []) {
    if (!listActions().some((a) => a.id === x.id)) out.push(`UAR_REGISTRY_UNMOUNTED action ${x.id}: declared by module "${key}" but not registered`);
  }
  // [2026-12-06 08:10 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 — hai registry còn THAY (không ném) khi trùng khoá: cổng (providePort) và phép kiểm (registerDiagnostics).
  //   Thay mà không khai lý do (replaces) ⇒ UAR_REGISTRY_COLLISION. Các registry khác ném ngay lúc đăng ký (khác đối tượng cùng khoá).
  for (const o of portOverrides()) if (!o.reason) out.push(`UAR_REGISTRY_COLLISION port ${o.port}: provided again by a different provider without { replaces }`);
  for (const o of diagnosticOverrides()) if (!o.reason) out.push(`UAR_REGISTRY_COLLISION diagnostic ${o.code}: "${o.title}" replaced "${o.replacedTitle}" without replaces`);
  return [...new Set(out)].sort();
}

const Desc = z.object({
  kind: z.enum(REGISTRY_KINDS), key: z.string(), ownerModule: z.string(), version: z.string(), visibility: z.enum(['public', 'internal']),
  dependencies: z.array(z.string()), requiredPermissions: z.array(z.string()), lifecycleScope: z.enum(['application', 'tenant']),
});

/**
 * `core.meta.registry` — GET /api/v1/meta/registry. Quyền devtools:read (D019-3: chủ đơn vị + vai developer; không khoá API, không AI) — mô tả không có bí mật
 * nhưng lộ hình dạng hệ thống. Lọc theo kind bằng `?kinds=action,entity`.
 * @bizcity-role TRS
 */
export const registryMetaAction = defineAction({
  id: 'core.meta.registry', title: 'Sổ năng lực (registry)', permission: 'devtools:read', effect: 'read', idempotency: 'natural',
  input: z.object({ kinds: z.string().regex(/^[a-z,]*$/).optional() }),
  output: z.object({ schema: z.literal('bizcity_registry_snapshot@1'), digest: z.string(), counts: z.record(z.string(), z.number()), items: z.array(Desc), findings: z.array(z.string()) }),
  expose: { http: { method: 'GET', path: '/api/v1/meta/registry' }, mcp: false, ai: 'deny' },
  async handler(_ctx, { kinds }) {
    const want = kinds ? kinds.split(',').filter((k): k is RegistryKind => (REGISTRY_KINDS as readonly string[]).includes(k)) : undefined;
    return { ...registrySnapshot({ kinds: want }), findings: checkRegistry() };
  },
});
