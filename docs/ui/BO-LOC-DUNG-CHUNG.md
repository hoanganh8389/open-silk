# Bộ lọc dùng chung trong menu ★ Bộ lọc (S007-V-3 G4)

<!-- [2026-12-03 06:48 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — tài liệu giao diện trước: mockup v1…v4 chờ chủ duyệt; chưa có mã -->

<!-- [2026-12-03 07:18 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 — chủ duyệt mockup v1…v4 và ba đề xuất Q-V-1…3 -->

**Mockup (CHỦ DUYỆT 2026-12-03, kèm ba đề xuất Q-V-1…3):** [`mockup-src/bo-loc-dung-chung.html`](mockup-src/bo-loc-dung-chung.html). Mở `#v1` … `#v4` để xem từng khung.
Ảnh: [v1 menu](mockup-shots/v1-bo-loc-dung-chung-menu.png) · [v2 lưu](mockup-shots/v2-bo-loc-dung-chung-luu.png) · [v3 xoá + bốn trạng thái](mockup-shots/v3-bo-loc-dung-chung-xoa.png) · [v4 điện thoại](mockup-shots/v4-bo-loc-dung-chung-dien-thoai.png).

**Người đọc:** chủ (duyệt mockup, trả lời Q-V-1 … Q-V-3) và lane I (làm sau khi duyệt).

## 1. Vì sao

"★ Bộ lọc của tôi" (mockup f1 / f16) đã chạy: mỗi người lưu bộ lọc riêng qua `core.me.meta`. Một nhóm thường cần **cùng một bộ lọc** ("Tài sản trên 50 triệu", "Đơn chờ duyệt hôm nay"). Lõi đã có (#247):

- `core.views.shared.list { screen }` ⇒ bộ lọc dùng chung của màn: `{ name, search, scope: tenant | branch, branchCode, by, at }` + `canWrite`. Bộ lọc của chi nhánh chỉ trả chi nhánh trong phạm vi vai người xem.
- `core.views.shared.save` / `.delete` — cần `settings:write`; tối đa 20 bộ lọc dùng chung mỗi màn; lưu trùng tên (không phân biệt hoa thường) ⇒ **thay** bộ lọc cũ.
- Lưu trong khoá cài đặt `bizcity.list.shared_views` (có phiên bản, xem được ở Cài đặt chung › Lịch sử).

Hôm nay menu chưa có phần "Dùng chung": f1 / f16 chỉ vẽ nút đóng.

## 2. Các khung

| Khung | Nội dung |
|---|---|
| v1 | Menu mở có hai phần: **"Của tôi"** (như hôm nay) và **"Dùng chung · đơn vị"** (người lưu · ngày). Bộ lọc đang áp có dấu ✓. ✕ ở phần dùng chung chỉ hiện với người có `settings:write`. Bộ lọc của chi nhánh có nhãn "chi nhánh Q1", chưa sửa / xoá được tới khi màn có danh sách chi nhánh. |
| v2 | "💾 Lưu bộ lọc đang xem…" ⇒ khung lưu trong menu: **Tên** + **Ai thấy** (Chỉ mình tôi · Dùng chung cho cả đơn vị · Một chi nhánh — khoá kèm lý do). Trùng tên dùng chung ⇒ báo trước "lưu sẽ thay bộ lọc của <người>". Không có quyền ⇒ lựa chọn dùng chung khoá kèm quyền cần. Quá 20 ⇒ lỗi của lõi trong khung. |
| v3 | Xoá bộ lọc dùng chung ⇒ hộp xác nhận nói hậu quả (cả đơn vị mất bộ lọc; bộ lọc riêng không đổi). Bốn trạng thái của phần "Dùng chung": đang đọc · chưa có · lỗi (phần "Của tôi" vẫn dùng được) · app chưa gắn ⇒ không có phần này (như hôm nay). |
| v4 | Điện thoại 390 px: menu thành sheet đáy hai phần; "Ai thấy" là ô chọn; nút cao 44 px. |

## 3. Câu đã chốt (chủ duyệt 2026-12-03 theo đề xuất)

| Mã | Câu | Chốt |
|---|---|---|
| Q-V-1 | Một nút "Lưu…" rồi chọn "Ai thấy", hay hai nút riêng ("Lưu cho tôi" / "Lưu dùng chung")? | **Một nút + chọn "Ai thấy"**, mặc định "Chỉ mình tôi" — không đổi thói quen hôm nay, ít nút. |
| Q-V-2 | Lưu trùng tên một bộ lọc dùng chung (lõi sẽ **thay**): chặn hay cho thay kèm cảnh báo? | **Cho thay, có cảnh báo** ngay trong khung ("lưu sẽ thay bộ lọc của Minh") — đúng hành vi lõi, người lưu thấy trước khi bấm. |
| Q-V-3 | Hiện bộ lọc của chi nhánh (lõi đã trả, có mã chi nhánh) khi màn chưa có danh sách chi nhánh để lưu theo chi nhánh? | **Hiện để dùng**, có nhãn chi nhánh; sửa / xoá / lưu theo chi nhánh khoá kèm lý do tới khi lane T có danh sách chi nhánh. |

## Checklist A — giao diện theo mockup

| Mục | Khung | Lớp cài đặt | Trạng thái |
|---|---|---|---|
| Phần "Dùng chung · đơn vị" trong menu (người · ngày, ✓ đang áp, nhãn chi nhánh) | v1 | 1 | ☑ |
| ✕ dùng chung theo `canWrite`; bộ lọc chi nhánh khoá kèm lý do | v1 | 1 | ☑ |
| Khung lưu: Tên + Ai thấy; cảnh báo trùng tên; khoá theo quyền; lỗi lõi trong khung | v2 | 1 | ☑ |
| Xoá dùng chung ⇒ xác nhận hậu quả; bốn trạng thái phần dùng chung (lỗi không chặn "Của tôi") | v3 | 1 | ☑ |
| Điện thoại: sheet đáy hai phần, nút 44 px | v4 | 1 | ☑ |

## Checklist B — mã

| Mục | Trạng thái |
|---|---|
| Phần thuần: gộp hai nguồn (của tôi · dùng chung), bộ lọc đang áp theo `search` trên URL, cảnh báo trùng tên, câu lỗi | ☑ |
| Gọi `core.views.shared.list / .save / .delete`; app chưa gắn ⇒ ẩn phần dùng chung, không lỗi | ☑ |
| Test HTTP trên app mẫu: lưu dùng chung ⇒ người khác thấy; trùng tên ⇒ thay; thiếu quyền ⇒ lõi chặn; xoá | ☑ |
| Self-check trình duyệt chỉ đọc: phần dùng chung khớp `core.views.shared.list`, ✕ theo `canWrite` | ☑ |

## Bằng chứng

<!-- [2026-12-03 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 -->
- Mockup v1…v4: chụp bằng Edge headless từ `mockup-src/bo-loc-dung-chung.html`.
- **Mã:** `packages/web-shell/src/saved-views-model.ts` (phần thuần dùng chung) · `components.tsx` `SavedViews` (hai phần, "Ai thấy", báo thay, xác nhận xoá, bốn trạng thái) · `screen-css.tsx` (sheet đáy ≤ 640 px) · app mẫu gắn `SHARED_VIEWS_ACTIONS` (`examples/app.mjs`, `boLocChung`).
- **Test:** `packages/web-shell/test/bo-loc-dung-chung.test.mjs` 3 / 3 trên Postgres thật — thuần; nút khoá khi tải; QUA HTTP: người có `settings:write` lưu ⇒ người chỉ xem thấy (`canWrite=false`), trùng tên ⇒ thay, người chỉ xem lưu / xoá ⇒ `FORBIDDEN`, bộ lọc thứ 21 ⇒ `VALIDATION_ERROR`, xoá theo tên không phân biệt hoa thường. Cả bộ web-shell 157 / 157.
- **Trình duyệt thật (Edge headless, app mẫu `#/vidu.tai-san/list`, khoá chủ thử — vai owner):** chọn "Dùng chung cho cả đơn vị" ⇒ nút "Lưu dùng chung" ⇒ nút menu thành "★ Bộ lọc: Xe dùng chung"; gõ lại cùng tên (khác hoa thường) ⇒ báo "lưu sẽ thay bộ lọc đó cho mọi người"; ✕ ⇒ hộp "Xoá bộ lọc dùng chung …?"; "Một chi nhánh" khoá kèm lý do. Ảnh: [máy tính](mockup-shots/bo-loc-dung-chung-that-may-tinh.png) · [điện thoại 390 px](mockup-shots/bo-loc-dung-chung-that-dien-thoai.png).
- **Self-check** [`docs/tools/bo-loc-dung-chung.selfcheck.js`](../tools/bo-loc-dung-chung.selfcheck.js) trên `#/vidu.tai-san/list` (vai owner): máy tính 1270 px ⇒ PASS 5 · FAIL 0 · SKIP 0; điện thoại 390 px ⇒ PASS 5 · FAIL 0 · SKIP 0. `[claude-handoff] phase=PHASE-007 task=S007-V-3-G4 surface=#/vidu.tai-san/list pass=5 failed=0 skipped=0`.
- **Còn thiếu:** dòng phụ hiện "người dùng #1" vì lõi chỉ trả mã người (đã xin lane T trả tên — LANES §9.4); lưu / sửa theo chi nhánh chờ danh sách chi nhánh (Q-V-3). Chưa chạy self-check với vai chỉ xem trên trình duyệt (test HTTP đã phủ `canWrite=false`).
