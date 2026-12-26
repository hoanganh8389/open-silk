// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-11-29 03:25 PM Johnny Chu - Chu Hoàng Anh] S005-CC-1 (ADR-0002, PHASE-005 · 35 §4) — khung Common Catalog Modules: MỘT module `catalog` (khớp khoá thực thể
//   `catalog.<tên>` mà CSDL lõi 0008 / 0009 nhận) gồm các MODULE CON, mỗi module con:
//     - một nguồn migration riêng `catalog-<tên>` (dải 09xx), chỉ chạy ở instance chọn module con đó (`catalogMigrationSources`);
//     - bật / tắt theo đơn vị bằng `tenant_modules` khoá `catalog-<tên>` (không có dòng = bật, như mọi module);
//     - ghi qua service viết một lần ở đây (lớp master), sau CỔNG: module con đang bật ở đơn vị + chủ dữ liệu trục là instance này (data_authority).
//   Instance chọn module con bằng `catalogModule({ instance, parts })`; phụ thuộc giữa module con kiểm lúc nạp (item cần uom + category …).
import { fileURLToPath } from 'node:url';
import type { Kysely } from 'kysely';
import { defineAxis, defineModule, CORE_VERSION, type ModuleDef, type AnyActionDef } from '@bizcity/module-sdk';
import { registerModulePermissions, type Permission } from '@bizcity/platform/core/auth';
import { Errors } from '@bizcity/platform/core/errors';
import { dataAuthority } from '@bizcity/platform/core/master-data';
import { instanceOrUndefined } from '@bizcity/platform/core/instance';
import { disabledModules } from '@bizcity/platform/core/module-registry';
import type { MigrationSource } from '@bizcity/platform/db/migrate';

/** Khoá module của gói (trùng phần trước dấu chấm của khoá thực thể). */
export const CATALOG_KEY = 'catalog';
/** Quyền danh mục chung — trung lập ngành, không phải quyền / vai kế toán (kế toán không cài gói này). */
// [2026-12-26 09:06 PM Johnny Chu - Chu Hoàng Anh] LANES 141 — kiem-ranh-gioi R-VAI miễn hai quyền này trong gói catalog; bỏ chú thích bỏ qua theo dòng.
export const CATALOG_READ: Permission = 'catalog:read';
export const CATALOG_WRITE: Permission = 'catalog:write';

/** Bảy module con theo PHASE-005 · 35 §4 và phụ thuộc giữa chúng. `built` = đã có trong gói. */
export const CATALOG_PLAN: Readonly<Record<string, { label: string; requires: readonly string[] }>> = {
  // [2026-11-29 03:39 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — ĐVT đi theo mặt hàng như product_units của kế toán: mặt hàng giữ ĐVT gốc (tỷ lệ 1), uom giữ ĐVT quy đổi ⇒ uom cần item (đảo chiều so với 35 §4 bản đầu)
  category: { label: 'Phân loại', requires: [] },
  item: { label: 'Mặt hàng', requires: ['category'] },
  uom: { label: 'Đơn vị quy đổi', requires: ['item'] },
  organization: { label: 'Cây đơn vị', requires: [] },
  warehouse: { label: 'Kho', requires: ['organization'] },
  partner: { label: 'Đối tác', requires: [] },
  location: { label: 'Vị trí trong kho', requires: ['warehouse'] },
};

/** Một module con đã có mã. */
export interface CatalogPart {
  part: string;
  /** Trục chủ dữ liệu (data_authority.axis) — khớp tên trục của feed kế toán. */
  axis: string;
  migrations: string;
  entities: readonly { key: string }[];
  actions: readonly AnyActionDef[];
  screens: readonly { key: string }[];
}
const parts = new Map<string, CatalogPart>();
/** Gói tự gọi khi nạp một module con (index.ts). */
export function registerCatalogPart(p: CatalogPart): void {
  if (!CATALOG_PLAN[p.part]) throw new Error(`catalog: module con "${p.part}" không có trong kế hoạch (PHASE-005 · 35 §4)`);
  if (parts.has(p.part)) throw new Error(`catalog: module con "${p.part}" nạp hai lần`);
  parts.set(p.part, p);
}
export const builtCatalogParts = (): string[] => [...parts.keys()].sort();
/** Thư mục migration của một module con, tính từ dist/ của gói. */
export const partMigrations = (dir: string): string => fileURLToPath(new URL(`../migrations/${dir}/`, import.meta.url));

// [2026-11-29 03:39 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — tham chiếu giữa module con (MD-5): module con dùng một bản ghi của module khác khai bộ đếm ở đây;
//   ngừng / lưu trữ bản ghi bị dùng ⇒ CONFLICT nêu chỗ dùng. Chỉ đếm module con instance ĐÃ CHỌN (bảng của module con chưa chọn không có).
type RefCheck = (tx: unknown, tenantId: string, id: string) => Promise<string | null>;
const refs = new Map<string, { part: string; check: RefCheck }[]>();
/** Module con `part` khai: bản ghi trục `axis` đang được nó dùng thì trả câu "đang dùng ở …", không thì null. */
export function registerCatalogReference(axis: string, part: string, check: RefCheck): void {
  refs.set(axis, [...(refs.get(axis) ?? []).filter((r) => r.part !== part), { part, check }]);
}
/** Ném CONFLICT (reason IN_USE) nếu bản ghi đang được module con khác dùng. */
export async function assertNotReferenced(tx: unknown, tenantId: string, axis: string, id: string): Promise<void> {
  for (const r of refs.get(axis) ?? []) {
    if (!enabledParts.has(r.part)) continue;
    const used = await r.check(tx, tenantId, id);
    if (used) throw Errors.conflict(`Đang dùng ở ${used} — ngừng / chuyển chỗ dùng trước`, { reason: 'IN_USE', part: r.part });
  }
}

/** Thứ tự module con theo phụ thuộc (phụ thuộc trước). Thiếu phụ thuộc / chưa có mã ⇒ lỗi nêu tên. */
export function resolveCatalogParts(wanted: readonly string[]): CatalogPart[] {
  const bad: string[] = [];
  const set = new Set(wanted);
  for (const w of set) {
    const plan = CATALOG_PLAN[w];
    if (!plan) { bad.push(`"${w}" không phải module con của catalog (có: ${Object.keys(CATALOG_PLAN).join(', ')})`); continue; }
    if (!parts.has(w)) bad.push(`module con "${w}" chưa có mã trong bản ${CORE_VERSION} (đã có: ${builtCatalogParts().join(', ') || 'chưa có'})`);
    for (const d of plan.requires) if (!set.has(d)) bad.push(`"${w}" cần module con "${d}" — thêm vào parts`);
  }
  if (!set.size) bad.push('chọn ít nhất một module con');
  if (bad.length) throw new Error(`catalog: ${bad.join('; ')}`);
  const out: CatalogPart[] = []; const seen = new Set<string>();
  const visit = (k: string) => { if (seen.has(k)) return; seen.add(k); for (const d of CATALOG_PLAN[k]!.requires) visit(d); out.push(parts.get(k)!); };
  for (const k of [...set].sort()) visit(k);
  return out;
}

/** Nguồn migration cho các module con đã chọn — app nối vào `runMigrations({ sources: [lõi, …catalog, app] })`. */
// [2026-11-29 03:49 PM Johnny Chu - Chu Hoàng Anh] S005-CC-3 — nguồn nền catalog-core (lịch sử mã của trục khoá bằng mã) luôn đứng đầu, đi kèm mọi lựa chọn
const sourcesOf = (chosen: readonly CatalogPart[]): MigrationSource[] =>
  [{ name: 'catalog-core', dir: partMigrations('core') }, ...chosen.map((p) => ({ name: `catalog-${p.part}`, dir: p.migrations }))];
export const catalogMigrationSources = (wanted: readonly string[]): MigrationSource[] => sourcesOf(resolveCatalogParts(wanted));

let instance: string | undefined;
let enabledParts = new Set<string>();

/**
 * Bật Common Catalog cho instance này: chọn module con, khai instance (chủ dữ liệu khi chạy độc lập). Trả ModuleDef (module-sdk) để app đưa vào
 * danh sách module + nguồn migration. Gọi một lần lúc khởi động; gọi lại thay cấu hình (test).
 */
// [2026-11-30 08:36 PM Johnny Chu - Chu Hoàng Anh] S002-0 — `instance` bỏ trống ⇒ mã bản cài của lõi (BIZCITY_INSTANCE / configureInstance): một mã cho chủ dữ liệu và giao nhận
// [2026-12-16 12:58 PM Johnny Chu - Chu Hoàng Anh] UIU-08 — module có `dir` = thư mục gói đã cài: installModules băm được mã (trước thiếu ⇒ "thiếu băm thư mục mã", app trên UAR không cài được catalog; pilot Starter)
/** Thư mục gốc của gói (`dist/` + `migrations/`): phần mã được băm khi cài module `catalog`. */
export const CATALOG_PACKAGE_DIR = fileURLToPath(new URL('../', import.meta.url));

export function catalogModule(opts: { instance?: string; parts: readonly string[] }): { module: ModuleDef & { dir: string }; sources: MigrationSource[]; parts: string[] } {
  const id = opts.instance?.trim() || instanceOrUndefined();
  if (!id) throw new Error('catalog: cần mã bản cài (truyền instance, hoặc đặt BIZCITY_INSTANCE / configureInstance()) — ghi vào data_authority khi chạy độc lập');
  const chosen = resolveCatalogParts(opts.parts);
  instance = id;
  enabledParts = new Set(chosen.map((p) => p.part));
  registerModulePermissions(CATALOG_KEY, [
    { key: CATALOG_READ, label: 'Xem danh mục chung', roles: ['owner', 'staff', 'viewer'] },
    { key: CATALOG_WRITE, label: 'Sửa danh mục chung', roles: ['owner'] },
  ]);
  const actions = chosen.flatMap((p) => [...p.actions]);
  const module = defineModule({
    manifest: {
      contract: 'bizcity_module@1', id: 'bizcity.catalog', key: CATALOG_KEY, kind: 'module', version: CORE_VERSION, label: 'Danh mục chung',
      requires: { capabilities: [] }, actions: actions.map((a) => a.id),
    },
    actions, entities: chosen.flatMap((p) => [...p.entities]), screens: chosen.flatMap((p) => [...p.screens]),
    permissions: [CATALOG_READ, CATALOG_WRITE], requires: { core: `~${CORE_VERSION}` },
  });
  return { module: { ...module, dir: CATALOG_PACKAGE_DIR }, sources: sourcesOf(chosen), parts: chosen.map((p) => p.part) };
}

// [2026-11-29 03:39 PM Johnny Chu - Chu Hoàng Anh] S005-CC-2 — module con khác hỏi trước khi đọc bảng của một module con (bảng chỉ có khi instance chọn)
export const isCatalogPartEnabled = (part: string): boolean => enabledParts.has(part);
/** Chỉ cho test: quên cấu hình. */
export const resetCatalog = (): void => { instance = undefined; enabledParts = new Set(); };

/**
 * Cổng của mọi thao tác module con. Đọc: module con được instance chọn + đang bật ở đơn vị. Ghi: thêm — ghi nhận chủ `local` cho trục nếu chưa có chủ
 * (chạy độc lập), rồi `assertWritable` (trục đang chuyển chủ / là bản chiếu / chủ khác ⇒ CONFLICT, nội dung gửi đề xuất).
 */
export async function catalogGate(tx: unknown, tenantId: string, part: string, axis: string, mode: 'read' | 'write'): Promise<void> {
  const moduleKey = `catalog-${part}`;
  if (!instance || !enabledParts.has(part)) throw Errors.moduleDisabled(moduleKey);
  const off = await disabledModules(tenantId, tx as never);
  if (off.has(CATALOG_KEY) || off.has(moduleKey)) throw Errors.moduleDisabled(moduleKey);
  if (mode === 'read') return;
  await dataAuthority.ensureLocal(tx as never, tenantId, axis, instance);
  await dataAuthority.assertWritable(tx as never, tenantId, axis, instance);
}

// [2026-12-01 08:35 PM Johnny Chu - Chu Hoàng Anh] S004-DM-4a — khai trục dữ liệu chủ của từng module con (defineAxis): màn Chủ dữ liệu biết tên trục, entityType,
//   tiền tố sự kiện và đọc được bản ghi (id, mã, loại, tên) để đề xuất ánh xạ khi chuyển chủ. Đọc qua cổng catalogGate (module con phải bật); phân trang theo id
//   đúng kiểu cột (ULID text / bigint). Dùng bộ dựng truy vấn — không ghép SQL thô.
export function defineCatalogAxis(x: { axis: string; part: string; label: string; key: string; table: string; entityType: string; kindColumn?: string; idType: 'text' | 'bigint' }) {
  const t = (tx: unknown) => tx as Kysely<any>;
  return defineAxis({
    axis: x.axis, label: x.label, module: CATALOG_KEY, entityType: x.entityType, eventPrefix: `${x.key}.`,
    async records(tx, tenantId, { cursor, limit }) {
      await catalogGate(tx, tenantId, x.part, x.axis, 'read');
      let q = t(tx).selectFrom(x.table).select(['id', 'code', 'name', ...(x.kindColumn ? [x.kindColumn] : [])]).where('tenant_id', '=', tenantId);
      if (cursor !== null) {
        if (x.idType === 'bigint' && !/^\d{1,19}$/.test(cursor)) throw Errors.validation('cursor sai khuôn', { field: 'cursor' });
        q = q.where('id', '>', cursor);
      }
      const rows = (await q.orderBy('id').limit(limit + 1).execute()) as Record<string, unknown>[];
      const page = rows.slice(0, limit);
      return {
        items: page.map((r) => ({ id: String(r.id), code: String(r.code), kind: x.kindColumn ? (r[x.kindColumn] == null ? null : String(r[x.kindColumn])) : null, name: String(r.name) })),
        nextCursor: rows.length > limit ? String(page[page.length - 1]!.id) : null,
      };
    },
    async count(tx, tenantId) {
      if (!enabledParts.has(x.part)) return 0;
      const r = (await t(tx).selectFrom(x.table).select((eb) => eb.fn.countAll<string>().as('n')).where('tenant_id', '=', tenantId).executeTakeFirst()) as { n: string } | undefined;
      return Number(r?.n ?? 0);
    },
  });
}
