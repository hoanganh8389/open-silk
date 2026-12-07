# Màn Chủ dữ liệu — chuyển chủ một trục danh mục

<!-- [2026-12-01 02:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — mockup màn chuyển chủ dữ liệu (chủ 2026-12-01: "Màn chuyển chủ dữ liệu cần làm mockup"). Chờ chủ duyệt. -->

**Mockup (chủ duyệt 2026-12-01):** [`mockup-src/chu-du-lieu.html`](mockup-src/chu-du-lieu.html) — mở `#c1` … `#c8` để xem từng khung (1800 × 1100).
Ảnh: [c1](mockup-shots/c1-chu-du-lieu-danh-sach.png) · [c2](mockup-shots/c2-chuyen-chu-dong-bang.png) · [c3](mockup-shots/c3-chuyen-chu-ben-nhan.png) · [c4](mockup-shots/c4-chuyen-chu-anh-xa.png) · [c5](mockup-shots/c5-chuyen-chu-kich-hoat.png) · [c6](mockup-shots/c6-theo-chu-moi.png) · [c7](mockup-shots/c7-chu-du-lieu-bon-trang-thai.png) · [c8](mockup-shots/c8-chu-du-lieu-dien-thoai.png).
Mọi tên, mã, số liệu trong mockup là minh hoạ. Cùng khuôn và lớp với [`ket-noi.html`](mockup-src/ket-noi.html) (k1…k5, đã duyệt).

## 1. Vì sao

Mỗi trục danh mục (mặt hàng, đơn vị tính, khách, nhà cung cấp…) có **đúng một chủ**: chỉ bản cài chủ được sửa, các bản cài khác là **bản chiếu** — nhận bản sao qua kết nối và gửi đề xuất. Lõi đã có đủ action để chuyển chủ (0.7.4 và L-98), nhưng chưa có màn nào: người quản trị không có chỗ để đóng băng, theo dõi bên nhận, duyệt ghép mã, kích hoạt — hay để một bản chiếu bị cách ly biết mà theo chủ mới.

## 2. Tám khung

| Khung | Màn | Action của lõi | Lớp cài đặt |
|---|---|---|---|
| c1 | **Kết nối › Chủ dữ liệu**: mỗi trục một dòng (chủ · đang chuyển · bản chiếu), epoch, từ lúc, ghi được ở đây hay không; lịch sử trục; băng cảnh báo khi bản chiếu bị cách ly | `core.authority.get` (`documents:read`) | 3 |
| c2 | Bước 1 — **Đóng băng**: chọn bản cài nhận (chỉ ứng dụng đang nối), lý do, kiểm trước, "điều gì sẽ xảy ra" trước → sau; hộp xác nhận gõ lại mã trục | `core.authority.freeze { axis, to, reason }` | 3 |
| c3 | Bước 2 — **Bên kia nhận chủ**: màn chờ, đọc `meta.owner` của gói từ bên nhận; bên phải là màn ở bản cài nhận ("Nhận chủ…") | `core.authority.accept { axis, from, fromEpoch }` · từ chối: `core.authority.decline` (mới, §4) — ở bên nhận | 3 |
| c4 | Bước 3 — **Duyệt ánh xạ**: bốn nhóm của `proposeMapping` (khớp mã · trùng mã · chỉ ở đây · chỉ ở bên kia); chỗ trùng người chọn, máy không gộp; nút bước 4 khoá tới khi chọn hết | `proposeMapping` (`@bizcity/contracts`, hàm thuần) | 3 |
| c5 | Bước 4 — **Kích hoạt**: tóm tắt trước → sau, cảnh báo không quay lại bằng một nút; hộp xác nhận gõ lại mã trục; lỗi hiện trong hộp | `core.authority.activate { axis, to, ownerEpoch, eventPrefix, entityType, pairs }` | 3 |
| c6 | **Theo chủ mới** (bản chiếu thứ ba, L-98): danh sách thay đổi bị cách ly vì chủ khác; sheet trước → sau, cảnh báo gói của chủ cũ sẽ bị cách ly, lý do | `core.authority.follow { axis, to, ownerEpoch, reason }` | 3 |
| c7 | Bốn trạng thái (đang tải · trống · lỗi · không có quyền), nút khoá nói vì sao, bảng lý do CONFLICT → câu cho người + cách sửa | — | — |
| c8 | Điện thoại 390 px: mỗi trục một thẻ; sheet đáy, nút cao 44 px | — | — |

Luật áp dụng: R-UX-5 (bốn trạng thái), R-UX-6 (lỗi có câu + cách sửa + mã), R-UX-7 (xác nhận nói hậu quả, gõ lại khi rủi ro cao), R-UX-8 (nút khoá nói vì sao), R-LEAN-4 (chuyển chủ đúng **bốn bước**). Ba action ghi là `ai: 'deny'`: trợ lý không làm thay.

## 3. Chủ đã quyết (2026-12-01)

<!-- [2026-12-01 05:18 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — chủ: "duyệt mockup. Đặt màn ở kết nối. Khi xác nhận thì mã trục là xuyên suốt, tên gợi ý. Thêm action riêng." -->

1. **Duyệt mockup c1…c8.**
2. **Chỗ đặt:** mục **Kết nối › Chủ dữ liệu**, cạnh Liên kết ứng dụng và Hộp thư kết nối.
3. **Xác nhận bằng mã trục** (`item`) — mã là thứ xuyên suốt mọi bản cài và mọi lời gọi; tên trục ("Mặt hàng") chỉ hiện bên cạnh để gợi ý.
4. **Từ chối nhận chủ có action riêng** — `core.authority.decline` ở bản cài nhận (thay cho "bên giao tự huỷ"). Bên giao thấy lý do và vẫn tự bấm **Huỷ chuyển** (không tự huỷ: đổi trạng thái trục là việc của người ở bản cài đó).
5. **Chuyển chủ như ghép đôi hai thiết bị** <!-- [2026-12-01 05:22 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — chủ: "tư duy giống pair 2 thiết bị với nhau, bên đối tượng kết nối đồng ý thì mới gắn" --> — bên giao chỉ **gửi lời đề nghị**; trục chỉ gắn sang chủ mới khi **bên nhận đồng ý** trên màn của chính họ. Không có đường nào để một bên tự gắn trục sang bên kia, kể cả gõ tay epoch. Lane T làm bằng bắt tay qua kết nối: đóng băng ⇒ lời đề nghị tới bên nhận ⇒ nhận chủ / từ chối chỉ hợp lệ khi khớp lời đề nghị ⇒ kết quả tự báo về bên giao ⇒ huỷ chuyển rút lại lời đề nghị. Hệ quả: `core.authority.accept` của 0.7.4 sẽ đòi có lời đề nghị (đổi hành vi — ghi trong bản phát hành sau); bước 4 bỏ ô epoch gõ tay.
6. **Mã ghép 4 chữ số, kiểu Bluetooth** <!-- [2026-12-01 05:26 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — chủ: "mã ghép 4 số digi cho nhanh. Áp dụng cho cả bước ghép cặp 2 ứng dụng." --> <!-- [2026-12-01 05:23 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — chủ: "cách nối cũng cần mã token kiểu bluetooth 4 ký tự" --> — khi đóng băng, bên giao hiện một mã **4 chữ số** (c3, vd `4729` — gõ nhanh trên điện thoại); người quản trị bên nhận phải gõ đúng mã đó mới bấm được "Nhận chủ". Mã chứng minh hai người hai bên đã nói chuyện với nhau, không chỉ hai máy. Đề xuất cho lane T chốt: 10 000 mã, nên **bên giao kiểm** và giới hạn lần thử là phần an toàn chính (5 lần sai / mã ⇒ xác suất đoán trúng 0,05 %) · mã **không** đi trong lời đề nghị (chỉ bên giao giữ), bên nhận gửi mã kèm lời đồng ý, **bên giao** kiểm · hết hạn 10 phút, sai 5 lần ⇒ mã bỏ, "Cấp mã mới" · mã không ghi vào nhật ký hay lịch sử. Từ chối không cần mã. **Cùng mã ghép cho bước ghép cặp hai ứng dụng** (Kết nối › Thêm kết nối, khung k2b của [`ket-noi.html`](mockup-src/ket-noi.html)).
   **Lane T đã chốt và làm (PR #174)** <!-- [2026-12-01 06:49 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2.2 — sửa đề xuất cho khớp mã lõi (lane I nhờ) -->: mã sinh bằng `crypto.randomInt`, hạn 10 phút, sai 5 lần ⇒ khoá, phải cấp mã mới; **bên giao kiểm**. Khác đề xuất ở hai điểm: (a) **bên giao GIỮ mã** (không chỉ giữ băm) vì c3 phải hiện lại mã sau khi tải trang — mã nằm ở `data_authority.offer` của bên giao, chỉ người có `settings:write` đọc được qua `GET …/pairing`, và chỉ khi lời mời còn mở và chưa hết hạn; (b) **mã không đi qua kết nối**: bên nhận gửi `proof = sha256(offerId|salt|mã)` (`salt` công khai đi kèm lời mời), bên giao tự tính lại và so bằng thời gian hằng. Mã không vào sự kiện, sổ nhận, lịch sử, bằng chứng (trường `pairingToken` bị che), Bàn soi (chỉ ghi câu SQL, không ghi tham số). Với 10 000 mã, an toàn chính là giới hạn lần thử + hạn + kênh đã ký giữa hai bản cài — băm hay không băm đều không chống được người đọc được CSDL của bên giao.

| Action mới | Ở đâu | Đề xuất hợp đồng (lane T chốt) |
|---|---|---|
| `core.authority.decline` | bản cài nhận | input `{ axis, from, fromEpoch, reason }` · `settings:write` · `mcp: false, ai: 'deny'` · `POST /api/v1/authority/:axis/decline`. Không đổi chủ / trạng thái / epoch của bản cài nhận; ghi một bước `op: 'decline'` vào lịch sử; báo bên giao qua kết nối (cách báo do lane T chọn — vd trường trong `meta` của gói). Lỗi: chỉ từ chối được khi `from` đang chuyển cho chính bản cài này với đúng `fromEpoch`. |

## 4. Dữ liệu màn cần mà lõi chưa có (nhờ lane T)

| Màn | Cần | Hiện có | Đề xuất |
|---|---|---|---|
| c1, c6 | Danh sách dòng bị cách ly của một trục, kèm `reason` và `pageOwner { instance, epoch }` | `syncReceiver.quarantine(...)` trong lõi, chưa có route | `core.sync.quarantine` (đọc, `documents:read`) — lane T đã đề nghị làm |
| c1 | Danh sách mọi trục của tenant (màn liệt kê) | `core.authority.get` đọc **một** trục | thêm `core.authority.list`, hoặc `get` nhận nhiều trục |
| c3 | Bên nhận đã từ chối + lý do (từ `core.authority.decline` của bên đó) | chưa có | cùng đường với epoch bên nhận (dòng dưới) |
| c3 | Epoch bên nhận vừa công bố (đọc `meta.owner` của gói gần nhất từ bản cài đó) | chưa có action đọc | trường trong `core.sync` / hộp thư, hoặc trả kèm ở `core.authority.get` |
| c4 | Danh sách bản ghi **bên kia** (mã, id) để chạy `proposeMapping` | chưa có | đọc qua kết nối (gói danh mục) hoặc tải tệp từ bên kia — cần lane T chọn |
| c2, c5 | Số gói của trục còn chờ gửi (để báo trước `OUTBOX_NOT_DRAINED`) | lõi chỉ báo lúc kích hoạt | trả kèm ở `core.authority.get` |
| c3 | Lời mời (hoặc lời đồng ý / từ chối) đã tới bên kia chưa <!-- [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 — lane T đã làm --> | **đã có**: `delivery` ở `core.authority.get` và từng dòng `core.authority.list` — `{ kind, eventId, at, state: no_route | sending | retrying | delivered | failed, attempts, lastError, nextAt, deliveredAt }`, thông điệp mới nhất của MÌNH trong lời mời hiện hành, đọc thẳng sổ giao tới `peer.<bên kia>` | `no_route` = chưa khai kết nối tới bản cài đó ⇒ lời mời không bao giờ tới (màn nói rõ, chỉ tới Kết nối); `failed` ⇒ mở Hộp thư kết nối bằng `eventId` để gửi lại |

## Checklist A — giao diện theo mockup

| Mục | Khung | Lớp | Trạng thái |
|---|---|---|---|
| Danh sách trục + lịch sử + băng cảnh báo cách ly | c1 | 3 | ◐ <!-- [2026-12-01 05:34 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Chủ dữ liệu lát 1 (DataAuthorityScreen) --> `DataAuthorityScreen` (`@bizcity/web-shell/authority-screen`): danh sách + lịch sử + nút theo quyền · ảnh mã thật `mockup-shots/that-c1-chu-du-lieu.png`. Băng cảnh báo cách ly + nhãn "đã đổi chủ?" từ `core.sync.quarantine`; trục lõi biết mà app chưa khai vẫn hiện (`core.authority.list`) <!-- [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — nối #164 --> |
| Bước 1 đóng băng + hộp xác nhận gõ lại | c2 | 3 | ☑ sheet Đóng băng + hộp xác nhận gõ mã trục (tên gợi ý) · `that-c2-dong-bang.png`; Huỷ chuyển cũng có hộp xác nhận |
| Bước 2 chờ bên nhận; màn "Nhận chủ" ở bên nhận | c3 | 3 | ☑ <!-- [2026-12-01 07:50 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2 — bước 2 bắt tay (#174) --> `authority-handover.tsx`: bên giao — mã ghép (`core.authority.pairing`, `reissue`), trạng thái lời mời, huỷ; bên nhận — gõ mã ⇒ `accept`, từ chối có lý do ⇒ `decline`, "Sai mã — còn N lần", "chờ bên giao xác nhận", "mã chết". Danh sách: băng + nhãn "được mời nhận chủ", nút Tiếp tục / Xem lời mời · ảnh `that-c3-ben-kia-dong-y.png` |
| Lời mời / trả lời đã tới bên kia chưa | c3 | 3 | ◐ <!-- [2026-12-02 11:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 --> dòng trong sheet bên giao (lời mời) và bên nhận (lời đồng ý / từ chối): đã tới · đang gửi · đang thử lại (số lần, lỗi, giờ thử lại) · không gửi được ⇒ "Mở trong Hộp thư" · không có đường ⇒ "Mở Kết nối" (nút chỉ hiện khi app truyền `onOpenConnections` / `onOpenMailbox`); danh sách gắn nhãn "lời mời chưa tới bên kia". Đọc `delivery` của `core.authority.get` (lane T #214 — **chưa merge**: tới lúc đó lõi không trả trường này, màn không hiện dòng). Ảnh `that-c3-ben-kia-dong-y.png`. <!-- [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 c3 --> Test HTTP `authority-http.test.mjs` (lời mời tới bản cài chưa nối ⇒ `no_route` ⇒ "sẽ không tới" + Mở Kết nối): ĐẠT trên bản gộp thử với #214; trên main SKIP có lý do tới khi #214 vào |
| Bước 3 duyệt ánh xạ (bốn nhóm, chọn chỗ trùng, nút khoá) | c4 | 3 | ◐ <!-- [2026-12-01 08:14 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3 — bước 3 duyệt ánh xạ + bước 4 kích hoạt --> `authority-mapping.tsx`: `MappingStep` (tệp bên kia ⇒ `proposeMapping` app truyền vào ⇒ bốn thẻ, chọn cặp / không ghép, bỏ chọn cặp khớp, nút khoá nói vì sao); bên nhận `RecordsDownload` · ảnh `that-c4-duyet-anh-xa.png`. <!-- [2026-12-01 09:47 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 3b — nối #189 --> **Đã nối #189**: danh sách trục lấy từ `core.authority.list` → `axes` (tên, entityType, tiền tố sự kiện, đếm — app không phải tự khai), `records` đọc theo trang, kích hoạt gửi `{ axis, pairs }` (lõi tự lấy entityType / eventPrefix). Chạy thật qua HTTP tới bước đề xuất ánh xạ; kích hoạt thật cần hai bản cài đã bắt tay |
| Bước 4 kích hoạt + lỗi trong hộp | c5 | 3 | ◐ xác nhận gõ mã trục ⇒ `core.authority.activate { axis, eventPrefix, entityType, pairs }`, lỗi hiện trong hộp; chưa chạy thật (cần bước 3) |
| Theo chủ mới (sheet trước → sau) | c6 | 3 | ☑ sheet trước → sau + cảnh báo + lý do ⇒ hộp xác nhận gõ mã trục ⇒ `core.authority.follow`; đề xuất từ `followSuggestion` (chỉ NOT_OWNER, chủ khác, epoch lớn hơn) |
| Bốn trạng thái, nút khoá, câu cho từng lý do CONFLICT | c7 | — | ☑ `authority-model.ts` (`authorityError`) + test `authority-screen.test.mjs` |
| Điện thoại | c8 | — | ☑ danh sách thành thẻ, nút đủ rộng · `that-c8-dien-thoai.png`; <!-- [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 --> sheet đáy toàn bề ngang, nút chính trên, cao 44 px (`--control`), trước → sau xếp dọc · `that-c8-theo-chu-moi.png` (khung 500 px: Edge headless không mở hẹp hơn) |

## Checklist B — mã

| Mục | Ai | Trạng thái |
|---|---|---|
| `core.authority.decline` (§3) + action đọc thiếu ở §4 | lane T | ☐ đã gửi yêu cầu 2026-12-01 (LANES §9.4) |
| `DataAuthorityScreen` trong `@bizcity/web-shell` dùng `ui-kit` (Sheet, Confirm, State, Locked) | lane I | ◐ lát 1 + 1b: `core.authority.list` ∪ trục app khai, `get` (+ `eventPrefix` ⇒ số gói chờ gửi trong sheet Đóng băng), đóng băng, huỷ chuyển, theo chủ mới |
| Self-check trình duyệt đọc `core.authority.list` (chỉ đọc) | lane I | ☑ <!-- [2026-12-02 08:19 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 / K6 --> [`docs/tools/chu-du-lieu.selfcheck.js`](../tools/chu-du-lieu.selfcheck.js) |
| Test HTTP: bốn bước trên hai bản cài thật + theo chủ mới trên bản thứ ba | lane I + T | ◐ `authority-http.test.mjs`: danh sách ⇒ đọc ⇒ đóng băng ⇒ huỷ, và cách ly ⇒ theo chủ mới, qua HTTP thật (một bản cài). Hai bản cài thật chờ lát 2 của lane T |

## Bằng chứng

<!-- [2026-12-01 05:34 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — màn Chủ dữ liệu lát 1 (DataAuthorityScreen) -->
- `node --test packages/web-shell/test/authority-screen.test.mjs`: 9/9 (loại dòng, nút theo quyền, lịch sử, câu lỗi CONFLICT, xác nhận bằng mã trục, bốn trạng thái, một trục lỗi không kéo trục khác, CSS chỉ token).
- Ảnh render thật (React render máy chủ + Edge headless): `node packages/web-shell/test/chup/chup-chu-du-lieu.mjs` ⇒ `that-c1-chu-du-lieu.png`, `that-c2-dong-bang.png`, `that-c8-dien-thoai.png`, `that-c8-theo-chu-moi.png` (<!-- [2026-12-02 10:48 AM Johnny Chu - Chu Hoàng Anh] S007-I-6 c8 --> màn thật mở sẵn bằng `initialFollow`).
- <!-- [2026-12-01 05:51 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 1b — nối #164 --> `authority-http.test.mjs` 2/2: action-client ⇒ Fastify ⇒ authPlugin ⇒ mountActions(AUTHORITY_ACTIONS + SYNC_RECEIVER_ACTIONS) ⇒ Postgres, cùng lời gọi + hàm thuần màn dùng. `authority-screen.test.mjs` 12/12.
- <!-- [2026-12-02 08:19 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 / K6 --> **Gắn app mẫu** (`#/chu-du-lieu`, trục "Tài sản" khai bằng `defineAxis`, bản cài này là chủ): self-check 5 PASS · 0 FAIL · 1 SKIP (không có nút khoá) ở 1270 px và 390 px; kiểm phân biệt: đổi loại dòng trên trang ⇒ mục 4 FAIL.
- **Chưa có:** màn gắn vào một app thật (open-cake); chạy trọn bốn bước trên hai bản cài thật (K4, chờ E2E S007-T-7); khác mockup: nhãn "Chủ" dùng màu thành công thay đỏ thương hiệu.
