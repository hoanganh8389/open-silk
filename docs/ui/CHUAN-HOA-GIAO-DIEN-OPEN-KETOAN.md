✅ **chủ đồng ý 2026-12-08.** ✅ **chủ đồng ý 2026-12-08.** ✅ **chủ đồng ý 2026-12-08.** ✅ **chủ đồng ý 2026-12-08.** # Chuẩn hoá giao diện của open-ketoan về web-shell — đánh giá và kế hoạch chuyển

<!-- [2026-12-07 11:41 PM Johnny Chu - Chu Hoàng Anh] S003-21 / S046-9 — chủ 2026-12-07: "Nếu giao diện open-ketoan khá chuẩn thì cũng chuẩn hóa nó về view framework đi, đỡ phát triển song song" -->

**Người đọc:** chủ dự án (chốt §5), lane I (làm phía lõi), đội open-ketoan (đổi import, xoá bản riêng).
**Đo trên:** open-ketoan `origin/dev` `3376acc8`; open-silk `origin/main` sau #486. Số dòng bằng `wc -l`, nơi dùng bằng `git grep -l`.
**Liên quan:** open-ketoan PHASE-046 (bảng phân loại web, [Q046-1](https://github.com/hoanganh8389/open-ketoan/blob/main/docs/phases/PHASE-046-APP-MONG/40-MASTER-CHECKLIST.md)), PHASE-045 tài liệu 60, [ADR-0005](../adr/ADR-0005-web-shell-react.md).
**Trạng thái:** Q-UI-1…5 đã chốt (Q-UI-4 ngày 2026-12-07; Q-UI-1, 2, 3, 5 chủ đồng ý đề xuất ngày 2026-12-08). <!-- [2026-12-08 12:04 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN — chủ: "đồng ý" -->

## 1. Trả lời ngắn: "giao diện open-ketoan có khá chuẩn không?"

**Hành vi thì chuẩn, mã thì chưa theo luật của lõi.**

- **Hành vi:** các thành phần chung của open-ketoan được kế toán dùng hằng ngày và được nhiều người góp (Nguyễn Văn Thủy, kiennt, Võ Hoàng…). Ví dụ `DataGrid` có lọc theo cột, giãn / ẩn cột, dòng tổng, nhóm theo cột, ghim cột, vẽ ảo khi nhiều dòng, xuất Excel đúng những gì đang thấy — bảng của web-shell chưa có phần lớn những thứ này.
- **Mã:** chữ tiếng Việt viết cứng (không qua `t()`), lớp CSS ngoài token `bz-*`, biểu tượng `lucide-react`, import theo đường dẫn của app (`@/lib/...`), và gần như không có test giao diện (3 tệp test trong toàn bộ `apps/web`).

**Kết luận:** chuyển **hành vi** của open-ketoan lên web-shell và đổi mã cho đúng luật lõi; **không** viết lại từ đầu ở lõi, và **không** để lõi tiếp tục làm bản song song. Mỗi thành phần chuyển xong thì open-ketoan xoá bản của mình.

## 2. Đo từng thành phần

Cột "luật lõi": số chỗ vi phạm luật của web-shell — `hex` = mã màu cứng, `style` = `style={{…}}`, `chữ VN` = chuỗi tiếng Việt viết cứng (ước bằng regex, để so tương đối), `chữ KT` = từ kế toán.

| Thành phần open-ketoan | Dòng | Nơi dùng | hex | style | chữ VN | chữ KT | Phụ thuộc ngoài React | Lõi có gì |
|---|---|---|---|---|---|---|---|---|
| `components/DataGrid.tsx` | 682 | 108 | 0 | 7 | 54 | 0 | `lucide-react`; `exceljs` (nạp khi bấm Xuất) | bảng đơn giản bên trong `ListScreen` |
| `components/ui.tsx` (Modal, Drawer, Field, NumInput, Money, Pager, Loading, ErrorBox, Empty, StatusBadge…) | 295 | 246 | 1 | 1 | 36 | 6 | `lucide-react`; `WindowDock` | `ui-kit.tsx`: `Btn`, `Sheet`, `Confirm`, `Pager`, `State`, `Badge`, `Tabs`, `Toast`… |
| `layout/SideNav` · `TabWorkspace` · `WindowDock` · `MenuSearch` | 699 | — | 0 | 3 | 67 | 2 | `react-router-dom`, `lucide-react` | **không có** |
| `layout/AppLayout.tsx` | 198 | 1 | 5 | 2 | 18 | 0 | nhiều thành phần riêng của app (chi nhánh làm việc, công ty mẫu…) | không có |
| `components/PageHeader.tsx` | 65 | 156 | 0 | 0 | 4 | 0 | menu và quy trình của app, react-query | không có |
| `components/filters` | 196 | 93 | 0 | 4 | 30 | 3 | API, chi nhánh, cây đơn vị của app | `FilterSheet` (lọc theo metadata của lõi) |
| `components/ReportPanel.tsx` | 700 | 58 | 1 | 16 | 87 | 2 | API, quyền, chi nhánh, react-query | không có |
| `components/pickers.tsx` | 525 | 83 | 0 | 8 | 52 | 14 | API, chi nhánh, react-query | ô `ref` của `FieldInput` |
| `lib/format.ts` | 176 | 131 | 0 | 0 | 22 | 0 | — | `fmtDecimal` và cách hiện theo kiểu trường (`field-kinds.ts`) |
| `lib/api.ts` | 158 | 340 | 0 | 0 | 3 | 0 | — | `createHttpCall` (gọi theo mã action, không theo đường REST) |

## 3. Kết luận từng thành phần

| Thành phần | Kết luận | Lý do |
|---|---|---|
| `DataGrid` | **Chuyển lên lõi, thành bộ vẽ bảng duy nhất.** `ListScreen` dùng nó để vẽ | lõi thiếu hầu hết tính năng; 108 nơi dùng; chỉ phụ thuộc React + biểu tượng + một hàm xuất |
| Khung app (`SideNav`, `TabWorkspace`, `WindowDock`, `MenuSearch`) | **Chuyển lên lõi** sau `DataGrid` | lõi không có; mọi app (Cake, Kiot…) đều cần |
| `ui.tsx` | **Gộp**: giữ khuôn `Sheet` / `Confirm` của lõi; đưa phần lõi thiếu lên (`Drawer`, `NumInput`, `Money`, `Field`, `Empty`, `ErrorBox`); bỏ bản trùng | hai bên trùng một nửa |
| `PageHeader`, `filters`, `ReportPanel`, `pickers` | **Tách trước, chuyển sau**: phần chung lên lõi, phần gắn chi nhánh / đơn vị / tài khoản ở lại app | đang gọi thẳng API, quyền, chi nhánh của app |
| `AppLayout` | **Giữ ở app** (keo); chỉ ráp các thành phần lõi | gắn chặt chi nhánh làm việc, công ty mẫu |
| `lib/format.ts` | **Gộp vào lõi** khi chuyển `DataGrid` (bảng cần nó) | định dạng tiền / ngày / số lượng là chung |
| `lib/api.ts` | **Giữ ở app** tới khi API đổi sang action của lõi (PHASE-046 đợt 2) | REST theo đường dẫn ≠ gọi theo mã action |
| màn đăng nhập, cài đặt, thông báo, tra mã, nhập Excel | **Lõi đã có**; app thay sau khi đổi API (đã có kế hoạch: bảng chuyển đăng nhập, PHASE-046 đợt 2) | — |
| phiếu, chứng từ, sổ, báo cáo kế toán | **Giữ ở app** | nghiệp vụ |

## 3b. Thứ tự chuyển: theo mức open-ketoan đang dùng

<!-- [2026-12-07 11:54 PM Johnny Chu - Chu Hoàng Anh] S046-9 — chủ: "ưu tiên những gì open-ketoan đang dùng thì chuyển về chuẩn open-silk" -->

Chủ chốt (2026-12-07): **thứ open-ketoan đang dùng nhiều thì chuyển trước**. Đếm số tệp import từng thứ được xuất ra (`git grep -l` trên `origin/dev` `3376acc8`), cộng hai đường: app import thẳng (`@/components/...`, `@/lib/...`) và module import qua lớp `@bizcity/ui-kit` của app (66 tệp).

| Lát | Thứ open-ketoan dùng | Số tệp | Lõi có gì | Việc ở lõi |
|---|---|---|---|---|
| 1 | `Loading` · `ErrorBox` (+ `errorText`) · `Empty` | 221 · 219 · 63 | `State` (đang tải có khung xương, lỗi có cách sửa / mã / mã yêu cầu, không có quyền) | thêm `toUiError` (chuỗi, phong bì lỗi, `Error` ⇒ một dạng); thêm hình cho trạng thái trống và chỗ cắm nút "sửa nhanh"; xuất `Loading` / `ErrorBox` / `Empty` **cùng tên, cùng tham số** với open-ketoan, vẽ bằng `State` — ✅ **xong** (#490, merge 2026-12-08) <!-- [2026-12-08 12:12 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN --> |
| 2 | `PageHeader` | 175 | không có | tách: tiêu đề, mã màn, phụ đề, nút trợ giúp, nút thao tác lên lõi; tra tên màn theo menu và "dữ liệu mặc định" ở lại app (chỗ cắm) — ✅ **xong** (#491, merge 2026-12-08) |
| 3 | `DataGrid` + `Column` + định dạng (`date` 64, `money` 35, `dateTime` 26…) | 133 | bảng trong `ListScreen` | như §3, Q-UI-1, Q-UI-2 — ◐ chia ba: **3a** định dạng + mô hình thuần (`format.ts`, `grid-model.ts`) ✅ #492 · **3b** thành phần vẽ + CSS ✅ #494 · **3c** `ListScreen` vẽ bằng `DataGrid` chế độ máy chủ (Q-UI-1) ✅ #495 <!-- [2026-12-08 12:47 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3c --> <!-- [2026-12-08 12:18 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 3a --> |
| 4 | `Modal` · `Field` · `NumInput` · `Money` · `useViewAgain` | 126 · 81 · 24 · 26 · 26 | `Sheet`, `FieldInput` | ✅ #496 — `@bizcity/web-shell/form-kit`. `Modal` là hộp nhập liệu giữa màn (xem trước rồi Sửa); `Sheet` của lõi vẫn là ngăn trượt cho form ngắn — hai khuôn dùng chung nút, nhãn, lớp phủ. `Field` dùng đúng lớp ô của `FormScreen` (một chuẩn ô) <!-- [2026-12-08 12:54 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 4 --> |
| 5 | `FilterLayout` · `DateRange` · `ListPicker` · `PartnerPicker` · `ItemPicker` | 55 · 47 · 28 · 43 · 25 | `FilterSheet`, ô `ref` | chia hai: **5a** ô ngày + kỳ xem + khung lọc (`date-model`, `filter-kit`) ✅ #497 · **5b** bộ chọn mã (`picker-kit`: `CodePicker` / `ListPicker`; `PartnerPicker` / `ItemPicker` / `AccountPicker` giữ ở app, bọc `CodePicker`) ✅ #498 <!-- [2026-12-08 01:10 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5b -->. Chi nhánh / kho / bộ tham số đã lưu ở lại app <!-- [2026-12-08 01:05 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 5a --> |
| 6 | khung app (`SideNav`, `TabWorkspace`, `WindowDock`, `MenuSearch`) | (mọi màn nằm trong) | không có | Q-UI-3 — chia hai: **6a** khung + menu (`nav-kit`: `AppFrame`, `SideNav`, `MenuSearch`, `MobileNav`, `menuFromMeta`) ✅ #499 · **6b** `TabWorkspace` + `WindowDock` (`dock-kit`; nối chỗ cắm thu nhỏ của `Modal` lát 4 qua `dockModalProps`) ◐ nhánh `feat/ui-tabs-dock` <!-- [2026-12-08 01:21 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6b --> <!-- [2026-12-08 01:17 AM Johnny Chu - Chu Hoàng Anh] CHUAN-HOA-GIAO-DIEN lát 6a --> |

**Không chuyển:** `AccountPicker` (36, kế toán), `BranchSelect` / `useBranches` (44 / 41, chi nhánh làm việc của app), `useApi` / `useQuery` / `useMutation` (52 / 47 / 26, đường gọi API — chờ PHASE-046 đợt 2).

**Lát 0 (điều kiện cho mọi lát, phía open-ketoan):** `apps/web` thêm `@bizcity/web-shell` và một tệp CSS nối token `bz-*` vào màu gốc `giaoDien` của app (giữ nguyên màu, cỡ chữ đang thấy). Chưa có lát 0 thì không lát nào đổi import được.

**Cách đổi rẻ nhất phía open-ketoan:** giữ tên và tham số như cũ, chỉ đổi **nguồn cung**: `@/components/ui` và `uiKitHost` (`provideUiKit`) trỏ sang bản của lõi. 246 tệp app và 66 tệp module không phải sửa ở lần đổi đầu; dọn import thẳng để sau.

## 4. Cách chuyển một thành phần (để không phát triển song song)

1. **Lõi (lane I), một PR:** chép thành phần sang `packages/web-shell`, giữ nguyên hành vi, đổi bốn thứ:
   - chữ qua `t()` (vi nguồn + en, cùng bộ khoá);
   - CSS chỉ token, tiền tố `bz-`, qua `kiem-css`;
   - biểu tượng: SVG nội bộ, bỏ `lucide-react` (web-shell chỉ nhận React làm peer — ADR-0005);
   - phần cần thư viện ngoài (xuất Excel) thành **chỗ cắm**: lõi gọi hàm app đưa vào (§5 Q-UI-2).

   Kèm test (bộ lọc theo cột, sắp, dòng tổng, ẩn cột, xuất đúng phần đang thấy…). Giữ dấu đóng góp của người viết hành vi gốc trong tệp mới.
2. **Đóng băng phía lõi:** từ khi PR mở, lõi không thêm tính năng cho bản cũ của mình (vd bảng trong `ListScreen`).
3. **open-ketoan (đội open-ketoan), một PR sau khi lõi phát hành:** đổi import sang web-shell, xoá bản riêng, chạy lại màn đã dùng nó.
4. **Một nơi sửa:** từ đó mọi sửa lỗi / tính năng của thành phần này làm ở lõi; người góp của open-ketoan mở PR vào open-silk.

## 5. Câu hỏi cần chủ chốt

| # | Câu hỏi | Đề xuất |
|---|---|---|
| Q-UI-1 | `DataGrid` thành bộ vẽ bảng duy nhất, `ListScreen` vẽ bằng nó? | ✅ **chủ đồng ý 2026-12-08.** **Có.** `DataGrid` có hai chế độ: *trên máy* (nhận hết dòng, như open-ketoan hôm nay) và *máy chủ* (`ListScreen` phân trang; ô lọc theo cột gửi thành bộ lọc của lõi; dòng tổng chỉ hiện khi máy chủ trả tổng — không cộng trên trang đang tải để khỏi sai số) |
| Q-UI-2 | Xuất Excel đúng phần đang thấy cần `exceljs`; web-shell không thêm phụ thuộc | ✅ **chủ đồng ý 2026-12-08.** Lõi gọi `onExport({ columns, rows })`; open-ketoan đưa hàm `excelChuan` hiện có; app khác dùng xuất ở máy chủ của lõi (`<entity>.export`) |
| Q-UI-3 | Khung app cần điều hướng (`react-router-dom`) | ✅ **chủ đồng ý 2026-12-08.** Khung nhận `href` / `onNavigate` từ app, **không** nhận peer react-router — giữ ADR-0005. Như vậy không cần gói UI mới cho phần này (thu hẹp Q046-1) |
| Q-UI-4 | Thứ tự | ✅ **chủ chốt 2026-12-07: theo mức open-ketoan đang dùng** ⇒ bảng §3b (thay thứ tự đề xuất trước đó: `DataGrid` trước) |
| Q-UI-5 | Màn người dùng u2…u8 đang làm ở lõi | ✅ **chủ đồng ý 2026-12-08.** Làm trên `DataGrid` mới (u2 danh sách người dùng) để không phải sửa hai lần — tức u2 chờ lát 3 |

## 6. Rủi ro

- **Chế độ máy chủ của bảng** là phần mới, open-ketoan chưa từng có — dễ sai (lọc trên trang đang tải bị hiểu là lọc toàn bộ). Cần test riêng.
- **Giao diện open-ketoan đổi màu / cỡ chữ** khi chuyển sang token `bz-*`: phải ánh xạ token với màu gốc `giaoDien` của app trước khi đổi import, chụp ảnh trước / sau.
- **Ba người đang mở việc chạm thành phần chung** (theo PHASE-046 điểm chặn 8: `phieu-hang`, `nhapExcel`, `tradeDocs`) — đổi import phải chờ claim của họ nhả.
- Số "chữ VN" ở §2 ước bằng regex, chỉ để so; số chuỗi thật cần dịch sẽ đếm khi làm.
