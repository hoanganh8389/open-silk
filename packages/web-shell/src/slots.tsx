// @bizcity-layer U web-shell
// [2026-12-12 01:38 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role + nhãn lớp U web-shell; chỉ chú thích, không đổi hành vi (K0)
// [2026-11-30 06:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 + V-4 — khe mở rộng công khai của web-shell (OM12): mã khe ổn định, thứ tự xác định, xung đột báo lỗi, không lách cổng kiểm
/**
 * Khe mở rộng: app / module CHÈN khối vào màn của web-shell mà không sửa mã web-shell.
 *
 *   import { registerSlotWidget, Slot } from '@bizcity/web-shell/slots';
 *   registerSlotWidget({ id: 'ban-hang.ton-kho-nhanh', slot: 'detail:san-pham:after-info', priority: 50, render: ({ record, call }) => <TonKho id={record?.id} call={call} /> });
 *   // khung của app: <Slot name="shell:footer:before" ctx={{ call }} />
 *
 * Luật (PHASE-007 S007-V-6, V-4 · OM12 "public slots, bounded overrides; never replace invariant or guard"):
 *   - Mã khe CÔNG KHAI và ỔN ĐỊNH: khe của khung (SHELL_SLOTS) + khe theo màn `<view>:<screen key>:<vị trí>` (SCREEN_SLOT_POSITIONS).
 *     Khe đã công bố ghi ở `slots.lock.json` — test chặn việc bỏ / đổi tên (nâng bản vẫn còn khe).
 *   - Thứ tự xác định: `priority` tăng dần (mặc định 100), bằng nhau ⇒ theo mã khối.
 *   - Xung đột báo lỗi, không lặng lẽ chọn: trùng mã khối, khe lạ, hai khối cùng thay một khối, thay khối không cho thay ⇒ `SlotError`.
 *   - Không lách cổng kiểm: khối `guard: true` không bị thay, không bị tắt. Khối chỉ THÊM giao diện; mọi đọc / ghi vẫn qua `call` ⇒ `runAction` của lõi
 *     (quyền, bằng chứng, chống gửi lặp kiểm ở máy chủ). Khe không gỡ được nút / trường có sẵn của màn.
 *   - Không chèn HTML thô: `render` trả phần tử React (chuỗi được React thoát ký tự); web-shell không dùng dangerouslySetInnerHTML.
 *   - Khối lỗi khi vẽ ⇒ chỉ khối đó hiện ô lỗi nhỏ, màn và khối khác không trắng.
 */
import { createElement, Fragment, type ReactElement, type ReactNode } from 'react';
import type { Call } from './components.js';
import type { ScreenMeta } from './model.js';

/**
 * Khe của khung app (app tự đặt `<Slot>` ở khung).
 * @bizcity-role CTR UIX
 */
export const SHELL_SLOTS = ['shell:header:trailing', 'shell:footer:before'] as const;
/**
 * Vị trí khe trên từng loại màn; mã khe = `<view>:<screen key>:<vị trí>`.
 * @bizcity-role CTR UIX
 */
export const SCREEN_SLOT_POSITIONS = {
  list: ['toolbar-trailing', 'before-table'],
  form: ['after-fields'],
  detail: ['header-trailing', 'after-info'],
} as const;
/**
 * Screen view that has extension slots (a key of `SCREEN_SLOT_POSITIONS`).
 * @bizcity-role CTR UIX
 */
export type ScreenView = keyof typeof SCREEN_SLOT_POSITIONS;

const SCREEN_KEY = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)*$/;
const WIDGET_ID = /^[a-z][a-z0-9-]*(\.[a-z0-9-]+)+$/; // <module>.<tên>

/**
 * Build a screen slot id as `<view>:<screenKey>:<position>`.
 * @bizcity-role UIX
 */
export function slotId(view: ScreenView, screenKey: string, position: string): string {
  return `${view}:${screenKey}:${position}`;
}
/**
 * Khe có công khai không (khe khung, hoặc đúng khuôn khe theo màn).
 * @bizcity-role UIX GRD
 */
export function isPublicSlot(id: string): boolean {
  if ((SHELL_SLOTS as readonly string[]).includes(id)) return true;
  const [view, key, pos, ...rest] = id.split(':');
  if (rest.length || !view || !key || !pos || !(view in SCREEN_SLOT_POSITIONS) || !SCREEN_KEY.test(key)) return false;
  return (SCREEN_SLOT_POSITIONS[view as ScreenView] as readonly string[]).includes(pos);
}
/**
 * Mọi khe của một màn (theo các view màn có).
 * @bizcity-role UIX
 */
export function screenSlots(meta: Pick<ScreenMeta, 'key' | 'views'>): string[] {
  return meta.views.flatMap((v) => (SCREEN_SLOT_POSITIONS[v] as readonly string[]).map((p) => slotId(v, meta.key, p)));
}

/**
 * Context passed to a slot widget's `render`: slot id and optional `call`, screen metadata and current record.
 * @bizcity-role CTR UIX
 */
export interface SlotContext { slot: string; call?: Call; screen?: ScreenMeta; record?: Record<string, unknown> }
/**
 * Widget contributed to a public slot: `<module>.<name>` id, slot, priority (lower first, default 100), `render` function and guard / replace options.
 * @bizcity-role CTR UIX
 */
export interface SlotWidget {
  /** `<module>.<tên>` — duy nhất trong app. */
  id: string;
  slot: string;
  /** Nhỏ hơn đứng trước; mặc định 100. */
  priority?: number;
  render: (ctx: SlotContext) => ReactNode;
  /** Khối cổng kiểm / bất biến: không bị thay, không bị tắt. */
  guard?: boolean;
  /** Cho khối khác thay (lớp phủ có giới hạn). Mặc định không. */
  overridable?: boolean;
  /** Thay khối này (cùng khe, khối đích phải `overridable` và không `guard`). */
  replaces?: string;
}

/**
 * Error code of a slot registration problem: bad id, unknown slot, duplicate, guard violation, invalid replace or conflict.
 * @bizcity-role CTR UIX
 */
export type SlotErrorCode = 'SLOT_ID' | 'SLOT_UNKNOWN' | 'SLOT_DUPLICATE' | 'SLOT_GUARD' | 'SLOT_REPLACE' | 'SLOT_CONFLICT';
/**
 * Error thrown by `SlotRegistry`, carrying a `SlotErrorCode` in `code`.
 * @bizcity-role CTR UIX
 */
export class SlotError extends Error {
  constructor(readonly code: SlotErrorCode, message: string) { super(message); this.name = 'SlotError'; }
}

/**
 * Registry of slot widgets: `register` validates id, slot and uniqueness, `disable` turns a widget off, `widgetsFor` returns ordered widgets for a slot, `check` validates all.
 * @bizcity-role UIX RNT
 */
export class SlotRegistry {
  private readonly widgets = new Map<string, SlotWidget>();
  private readonly off = new Set<string>();

  register(w: SlotWidget): void {
    if (!WIDGET_ID.test(w.id)) throw new SlotError('SLOT_ID', `Mã khối "${w.id}" sai khuôn <module>.<tên> (chữ thường, gạch nối)`);
    if (!isPublicSlot(w.slot)) throw new SlotError('SLOT_UNKNOWN', `Khe "${w.slot}" không công khai — xem SHELL_SLOTS / SCREEN_SLOT_POSITIONS`);
    if (this.widgets.has(w.id)) throw new SlotError('SLOT_DUPLICATE', `Khối "${w.id}" đã đăng ký`);
    if (w.guard && w.replaces) throw new SlotError('SLOT_REPLACE', `Khối cổng kiểm "${w.id}" không được thay khối khác`);
    this.widgets.set(w.id, w);
  }
  /** Tắt một khối (cấu hình app). Khối cổng kiểm không tắt được. */
  disable(id: string): void {
    const w = this.widgets.get(id);
    if (w?.guard) throw new SlotError('SLOT_GUARD', `Khối "${id}" là cổng kiểm — không tắt được`);
    this.off.add(id);
  }
  /** Khối của một khe theo thứ tự hiển thị; kiểm thay thế + xung đột. */
  widgetsFor(slot: string): SlotWidget[] {
    const here = [...this.widgets.values()].filter((w) => w.slot === slot);
    const replacedBy = new Map<string, string>();
    for (const w of here) {
      if (!w.replaces) continue;
      const target = this.widgets.get(w.replaces);
      if (!target || target.slot !== slot) throw new SlotError('SLOT_REPLACE', `Khối "${w.id}" thay "${w.replaces}" — không có khối đó trong khe ${slot}`);
      if (target.guard) throw new SlotError('SLOT_GUARD', `Khối "${w.id}" muốn thay cổng kiểm "${target.id}" — không được`);
      if (!target.overridable) throw new SlotError('SLOT_REPLACE', `Khối "${target.id}" không cho thay (overridable: false)`);
      const had = replacedBy.get(target.id);
      if (had) throw new SlotError('SLOT_CONFLICT', `Hai khối cùng thay "${target.id}": "${had}" và "${w.id}"`);
      replacedBy.set(target.id, w.id);
    }
    return here
      .filter((w) => !this.off.has(w.id) && !replacedBy.has(w.id))
      .sort((a, b) => (a.priority ?? 100) - (b.priority ?? 100) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }
  /** Kiểm mọi khe một lần (gọi lúc khởi động / trong test của app) — báo xung đột sớm thay vì lúc vẽ. */
  check(): void {
    for (const slot of new Set([...this.widgets.values()].map((w) => w.slot))) this.widgetsFor(slot);
  }
  ids(): string[] { return [...this.widgets.keys()].sort(); }
}

/**
 * Sổ khe mặc định của app (một tiến trình / một trang).
 * @bizcity-role UIX RNT
 */
export const slots = new SlotRegistry();
/**
 * Register a slot widget in the given registry (default `slots`); throws `SlotError` on invalid or duplicate widgets.
 * @bizcity-role UIX
 */
export const registerSlotWidget = (w: SlotWidget, reg: SlotRegistry = slots): void => reg.register(w);

/**
 * Đặt một khe. Không có khối ⇒ không vẽ gì (không thêm thẻ rỗng).
 * @bizcity-role UIX
 */
export function Slot({ name, ctx, registry = slots }: { name: string; ctx?: Omit<SlotContext, 'slot'>; registry?: SlotRegistry }): ReactElement | null {
  let list: SlotWidget[];
  try { list = registry.widgetsFor(name); } catch (e) {
    const code = e instanceof SlotError ? e.code : 'SLOT_CONFLICT';
    return createElement('div', { className: 'bz-state bz-error', role: 'alert', 'data-slot': name }, `Khe ${name}: ${(e as Error).message} (${code})`);
  }
  if (!list.length) return null;
  const c: SlotContext = { ...ctx, slot: name };
  return createElement('div', { className: 'bz-slot', 'data-slot': name }, ...list.map((w) => {
    let out: ReactNode;
    try { out = w.render(c); } catch (e) {
      out = createElement('span', { className: 'bz-state bz-error', role: 'alert' }, `Khối ${w.id} lỗi: ${(e as Error).message}`);
    }
    return createElement(Fragment, { key: w.id }, out);
  }));
}
