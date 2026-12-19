// @bizcity-layer P module-sdk
// [2026-12-11 11:39 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-29 02:28 PM Johnny Chu - Chu Hoàng Anh] S005-ML-1 — rút nguyên văn từ open-ketoan packages/module-sdk/src/web.ts @ 0237a4d (R-CORE-10, đường A).
// [2026-11-02 06:20 PM Johnny Chu - Chu Hoàng Anh] PHASE-011 — 3.18 (ADR-0015 Q5): @bizcity/module-sdk/web — defineWebModule, kiểu menu / màn / slot của module phía giao diện; kiểm khai báo ngay lúc nạp
/**
 * @bizcity/module-sdk/web (ADR-0015 Q5; BIZCITY-EXTENSION §3). Phần GIAO DIỆN của một module: menu, màn, slot. Một gói danh
 * tính với SDK máy chủ; thành phần giao diện (bảng, form…) lấy ở @bizcity/ui-kit. Không phụ thuộc React: `C` là kiểu thành
 * phần của khung giao diện (React component ở apps/web).
 *
 *   defineWebModule({ key, label, menu, routes, slots })   kiểm ngay lúc nạp:
 *     - key đúng khuôn manifest; label không trống;
 *     - đường dẫn màn và menu nằm dưới `/app/<key>/` (EXTENSION §3) — module không chiếm đường dẫn của Core / module khác;
 *     - slot chỉ trong danh sách đóng WEB_SLOTS (STD-EXT-1);
 *     - quyền (permission) dạng `<module|core>:<việc>`.
 * Web nạp module theo danh sách này ở PR-6 (launcher, trang Phân hệ).
 */

/**
 * Điểm cắm giao diện (BIZCITY-EXTENSION §3) — danh sách đóng.
 * @bizcity-role UIX CTR
 */
export const WEB_SLOTS = ['partner.detail.tab', 'product.detail.tab', 'document.detail.panel', 'dashboard.widget', 'ledger.drilldown.source'] as const;
/**
 * Name of a web extension point; one of `WEB_SLOTS`.
 * @bizcity-role UIX CTR
 */
export type WebSlot = (typeof WEB_SLOTS)[number];

/**
 * A menu entry of a module's web part: label, path under `/app/<key>/`, optional permission and child entries.
 * @bizcity-role UIX
 */
export interface WebMenuItem {
  key: string;
  label: string;
  /** Dưới `/app/<key>/`; mục cha có thể để trống. */
  path?: string;
  /** Mã chức năng hiển thị cạnh tên (vd "HD01"). */
  code?: string;
  /** [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — khoá dịch của nhãn: `<khoá module>:<khoá chữ>` khai ở `messages` của defineModule; khung giao diện dịch, thiếu bản dịch ⇒ `label`. (đóng góp) */
  labelKey?: string;
  permission?: string;
  children?: WebMenuItem[];
}

/**
 * A screen route of a module: path under `/app/<key>/`, the component, and an optional permission.
 * @bizcity-role UIX
 */
export interface WebRoute<C> { path: string; component: C; permission?: string }
// [2026-11-02 10:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W4 (G5): nhãn thẻ (tab) + props mỗi điểm cắm nhận
/**
 * Props khung giao diện truyền vào thành phần của slot:
 *   partner.detail.tab      { code, name }   thẻ trong hồ sơ khách hàng (đối tượng đã lưu)
 *   product.detail.tab      { sku, name }    thẻ trong form mặt hàng (chưa vẽ)
 *   dashboard.widget        {}               ô trên trang Tổng quan
 *   document.detail.panel   { docRef }       (chưa vẽ)
 *   ledger.drilldown.source { docKey }       (chưa vẽ)
 * @bizcity-role UIX CTR
 */
export interface SlotProps {
  'partner.detail.tab': { code: string; name: string };
  'product.detail.tab': { sku: string; name: string };
  'dashboard.widget': Record<string, never>;
  'document.detail.panel': { docRef: string };
  'ledger.drilldown.source': { docKey: string };
}
/**
 * A component that a module plugs into a web slot, with an optional permission and tab label.
 * @bizcity-role UIX
 */
export interface WebSlotDef<C> { slot: WebSlot; component: C; permission?: string; /** Nhãn thẻ / tiêu đề ô (mặc định nhãn module). */ label?: string }

/**
 * The web part of a module: key, label, menu, routes and slots, as checked by `defineWebModule`.
 * @bizcity-role UIX CTR
 */
export interface WebModuleDef<C = unknown> {
  key: string;
  label: string;
  menu?: WebMenuItem[];
  routes?: WebRoute<C>[];
  slots?: WebSlotDef<C>[];
}

const KEY_RE = /^[a-z][a-z0-9-]{1,31}$/;
const PERM_RE = /^[a-z][a-z0-9-]*:[a-z][a-z0-9-]*$/;

/**
 * Declare the web part of a module and check it at load time: key format, paths under `/app/<key>/`, slots from the closed list and permission format. Throws listing every problem found.
 * @bizcity-role UIX GRD
 */
export function defineWebModule<C>(def: WebModuleDef<C>): Readonly<WebModuleDef<C>> {
  const bad: string[] = [];
  if (!KEY_RE.test(def.key)) bad.push(`key "${def.key}" sai khuôn`);
  if (!def.label?.trim()) bad.push('thiếu label');
  const base = `/app/${def.key}/`;
  // [2026-11-02 09:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W2: nhận cả trang chủ /app/<key> (manifest mẫu hop-dong đặt menu ở đó)
  const checkPath = (where: string, p?: string) => { if (p !== undefined && p !== base.slice(0, -1) && !p.startsWith(base)) bad.push(`${where} "${p}" phải nằm dưới ${base} (hoặc là trang chủ ${base.slice(0, -1)})`); };
  const checkPerm = (where: string, p?: string) => { if (p !== undefined && !PERM_RE.test(p)) bad.push(`${where}: quyền "${p}" sai khuôn <module>:<việc>`); };
  // [2026-12-19 01:09 AM Võ Hoàng] PHASE-008 VFER-019 — labelKey của menu phải thuộc vùng tên của chính module (đóng góp)
  const checkLabelKey = (where: string, k?: string) => { if (k !== undefined && !new RegExp(`^${def.key}:[a-z][a-z0-9_]*(\\.[a-z0-9_]+)*$`).test(k)) bad.push(`${where}: labelKey "${k}" phải dạng ${def.key}:<khoá chữ>`); };
  const walk = (items: WebMenuItem[] = []) => {
    for (const m of items) { checkPath(`menu ${m.key}`, m.path); checkPerm(`menu ${m.key}`, m.permission); checkLabelKey(`menu ${m.key}`, m.labelKey); walk(m.children); }
  };
  walk(def.menu);
  for (const r of def.routes ?? []) { checkPath('route', r.path); checkPerm(`route ${r.path}`, r.permission); }
  for (const s of def.slots ?? []) {
    if (!(WEB_SLOTS as readonly string[]).includes(s.slot)) bad.push(`slot "${s.slot}" không có trong danh sách (${WEB_SLOTS.join(', ')})`);
    checkPerm(`slot ${s.slot}`, s.permission);
  }
  if (bad.length) throw new Error(`defineWebModule(${def.key}): ${bad.join('; ')}`);
  return Object.freeze({ ...def });
}

// [2026-11-02 09:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-014 — W2: webModuleParts — khung giao diện dựng mục Tổng quan, nhóm menu, route từ một web module (thuần, không React)
/**
 * Phần trình bày manifest khai (`ui`: biểu tượng lucide, màu, thứ tự) + mô tả.
 * @bizcity-role UIX
 */
export interface WebModuleUi { description?: string; icon?: string; color?: string; order?: number }

/**
 * What the web shell builds from a web module: its overview entry, its menu group and its routes.
 * @bizcity-role UIX
 */
export interface WebModuleParts<C> {
  /** Mục ở trang Tổng quan / thanh phân hệ (khớp ModuleMeta + groups của khung giao diện). */
  meta: { key: string; label: string; description: string; icon: string; color: string; order: number; groups: string[] };
  /** Một nhóm menu của module: khoá `mod-<key>`, mục con là menu module khai. */
  group: { key: string; label: string; children: WebMenuItem[] };
  routes: WebRoute<C>[];
}

/**
 * Build the overview entry, menu group and routes of a web module (pure function, no React).
 * @bizcity-role UIX
 */
export function webModuleParts<C>(def: WebModuleDef<C>, ui: WebModuleUi = {}): WebModuleParts<C> {
  const group = `mod-${def.key}`;
  return {
    meta: { key: def.key, label: def.label, description: ui.description ?? '', icon: ui.icon ?? 'Puzzle', color: ui.color ?? '#475569', order: ui.order ?? 60, groups: [group] },
    group: { key: group, label: def.label, children: def.menu ?? [] },
    routes: def.routes ?? [],
  };
}
