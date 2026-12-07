# Đối chiếu kiểu trường: lõi khai × web-shell vẽ (S007-V-1)

<!-- [2026-12-02 03:31 PM Johnny Chu - Chu Hoàng Anh] S007-V-1 — mảng ② bước 1 của 40-HOAN-THIEN-LANE-I.md: đối chiếu metadata lõi gửi với renderer web-shell; ra danh sách việc V-2 còn lại -->

**Người đọc:** lane I (làm phần còn thiếu) và lane T (phần cần thêm ở lõi).
**Đọc từ:** `origin/main` @ `e915781` (sau #224).

**Nguồn hai phía:**
- Lõi: `field.*` và `FieldDef` ở `packages/platform/src/entity/entity.ts`; `fieldUi` / `screenMeta` ở `entity/screen.ts`; `ColType` ở `core/list.ts`; cột màn chứng từ ở `core/document-search.ts`.
- web-shell: `field-kinds.ts` (cách hiện + ô nhập + kiểm), `components.tsx` (`ListScreen`, `FieldInput`, `FormSheet`, `DetailScreen`), `model.ts` (`FieldMeta`, `ScreenMeta`, `filterChips`, `validateForm`).

**Test giữ bảng này đúng:** `packages/web-shell/test/doi-chieu-kieu-truong.test.mjs`. Test đọc danh sách kiểu từ mã lõi. Có kiểu mới mà web-shell không có cách vẽ, và cũng chưa ghi trong danh sách "còn thiếu" của test, thì test trượt. Khi đóng một chỗ thiếu, phải bỏ nó khỏi danh sách trong test.

## 1. Kiểu trường của form (`field.*` → `FieldDef.kind`)

| Kiểu | Cột danh sách | Bộ lọc (chip) | Ô nhập form | Chi tiết | Kiểm phía trình duyệt |
|---|---|---|---|---|---|
| `text` | ☑ chữ | ☑ | ☑ ô chữ, `maxLength` | ☑ | ☑ độ dài |
| `code` | ☑ (cột kiểu `text`) | ☑ | ☑ ô chữ | ☑ | ☑ độ dài · ☐ `pattern` (lõi không gửi biểu thức) |
| `number` | ☑ theo `scale` của trường form cùng tên (V2-2) | ☑ | ☑ ô số thập phân | ☑ theo `scale` | ☑ số chữ số, `min` / `max` |
| `money` | ☑ `15.000.000,00` như chi tiết (V2-2) | ☑ | ☑ | ☑ theo `scale` (mặc định 2) | ☑ |
| `bool` | ☑ Có / Không | ☑ | ☑ ô tích | ☑ | — |
| `enum` | ☑ nhãn (`valueLabels`) | ☑ nhãn | ☑ ô chọn hiện nhãn | ☑ nhãn | ☑ giá trị có trong danh sách |
| `date` | ☑ dd/mm/yyyy | ☑ | ☑ ô ngày | ☑ dd/mm/yyyy | ☑ YYYY-MM-DD |
| `ref` | ☑ nhãn trong dòng (`<trường>__display`) | ☑ (mã) | ☑ ô chọn tải lười, phân trang | ☑ nhãn qua `ref.get` | ☑ đã chọn |

## 2. Kiểu cột danh sách (`ColType` của lõi)

Màn chứng từ của lõi (`core/document-search.ts`) và cột "Lưu trữ lúc" (`archived_at`) dùng những kiểu không có trong `field.*`:

| Kiểu cột | Lõi dùng ở | web-shell hiện | Thiếu |
|---|---|---|---|
| `datetime` | `archived_at`, thời điểm chứng từ | ☑ giờ máy người xem `HH:MM dd/mm/yyyy` (V2-1) <!-- [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1…3 --> | — |
| `status` | trạng thái chứng từ | ☑ nhãn từ `detail.document.states` của màn; không có nhãn ⇒ mã (V2-3) | — |
| `partner` · `branch` · `user` | đối tượng, đơn vị, người tạo của chứng từ | ◐ mã thô | chấp nhận được trước mắt; nhãn cần lõi trả kèm như `ref` (`__display`) |
| `qty` · `item` · `contact` | khai ở `ColType`, chưa thấy lõi dùng | ☐ chữ thô | làm khi có màn dùng |

## 3. Thuộc tính metadata lõi gửi

| Thuộc tính | Lõi gửi ở | web-shell dùng | Ghi chú |
|---|---|---|---|
| `required` | `form.fields` | ☑ dấu `*` + kiểm | — |
| `values` / `valueLabels` | `form.fields`, `list.columns`, `list.filters` | ☑ | — |
| `min` / `max` / `scale` | `form.fields` | ☑ form, chi tiết, cột danh sách (lấy từ `form.fields` cùng tên — V2-2) | lõi không gửi `scale` ở `list.columns` |
| `default` | `form.fields` | ☑ giá trị đầu khi thêm mới | — |
| `masked` / `readOnly` | `form.fields` (theo người xem) | ☑ ô khoá + "đã che" | — |
| `ref` | `form.fields`, `list.columns` | ☑ | — |
| `storage` | `form.fields` | — | thông tin cho lõi, giao diện không cần |
| `form.extension` (trường app khai thêm bằng `extendEntity`) | `screenMeta` khi gọi kèm `app` | ☐ **không vẽ** ở form lẫn chi tiết | lưu qua action giá trị mở rộng của lõi |
| `list.filters[].ops` | `list.filters` | ☑ "＋ Thêm lọc" → sheet "Tất cả bộ lọc" (V2-4, #227) <!-- [2026-12-02 06:40 PM Johnny Chu - Chu Hoàng Anh] S007-V2-4 --> | — |
| `list.columns[].sort` | `list.columns` | ☑ bấm tiêu đề cột để sắp | — |
| `nextCursor` | phản hồi `list` | ☑ "Tải thêm" nối trang sau vào danh sách đang xem, URL giữ nguyên (V2-6) <!-- [2026-12-02 07:35 PM Johnny Chu - Chu Hoàng Anh] S007-V2-6 --> | — |
| `pattern` của `code` | **không gửi** | — | lõi kiểm ở máy chủ; lỗi về đúng trường |

## 4. Việc còn lại (V-2), theo thứ tự đề xuất

| # | Việc | Ai | Cần mockup? |
|---|---|---|---|
| V2-1 | ☑ Kiểu `datetime`: hiện giờ địa phương (PR này) | I | không |
| V2-2 | ☑ Cột `number` / `money` lấy `scale` từ `form.fields` cùng tên (PR này) | I | không |
| V2-3 | ☑ Cột `status` lấy nhãn từ `detail.document.states` (PR này) | I | không |
| V2-4 | ☑ Ô thêm bộ lọc theo `list.filters[].ops` (#227; mockup f1 / f16 chủ đã duyệt 2026-11-28) | I | đã có |
| V2-5 | Vẽ `form.extension` ở form và chi tiết | I | **có**: mockup e1…e4 [chủ đã duyệt 2026-12-02](TRUONG-MO-RONG.md) <!-- [2026-12-02 07:04 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 --> · ◐ đã làm, "Áp cho" tổ chức / chi nhánh chờ lane T <!-- [2026-12-02 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 --> |
| V2-6 | ☑ "Tải thêm" nối trang sau (chủ chốt 2026-12-02: "nối thêm dòng vào danh sách hiện tại để liền mạch") | I | — |
| V2-7 | Nhãn cho `partner` / `branch` / `user` | lõi trả kèm (lane T) rồi I vẽ | — |

V2-1…V2-3 là sửa hiển thị, không đổi bố cục: đã làm cùng PR với tài liệu này <!-- [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1…3 -->. V2-4 làm theo mockup f1 / f16 đã duyệt. V2-5 cần mockup trước (luật giao diện trước).
