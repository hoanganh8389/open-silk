<!-- [2026-12-04 10:47 AM Johnny Chu - Chu Hoàng Anh] DX-UI — đề xuất chuẩn bảng dữ liệu / sheet / dialog cho web-shell theo phản hồi của chủ 2026-12-04; CHỜ CHỦ CHỐT trước khi viết mã (R-FLOW: đổi API dùng chung) -->
# 42 · Chuẩn bảng dữ liệu, sheet, dialog của web-shell — đề xuất

> **Trạng thái:** <!-- [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT --> **ĐÃ CHỐT** — chủ đồng ý cả bảy khuyến nghị (2026-12-04, sau bản phân tích): Q-DT-1 giữ con trỏ + "Đang xem X / Y" + cỡ trang, không số trang; Q-DT-2 lọc ở tiêu đề cột, cùng tham số URL; Q-DT-3 Shift + bấm sắp nhiều cột; Q-DT-4 dòng tổng theo bộ lọc từ `meta.sums`; Q-DT-5 mọi sheet là lớp phủ, rồi gộp ruột với ui-kit; Q-DT-6 ẩn / hiện cột trên màn trước, xuất theo cột là đề xuất chuẩn riêng (bizcity-platform); Q-DT-7 đóng nhánh `feat/m2-ui-kit` cũ (ui-kit trên main đã đi xa hơn qua #160, #172), làm tiếp theo việc mới của lane I. **Tiến độ:** Q-DT-5 bước 1 (PR #295), Q-DT-3 + Q-DT-4 (PR bước 1); còn Q-DT-1, Q-DT-2, Q-DT-5 bước 2, Q-DT-6.
> **Thuộc:** PHASE-005 · 40 View Framework.
> **Chạm:** việc đang giữ chỗ M2 S003-12 ui-kit (lane I; nhánh `feat/m2-ui-kit`, chưa gộp, dừng từ 2026-12-01).

Chủ báo ngày 2026-12-04, trên app mẫu: "chưa có chuẩn dialog, sheet, datatable, lọc tìm kiếm, filter theo cột, order, export xlsx / csv / json, phân trang, chưa dùng được". PR `feat/dx-ui-shell-fixes` đã sửa phần **hỏng**, gồm nút chính nhạt khi rê chuột, xuất không tải tệp, ô tìm giữ chữ cũ, menu và chân trang (L-148…151). Tài liệu này xử lý phần **thiếu chuẩn**.

## 1. Hiện có và chỗ còn thiếu

Kiểm trên mã `main` 2026-12-04:

| Năng lực | Hiện có | Còn thiếu |
|---|---|---|
| Sắp xếp | Bấm tiêu đề cột: một cột, tăng ⇄ giảm. Hợp đồng `bizcity_list@1` nhận nhiều cột. | Sắp nhiều cột; mũi tên chiều sắp chưa rõ. |
| Tìm | Ô tìm trên trường khai `search`, Enter để áp. | Tìm khi gõ (có trễ); nút xoá. |
| Lọc | Nút "＋ Thêm lọc" mở sheet theo trường khai `filters`, đủ phép (`eq in between null…`); có chip; bộ lọc đã lưu (của tôi + dùng chung). | **Lọc ngay ở tiêu đề cột.** |
| Phân trang | Con trỏ, nút "Tải thêm" nối trang sau. Không dùng OFFSET, đúng với dữ liệu lớn. | Không hiện tổng số dòng; không chọn cỡ trang; không có số trang. |
| Xuất | CSV, JSON, NDJSON, XLSX theo đúng bộ lọc, tối đa 10 000 dòng. Từ PR này tải được tệp. | Chọn cột để xuất. |
| Tổng cột | Lõi trả `meta.sums` (`field.money(…, { sum: true })`). | **Bảng không hiện dòng tổng.** |
| Chọn dòng + thao tác hàng loạt | Có (`meta.bulk`). | — |
| Ẩn / hiện cột, đổi độ rộng | — | Chưa có. |
| Sheet / dialog | **Hai bộ song song.** Màn danh sách, form, lọc (`components.tsx`) tự vẽ `FormSheet` / `FilterSheet` / nút. Màn cài đặt, đồng bộ, chủ dữ liệu dùng ui-kit `Sheet`, `Confirm`, `Btn`. | Một chuẩn duy nhất. |
| Điện thoại | Bảng thành thẻ theo nhãn cột. | — |

## 2. Đề xuất cần chủ chốt

| Mã | Câu hỏi | Đề xuất | Lý do |
|---|---|---|---|
| Q-DT-1 | Phân trang theo con trỏ ("Tải thêm") hay theo số trang? | **Giữ con trỏ.** Thêm: dòng "Đang xem X / Y" (lấy `count=exact` khi người dùng bấm, không mặc định), chọn cỡ trang 25 / 50 / 100 / 200, nút "Về đầu". Không làm số trang. | Số trang cần OFFSET: chậm và lệch dòng khi dữ liệu đổi. Con trỏ đã có, đúng hợp đồng. |
| Q-DT-2 | Lọc ở tiêu đề cột? | **Có.** Mỗi cột có trong `filters` thêm một nút phễu ở tiêu đề, mở ô nổi dùng **cùng** bộ phép và tham số URL `f.<cột>.<phép>` với sheet lọc. Không đổi hợp đồng. | Đúng thói quen bảng tính; một nguồn sự thật là URL. |
| Q-DT-3 | Sắp nhiều cột? | **Có:** bấm để sắp một cột; Shift + bấm để thêm cột; số thứ tự sắp hiện ở tiêu đề. | Hợp đồng đã hỗ trợ. |
| Q-DT-4 | Dòng tổng? | **Có:** cột khai `sum` có dòng tổng ở chân bảng, tính theo **đúng bộ lọc**, lấy từ `meta.sums`. Không cộng ở trình duyệt (R-MONEY). | Dữ liệu đã có sẵn. |
| Q-DT-5 | Một chuẩn sheet / dialog | **Sheet** (khung trượt bên phải) cho form, lọc, chi tiết phụ. **Dialog** (giữa màn) chỉ để xác nhận (ui-kit `Confirm`, gõ lại khi nguy hiểm). Dời `FormSheet` / `FilterSheet` / nút của màn danh sách sang ui-kit `Sheet` / `Btn`. Giữ tên lớp `bz-*` để app cũ không vỡ. | Hết hai bộ song song; lỗi kiểu L-148 không lặp ở bộ thứ hai. |
| ↳ Q-DT-5 · chốt | <!-- [2026-12-04 12:11 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 --> Chủ chốt 2026-12-04: mọi sheet của view framework mở thành **lớp phủ**. | **Bước 1 xong:** `SheetFrame` (web-shell) — lớp phủ cố định, panel phải (điện thoại: từ dưới lên), Esc ở bất kỳ đâu + bấm nền để đóng (không đóng khi đang lưu), khoá cuộn, đưa con trỏ vào ô đầu, `aria-modal`; `FilterSheet`, `FormSheet`, `EditForm` dùng chung; form mở **trên** danh sách (thêm) hoặc chi tiết (sửa, Huỷ về chi tiết). **Bước 2 còn lại:** gộp mã vẽ ruột sheet với ui-kit `Sheet` / `Btn`. | Kiểm trình duyệt `sheets-are-overlays` (`examples/personal-assets/test/ui.test.mjs`): bảng không dịch khi mở lọc; panel cố định sát mép phải; Esc / bấm nền đóng. |
| Q-DT-6 | Ẩn / hiện cột | **Có, bậc sau:** chọn cột, lưu theo người (`user_meta`, như bộ lọc đã lưu). Áp cho cả xuất. | Cần cho bảng nhiều cột; không gấp bằng Q-DT-1…5. |
| Q-DT-7 | Ai làm? | Gộp vào **M2 S003-12 ui-kit**: nhận lại việc đang dừng, gộp nhánh `feat/m2-ui-kit` với `main` trước, rồi làm Q-DT-1…5 theo thứ tự trên. | Tránh một bộ thứ ba; đúng lane I. |

**Nghiệm thu đề xuất** (mỗi mục có test trình duyệt như `examples/personal-assets/test/ui.test.mjs`):

- lọc ở tiêu đề cột đổi URL và kết quả;
- Shift + bấm sắp hai cột;
- dòng tổng khớp `meta.sums` sau khi lọc;
- "Đang xem X / Y" đúng;
- form và lọc mở bằng cùng một `Sheet` của ui-kit;
- trên điện thoại vẫn thành thẻ.

## 3. Ngoài phạm vi

- Lưới sửa tại chỗ kiểu bảng tính.
- Kéo thả đổi thứ tự cột.
- Nhóm dòng.
- Biểu đồ trong bảng.

## 4. Thứ tự thực hiện đã chốt

<!-- [2026-12-04 02:46 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT -->
| Bước | Nội dung | Trạng thái |
|---|---|---|
| 0 | Q-DT-5 bước 1 — mọi sheet là lớp phủ | PR #295 |
| 1 | Q-DT-4 dòng tổng + Q-DT-3 sắp nhiều cột | PR bước 1 — test: `web-shell/test/list-ux.test.mjs`, trình duyệt `totals-and-multisort` |
| 2 | Q-DT-1 "Đang xem X / Y" + cỡ trang | #555 <!-- [2026-12-09 09:22 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-1 --> — chân danh sách: Đang xem X (Đếm tổng khi bấm, count=exact) / Y · Tải thêm · Mỗi lần tải 25 / 50 / 100 / 200 (URL `limit`) · Về đầu; test `web-shell/test/dang-xem.test.mjs`, trình duyệt `docs/tools/dang-xem.selfcheck.js` (SKIP) |
| 3 | Q-DT-5 bước 2 — gộp ruột sheet với ui-kit | ✓ 2a (#557) · 2b (#559) <!-- [2026-12-09 09:49 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2b --> <!-- [2026-12-09 09:33 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-5 bước 2a -->: một hành vi cho mọi sheet — `useSheetBehavior` ở ui-kit (Esc · khoá cuộn · con trỏ vào ô đầu), `SheetFrame` dùng chung, ui-kit `Sheet` thêm khoá cuộn + con trỏ; khung + CSS giữ (L-99). 2b: nút đầu / chân sheet lọc, sheet thêm / sửa, Thông tin thêm, sheet Nhập là ui-kit `Btn` (giữ `bz-primary`, CSS `.bz-sheet button` giữ — L-99) |
| 4 | Q-DT-2 lọc ở tiêu đề cột | ✓ #562 <!-- [2026-12-09 10:24 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-2 -->: nút ▾ ở tiêu đề mọi cột có trong `filters` (sáng khi URL đang lọc cột đó) ⇒ ô nổi `ColumnFilterPop` cùng phép + ô nhập với sheet lọc, ghi cùng `f.<cột>.<phép>`, giữ bộ lọc cột khác; "Bỏ lọc cột này". Trước đó: <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — sổ ghi theo mã --> có qua #495 (DataGrid chế độ máy chủ: ô lọc theo cột ⇒ bộ lọc lõi trên URL); chưa đối chiếu từng tiêu chí của Q-DT-2 |
| 5 | Q-DT-6 ẩn / hiện cột trên màn | ✓ #566 <!-- [2026-12-09 10:35 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 -->: cột ẩn lưu theo NGƯỜI qua `core.me.meta` (app khai khoá json, truyền `columnsKey` như `viewsKey`), độ rộng vẫn theo máy; đọc lỗi ⇒ dùng lựa chọn của máy, ghi lỗi ⇒ trả lại + câu báo. "Áp cho cả xuất" còn ở dòng 6. Trước đó: <!-- [2026-12-09 08:56 PM Johnny Chu - Chu Hoàng Anh] SO-SACH-I — sổ ghi theo mã --> có qua #495 (DataGrid: chọn cột hiện, nhớ theo máy, "Đặt lại"); chưa đối chiếu từng tiêu chí của Q-DT-6 |
| 6 | Xuất theo cột đang hiện — đề xuất chuẩn `bizcity_list@1` trước | ◐ đề xuất xong (#568) <!-- [2026-12-09 10:51 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — đề xuất 43 -->: [doc 43](43-DE-XUAT-XUAT-THEO-COT.md) — tham số `columns` cho xuất (A1–A9), sửa R-STD-LIST-6 theo cách đang chạy; chủ **đã duyệt** Q-XC-1…3 (2026-12-09) <!-- [2026-12-09 11:00 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — chủ duyệt Q-XC-1…3, phần web-shell -->; web-shell xong (PR này: gửi `columns` khi ẩn cột, lõi chưa hỗ trợ ⇒ thử lại đủ cột + báo); **còn** sửa chuẩn (repo `bizcity-platform`) + lõi xuất (lane T) |
