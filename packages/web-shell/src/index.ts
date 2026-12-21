// [2026-11-29 02:12 PM Johnny Chu - Chu Hoàng Anh] S005-F3-2 — @bizcity/web-shell (ADR-0005): model thuần + thành phần React vẽ từ metadata defineScreen.
export * from './model.js';
export * from './components.js';
// [2026-11-30 06:50 PM Johnny Chu - Chu Hoàng Anh] S007-V-6 — khe mở rộng công khai
export * from './slots.js';
// [2026-11-30 06:58 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — sổ kiểu trường
export * from './field-kinds.js';
// [2026-11-30 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — action-client HTTP
export * from './action-client.js';
// [2026-11-30 08:37 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-30 — CSS dùng chung cho các màn
export * from './screen-css.js';
// [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] KHUNG-I18N-2 — i18n của khung: bộ chuỗi `shell` (vi nguồn, en dịch), makeT, I18nProvider, useT
export * from './shell-messages.js';
export * from './i18n.js';
// [2026-12-05 06:52 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — Dual Trust UI: mô hình trạng thái + thành phần dùng chung
export * from './trust-model.js';
export * from './trust.js';
// [2026-12-06 04:40 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — ngăn bằng chứng: mô hình thuần + thành phần
export * from './evidence-model.js';
export * from './evidence.js';
// [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — biên nhận thiết lập: mô hình thuần + thành phần
export * from './setup-model.js';
export * from './setup-receipt.js';
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — màn Hành trình mặt hàng: mô hình thuần + thành phần + kiểu
export * from './journey-model.js';
export * from './journey.js';
export * from './journey-css.js';
// [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — danh sách trường tuỳ biến theo loại: bảng + xuất + nhập hàng loạt
export * from './item-fields-model.js';
export * from './item-fields.js';
// [2026-12-07 10:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u1 · u9 — màn đăng nhập / đổi mật khẩu tạm / nút Đăng xuất mặc định của lõi
export * from './auth-model.js';
export * from './auth-screen.js';
// [2026-12-09 08:33 PM Johnny Chu - Chu Hoàng Anh] S003-15d — nhớ ghim ngăn bộ lọc theo máy (thuần)
export * from './filter-pin-model.js';
// [2026-12-09 10:31 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6
export * from './column-prefs-model.js';
// [2026-12-09 11:37 PM Johnny Chu - Chu Hoàng Anh] S003-13 — màn Tình trạng nền tảng
export * from './scoreboard-model.js';
export * from './platform-status.js';
// [2026-12-21 08:22 PM Johnny Chu - Chu Hoàng Anh] WSF-1 (ADR-0024) — workspace: client session (seat, abort, wipe) and components
export * from './workspace-model.js';
export * from './workspace.js';
