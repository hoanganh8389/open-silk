// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 07:30 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2/3 — Item Type Registry + Capability guard (bizcity_item_lifecycle@1 1.0.0, PHASE-002 của open-platform):
//   sổ đăng ký LOẠI vật phẩm trong tiến trình, như `ports.ts` / `hooks.ts` — KHÔNG bảng CSDL, KHÔNG registry thứ hai song song với Common Catalog:
//   loại là cấu hình khai bằng mã (module drop-in / Business Spec); lưu loại do người dùng tạo qua UI là bước sau (UIF-OS-2b, cần Q-UIF-1: mở rộng Common Catalog).
//   Một loại = tổ hợp năng lực + chuyển ĐÃ có trong hồ sơ vàng (R-STD-UIF-4): khai sai ⇒ VALIDATION, không đăng ký. Server là nơi chặn (R-STD-UIF-12):
//   `assertItemCapability` / `itemTransition` là cổng mọi action vật phẩm phải qua, ẩn nút trên UI không phải bảo mật.
//   Phiên bản: đăng ký lại cùng khoá phải tăng `version`; bản cũ giữ nguyên để chứng từ đã xác nhận trỏ về (R-STD-UIF-8, `type_version` trong keys).
import {
  GOLDEN_PROFILES, itemTypeDefSchema, validateItemType, UIF_MAX_EXTENDS_DEPTH, ITEM_FIELDS_MAX,
  type GoldenProfiles, type ItemField, type ItemTypeDef, type UifProfile, type UifTransition,
} from '@bizcity/contracts';
import { Errors } from './errors.js';
import { readFileSync } from 'node:fs';
import { registerItemStepEvent } from './item-events.js';

/**
 * Loại đã đăng ký: khai báo + hồ sơ vàng gốc + độ sâu kế thừa.
 * @bizcity-role CTR DOC
 */
export interface RegisteredItemType {
  def: ItemTypeDef;
  profileId: string;
  /** 1 = kế thừa thẳng hồ sơ vàng; 2 = kế thừa loại đã kế thừa hồ sơ… tối đa UIF_MAX_EXTENDS_DEPTH. */
  depth: number;
  warnings: string[];
  /** [2026-12-06 01:36 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến ĐÃ TRẢI: của cha (kế thừa) + của loại này. */
  fields: Record<string, ItemField>;
}

let golden: GoldenProfiles = GOLDEN_PROFILES;
/** key → các phiên bản (tăng dần). */
const types = new Map<string, RegisteredItemType[]>();

const profileOf = (id: string): UifProfile | undefined => golden.profiles.find((p) => p.id === id);

/**
 * Phiên bản mới nhất của loại, hoặc phiên bản chỉ định.
 * @bizcity-role DOC
 */
export function getItemType(key: string, version?: number): RegisteredItemType | undefined {
  const vs = types.get(key);
  if (!vs?.length) return undefined;
  return version === undefined ? vs[vs.length - 1] : vs.find((v) => v.def.version === version);
}
/**
 * Return the latest registered version of every item type, sorted by key.
 * @bizcity-role DOC
 */
export const listItemTypes = (): RegisteredItemType[] => [...types.keys()].sort().map((k) => types.get(k)![types.get(k)!.length - 1]!);
/**
 * Return the golden lifecycle profiles currently used to validate item types.
 * @bizcity-role DOC
 */
export const listItemProfiles = (): readonly UifProfile[] => golden.profiles;

/**
 * Đăng ký (hoặc nâng phiên bản) một loại. `raw` là khai báo thô (JSON / module): parse `.strict()` rồi kiểm theo hồ sơ vàng.
 * Lỗi ⇒ `Errors.validation` kèm danh sách phát hiện; cảnh báo (thiếu `keys`) ghi vào `warnings`, không chặn.
 * @bizcity-role DOC GRD
 */
export function defineItemType(raw: unknown): RegisteredItemType {
  const parsed = itemTypeDefSchema.safeParse(raw);
  if (!parsed.success) throw Errors.validation(`Khai báo loại vật phẩm sai: ${parsed.error.issues.map((i) => `${i.path.join('.') || '(gốc)'}: ${i.message}`).join('; ')}`, { issues: parsed.error.issues });
  const def = parsed.data;
  const prior = getItemType(def.key);
  if (prior && def.version <= prior.def.version) throw Errors.conflict(`Loại ${def.key} đã có phiên bản ${prior.def.version}; đăng ký lại phải tăng version (R-STD-UIF-8)`, { key: def.key, version: def.version });
  if (prior && prior.def.extends !== def.extends) throw Errors.conflict(`Loại ${def.key} không đổi được nơi kế thừa (${prior.def.extends} → ${def.extends}) — tạo loại mới`, { key: def.key });

  let profile = profileOf(def.extends);
  let depth = 1;
  let parent: RegisteredItemType | undefined;
  if (!profile) {
    if (def.extends === def.key) throw Errors.validation(`Loại ${def.key} kế thừa chính nó`);
    parent = getItemType(def.extends);
    if (!parent) throw Errors.validation(`Loại ${def.key} kế thừa "${def.extends}": không phải hồ sơ vàng (${golden.profiles.map((p) => p.id).join(', ')}) và chưa đăng ký loại đó`, { extends: def.extends });
    profile = profileOf(parent.profileId)!;
    depth = parent.depth + 1;
    if (depth > UIF_MAX_EXTENDS_DEPTH) throw Errors.validation(`Loại ${def.key} kế thừa quá ${UIF_MAX_EXTENDS_DEPTH} tầng (Q-UIF-2)`);
    // kế thừa = giữ mọi năng lực + chuyển của cha (không bỏ bớt, UIF-R08 lịch sử đọc được)
    const lacksCap = parent.def.capabilities.filter((c) => !def.capabilities.includes(c));
    const lacksTr = parent.def.transitions.filter((t) => !def.transitions.includes(t));
    if (lacksCap.length || lacksTr.length) throw Errors.validation(`Loại ${def.key} kế thừa ${parent.def.key} nhưng bỏ bớt: năng lực [${lacksCap.join(', ')}] chuyển [${lacksTr.join(', ')}]`, { lacksCap, lacksTr });
  }
  // [2026-12-06 01:36 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-5 — trường tuỳ biến: kế thừa của cha; không đổi kiểu / bỏ bớt trường của cha; tổng ≤ ITEM_FIELDS_MAX
  const fields: Record<string, ItemField> = { ...(parent?.fields ?? {}) };
  for (const [n, f] of Object.entries(def.fields ?? {})) {
    const p = fields[n];
    if (p && (p.kind !== f.kind || JSON.stringify(p.values ?? []) !== JSON.stringify(f.values ?? []))) throw Errors.validation(`Loại ${def.key}: trường ${n} đã có ở ${parent!.def.key} với kiểu / giá trị khác — loại con không đổi trường của cha`, { field: n });
    fields[n] = f;
  }
  if (Object.keys(fields).length > ITEM_FIELDS_MAX) throw Errors.validation(`Loại ${def.key}: ${Object.keys(fields).length} trường (kể cả kế thừa) vượt ${ITEM_FIELDS_MAX}`, { max: ITEM_FIELDS_MAX });
  if (prior) for (const [n, f] of Object.entries(prior.fields)) if (!fields[n] || fields[n]!.kind !== f.kind) throw Errors.validation(`Loại ${def.key} v${def.version}: không bỏ / đổi kiểu trường ${n} của bản trước (giá trị đã lưu sẽ mồ côi) — thêm trường mới hoặc tạo loại mới`, { field: n });
  const findings = validateItemType(def, profile, golden);
  const fails = findings.filter((f) => f.level === 'fail');
  if (fails.length) throw Errors.validation(`Loại ${def.key} không đạt hồ sơ ${profile.id}: ${fails.map((f) => f.msg).join('; ')}`, { findings: fails });
  const reg: RegisteredItemType = { def, profileId: profile.id, depth, fields, warnings: findings.filter((f) => f.level === 'warn').map((f) => f.msg) };
  types.set(def.key, [...(types.get(def.key) ?? []), reg]);
  return reg;
}

/**
 * Cổng năng lực (R-STD-UIF-12): action vật phẩm gọi trước khi làm; loại không bật năng lực ⇒ FORBIDDEN, kể cả khi gọi thẳng API / MCP.
 * @bizcity-role GRD DOC
 */
export function assertItemCapability(typeKey: string, capability: string, version?: number): void {
  const t = getItemType(typeKey, version);
  if (!t) throw Errors.notFound(`loại vật phẩm ${typeKey}${version ? ` v${version}` : ''}`);
  if (!t.def.capabilities.includes(capability)) throw Errors.forbidden(`Loại ${typeKey} không bật năng lực ${capability}`);
}

/**
 * Chuyển hợp lệ của loại từ một trạng thái vật lý / custody: chuyển hồ sơ vàng loại đã hiện thực + chuyển thêm. Dịch vụ không có chuyển vật lý (đã kiểm lúc đăng ký).
 * @bizcity-role DOC
 */
export function availableItemTransitions(typeKey: string, fromState: string, version?: number): UifTransition[] {
  const t = getItemType(typeKey, version);
  if (!t) throw Errors.notFound(`loại vật phẩm ${typeKey}${version ? ` v${version}` : ''}`);
  const p = profileOf(t.profileId)!;
  const impl = new Set(t.def.transitions);
  return [...p.transitions.filter((x) => impl.has(x.id)), ...(t.def.extra_transitions ?? [])].filter((x) => x.from === fromState);
}

/**
 * Một bước chuyển cụ thể: ném CONFLICT nếu không hợp lệ từ trạng thái hiện tại (cổng thay cho "UPDATE trạng thái" — R-STD-UIF-6).
 * @bizcity-role DOC GRD
 */
export function itemTransition(typeKey: string, fromState: string, transitionId: string, version?: number): UifTransition {
  const ok = availableItemTransitions(typeKey, fromState, version).find((x) => x.id === transitionId);
  if (!ok) throw Errors.conflict(`Loại ${typeKey}: không có chuyển ${transitionId} từ trạng thái ${fromState}`, { typeKey, fromState, transitionId });
  return ok;
}

// [2026-12-10 12:28 AM Johnny Chu - Chu Hoàng Anh] DU-I1 — nạp khai báo app `bizcity.item-lifecycle.json` lúc khởi động: RÚT về lõi từ hai bản chép giống hệt
//   ở templates/item-business-app và templates/item-lifecycle-app (mỗi app mới phải chép lần ba). Gọi lại cùng khai báo là vô hại (khởi động lại, nạp lại
//   module); cùng khoá + cùng phiên bản mà nội dung KHÁC ⇒ CONFLICT (đổi khai báo phải tăng version, R-STD-UIF-8).
const TYPE_KEYS = ['key', 'label', 'extends', 'version', 'capabilities', 'transitions', 'extra_transitions', 'keys', 'fields'] as const;
/**
 * Khai báo app (`bizcity_item_lifecycle_app@1`): chỉ `types` được đọc; `tests`, `journey`… là của bộ kiểm / màn hình.
 * @bizcity-role CTR DOC
 */
export interface ItemLifecycleDeclaration { types: readonly Record<string, unknown>[] }

/**
 * Đăng ký MỌI loại của khai báo (cha trước con, theo `extends`), rồi khai loại sự kiện `<module>.item.stepped` nếu có `module`.
 * Trả các khoá loại theo thứ tự đăng ký. Kế thừa vòng / thiếu cha ⇒ VALIDATION, chưa đăng ký gì của vòng đó.
 * @bizcity-role DOC RNT
 */
export function loadItemTypes(decl: ItemLifecycleDeclaration, opts: { module?: string } = {}): string[] {
  if (!decl || !Array.isArray(decl.types)) throw Errors.validation('Khai báo loại vật phẩm thiếu mảng types (bizcity_item_lifecycle_app@1)');
  const pick = (t: Record<string, unknown>) => Object.fromEntries(TYPE_KEYS.filter((k) => t[k] !== undefined).map((k) => [k, t[k]]));
  const done: string[] = [];
  const pending = [...decl.types];
  while (pending.length) {
    const before = pending.length;
    for (let i = 0; i < pending.length; i++) {
      const t = pending[i]!;
      const parent = String(t.extends ?? '');
      if (!profileOf(parent) && !done.includes(parent) && !getItemType(parent)) continue; // cha chưa đăng ký ⇒ vòng sau
      const raw = pick(t);
      const parsed = itemTypeDefSchema.safeParse(raw);
      const def = parsed.success ? parsed.data : undefined;
      const prior = def ? getItemType(def.key, def.version) : undefined;
      if (prior) {
        if (JSON.stringify(prior.def) !== JSON.stringify(def!)) throw Errors.conflict(`Loại ${def!.key} v${def!.version} đã nạp với nội dung khác — đổi khai báo phải tăng version (R-STD-UIF-8)`, { key: def!.key, version: def!.version });
      } else defineItemType(raw);
      done.push(String(t.key)); pending.splice(i--, 1);
    }
    if (pending.length === before) throw Errors.validation(`Loại kế thừa vòng hoặc thiếu cha: ${pending.map((t) => String(t.key)).join(', ')}`, { keys: pending.map((t) => t.key) });
  }
  if (opts.module) registerItemStepEvent(opts.module);
  return done;
}

/**
 * Như `loadItemTypes`, đọc từ tệp JSON (thường là `bizcity.item-lifecycle.json` ở gốc app).
 * @bizcity-role DOC RNT
 */
export function loadItemTypesFile(file: string, opts: { module?: string } = {}): string[] {
  let decl: ItemLifecycleDeclaration;
  try { decl = JSON.parse(readFileSync(file, 'utf8')) as ItemLifecycleDeclaration; } catch (e) { throw Errors.validation(`Không đọc được khai báo loại vật phẩm ${file}: ${(e as Error).message}`); }
  return loadItemTypes(decl, opts);
}

/**
 * Chỉ cho kiểm thử: xoá sổ loại; có thể thay hồ sơ vàng bằng bản khác.
 * @bizcity-role TST
 */
export function clearItemTypes(g?: GoldenProfiles): void { types.clear(); golden = g ?? GOLDEN_PROFILES; }
