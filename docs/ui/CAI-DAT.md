# Cài đặt chung: sửa giá trị và xem lịch sử (S007-V-3 G5)

<!-- [2026-12-03 12:10 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 — tài liệu giao diện trước: mockup s1…s4 chờ chủ duyệt; phần chỉ đọc (f9) đã làm ở #262 -->

<!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> **Mockup (chủ DUYỆT 2026-12-03, Q-S-1…3 theo đề xuất):** [`mockup-src/cai-dat-sua.html`](mockup-src/cai-dat-sua.html). Mở `#s1` … `#s4` để xem từng khung.
Ảnh: [s1 sửa](mockup-shots/s1-cai-dat-sua.png) · [s2 khoá lớp A](mockup-shots/s2-cai-dat-lop-a.png) · [s3 lịch sử](mockup-shots/s3-cai-dat-lich-su.png) · [s4 điện thoại](mockup-shots/s4-cai-dat-dien-thoai.png).

**Người đọc:** chủ (duyệt mockup, trả lời Q-S-1 … Q-S-3) và lane I (làm sau khi duyệt).

## 1. Vì sao

Màn "Cài đặt chung" (mockup f9, chủ duyệt 2026-11-28) đã chạy ở #262, nhưng **chỉ đọc**: f9 không vẽ cách sửa và cách xem lịch sử. Lõi đã có đủ đường:

- `core.settings.set` (PUT `/api/v1/settings/values/:key`): ghi **một phiên bản mới** `{ value, scope, scopeId, validFrom, reason, basis }`. Cần `settings:write` cộng quyền riêng của khoá. Ngày rơi vào kỳ đã khoá sổ ⇒ lõi từ chối.
- `core.settings.history`: mọi phiên bản (người, lúc, lý do, hiệu lực từ, phạm vi, căn cứ).
- `core.settings.values`: `canWrite` (người xem ghi được khoá này không) và `usedBy` (khoá được đọc ở đâu ⇒ "Ảnh hưởng").

Không có "sửa phiên bản cũ": lưu luôn là ghi một dòng mới, giữ lịch sử (bizcity_settings@1).

## 2. Các khung

| Khung | Nội dung |
|---|---|
| s1 | Dòng của f9 có thêm **"Sửa…"** (chỉ khi `canWrite`; thiếu quyền ⇒ nút khoá, rê chuột thấy quyền cần) và **"Lịch sử"**. Sheet "Sửa cài đặt · <nhãn>": khoá / lớp / giá trị hiện hành + nguồn · **Giá trị mới** (ô theo kiểu của khoá) · **Áp cho** (cả đơn vị; chi nhánh khoá kèm lý do) · **Hiệu lực từ** (mặc định hôm nay; ngày sau ⇒ "sắp hiệu lực") · **Lý do** · **Ảnh hưởng** (`usedBy`). Nút "Lưu phiên bản mới". |
| s2 | Khoá **lớp A** (ảnh hưởng sổ): lý do và **căn cứ pháp lý** bắt buộc. Lỗi kỳ đã khoá hiện **ngay trong sheet** (câu + cách sửa + mã). Bấm lưu ⇒ hộp xác nhận nói **hậu quả** (trước → sau, hiệu lực từ, áp cho) và **gõ lại mã khoá** mới bật nút (R-UX-7). |
| s3 | Sheet "Lịch sử": bảng phiên bản. Phiên bản **"đang áp"** và **"sắp hiệu lực"** được đánh dấu. Mỗi dòng có người · lúc, lý do, căn cứ. Có đủ bốn trạng thái: đang đọc · chưa có phiên bản (đang dùng mặc định) · lỗi (câu + cách sửa + mã) · không có quyền. |
| s4 | Điện thoại 390 px: mỗi khoá một thẻ; sheet đáy; nút chính ở trên, cao 44 px. |

## 3. Câu chờ chủ

| Mã | Câu | Đề xuất |
|---|---|---|
| Q-S-1 | Lý do có bắt buộc không? (lõi cho bỏ trống) | **Bắt buộc với lớp A và B**, không bắt buộc với lớp C (hiển thị). Ai đọc lịch sử cũng biết vì sao sổ hay vận hành đổi. · ✅ **chốt** |
| Q-S-2 | Khoá lớp A có cần gõ lại mã khoá để xác nhận không? | **Có**, theo R-UX-7: thao tác rủi ro cao phải gõ lại mới bật nút. Lớp B, C chỉ cần nút Lưu. · ✅ **chốt** |
| Q-S-3 | Cho chọn "Hiệu lực từ" một ngày ở tương lai? | **Có** (lõi đã hỗ trợ): phiên bản hiện "sắp hiệu lực", giá trị cũ vẫn áp tới ngày đó. Ngày trong kỳ đã khoá thì lõi chặn, màn báo trong sheet. · ✅ **chốt** |

## Checklist A — giao diện theo mockup <!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 -->

| Mục | Khung | Lớp cài đặt | Trạng thái |
|---|---|---|---|
| Nút "Sửa…" theo `canWrite` (khoá kèm quyền cần) + "Lịch sử" trên dòng f9 | s1 | 1 | ☑ |
| Sheet sửa: ô theo kiểu (enum · bật / tắt · số có khoảng · danh sách · chuỗi), hiện hành + nguồn | s1 | 1 | ☑ |
| Áp cho (đơn vị; chi nhánh khoá kèm lý do tới khi có danh sách chi nhánh) · Hiệu lực từ · Lý do · Ảnh hưởng | s1 | 1 | ☑ |
| Lớp A: căn cứ bắt buộc · lỗi kỳ khoá trong sheet · hộp xác nhận hậu quả + gõ lại mã khoá | s2 | 1 | ☑ |
| Sheet lịch sử: đang áp · sắp hiệu lực · người · lúc · lý do · căn cứ; bốn trạng thái | s3 | 1 | ☑ (sheet hẹp hơn khung s3 — dùng sheet chuẩn của ui-kit; "Người" hiện mã người làm, chờ lane T trả tên) |
| Điện thoại: thẻ, sheet đáy, nút 44 px | s4 | 1 | ☑ |

## Checklist B — mã

| Mục | Trạng thái |
|---|---|
| Phần thuần: ô theo `valueType` (cùng bộ kiểu `checkSettingValue` của lõi), kiểm lý do / căn cứ theo lớp, ngày hiệu lực, câu lỗi theo mã lõi | ☑ `settings-model.ts` |
| Gọi `core.settings.set` (luôn `scope: 'tenant'` tới khi có danh sách chi nhánh) và `core.settings.history`; đọc lại `core.settings.values` sau khi lưu | ☑ |
| Test HTTP trên app mẫu: lưu đúng ⇒ phiên bản mới + nguồn đổi; sai kiểu / thiếu quyền / kỳ khoá ⇒ lỗi trong sheet; lịch sử đủ phiên bản | ☑ `cai-dat.test.mjs` (gồm một khoá lớp A đăng ký cho test) |
| Mở rộng `docs/tools/cai-dat.selfcheck.js` (chỉ đọc): nút "Sửa…" khớp `canWrite`, lịch sử khớp `core.settings.history` | ☑ mục 7 (nút "Sửa…" theo `canWrite` + có "Lịch sử") |

## Bằng chứng

- Phần chỉ đọc (f9): #262 — `cai-dat.test.mjs` 3 / 0, self-check 7 PASS ở bậc đơn vị (máy tính + 390 px).
- Mockup s1…s4: chụp bằng Edge headless từ `mockup-src/cai-dat-sua.html`.
- <!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> Sửa / lịch sử (PR sau #263): `cai-dat.test.mjs` 6 / 0 (thuần · vẽ sheet · HTTP thật, lớp C + lớp A); web-shell 157 / 0 / 0. Trình duyệt (app mẫu, khoá lớp A thử `bizcity.vidu_thu.thang_bat_dau`): lưu trống ⇒ lỗi theo ô (lý do, căn cứ) · hộp xác nhận "1 → 4 … cả đơn vị", nút khoá tới khi gõ đúng mã khoá · lưu ⇒ dòng "4 · đặt ở đơn vị · phiên bản 1" · lịch sử "đang áp" kèm căn cứ. Lớp C ngày 01/01/2027 ⇒ dòng giữ giá trị hiện hành, lịch sử "sắp hiệu lực". Self-check 8 PASS (máy tính + 390 px); kiểm phân biệt: khoá nút "Sửa…" của khoá ghi được ⇒ mục 7 FAIL.
