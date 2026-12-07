<!-- [2026-11-30 08:41 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-68 — README của @bizcity/web-shell: dựng giao diện app bằng khung -->
# @bizcity/web-shell

Khung giao diện của OpenSilk: vẽ màn **danh sách / form / chi tiết** từ metadata máy chủ (`core.meta.screens`), cùng chân trang phiên bản, màn Tổng quan, thanh Bàn soi và khe mở rộng. React 18 là phụ thuộc ngang hàng; gói không kèm bundler (ADR-0005).

Ví dụ chạy được từ đầu tới cuối: [`examples/`](../../examples/README.md) (sổ tài sản, đơn xin nghỉ).

## Dựng một app trong 5 bước

1. **Máy chủ** — khai thực thể + màn (`defineEntity`, `defineScreen`), gắn action bằng `mountActions`. Fastify của app phải có bộ kiểm zod:
   `app.setValidatorCompiler(validatorCompiler); app.setSerializerCompiler(serializerCompiler)` (`fastify-type-provider-zod`).
2. **Bảng tuyến** — đưa cho trình duyệt `{ <mã action>: { method, path, write } }` từ chính các action đã gắn (xem `examples/app.mjs`).
3. **Gọi action** — `createHttpCall(routes, { headers })` ⇒ hàm `call`. Quy ước: `call` trả **đầu ra của action** (list ⇒ `{ data, meta }`, get ⇒ bản ghi), lỗi ném đúng phong bì lõi `{ code, message, details, requestId, status }`.
4. **Vẽ màn** — `call('core.meta.screens', { key })` ⇒ `<ScreenRenderer meta call route onRoute />`. Giữ `route` trên URL (R-ROUTE).
5. **Kiểu** — nạp `tokens.css` của `bizcity_ux@1`, rồi `<ScreenStyles />` (màn), `<DashboardStyles />` (Tổng quan, chân trang), `<InspectorStyles />` (Bàn soi, khi bật).

## Mục xuất

| Đường | Có gì |
|---|---|
| `@bizcity/web-shell` | mọi mục dưới đây |
| `/components` | `ListScreen`, `FormSheet`, `DetailScreen`, `ScreenRenderer`, `DocumentDetail`, `EntityActivities`, `MyTasks`, `NotificationBell`, `RefPicker`, `RefLabel` |
| `/model` | hàm thuần: URL danh sách, kiểm form (`validateForm`), `formInput` (bỏ ô chỉ đọc / bị che), `runBulk` + `bulkSummary` (hàng loạt báo từng dòng) |
| `/field-kinds` | sổ kiểu trường (`fieldKind`, `registerFieldKind`); số / tiền là chuỗi thập phân, không `Number` |
| `/action-client` | `createHttpCall`, `buildRequest` |
| `/slots` | khe mở rộng công khai (`Slot`, `registerSlotWidget`, `SlotRegistry`); danh sách khe ở `slots.lock.json` (chỉ thêm) |
| `/footer` | `OpenSilkFooter` — "Open Silk phiên bản x" từ `core.meta.about` |
| `/dashboard`, `/dashboard-css` | `DashboardScreen` + CSS |
| `/inspector-bar`, `/inspector-css` | thanh Bàn soi (`registerInspectorBar()` cắm vào khe `shell:footer:before`) |
| `/screen-css` | `ScreenStyles` — CSS các màn, chỉ token |
| `/auth-screen`, `/auth-model` | <!-- [2026-12-07 10:37 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> `SignInScreen` (u1: đăng nhập · quên mật khẩu · tạm khoá), `ChangePasswordScreen` (u9: bắt đổi mật khẩu tạm), `SignOutButton` (thu hồi phiên ở máy chủ rồi mới báo app), `AuthStyles`; <!-- [2026-12-07 11:09 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> `AcceptInviteScreen` (u9 ①), `ResetPasswordScreen` (u9 ②), `AuthLinkInvalid` (u9 ③), `PasswordMeter`; `parseAuthLink` đọc liên kết trong thư; hàm thuần `signInInput`, `authProblem`, `nextAfterSignIn`. App dùng màn này, không tự vẽ màn đăng nhập |

## Luật (đọc trước khi sửa gói)

- Mọi đọc / ghi qua `call`; không `fetch` riêng trong thành phần. Giao diện **không tự kiểm quyền** — máy chủ lọc nút / trường trong metadata và chặn khi bị lách.
- Màu chỉ token (`var(--…)`), không mã hex (SC-UX-1); có bản điện thoại (≤ 640 px).
- Nút ghi khoá khi đang chạy; sau action trên màn chi tiết thì **đọc lại bản ghi** (đầu ra action không phải bản ghi).
- Tiền / số: không `Number` / `parseFloat`; ngày hiện `dd/mm/yyyy`, gửi lên `YYYY-MM-DD`.
- Không dùng `ref` / `key` làm tên prop.
- Lỗi đã gặp và cách phòng: [`docs/LOI-DA-GAP.md`](../../docs/LOI-DA-GAP.md) (nhóm B).

## Kiểm

`pnpm test` chạy `packages/web-shell/test/*.test.mjs`: hàm thuần, render máy chủ, và app mẫu qua HTTP thật (`app-mau-http.test.mjs`, cần `TEST_DATABASE_URL`). Ảnh chạy thật ở `examples/anh/`, bộ chụp mockup ở `test/chup/`.
