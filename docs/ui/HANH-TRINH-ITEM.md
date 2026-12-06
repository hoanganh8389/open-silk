# Màn Hành trình mặt hàng (Item Journey) — mockup CHỦ ĐÃ DUYỆT

<!-- [2026-12-06 11:02 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-7 — chủ giao làm mã giao diện (2026-12-06): Checklist A/B ở §6–7 đã đánh dấu theo thực tế; [~] = làm một phần, ghi rõ còn thiếu gì -->

<!-- [2026-12-06 12:20 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c-UI — tài liệu giao diện trước: mockup j0…j11 chờ chủ duyệt; chưa có mã giao diện -->

<!-- [2026-12-06 12:33 AM Johnny Chu - Chu Hoàng Anh] UIF-OS-4c-UI — chủ duyệt mockup j0…j11 và Q-UIF-14…17 theo đề xuất -->

**Mockup (CHỦ DUYỆT 2026-12-06, kèm đồng ý Q-UIF-14…17 như đề xuất):** [`mockup-src/hanh-trinh-item.html`](mockup-src/hanh-trinh-item.html). Mở `#j0` … `#j11` để xem từng khung. Chụp lại: `node docs/ui/mockup-src/chup-hanh-trinh-item.mjs`.

**Người đọc:** chủ (duyệt mockup, trả lời Q-UIF-14…) và lane I (làm giao diện sau khi duyệt). Mockup đã duyệt; mã giao diện do lane I làm sau.

## 1. Màn này để làm gì
Một mặt hàng đã đi qua những bước nào, theo thứ tự thời gian thật, ở trạng thái nào bây giờ, mỗi bước dựa vào chứng từ nào. Dữ liệu đọc từ action `core.item.journey` (cổng `ITEM_JOURNEY` tuỳ chọn của app). Màn **chỉ đọc**: không nút Thêm / Sửa / Xoá; bước mới do app tạo qua cổng ghi `recordItemStep`.

## 2. Các khung

| Khung | Ảnh | Nội dung |
|---|---|---|
| j0 | [giải phẫu](mockup-shots/ij0-giai-phau.png) | màn chú thích từng phần, đánh số ghim ↔ bảng chú giải |
| j1 | [tổng quan](mockup-shots/ij1-tong-quan.png) | đầu màn (định danh, coverage, 6 ô tóm tắt), dòng thời gian TSCĐ 6 bước |
| j2 | [serial](mockup-shots/ij2-dong-thoi-gian-serial.png) | hàng hoá có serial: nhóm theo chứng từ (12 dòng nhập kho cùng một phiếu), bước đảo |
| j3 | [chuỗi chứng từ](mockup-shots/ij3-chuoi-chung-tu.png) | ngăn kéo chuỗi: nút hiện / ẩn / ngoài app, mũi tên theo vai liên kết |
| j4 | [chi tiết bước](mockup-shots/ij4-chi-tiet-buoc.png) | khoá định danh, phiên bản đã chụp, nơi mở chứng từ |
| j5 | [chỉ theo chứng từ](mockup-shots/ij5-chi-theo-chung-tu.png) | khi app không có cổng: `coverage = docs-only`, không vẽ dòng thời gian |
| j6 | [bộ lọc + URL](mockup-shots/ij6-bo-loc-url.png) | bộ lọc, trạng thái nằm trong URL (R-ROUTE) |
| j7 | [bốn trạng thái](mockup-shots/ij7-bon-trang-thai-loi.png) | đang tải · rỗng · lỗi · không quyền · tải thêm lỗi · đã hết (R-UX-5, R-UX-6) |
| j8 | [loại + phiên bản + bản đồ](mockup-shots/ij8-loai-phien-ban-ban-do.png) | bản đồ vòng đời đầy đủ theo hồ sơ vàng, nhánh tuỳ chọn vẽ mờ |
| j9 | [phạm vi chi nhánh](mockup-shots/ij9-pham-vi-chi-nhanh.png) | tài khoản bị giới hạn chi nhánh: chuỗi đứt, nguyên tắc hiển thị |
| j10 | [điện thoại](mockup-shots/ij10-dien-thoai.png) | một cột, sheet đáy toàn bề ngang cho chuỗi và bộ lọc, nút cao 44 px |
| j11 | [ký hiệu](mockup-shots/ij11-ky-hieu.png) | trạng thái, vai liên kết, chấm thời gian, chip khoá, phím tắt, URL |

## 3. Nguyên tắc đã áp (từ chuẩn bizcity_item_lifecycle@1)
1. **Công bố trung thực.** `coverage` luôn hiện đầu màn; `docs-only` không vẽ dòng thời gian giả.
2. **Không tiền.** Bước không có giá, giá trị, tài khoản (UIF-R07); chip khoá chỉ hiện khoá định danh.
3. **Bước lạ** (`known = false`) và chuỗi trạng thái đứt vẽ viền đỏ nét đứt kèm chữ giải thích — không chỉ dựa vào màu.
4. **Giới hạn chi nhánh:** không nói "chưa thanh lý", không hiện số bước bị ẩn; nút ngoài phạm vi chỉ ghi "Không xem được".
5. **Phiên bản loại được ghim:** mặt hàng đọc đúng loại lúc gán (R-STD-UIF-8), không tự nâng.
6. **URL là nguồn vị trí** (R-ROUTE): `#/mat-hang/<item_id>/hanh-trinh?nhom=…&tu=…&den=…&giu=…&chon=<doc_ref>&chuoi=1`.

## 4. Nguồn dữ liệu của từng thành phần

| Thành phần | Nguồn | Ghi chú |
|---|---|---|
| Danh sách bước, thời điểm, `from`/`to`, `known` | `core.item.journey` entries | có |
| `coverage` | `core.item.journey` | có |
| Phân trang | `nextCursor`, mặc định 50, tối đa 200 | có |
| Chuỗi chứng từ | `core.trace.lookup` theo `doc_ref` | có; nút ẩn / ngoài app đã có |
| Phiên bản đã chụp | `ctx.documents.versions` | có |
| Vai liên kết (lập từ / đảo / điều chỉnh / ghi sổ) | suy từ hồ sơ vàng | không có trong mục API |
| Nhãn trạng thái tiếng Việt | màn tự đặt | **chưa có** trong hồ sơ vàng |
| Người thực hiện bước | — | **chưa có** ở API |
| `stateVerified` (bước đã qua cổng ITEM_STATE hay chưa) | — | **chưa có** ở API |
| Cờ `partial` (đã lọc chi nhánh) | — | **chưa có**; màn chỉ suy từ `branchScope` của phiên |
| So sánh loại v2 → v3 | — | **chưa có** |

Mọi ô "chưa có" trong mockup vẽ khung nét đứt, nhãn "CHƯA CÓ", không giả làm dữ liệu thật.

## 5. Quyết định của chủ (2026-12-06: đồng ý đúng phương án đề xuất)
- **Q-UIF-14** — thêm `state_labels` (nhãn tiếng Việt) vào hồ sơ vàng? Đề xuất: **có**, trường tuỳ chọn, lane T làm ở bizcity-platform.
- **Q-UIF-15** — trả thêm `actor` (người thực hiện) và `stateVerified` trong entry của cổng? Đề xuất: **có**, cả hai tuỳ chọn; không phải tiền nên không vi phạm UIF-R07.
- **Q-UIF-16** — cờ `partial` từ cổng khi đã lọc theo chi nhánh? Đề xuất: **có**, để màn khỏi đoán.
- **Q-UIF-17** — so sánh phiên bản loại v2 → v3: làm ở màn này hay ở màn quản lý loại? Đề xuất: **màn quản lý loại**, màn này chỉ liên kết sang.

## 6. Checklist A — mã theo mockup (giao diện, lane I, sau khi duyệt)
- [x] A1 đầu màn: định danh, coverage, 6 ô tóm tắt (j1)
- [x] A2 dòng thời gian + nhóm theo chứng từ + bước đảo + bước lạ (j1, j2)
- [~] A3 ngăn kéo chuỗi chứng từ (j3) — có ngăn (sheet), nút hiện / ẩn / ngoài app; CHƯA có mũi tên theo vai liên kết
- [~] A4 chi tiết bước (j4) — có số bước, loại + phiên bản đã chụp, mục đích, nút mở chứng từ; CHƯA có bảng khoá định danh đầy đủ
- [x] A5 chế độ docs-only (j5)
- [x] A6 bộ lọc + trạng thái URL (j6) — lọc nhóm, ngày, mã chứng từ, bước đảo, bước lạ; người giữ / nơi qua URL (ô nhập riêng chưa có)
- [x] A7 bốn trạng thái + hai trạng thái tải thêm (j7)
- [~] A8 bản đồ vòng đời (j8) — danh sách trạng thái đã qua / hiện tại / cuối; CHƯA vẽ sơ đồ nhánh, CHƯA so sánh phiên bản
- [x] A9 phạm vi chi nhánh (j9) — chỉ nói khi máy chủ báo partial; chuỗi ẩn không lộ mã
- [~] A10 điện thoại: sheet đáy, nút 44 px (j10) — CSS một cột, nút 44 px, chuỗi trong Sheet; CHƯA chụp thử trên màn thật
- [~] A11 phím tắt, vòng focus 3 px, `aria-live` (j11) — có vòng focus 3 px + aria-live + tôn trọng giảm chuyển động; CHƯA có phím tắt

## 7. Checklist B — giải pháp mã
- [x] B1 adapter gọi `GET /api/v1/item-journey` (phân trang, `branchScope` do máy chủ gắn)
- [x] B2 suy vai liên kết và chuỗi đứt ở máy khách từ `from`/`to` + hồ sơ vàng
- [~] B3 lỗi theo R-UX-6 (mã, thông điệp, cách sửa, mã trợ giúp)
- [x] B4 test giao diện: mỗi khung j1…j10 có trường hợp; mutation "bỏ nhãn coverage" phải đỏ
- [x] B5 gắn trường mới theo Q-UIF-14…17 (đã chốt): `state_labels` ở bizcity-platform; `actor`, `stateVerified`, `partial` tuỳ chọn ở `ITEM_JOURNEY` (open-silk); so sánh v2→v3 ở màn quản lý loại

## 8. Evidence
- Ảnh trong [`mockup-shots/`](mockup-shots/) (`ij0` … `ij11`), chụp bằng Edge headless: `node docs/ui/mockup-src/chup-hanh-trinh-item.mjs`.
- Dữ liệu trong mockup là **dữ liệu minh hoạ** (nhãn góc phải mỗi khung); không phải số liệu thật.
- Mã giao diện: `packages/web-shell/src/journey{-model,-css}.ts(x)`, `journey.tsx`. Test: `test/hanh-trinh.test.mjs` (12, không CSDL), `test/hanh-trinh-http.test.mjs` (5, HTTP + PostgreSQL thật, KG-1). 4 lần phá mã (partial luôn nói, docs-only vẽ dòng, bỏ chữ bước lạ, lộ mã chuỗi ẩn) đều đỏ. **Chưa chụp ảnh màn thật trên trình duyệt** — mới chứng minh bằng hiển thị máy chủ + test; lần chụp đầu thuộc lane I.
