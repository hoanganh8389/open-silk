# PHASE-005 · 43 — Đề xuất: xuất theo cột đang hiện (`bizcity_list@1`)

<!-- [2026-12-09 10:51 PM Johnny Chu - Chu Hoàng Anh] DX-UI Q-DT-6 / doc 42 dòng 6 — đề xuất chuẩn trước khi làm, theo thứ tự đã chốt ở doc 42 §4 -->

> **Trạng thái:** <!-- [2026-12-09 11:00 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — chủ duyệt Q-XC-1…3, phần web-shell --> **ĐÃ DUYỆT** — chủ đồng ý cả ba đề xuất Q-XC-1…3 (2026-12-09: "đồng ý theo đề xuất, và làm"). Phần web-shell (§4) **xong** (PR này); phần chuẩn + lõi (§6) đã chuyển cho người giữ chuẩn và lane T (LANES §6). Tài liệu này mở dòng 6 của [doc 42](42-BANG-DU-LIEU-CHUAN.md) ("Xuất theo cột đang hiện — đề xuất chuẩn `bizcity_list@1` trước").
> **Lane:** I viết đề xuất và phần web-shell. Thay đổi chuẩn ở repo `bizcity-platform` (`docs/standard/BIZCITY-LIST-v1.md` + `schema/list/`) và lõi xuất (`packages/platform/src/core/list*.ts`) thuộc người giữ chuẩn và lane T; lane I không sửa các tệp đó.

## 1. Vì sao

Chủ đã chốt Q-DT-6 (2026-12-04): chọn cột hiện, lưu theo người, **"áp cho cả xuất"**. Phần chọn và lưu đã xong (#566). Phần xuất thì chưa: nút Xuất của `ListScreen` gửi đúng bộ lọc trên URL (R-STD-LIST-7), nhưng tệp luôn có **mọi cột đã khai**. Người dùng ẩn 8 trong 12 cột vẫn nhận tệp 12 cột.

Lõi hiện không có cách nói "chỉ những cột này": `ListExport` có trường `columns` nhưng luôn là toàn bộ cột đã khai.

## 2. Đề xuất A — tham số `columns` cho xuất (chuẩn `bizcity_list@1`, thêm không phá)

| # | Luật đề xuất | Lý do |
|---|---|---|
| A1 | Mọi đường xuất (`…/export.csv` · `.xlsx` · `.json` · `.ndjson` và xuất nền `…export-start`) nhận tham số tuỳ chọn **`columns=<cột>,<cột>,…`** (tên trường đã khai, cách nhau bằng dấu phẩy). | Một tham số, cùng kiểu với `f.<cột>.<phép>` và `sort` đang có. |
| A2 | **Không có `columns` ⇒ như hôm nay** (mọi cột đã khai, đúng thứ tự khai). | Không phá app và agent đang dùng. |
| A3 | Có `columns` ⇒ tệp chỉ có các cột đó, **theo thứ tự đã gửi**. Cột lạ, cột trùng hoặc danh sách rỗng ⇒ `VALIDATION_ERROR`, `field: "columns"`, câu nói rõ cột nào. Không lặng lẽ bỏ qua. | Lỗi truy được về đúng chỗ, không xuất thiếu mà không biết. |
| A4 | Cột bị che do thiếu quyền (R-STD-LIST-11) vẫn **che, không bỏ**, nếu người gọi chọn cột đó. `masked` chỉ liệt kê cột che **có trong tệp**. | Chọn cột không phải đường vòng qua quyền. |
| A5 | `ListExport.columns` / `ListExportHeader.columns` ghi **đúng các cột có trong tệp**. `query` trong đầu tệp có thêm `columns` khi được gửi. | Tệp tự mô tả; agent đọc được. |
| A6 | Băm bộ lọc trong `audit_logs` (`<id>.export`) **không đổi** (chỉ băm bộ lọc). Bản ghi audit thêm số cột (hoặc danh sách cột) đã xuất. | Bằng chứng "ai xuất gì" đủ mà không đổi nghĩa băm cũ. Cần chủ chốt (§5, Q-XC-2). |
| A7 | `columns` **chỉ dùng cho xuất**. Trang danh sách (`GET` list) vẫn trả mọi cột đã khai. `ListQuery` thêm khoá tuỳ chọn `columns: string[]` (đứng sau `sums` trong thứ tự khoá cố định) để URL ⇄ JSON vẫn hai chiều một nghĩa. | Giữ phạm vi nhỏ. Thu gọn cột trả về của trang là việc khác. |
| A8 | Vector mới trong `schema/list/vectors`: có / không có `columns`; đổi thứ tự; cột lạ; cột trùng; rỗng; cột che. | Mọi bản hiện thực (open-core, app khác) kiểm cùng một bộ. |
| A9 | Kết quả của action xuất (mọi định dạng, kể cả csv / xlsx) có thêm `columns: string[]` = cột thật sự có trong tệp; **khai trong schema `output`** của action (hôm nay `z.object` không passthrough ⇒ trường không khai bị lọc mất). | Tệp tự nói mình có cột nào; web-shell xác nhận được lõi đã làm theo. *(Sửa 2026-12-09: bản đầu ghi `parseListQuery` bỏ qua im lặng khoá lạ — **sai**: nó từ chối, `VALIDATION_ERROR` `field: "columns"`, đo qua HTTP; xem §4 bước 5.)* |

## 3. Đề xuất B — sửa R-STD-LIST-6 cho khớp cách đang làm

R-STD-LIST-6 ghi: bộ lọc đã lưu, cột hiện, độ rộng nằm ở `user_meta` khoá **`<app>.<listId>.views`** (`[{ name, query, columns, default }]`).

Cách đang chạy trong open-core lệch với câu đó:

| Tuỳ chọn | Đang làm | Từ khi |
|---|---|---|
| Bộ lọc đã lưu | **một** khoá json của app (`viewsKey`, vd `vidu.bo_loc`; lõi có sẵn `bizcity.list.saved_views`), giá trị là bản đồ theo mã màn | S007-V-3 (2026-12-02) |
| Cột ẩn | **một** khoá json của app (`columnsKey`, vd `vidu.cot_an`), bản đồ theo mã màn: `{ "<màn>": ["<cột ẩn>", "!<cột ẩn sẵn đã bật>"] }` | Q-DT-6 #566 (2026-12-09) |
| Độ rộng cột | theo **máy** (localStorage), không theo người | DataGrid từ trước |

Lý do làm khác: `registerUserMetaKeys` buộc khai **từng khoá** lúc nạp. Khoá theo `<listId>` nghĩa là mỗi danh sách mới phải khai thêm một khoá, còn khoá theo app thì khai một lần cho mọi màn.

**Đề xuất:** sửa R-STD-LIST-6 thành "một khoá json theo app cho mỗi loại tuỳ chọn, giá trị là bản đồ theo mã danh sách; độ rộng cột có thể theo máy". Phương án còn lại là đổi mã cho khớp chuẩn hiện tại. Cách đó tốn hơn: phải chuyển dữ liệu đã lưu, và mỗi danh sách phải khai khoá riêng. Cần chủ chọn (§5, Q-XC-3).

## 4. Phần web-shell (lane I) — **xong** <!-- [2026-12-09 11:00 PM Johnny Chu - Chu Hoàng Anh] DX-UI xuất theo cột — chủ duyệt Q-XC-1…3, phần web-shell -->

Đã làm trước khi lõi có A1 (bước 5 giữ cho việc xuất chạy được với lõi hôm nay): `exportColumns`, `withExportColumns`, `runExport`, `isColumnsRejected` trong `column-prefs-model.ts`; `DataGrid.onHiddenChange`; câu `.bz-export-cols` và `.bz-export-note`; test `test/xuat-theo-cot.test.mjs`, self-check `docs/tools/xuat-theo-cot.selfcheck.js`. Khi lõi có A1 + A9, không cần sửa web-shell: câu báo tự hết.

1. Nút Xuất của `ListScreen` gửi `columns` = các cột **đang hiện** (cột đã khai trừ cột ẩn theo người, hoặc theo máy khi app không truyền `columnsKey`), theo thứ tự trên bảng.
2. Không ẩn cột nào ⇒ **không gửi** `columns` (A2), để tệp giống hệt hôm nay.
3. Menu Xuất có câu ngắn "Xuất N / M cột đang hiện" khi đang ẩn cột, để người dùng không ngạc nhiên.
4. Test qua HTTP trên app mẫu (ẩn cột ⇒ tệp CSV / JSON đúng cột, đúng thứ tự; cột che vẫn che). Self-check trình duyệt chỉ đọc kiểm câu "N / M cột".
5. Lõi chưa có A1 **từ chối** `columns` (`VALIDATION_ERROR`, `details.field: "columns"` — đo qua HTTP trên app mẫu 2026-12-09). Web-shell thử lại **một lần** không có `columns` và giao tệp đủ cột, kèm câu "Bản lõi này chưa xuất theo cột — tệp có đủ N cột". Lõi nhận mà không trả `columns` đúng (A9) ⇒ cùng câu báo. Lỗi khác ⇒ báo lỗi như cũ, không thử lại. Không chặn việc xuất.

## 5. Câu hỏi cho chủ

| Mã | Câu hỏi | Đề xuất của lane I |
|---|---|---|
| Q-XC-1 | Có thêm `columns` vào chuẩn `bizcity_list@1` (A1–A8) không? | **Có**, như §2: thêm không phá, chỉ cho xuất. |
| Q-XC-2 | Audit xuất ghi gì thêm? | Ghi **danh sách cột** (ngắn, đủ để trả lời "đã lộ cột nào"); băm bộ lọc giữ nguyên nghĩa. |
| Q-XC-3 | R-STD-LIST-6: sửa chuẩn theo cách đang chạy (B) hay đổi mã theo chuẩn? | **Sửa chuẩn** (B): một khoá theo app, bản đồ theo mã danh sách. |

## 6. Việc sau khi chủ duyệt

| Việc | Ai | Ở đâu |
|---|---|---|
| Sửa `BIZCITY-LIST-v1.md` (A1–A8, R-STD-LIST-6) + vector | người giữ chuẩn | repo `bizcity-platform` |
| `columns` ở lõi xuất (đồng bộ + nền), `columns` trong kết quả (A9), audit, che cột | lane T | `packages/platform/src/core/list*.ts` |
| §4 bước 1–5 — **xong** (chạy được cả trước lẫn sau khi lõi có A1, A9) | lane I | `packages/web-shell` |
| Đóng dòng 6 doc 42 | lane I | doc 42 |
