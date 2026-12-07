<!-- [2026-11-30 07:44 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — hai app mẫu của đường vàng (PHASE-007, chủ chốt: sổ tài sản + đơn xin nghỉ) -->
# App mẫu — đường vàng của OpenSilk

Hai app nhỏ viết bằng khung khai báo của lõi, để thấy "khai thực thể + màn ⇒ có app" và để đo (lane A, S007-A-8) số dòng / thời gian có khung so với tự viết.

| App | Tệp máy chủ | Dòng mã | Bảng | Lõi sinh ra |
|---|---|---|---|---|
| [so-tai-san](so-tai-san/) | `module.mjs` | 23 | `migrations/9001_vidu_tai_san.sql` (20 dòng) | thêm · sửa · lưu trữ · đọc · danh sách (tìm, lọc, sắp, con trỏ) · xuất · nhập chạy thử · hoạt động / ghi chú · màn danh sách / form / chi tiết |
| [don-xin-nghi](don-xin-nghi/) | `module.mjs` | 44 | `migrations/9002_vidu_don_nghi.sql` (23 dòng) | như trên + action nghiệp vụ **Duyệt** (quyền riêng, chống gửi lặp, bằng chứng; nút trên chi tiết + thao tác hàng loạt, chỉ hiện cho người có quyền) |
| [personal-assets](personal-assets/) <!-- [2026-12-03 08:25 PM Johnny Chu - Chu Hoàng Anh] DX-P0 --> | `module.mjs` | 24 | `migrations/9101_personal_assets.sql`, `9102_…warranty.sql` | đường đầy đủ **một yêu cầu → mockup (không CSDL) → duyệt → app chạy (PostgreSQL, RLS) → một vòng sửa**: `run.mjs preview / approve / dev`, xem [README](personal-assets/README.md) |

Dòng mã đếm không tính dòng trống và chú thích.

## Mỗi app có gì

- `module.mjs` — `defineEntity` (trường, kiểm dữ liệu, quyền) + `defineScreen` (cột, tìm, lọc, nút, menu); đơn xin nghỉ thêm một `defineAction`.
- `migrations/9xxx_*.sql` — bảng của app; lõi không tạo bảng (ADR-0001 D2). Cột bắt buộc: `id`, `tenant_id`, `created_by`, `updated_at`, `archived_at`; bật RLS theo đơn vị.
- Giao diện: không viết màn. `@bizcity/web-shell` vẽ danh sách / form / chi tiết từ `core.meta.screens` (đã lọc theo quyền ở máy chủ).

## Chạy thử trên trình duyệt

<!-- [2026-11-30 08:02 PM Johnny Chu - Chu Hoàng Anh] S007-V-2 — máy chủ chạy thử -->
```text
pnpm run build
VI_DU_DEV=1 DATABASE_URL=postgres://<CSDL thử> node examples/server.mjs     ⇒ http://127.0.0.1:8130
```

- `server.mjs` là khung app tối thiểu CHỈ cho máy phát triển: áp migration lõi + app mẫu, một khoá dùng thử sinh mỗi lần chạy (vai owner), gắn action bằng `mountActions`, đưa bảng tuyến cho action-client, phục vụ trang `web/` theo danh sách tệp cố định, chỉ nghe 127.0.0.1.
- <!-- [2026-12-02 02:22 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> **Bàn soi:** chạy với `INSPECTOR=dev` (chỉ máy phát triển; bản thật bị cấm) ⇒ máy chủ bật tracing + gắn `core.inspect.*`, trang cắm thanh Bàn soi vào khe `shell:footer:before`. Không đặt ⇒ không gắn gì, thanh không hiện. Kiểm trên trình duyệt: mở trang, bấm vài màn, dán [`docs/tools/ban-soi.selfcheck.js`](../docs/tools/ban-soi.selfcheck.js) vào Console. Ảnh: [app mẫu có Bàn soi](../docs/ui/mockup-shots/that-i-app-mau.png).
- <!-- [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 --> **Bơm lỗi (chỉ `INSPECTOR=dev`):** máy chủ gắn thêm `vidu.soi.*` ([`ban-soi-thu/module.mjs`](ban-soi-thu/module.mjs): câu trùng / N+1, câu chậm, câu SQL hỏng, gửi trùng, từ chối quyền bằng khoá "chỉ xem") — chỉ SELECT, không ghi bảng nghiệp vụ. Kiểm trên trình duyệt: gõ `window.BZ_BOM_LOI = 'co'` rồi dán [`docs/tools/ban-soi-bom-loi.selfcheck.js`](../docs/tools/ban-soi-bom-loi.selfcheck.js).
- `web/`: React UMD + import map (không bundler); menu từ `core.meta.menu`, màn từ `core.meta.screens`, mọi đọc / ghi qua `createHttpCall` của web-shell; vị trí trên URL (`#/<màn>/<view>/<id>?<lọc>`).
- Ảnh chạy thật: [danh sách tài sản](anh/vd-ds-tai-san.png) · [form thêm](anh/vd-form-tai-san.png) · [danh sách đơn](anh/vd-ds-don-nghi.png) · [chi tiết đơn có nút Duyệt](anh/vd-ct-don-nghi.png).
- **Đường vòng lỗi lõi:** `core.meta.menu` / `core.meta.screens` khai quyền `public` ⇒ route công khai không đọc phiên ⇒ qua HTTP luôn rỗng. `server.mjs` gắn hai action này trên route có xác thực (yêu cầu lane R, LANES §9.4).

## Kiểm

`packages/web-shell/test/app-mau.test.mjs` chạy cả hai app trên Postgres thật qua action của lõi và vẽ màn bằng web-shell từ metadata + dữ liệu thật (`pnpm test` với `TEST_DATABASE_URL`).

## Còn thiếu

- `examples/*` chưa nằm trong workspace pnpm ⇒ app import lõi theo đường dẫn `../../packages/…/dist` và lấy `zod` / `kysely` qua `examples/_deps.mjs`. Khi lane R thêm vào workspace: import `@bizcity/platform/…`, xoá `_deps.mjs`.
- Giá trị `enum` hiện mã thô (`may-tinh`, `cho-duyet`): metadata màn chưa có nhãn cho từng giá trị (yêu cầu lane T).
- Bấm dòng danh sách chưa mở được chi tiết: dòng danh sách của lõi thiếu `id` (lane T đang sửa).
- Người duyệt là tham chiếu nhân viên khi lõi có `field.ref` (lane T, PR #122).
