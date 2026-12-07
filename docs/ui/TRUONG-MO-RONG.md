# Thông tin thêm: trường app khai thêm vào thực thể (S007-V2-5)

<!-- [2026-12-02 07:04 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — tài liệu giao diện trước: mockup e1…e4 chờ chủ duyệt; chưa có mã -->

<!-- [2026-12-02 07:31 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — chủ duyệt mockup e1…e4 + Q-E-1 / Q-E-2 theo đề xuất -->
**Mockup (chủ DUYỆT 2026-12-02 07:31 PM):** [`mockup-src/truong-mo-rong.html`](mockup-src/truong-mo-rong.html). Mở `#e1` … `#e4` để xem từng khung.
Ảnh: [e1 form](mockup-shots/e1-truong-mo-rong-form.png) · [e2 chi tiết](mockup-shots/e2-truong-mo-rong-chi-tiet.png) · [e3 bốn trạng thái](mockup-shots/e3-truong-mo-rong-bon-trang-thai.png) · [e4 điện thoại](mockup-shots/e4-truong-mo-rong-dien-thoai.png). Chụp lại: `node packages/web-shell/test/chup/chup-truong-mo-rong.mjs`.

**Người đọc:** chủ (duyệt mockup, trả lời Q-E-1 / Q-E-2) và lane I (làm sau khi duyệt).

## 1. Vì sao

Một app có thể thêm trường vào thực thể của app khác hoặc của lõi bằng `extendEntity`. Ví dụ: app Kế toán thêm "Tài khoản khấu hao" vào Tài sản.
- Lõi đã gửi các trường này trong metadata màn (`form.extension { app, fields }`) và có action đọc / ghi riêng (`<thực thể>.<app>.get` / `.set`).
- web-shell hiện **không vẽ** chúng. Người dùng không thấy và không sửa được ([đối chiếu §3](DOI-CHIEU-WEB-SHELL.md), V2-5).

Hai điểm khác trường thường, mockup phải thể hiện:
1. **Lưu riêng:** phần mở rộng ghi bằng action của app (`.set`), không đi cùng action lưu bản ghi. Bước sau có thể lỗi khi bước trước đã lưu.
2. **Giá trị theo bậc:** trường lưu kiểu `meta` có thể đặt riêng cho **cả đơn vị / một tổ chức / một chi nhánh**. Khi đọc, lõi trả cả `source` để biết giá trị đến từ bậc nào. Trường kiểu `extension` (lưu theo bản ghi) chỉ đặt ở bậc đơn vị.

## 2. Các khung

| Khung | Nội dung |
|---|---|
| e1 | Sheet sửa: trường của thực thể, rồi nhóm **"Thông tin thêm · <tên app>"**. Một nút Lưu: lưu bản ghi rồi lưu phần mở rộng (bậc đơn vị). Bước 2 lỗi ⇒ sheet vẫn mở, câu nói rõ "đã lưu tài sản, chưa lưu Thông tin thêm" + cách sửa. Ô bị che / chỉ xem theo `masked` / `readOnly` của lõi. |
| e2 | Chi tiết: mục "Thông tin thêm" có nhãn **nguồn theo bậc** ("theo chi nhánh Quận 1", "mặc định đơn vị", "đã che"). Nút "Sửa thông tin thêm…" mở sheet có **"Áp cho"**: cả đơn vị / tổ chức / chi nhánh. Nút lưu nói rõ phạm vi ("Lưu cho Quận 1"). |
| e3 | Bốn trạng thái của mục: đang tải · chưa có (nút "Nhập thông tin thêm…") · lỗi (câu + cách sửa + mã, phần còn lại của chi tiết vẫn hiện) · không có quyền. App không khai trường nào ⇒ không có mục. |
| e4 | Điện thoại 390 px: mục thành thẻ; sheet đáy; "Áp cho" là ô chọn; nút cao 44 px. |

## 3. Câu chờ chủ

| Mã | Câu | Đề xuất ⇒ chủ chốt 2026-12-02 |
|---|---|---|
| Q-E-1 | Sheet sửa bản ghi lưu luôn "Thông tin thêm" bằng **một nút Lưu** (e1), hay nhóm này có nút Lưu riêng? | một nút: người dùng không phải nhớ bấm hai lần; lỗi bước 2 báo rõ phần nào đã lưu · ✅ **chốt** |
| Q-E-2 | Hiện bậc nguồn của giá trị ngay trên chi tiết (e2), hay chỉ khi rê chuột? | hiện luôn: người xem biết vì sao chi nhánh này khác chi nhánh kia · ✅ **chốt** |

## Checklist A — giao diện theo mockup (chủ đã duyệt — được làm)

| Mục | Khung | Lớp cài đặt | Trạng thái |
|---|---|---|---|
| Nhóm "Thông tin thêm · app" trong sheet thêm / sửa, một nút Lưu, lỗi bước 2 trong sheet | e1 | 1 | ☑ |
| Ô mở rộng theo kiểu (dùng chung sổ kiểu trường), che / chỉ xem theo lõi | e1 | 1 | ☑ (ô bị che: test SSR; trình duyệt chưa thử vì khoá dùng thử là owner) |
| Mục "Thông tin thêm" trên chi tiết, nhãn nguồn theo bậc | e2 | 1 | ☑ |
| Sheet "Sửa thông tin thêm" với "Áp cho" (đơn vị / tổ chức / chi nhánh); trường `extension` khoá ở bậc khác kèm lý do | e2 | 1 | ◐ chỉ "Cả đơn vị"; tổ chức / chi nhánh khoá kèm lý do tới khi lane T chỉ nguồn danh sách |
| Bốn trạng thái; không có trường ⇒ không có mục | e3 | 1 | ☑ |
| Điện thoại: thẻ, sheet đáy, nút 44 px | e4 | 1 | ☑ (390 px, không tràn ngang) |

<!-- [2026-12-02 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — cập nhật checklist sau khi làm -->
## Checklist B — mã

| Mục | Trạng thái |
|---|---|
| Đọc `form.extension` từ `core.meta.screens` khi app truyền `app` (màn được dựng kèm `app`) | ☑ `extension-model.ts` |
| Gọi `<app>.<thực thể>-ext.get` và `.set` (kèm `scope`); không gửi lại ô bị che | ☑ — `.get` chưa kèm `orgId` / `branchId` đang xem (chi tiết chưa có ngữ cảnh chi nhánh) |
| Danh sách tổ chức / chi nhánh cho ô "Áp cho": nguồn nào ở lõi? — **cần lane T chỉ ra action** (LANES §9.4) | ☐ chờ lane T |
| Test HTTP trên app mẫu (app `vdkt` mở rộng Tài sản, màn `vidu.tai-san-kt`) + self-check trình duyệt chỉ đọc [`docs/tools/thong-tin-them.selfcheck.js`](../tools/thong-tin-them.selfcheck.js) | ☑ |

## Bằng chứng (2026-12-02, Edge headless, app mẫu, khoá owner)

| Màn | Bề rộng | Kết quả |
|---|---|---|
| `#/vidu.tai-san-kt/detail/<id>` | 1270 px | PASS 5 · FAIL 0 · SKIP 1 (không có trường bị che với khoá owner) |
| `#/vidu.tai-san-kt/form/<id>` | 1270 px | PASS 5 · FAIL 0 · SKIP 1 |
| hai màn trên | 390 px | PASS 5 · FAIL 0 · SKIP 1 mỗi màn |
| Kiểm phân biệt: bỏ một nhãn nguồn / thêm nút chính thứ hai | 1270 px | FAIL đúng chỗ (mục 4 / mục 6) |
| Lưu qua sheet sửa (một nút) ⇒ đọc lại `.get` | 1270 px | giá trị mới, nguồn `tenant`, quay về chi tiết |
