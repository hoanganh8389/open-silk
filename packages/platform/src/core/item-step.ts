// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-05 10:50 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-4a — kiểm MỘT bước vòng đời vật phẩm (PHASE-005 · 32 §5 bước 1–5, chủ chốt Q-UIF-9…13). THUẦN: không CSDL, không cổng, không ghi gì.
//   Chưa phải `recordItemStep` (lát 4b: nối `document_links`, chụp phiên bản, phát sự kiện, cổng ITEM_STATE tuỳ chọn). Lõi cung cấp cơ chế; độ chặt (requireState…) do lớp nghiệp vụ quyết.
//   Trả danh sách vấn đề có `code` + `reason` ổn định thay vì ném: app / UI hiện hướng sửa; `assertItemStep` ném lỗi đầu tiên theo Errors.* của lõi.
import {
  ITEM_STEP_TRACKING_KEY, itemStepInputSchema, uifTraceKeys,
  type DocLinkRole, type ItemStepInput, type ItemStepIssue, type UifTransition,
} from '@bizcity/contracts';
import { Errors } from './errors.js';
import { getItemType, listItemProfiles } from './item-types.js';

/**
 * Result of validating an item step: ok flag, issues with stable codes, and when valid the transition, target state, document link role, parsed input and state-gate flags.
 * @bizcity-role CTR DOC
 */
export interface ItemStepCheck {
  ok: boolean;
  issues: ItemStepIssue[];
  /** Có khi qua được bước 2–3 (loại + chuyển). */
  transition?: UifTransition;
  to?: string;
  link?: DocLinkRole;
  input?: ItemStepInput;
  /** Q-UIF-9: bước yêu cầu cổng ITEM_STATE (lớp nghiệp vụ bật chặt); 4b dùng. */
  requireState: boolean;
  /** [UIF-OS-4b] chuyển đi từ trạng thái ĐẦU của hồ sơ (`new`): chưa có số lượng ở trạng thái nào để đối chiếu với ITEM_STATE. */
  fromInitial?: boolean;
}

const OPTIONAL_KEYS = ['location', 'acceptance_ref', 'lot', 'serial', 'holder', 'asset_id', 'production_order'] as const;
const at = (o: unknown, path: readonly PropertyKey[]): unknown => path.reduce<unknown>((x, k) => (x && typeof x === 'object' ? (x as Record<PropertyKey, unknown>)[k] : undefined), o);

/**
 * Validate a raw item step (shape, item type, transition and keys) and return an `ItemStepCheck` listing issues instead of throwing.
 * @bizcity-role GRD DOC
 */
export function validateItemStep(raw: unknown): ItemStepCheck {
  const issues: ItemStepIssue[] = [];
  const add = (code: ItemStepIssue['code'], reason: string, message: string, field?: string) => issues.push({ code, reason, message, ...(field ? { field } : {}) });
  const fail = (): ItemStepCheck => ({ ok: false, issues, requireState: false });

  // 1. kiểu
  const parsed = itemStepInputSchema.safeParse(raw);
  if (!parsed.success) {
    for (const i of parsed.error.issues) {
      const field = i.path.join('.');
      if (i.code === 'unrecognized_keys') add('VALIDATION_ERROR', 'KEYS_UNEXPECTED', `Khoá lạ ở ${field || 'bước'}: ${(i as { keys?: string[] }).keys?.join(', ')} — không thuộc định danh bản ghi (R-STD-UIF-4, 13)`, field);
      else if (i.path[0] === 'keys' && i.path.length === 2 && at(raw, i.path) === undefined) add('VALIDATION_ERROR', 'KEYS_MISSING', `Thiếu định danh ${String(i.path[1])} (R-STD-UIF-13…15)`, field);
      else add('VALIDATION_ERROR', 'STEP_INVALID', `${field || 'bước'}: ${i.message}`, field);
    }
    return fail();
  }
  const s = parsed.data;
  const requireState = s.requireState === true;

  // 2. loại + phiên bản ĐÃ GHIM (không dùng bản mới nhất, R-STD-UIF-8)
  const t = getItemType(s.typeKey, s.typeVersion);
  if (!t) {
    const anyVer = getItemType(s.typeKey);
    add('NOT_FOUND', anyVer ? 'TYPE_VERSION_UNKNOWN' : 'TYPE_UNKNOWN', anyVer ? `Loại ${s.typeKey} không có phiên bản ${s.typeVersion} (có tới ${anyVer.def.version})` : `Loại vật phẩm ${s.typeKey} chưa đăng ký`, 'typeKey');
    return fail();
  }
  const profile = listItemProfiles().find((p) => p.id === t.profileId)!;

  // 3. chuyển + năng lực
  const inProfile = profile.transitions.find((x) => x.id === s.transition);
  const extra = (t.def.extra_transitions ?? []).find((x) => x.id === s.transition);
  const tr: UifTransition | undefined = inProfile ?? extra;
  if (!tr) { add('CONFLICT', 'BAD_TRANSITION', `Loại ${s.typeKey}: không có chuyển ${s.transition}`, 'transition'); return fail(); }
  if (inProfile && !t.def.transitions.includes(tr.id)) {
    if (!t.def.capabilities.includes(tr.capability)) add('FORBIDDEN', 'CAPABILITY_OFF', `Loại ${s.typeKey} không bật năng lực ${tr.capability}`, 'transition');
    else add('CONFLICT', 'BAD_TRANSITION', `Loại ${s.typeKey} chưa hiện thực chuyển ${tr.id}`, 'transition');
    return fail();
  }
  if (tr.from !== s.fromState) { add('CONFLICT', 'BAD_TRANSITION', `Chuyển ${tr.id} đi từ ${tr.from}, không từ ${s.fromState}`, 'fromState'); return fail(); }

  // 4. định danh bản ghi: bốn khoá nền do zod bảo đảm; khoá theo dõi phải có; khoá tuỳ chọn phải thuộc type.keys và đúng bản chất
  const allowed = new Set<string>(t.def.keys ?? uifTraceKeys(t.def.capabilities, [], profile.nature));
  for (const tk of s.tracking ?? []) {
    const key = ITEM_STEP_TRACKING_KEY[tk];
    if (!allowed.has(key)) add('VALIDATION_ERROR', 'KEYS_UNEXPECTED', `Mặt hàng theo dõi ${tk} nhưng loại ${s.typeKey} không có khoá ${key}`, 'tracking');
    else if (s.keys[key] === undefined) add('VALIDATION_ERROR', 'KEYS_MISSING', `Mặt hàng theo dõi ${tk}: thiếu ${key}`, `keys.${key}`);
  }
  for (const k of OPTIONAL_KEYS) {
    if (s.keys[k] === undefined) continue;
    if (!allowed.has(k)) add('VALIDATION_ERROR', 'KEYS_UNEXPECTED', `Khoá ${k} không thuộc định danh của loại ${s.typeKey}`, `keys.${k}`);
  }
  // bản chất (dịch vụ không có `location`, vật lý không có `acceptance_ref`) đã nằm trong `allowed`: `type.keys` của hồ sơ vàng / `uifTraceKeys` loại sẵn — không kiểm lần hai

  // 5. liên kết bước trước
  if (tr.link && !s.prev) add('VALIDATION_ERROR', 'LINK_REQUIRED', `Chuyển ${tr.id} phải nối chứng từ bước trước (vai ${tr.link}): thiếu prev (R-STD-UIF-16)`, 'prev');
  if (!tr.link && s.prev) add('VALIDATION_ERROR', 'LINK_UNEXPECTED', `Chuyển ${tr.id} là bước đầu: không có chứng từ bước trước`, 'prev');
  if (s.prev && s.prev === s.doc) add('VALIDATION_ERROR', 'LINK_SELF', 'Chứng từ không nối với chính nó', 'prev');

  return { ok: !issues.length, issues, transition: tr, to: tr.to, ...(tr.link ? { link: tr.link } : {}), input: s, requireState, fromInitial: tr.from === profile.initial };
}

/**
 * Ném lỗi đầu tiên theo Errors.* của lõi (kèm `details.reason`, `details.issues`); hợp lệ thì trả kết quả kiểm.
 * @bizcity-role GRD DOC
 */
export function assertItemStep(raw: unknown): ItemStepCheck & { ok: true } {
  const c = validateItemStep(raw);
  if (c.ok) return c as ItemStepCheck & { ok: true };
  const i = c.issues[0]!;
  const details = { reason: i.reason, field: i.field, issues: c.issues };
  switch (i.code) {
    case 'NOT_FOUND': throw Errors.notFound(i.message.replace(/^Loại vật phẩm /, 'loại vật phẩm '));
    case 'FORBIDDEN': throw Errors.forbidden(i.message);
    case 'CONFLICT': throw Errors.conflict(i.message, details);
    default: throw Errors.validation(i.message, details);
  }
}
