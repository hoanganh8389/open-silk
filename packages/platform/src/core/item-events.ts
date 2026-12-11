// @bizcity-layer P platform
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-06 01:19 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4d — Q-UIF-10 = C: mỗi app dùng UIF đăng ký loại sự kiện `<module>.item.stepped` của mình vào sổ chung.
//   Vì người nhận (`defineSubscriber`) chỉ khớp ĐÚNG chuỗi loại, người nhận chung (đối soát, hành trình, Trust) cần một danh sách để đăng ký lúc khởi động.
//   Tiến trình cục bộ, không bảng, không CSDL (lean). `recordItemSteps` KHÔNG tự đăng ký: app khai ở khởi động để người nhận thấy TRƯỚC khi có sự kiện đầu tiên.
/**
 * Event type suffix `item.stepped`; each module emits `<module>.item.stepped` when an item lifecycle step is recorded.
 * @bizcity-role EVT CTR
 */
export const ITEM_STEP_EVENT_SUFFIX = 'item.stepped';
const MODULE_RE = /^[a-z][a-z0-9_-]{1,39}$/;
const registry = new Set<string>();

/**
 * App khai: module này phát `<module>.item.stepped`. Gọi lại cùng module là vô hại (idempotent). Trả đúng chuỗi loại sự kiện.
 * @bizcity-role EVT
 */
export function registerItemStepEvent(module: string): string {
  if (!MODULE_RE.test(module)) throw new Error(`tên module sai khuôn: ${module} (chữ thường, số, _ -, 2–40 ký tự)`);
  registry.add(module);
  return `${module}.${ITEM_STEP_EVENT_SUFFIX}`;
}
/**
 * Danh sách loại sự kiện bước đã đăng ký, sắp theo chữ cái — để người nhận chung đăng ký `on: listItemStepEventTypes()`.
 * @bizcity-role EVT
 */
export function listItemStepEventTypes(): string[] { return [...registry].sort().map((m) => `${m}.${ITEM_STEP_EVENT_SUFFIX}`); }
/**
 * Chỉ dùng cho test.
 * @bizcity-role TST
 */
export function clearItemStepEvents(): void { registry.clear(); }
