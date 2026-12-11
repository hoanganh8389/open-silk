// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 07:26 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 — Universal Item Framework (bizcity_item_lifecycle@1 1.0.0, open-platform docs/standard/BIZCITY-ITEM-LIFECYCLE-v1.md):
//   hình trên dây của LOẠI vật phẩm (item type), sổ năng lực, hồ sơ vòng đời vàng, và phép kiểm một loại theo hồ sơ vàng.
//   Cùng luật với bộ kiểm của open-platform (tools/item-lifecycle-check.mjs, SC-UIF-2 / SC-UIF-4); khác ở chỗ chạy TRONG lõi lúc đăng ký loại.
//   Hồ sơ vàng nằm ở item-lifecycle-golden.ts (tệp sinh từ open-platform, tools/uif-sync-golden.mjs) — lõi không tự đặt nội dung hồ sơ.
//   R-STD-UIF-4: loại mới = tổ hợp năng lực + chuyển ĐÃ đăng ký; không SQL, không bút toán, không mã chạy trong khai báo (schema `.strict()`).
import { z } from 'zod';
import { DOC_LINK_ROLES } from './doc-refs.js';

/**
 * Groups of item lifecycle capabilities: buy and receive, stock and movement, sell and use, custody, end of life, finance.
 * @bizcity-role CTR DOC
 */
export const UIF_CAPABILITY_GROUPS = ['mua_nhan', 'ton_di_chuyen', 'ban_su_dung', 'custody', 'ket_thuc', 'tai_chinh'] as const;
/**
 * Nature of an item in the lifecycle framework: physical or service.
 * @bizcity-role CTR DOC
 */
export const UIF_NATURES = ['physical', 'service'] as const;
/**
 * One of `UIF_NATURES`.
 * @bizcity-role CTR DOC
 */
export type UifNature = (typeof UIF_NATURES)[number];
/**
 * Định danh bản ghi vòng đời (chuẩn §2b): xuyên suốt, bóc tách được.
 * @bizcity-role CTR DOC
 */
export const UIF_TRACE_KEYS = [
  'tenant', 'item_id', 'type_version', 'purpose', 'doc_ref', 'qty', 'uom', 'location', 'acceptance_ref', 'lot', 'serial', 'holder', 'asset_id', 'production_order',
] as const;
/**
 * A key used to trace an item through its lifecycle; one of `UIF_TRACE_KEYS`.
 * @bizcity-role CTR DOC
 */
export type UifTraceKey = (typeof UIF_TRACE_KEYS)[number];
/**
 * How an item is tracked: by quantity, lot, serial, as an asset, or by service acceptance.
 * @bizcity-role CTR DOC
 */
export const UIF_TRACKINGS = ['quantity', 'lot', 'serial', 'asset', 'service_acceptance'] as const;
/**
 * Số tầng kế thừa tối đa giữa loại với loại (Q-UIF-2); tính cả bậc kế thừa hồ sơ vàng thì là loại → … → hồ sơ.
 * @bizcity-role CTR DOC
 */
export const UIF_MAX_EXTENDS_DEPTH = 3;

/**
 * A lifecycle capability: id, group, nature, label, and the capabilities it requires or conflicts with.
 * @bizcity-role CTR DOC
 */
export interface UifCapability {
  id: string;
  group: (typeof UIF_CAPABILITY_GROUPS)[number];
  nature: 'physical' | 'service' | 'any';
  label: string;
  requires?: string[];
  conflicts?: string[];
}
/**
 * A step between two lifecycle states, the capability it belongs to, whether it is optional, and the document link role it creates.
 * @bizcity-role CTR DOC
 */
export interface UifTransition { id: string; from: string; to: string; capability: string; optional?: boolean; link?: (typeof DOC_LINK_ROLES)[number] }
/**
 * A lifecycle profile of an item type: bilingual label, nature, tracking modes, capabilities, states and transitions.
 * @bizcity-role CTR DOC
 */
export interface UifProfile {
  id: string;
  label: { vi: string; en: string };
  examples?: string;
  nature: UifNature;
  dm20?: string[];
  tracking: string[];
  keys: string[];
  required: string[];
  optional: string[];
  states: string[];
  /** 1.1.0 (Q-UIF-14): nhãn vi/en cho MỌI trạng thái — màn hình dùng nhãn này. */
  state_labels: Record<string, { vi: string; en: string }>;
  initial: string;
  terminal: string[];
  transitions: UifTransition[];
  golden_path: string[];
  negatives: { id: string; case: string }[];
  fixture: string;
}
/**
 * Shape of the golden profiles file: schema id, version, capabilities and profiles.
 * @bizcity-role CTR DOC
 */
export interface GoldenProfiles { schema: 'bizcity_item_lifecycle_golden@1'; version: string; capabilities: UifCapability[]; profiles: UifProfile[] }

const key = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/);
/**
 * Khoá loại: `retail.display_equipment` — tối đa 4 đoạn chữ thường, gạch dưới.
 * @bizcity-role CTR DOC
 */
export const itemTypeKeySchema = z.string().regex(/^[a-z][a-z0-9_]{1,39}(\.[a-z][a-z0-9_]{1,39}){0,3}$/, 'khoá loại: chữ thường, số, _; tối đa 4 đoạn cách nhau dấu chấm');
const transitionSchema = z.object({
  id: key, from: key, to: key, capability: key, optional: z.boolean().optional(), link: z.enum(DOC_LINK_ROLES).optional(),
}).strict();
// [2026-12-06 01:36 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến THEO LOẠI (khai trong loại, giá trị ở entity_field_values — không bảng mới). Không tiền, không quan hệ (UIF-R07, SC-ENT-5).
/**
 * Kinds of custom field an item type can declare: text, number, date, boolean or enum.
 * @bizcity-role CTR DOC
 */
export const ITEM_FIELD_KINDS = ['text', 'number', 'date', 'bool', 'enum'] as const;
/**
 * Maximum number of custom fields per item type.
 * @bizcity-role CTR DOC
 */
export const ITEM_FIELDS_MAX = 20;
/**
 * Schema of a custom field name: lowercase letters, digits and `_`, starting with a letter, 2–40 characters.
 * @bizcity-role CTR DOC
 */
export const itemFieldNameSchema = z.string().regex(/^[a-z][a-z0-9_]{1,39}$/, 'tên trường: chữ thường, số, _');
/**
 * Schema of one custom field of an item type: kind, label, required flag, text length limit and enum values.
 * @bizcity-role CTR DOC
 */
export const itemFieldSchema = z.object({
  kind: z.enum(ITEM_FIELD_KINDS),
  label: z.string().trim().min(1).max(120),
  required: z.boolean().optional(),
  /** text: độ dài tối đa (mặc định 200, trần 1000). */
  max: z.number().int().min(1).max(1000).optional(),
  /** enum: các giá trị cho phép. */
  values: z.array(z.string().regex(/^[a-z0-9][a-z0-9_.-]{0,39}$/)).min(1).max(50).optional(),
}).strict().superRefine((f, ctx) => {
  if (f.kind === 'enum' && !f.values?.length) ctx.addIssue({ code: 'custom', message: 'enum cần values' });
  if (f.kind !== 'enum' && f.values) ctx.addIssue({ code: 'custom', message: 'values chỉ dành cho enum' });
  if (f.kind !== 'text' && f.max !== undefined) ctx.addIssue({ code: 'custom', message: 'max chỉ dành cho text' });
  if (f.values && new Set(f.values).size !== f.values.length) ctx.addIssue({ code: 'custom', message: 'values trùng' });
});
/**
 * A custom field of an item type, as parsed by `itemFieldSchema`.
 * @bizcity-role CTR DOC
 */
export type ItemField = z.infer<typeof itemFieldSchema>;
const NUM_RE = /^-?[0-9]{1,14}(\.[0-9]{1,4})?$/;
/**
 * Khuôn giá trị của một trường: number là chuỗi thập phân chính xác (không float); date là YYYY-MM-DD; bool là boolean.
 * @bizcity-role DOC
 */
export function itemFieldValueSchema(f: ItemField): z.ZodType<string | boolean> {
  switch (f.kind) {
    case 'text': return z.string().max(f.max ?? 200);
    case 'number': return z.string().regex(NUM_RE, 'số thập phân dạng "12.5" (tối đa 14 chữ số nguyên, 4 lẻ)');
    case 'date': return z.string().regex(/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/, 'ngày dạng YYYY-MM-DD').refine((v) => !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v), 'ngày không có thật');
    case 'bool': return z.boolean();
    case 'enum': return z.enum(f.values as [string, ...string[]]);
  }
}
/**
 * Khai báo một loại vật phẩm. `.strict()`: không SQL, không bảng, không mã chạy (R-STD-UIF-4, UIF-R07).
 * @bizcity-role CTR DOC
 */
export const itemTypeDefSchema = z.object({
  key: itemTypeKeySchema,
  label: z.string().trim().min(1).max(120).optional(),
  /** hồ sơ vàng (`goods`…) hoặc khoá một loại đã đăng ký (kế thừa loại, ≤ 3 tầng, không vòng). */
  extends: z.string().regex(/^[a-z][a-z0-9_]{1,39}(\.[a-z][a-z0-9_]{1,39}){0,3}$/),
  version: z.number().int().min(1).default(1),
  capabilities: z.array(key).min(1).refine((a) => new Set(a).size === a.length, 'năng lực trùng'),
  transitions: z.array(key).min(1).refine((a) => new Set(a).size === a.length, 'chuyển trùng'),
  extra_transitions: z.array(transitionSchema).optional(),
  keys: z.array(z.enum(UIF_TRACE_KEYS)).refine((a) => new Set(a).size === a.length, 'định danh trùng').optional(),
  /** [2026-12-06 01:36 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến riêng của loại (≤ 20); loại con kế thừa và có thể thêm. */
  fields: z.record(itemFieldNameSchema, itemFieldSchema).refine((o) => Object.keys(o).length <= ITEM_FIELDS_MAX, `tối đa ${ITEM_FIELDS_MAX} trường`).optional(),
}).strict();
/**
 * An item type definition, as parsed by `itemTypeDefSchema`.
 * @bizcity-role CTR DOC
 */
export type ItemTypeDef = z.infer<typeof itemTypeDefSchema>;

/**
 * A problem found when checking lifecycle declarations: level (fail or warn), where it is, and the message.
 * @bizcity-role CTR DOC
 */
export interface UifFinding { level: 'fail' | 'warn'; where: string; msg: string }

/**
 * Định danh mọi bản ghi vòng đời phải mang, suy từ năng lực + theo dõi + bản chất (chuẩn §2b; trùng hàm của item-lifecycle-check).
 * @bizcity-role DOC
 */
export function uifTraceKeys(capabilities: readonly string[], tracking: readonly string[] = [], nature: UifNature = 'physical'): UifTraceKey[] {
  const c = new Set(capabilities); const t = new Set(tracking);
  const k: UifTraceKey[] = ['tenant', 'item_id', 'type_version', 'purpose', 'doc_ref', 'qty', 'uom', nature === 'service' ? 'acceptance_ref' : 'location'];
  if (c.has('lot_tracking') || t.has('lot')) k.push('lot');
  if (c.has('serial_tracking') || t.has('serial')) k.push('serial');
  if (c.has('assign_holder')) k.push('holder');
  if (c.has('recognize_asset')) k.push('asset_id');
  if (c.has('produce')) k.push('production_order');
  return k;
}

/**
 * Kiểm MỘT loại đã quy về hồ sơ vàng gốc `profile` (kế thừa đã trải ở registry) theo sổ năng lực của `golden`.
 * `fail` ⇒ không đăng ký. `warn` ⇒ vẫn đăng ký nhưng ghi nhận (thiếu `keys`).
 * Luật: năng lực phải có trong sổ, đúng bản chất, đủ requires, không xung đột; đủ năng lực bắt buộc và chuyển bắt buộc của hồ sơ;
 * chuyển thêm có `link` (trace được) và không đi ra từ trạng thái cuối; `keys` đủ định danh của hồ sơ + của năng lực bật thêm.
 * @bizcity-role DOC
 */
export function validateItemType(def: ItemTypeDef, profile: UifProfile, golden: GoldenProfiles): UifFinding[] {
  const out: UifFinding[] = [];
  const bad = (where: string, msg: string, level: 'fail' | 'warn' = 'fail') => out.push({ level, where: `${def.key}${where ? ' › ' + where : ''}`, msg });
  const caps = new Map(golden.capabilities.map((c) => [c.id, c]));
  const have = new Set(def.capabilities);
  for (const c of def.capabilities) {
    const d = caps.get(c);
    if (!d) { bad('capabilities', `năng lực ${c} chưa đăng ký — năng lực mới cần module + kiểm chuẩn riêng (UIF-R04)`); continue; }
    if (d.nature !== 'any' && d.nature !== profile.nature) bad('capabilities', `năng lực ${c} (${d.nature}) trái bản chất ${profile.nature} (UIF-AT03)`);
    for (const r of d.requires ?? []) if (!have.has(r)) bad('capabilities', `${c} cần ${r}`);
    for (const r of d.conflicts ?? []) if (have.has(r)) bad('capabilities', `${c} xung đột ${r}`);
  }
  for (const c of profile.required) if (!have.has(c)) bad('capabilities', `thiếu năng lực bắt buộc ${c} của hồ sơ ${profile.id}`);
  const impl = new Set(def.transitions);
  for (const t of profile.transitions) {
    if (!t.optional && !impl.has(t.id)) bad('transitions', `thiếu chuyển bắt buộc ${t.id} (${t.from} → ${t.to})`);
    if (impl.has(t.id) && !have.has(t.capability)) bad(`transitions › ${t.id}`, `hiện thực chuyển nhưng không bật năng lực ${t.capability}`);
  }
  for (const id of impl) if (!profile.transitions.some((x) => x.id === id)) bad('transitions', `chuyển ${id} không có trong hồ sơ ${profile.id} — khai ở extra_transitions`);
  for (const x of def.extra_transitions ?? []) {
    const w = `extra_transitions › ${x.id}`;
    if (profile.transitions.some((y) => y.id === x.id)) bad(w, 'trùng mã chuyển của hồ sơ vàng');
    if (!have.has(x.capability)) bad(w, `năng lực ${x.capability} chưa bật`);
    if (!profile.states.includes(x.from) || !profile.states.includes(x.to)) bad(w, `trạng thái ngoài hồ sơ ${profile.id}: ${x.from} → ${x.to}`);
    if (profile.terminal.includes(x.from)) bad(w, `đi ra từ trạng thái cuối ${x.from}`);
    if (x.from !== profile.initial && !x.link) bad(w, 'thiếu link tới chứng từ bước trước (trace được, R-STD-UIF-16)');
  }
  if (!def.keys) bad('keys', 'chưa khai định danh bản ghi vòng đời (keys) — chưa chứng minh xuyên suốt / bóc tách / trace', 'warn');
  else {
    const k = new Set<string>(def.keys);
    for (const need of new Set<string>([...profile.keys, ...uifTraceKeys(def.capabilities, [], profile.nature)])) if (!k.has(need)) bad('keys', `thiếu định danh ${need} trên bản ghi vòng đời (R-STD-UIF-13…15)`);
    if (profile.nature === 'service' && k.has('location')) bad('keys', 'dịch vụ không có vị trí kho');
  }
  return out;
}
