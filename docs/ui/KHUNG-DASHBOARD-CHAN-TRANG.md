# Khung dashboard chuẩn + chân trang phiên bản (FOOTER-1)

<!-- [2026-11-29 08:48 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — chủ 2026-11-29: "open-cake, open-ketoan, các repo khác trong tương lai khi sử dụng open-silk sẽ có thông tin phiên bản ở footer và có mockup shots chuẩn hoá dashboard view framework" -->

> **Trạng thái:** **chủ đã duyệt** cả chân trang (2026-11-29: "chỉ cần ghi Open Silk phiên bản x, dưới cùng bên phải, nhỏ") và mockup dashboard d1 · d3 · d5 · d6 (2026-11-29: "Duyệt mockup dashboard") <!-- [2026-11-29 09:14 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — chủ duyệt mockup dashboard 2026-11-29 ("Duyệt mockup dashboard") -->. Mockup: [`mockup-src/dashboard.html`](mockup-src/dashboard.html) (#d1, #d3, #d4, #d5, #d6), ảnh [`mockup-shots/`](mockup-shots/).

## 1. Vì sao

Khi người dùng gọi hỗ trợ, câu đầu tiên là "bản nào?". Hôm nay mỗi app tự viết (hoặc không viết) phiên bản; còn lõi thì báo sai khi nằm trong app: `BUILD_VERSION.kernel` đọc `package.json` ở **gốc app**, nên trong open-cake nó ra phiên bản open-cake, không phải Open Silk.

## 2. Luật (mã theo `bizcity_ux@1`: R-UX-5…12 đã có chủ nên bắt đầu từ R-UX-13 <!-- [2026-11-29 09:09 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — đổi mã R-UX-5/6/7 trùng thành 13/14/15 --> · chân trang chủ chốt 2026-11-29 <!-- [2026-11-29 08:58 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 -->)

| Mã | Luật |
|---|---|
| R-UX-13 | Mọi app dùng Open Silk có chân trang **một dòng**: "Open Silk phiên bản *x*", chữ nhỏ (12 px; điện thoại 11 px), **dưới cùng bên phải**. Không tên app, không phiên bản app, không chấm màu, không nút. |
| R-UX-13a | Vẽ bằng `OpenSilkFooter` (`@bizcity/web-shell/footer`); số **chỉ** lấy từ `core.meta.about`. App không tự vẽ, không tự ghép chuỗi. |
| R-UX-13b | Chưa có số ⇒ để trống, không báo lỗi ở chân trang. Chân trang hiện cả khi mọi thẻ trên trang lỗi. Bàn soi (`INSPECTOR=dev`) nằm ngay trên chân trang. |
| R-UX-14 | Màn `DashboardScreen`: hàng thẻ số (KPI) · biểu đồ · Việc của tôi · Hoạt động gần đây · Kết nối; mỗi thẻ tải riêng và có đủ bốn trạng thái (đang tải · rỗng · lỗi theo R-ERROR-UX · không có quyền); một thẻ lỗi không làm trắng cả trang. **Chủ duyệt 2026-11-29.** |
| R-UX-15 <!-- [2026-11-29 09:08 PM Johnny Chu - Chu Hoàng Anh] FOOTER-1 — chủ: d5 = cấu hình liên kết app bằng API theo sợi chỉ đỏ --> | Màn **Cài đặt hệ thống › Liên kết ứng dụng** (khung đồng bộ theo `bizcity_spine@1`): (1) **sợi chỉ** — mỗi app một hạt trên một đường đỏ, kèm trạng thái nối / gửi sau / chưa liên kết; (2) **ma trận trục × app** — ô = Chủ · Bản sao · Gửi sau · —, kèm lần đồng bộ cuối và kết quả đối chiếu `RC-SPINE-<trục>`; (3) **sheet một liên kết** — địa chỉ API, khoá app (che), phạm vi quyền, sự kiện webhook ký HMAC, bốn mặt kiểm (changefeed · digest · tra mã · `Idempotency-Key`), nút Thử kết nối / Đối chiếu ngay; (4) **Lần theo sợi chỉ** — nhập một `doc_ref`, hiện các bước qua mọi app (từ `document_links` + `audit_logs` qua API). Lệch ⇒ chỉ ra, không ghi đè (R-SPINE-8). **Chủ duyệt mockup 2026-11-29**; mã chờ nguồn dữ liệu (§5). |

## 3. Ai làm gì

| Phần | Lane | Trạng thái |
|---|---|---|
| `core.meta.about` + `readAbout()` (lõi, công khai, chỉ đọc) | I | ☑ PR này — `core/about.ts`, `about.test.mjs` 4 / 4 |
| Mockup + ảnh chụp chuẩn | I | ☑ chủ duyệt (chân trang, d1, d3, d5, d6) |
| `OpenSilkFooter` trong `@bizcity/web-shell/footer` (tệp mới, không sửa `index.ts`) | I | ☑ `footer.test.mjs` 3 / 3 |
| `DashboardScreen` trong `@bizcity/web-shell/dashboard` (tệp mới) <!-- [2026-11-29 09:14 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — chủ duyệt mockup dashboard 2026-11-29 ("Duyệt mockup dashboard") --> | I (chủ duyệt, lane T chưa nhận) | ☑ `dashboard.test.mjs` 3 / 3 |
| Ghi R-UX-13 (+ R-UX-14, 15, SC-UX-4) vào `bizcity_ux@1` | bizcity-platform | ☑ #47 đã merge (`0.2.0-draft`); ghi "chủ duyệt" cho R-UX-14 / 15 ở lần sửa chuẩn kế tiếp |
| open-cake, open-ketoan gắn `core.meta.about` và `<OpenSilkFooter call={call} />` | từng app | ☐ cần lệnh của chủ (repo khác) |

## 4. Bảo đảm app sau này cũng có

1. **Lõi có sẵn:** `core.meta.about` nằm trong gói, app chỉ cần `mountActions` như `core.meta.menu`.
2. **Khung có sẵn:** `<OpenSilkFooter call={call} />` từ `@bizcity/web-shell/footer` (R-UX-1: app không tự vẽ khung) — gắn một dòng ở cuối khung là có chân trang.
3. **Kiểm:** đề xuất thêm một mục vào `standard-check` của bizcity-platform: app khai `bizcity_ux@1` thì phải gắn `core.meta.about` (đọc từ đăng ký action). Làm sau khi luật vào chuẩn.

## 5. Liên kết ứng dụng (d5, d6) — đọc từ khung đồng bộ của lane T <!-- [2026-11-29 09:21 PM Johnny Chu - Chu Hoàng Anh] R-UX-15 — bỏ ý core.links.* của lane I: trùng core/sync/* lane T đã giữ chỗ (CLAIMS, LANES §9 "lane I chỉ đọc sau khi có, không viết bản tạm") -->

Giao diện d5 không vẽ trước khi có dữ liệu thật. **Lõi chỉ có một khung đồng bộ**, do lane T dựng (S004-W5-1…4, S004-DB-1…4: `core/sync/*`, `sync_changes`, `sync_cursors`, `event_inbox`, `defineReconciler`), và đang chờ chuẩn `bizcity_sync@1` 0.1. Lane I **không** dựng sổ liên kết riêng (sẽ thành nguồn trạng thái thứ hai).

Màn d5 cần đọc đúng những trường này — gửi lane T để API đọc của khung đồng bộ có sẵn từ đầu (LANES §9.4):

| Phần màn | Trường cần đọc | Nguồn dự kiến (lane T) |
|---|---|---|
| Sợi chỉ (hạt) | mỗi app nối tới: `app` (id), tên hiển thị, `baseUrl` (không khoá), trạng thái nối (`ok` · `lỗi` + mã · `chưa liên kết`), lần liên lạc cuối | cấu hình liên kết + lần kéo changefeed cuối |
| Ma trận trục × app | mỗi (app, trục): vai `owner` · `replica` · `outbox` · `none`; `lastSyncedAt`; số chờ gửi sau | manifest `bizcity.app.json` (`axes.owns` / `uses`) + `sync_cursors` + `event_outbox` |
| Cột đối chiếu | mỗi (app, trục): kết quả lần đối chiếu cuối (`match` · số lệch), mã `RC-SPINE-<trục>`, thời điểm | `defineReconciler` |
| Sheet liên kết | phạm vi đã cấp, sự kiện nhận, bốn mặt kiểm (changefeed · digest · tra mã · `Idempotency-Key`) đạt / không | cấu hình liên kết + "Thử kết nối" |
| Thử kết nối / Đối chiếu ngay | hai action ghi có quyền riêng, trả lỗi theo R-ERROR-UX. Thử kết nối = `core.sync.peers.test` <!-- [2026-12-02 06:52 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 k2 thử kết nối --> (trả `ok` · `stage` · `reason` · câu hướng dẫn · `latencyMs`); Đối chiếu ngay = `core.sync.reconcile.run { peer, axis }` <!-- [2026-12-02 07:42 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 Đối chiếu ngay --> (trả `status: match | mismatch | error` · `stage` · `reason` · câu · số lệch theo loại · tối đa 20 mã mẫu mỗi loại); ô "đối chiếu" của ma trận trục × app đọc `core.sync.reconcile.list` (lần cuối: ai, lúc nào, kết quả) | lane T |

Khi lane T có API đọc: lane I dựng `LinkedAppsScreen` (tệp mới trong web-shell, như `dashboard.tsx`) và chụp so mockup d5.


d6 (Lần theo sợi chỉ) dùng `core.trace.lookup` của lane T khi có; Bàn soi đã có `core.inspect.links` cho phần trong một app.

<!-- [2026-11-30 08:26 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 — mockup k1…k5 (chờ chủ duyệt) -->
**Điều khiển kết nối (k1…k5, **chủ duyệt 2026-11-30**):** [`mockup-src/ket-noi.html`](mockup-src/ket-noi.html) · ảnh `mockup-shots/k1-ket-noi-danh-sach.png`, `k2-ket-noi-ghep-cap.png`, `k3-ket-noi-thong-so.png`, `k4-hop-thu-ket-noi.png`, `k5-mo-mot-goi.png`. Đi tiếp từ d5 theo `bizcity_sync@1` 0.1 và ADR-0003: trạng thái "đang nối" tính theo **biên nhận khớp**, thông số là trường `Lane` của `core/peer-delivery.ts`, hộp thư tách **vận chuyển** với **nghiệp vụ**, không có nút sửa nội dung gói. Dữ liệu cho k4 / k5 cần sổ nhận + biên nhận nghiệp vụ (S002-4c, 4e); k2 cần ghép cặp ở open-setup (C7) — tới lúc đó khoá nhập tay.

<!-- [2026-12-01 05:26 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 — chủ: "mã ghép 4 số digi cho nhanh. Áp dụng cho cả bước ghép cặp 2 ứng dụng." --> **Ghép cặp bằng mã 4 số (chủ chốt 2026-12-01):** như ghép đôi hai thiết bị — bên mời hiện mã **4 chữ số**, bên kia gõ đúng mã và bấm "Đồng ý ghép cặp" thì kết nối mới được tạo; bên mời kiểm mã, hết hạn 10 phút, sai 5 lần ⇒ cấp mã mới, có "Từ chối". ~~Bước 2 của ghép cặp đổi thành "Bên kia đồng ý · mã 4 số"~~ (thay bởi quyết định dưới) — khung mới [`#k2b`](mockup-src/ket-noi.html), ảnh `mockup-shots/k2b-ket-noi-ma-ghep.png`. Cùng cách với chuyển chủ dữ liệu ([CHU-DU-LIEU.md](CHU-DU-LIEU.md) §3).

<!-- [2026-12-01 07:27 PM Johnny Chu - Chu Hoàng Anh] S007-I-6 lát 2b --> **Chủ quyết lại 2026-12-01 (lane T hỏi): "Mã 4 số chỉ cho phần nhập tay."** Lý do hỏi: lúc mời ghép cặp hai bản cài CHƯA có khoá chung; muốn mã 4 số tự tạo kết nối thì lời mời phải đi qua Workspace (open-setup C7, chưa ai được giao) hoặc dùng PAKE (SPAKE2) — mã 4 số trên kênh chưa xác thực bị dò 10 000 khả năng ngoại tuyến. Vì vậy: **khoá kết nối vẫn nhập tay** (bước 3); mã 4 số là **mã đối chiếu tính từ bí mật khoá** (kiểu "so số" của Bluetooth) để hai người xác nhận đã dán đúng khoá — bên đọc: `core.sync.pair-code` (mã + vân tay mỗi khoá), bên gõ: `core.sync.pair-check` ⇒ khớp / không khớp (không trả mã). Mã không đi qua kết nối, không có hạn / số lần thử (chỉ bắt dán sai, không chống kẻ tấn công). Khung k2b cần vẽ lại theo cách này: bước "Bên kia đồng ý · mã 4 số" thành bước đối chiếu sau khi dán khoá.

<!-- [2026-12-01 10:01 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k2b — mockup + mã --> **Đã làm theo quyết định trên:** khung [`#k2b`](mockup-src/ket-noi.html) vẽ lại thành **bước 3 — đối chiếu khoá** (bước 2 trở lại "Xác nhận định danh"); mã: `@bizcity/web-shell/peer-pair` — `PairCodeCard` (bên đọc, `core.sync.pair-code`), `PairCheckCard` (bên gõ, `core.sync.pair-check`), test chạy thật qua HTTP `packages/web-shell/test/peer-pair.test.mjs`. Ảnh `mockup-shots/k2b-ket-noi-ma-ghep.png` vẽ lại.

<!-- [2026-11-30 09:13 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 — chủ: "duyệt mockup" ⇒ năm giả định chốt theo mockup -->
**Chốt cùng mockup (2026-11-30):** ① menu có mục **Kết nối** riêng (Liên kết ứng dụng + Hộp thư kết nối) — thay chỗ đặt Liên kết ứng dụng dưới Cài đặt của d5 · ② tên gọi trên màn: **gói**, **Hộp thư kết nối**, **Đệm**, **Cách ly** · ③ hai quyền mới **`sync:manage`** (tạm dừng / chạy lại) và **`sync:quarantine`** (mở lại từ cách ly) — hiện thực là **quyền của module `sync`** (S002-4e phần 2, `core/sync-mailbox.ts`): app gắn hộp thư mới có, bảng vai của open-ketoan không đổi · ④ với đích OpenSilk, "dừng các gói sau khi gói đầu hỏng hẳn" bật cố định (ADR-0003 D-3) · ⑤ thời gian hai khoá song song khi xoay: **minh hoạ**, con số thật chốt khi open-setup có ghép cặp (C7). Màn k4 / k5 có dữ liệu thật sau S002-4e; k2 sau open-setup C7; Đối soát sau S004-W5-4.

## Checklist A — giao diện theo mockup

| Mục | Khung | Lớp cài đặt | Trạng thái |
|---|---|---|---|
| Chân trang "Open Silk phiên bản x", nhỏ, góc dưới phải | d1 | 1 | ☑ `OpenSilkFooter` · ảnh mã thật `mockup-shots/that-d1-dashboard.png` <!-- [2026-11-29 10:28 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — đợt 3 --> |
| Bốn trạng thái của thẻ dashboard; thẻ lỗi không kéo thẻ khác | d3 | 1 | ☑ `DashboardScreen` · ảnh mã thật `that-d3-bon-trang-thai.png` |
| Màn Tổng quan chạy thật trên app mẫu (thẻ số đếm bằng `count=exact`, danh sách đơn chờ có link) + chân trang <!-- [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ --> | ☑ `examples/tong-quan.mjs` + `#/tong-quan` (trang mặc định) · test `dashboard-app-mau.test.mjs` · self-check [`docs/tools/dashboard.selfcheck.js`](../tools/dashboard.selfcheck.js): Edge thật 5 PASS + 1 SKIP (không có thẻ lỗi) · ảnh `that-d1-app-mau.png` |
| Chân trang điện thoại (11 px) | d4 | 1 | ☑ `@media (max-width:640px)` trong `DASHBOARD_CSS` · ảnh `that-d4-dien-thoai.png` |
| Liên kết ứng dụng: sợi chỉ, ma trận trục × app, sheet liên kết | d5 | 3 | ☐ chờ nguồn dữ liệu ở lõi (§5) |
| Lần theo sợi chỉ theo `doc_ref` | d6 | 1 | ☐ cần `core.trace.lookup` của lane T (S004-W4-4) |
| Liên kết ứng dụng: năm ô số, bảng kết nối (trạng thái theo **biên nhận khớp**, lần gửi cuối, chờ gửi, lỗi, trục bên kia làm chủ, sự kiện gửi · nhận), Mở hộp thư / Thông số / Thêm kết nối <!-- [2026-12-02 09:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 --> | k1 | 1 | ◐ `LinkedAppsScreen` (`@bizcity/web-shell/sync-peers`) dựng trên khuôn `core.sync.peers.list` lane T chốt 2026-12-02 · ảnh `that-k1-lien-ket.png` · ☐ nối thật khi lane T merge (thêm test HTTP) · ☐ Tạm dừng / Chạy lại / Thử kết nối / Đối soát: nút khoá nói vì sao (chờ chủ, LANES 2026-12-02) <!-- [2026-12-02 01:30 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 --> Khớp khuôn thật của lane T (#217): `keysError` (kho bí mật lỗi ⇒ "Lỗi", không phải "Chờ ghép cặp"), `lane` null ở bản cài chỉ nhận. Test HTTP `sync-peers-http.test.mjs` chạy thật trên bản gộp thử #211 + #217: ĐẠT; trên main bỏ qua (SKIP, có lý do) tới khi #217 vào main. |
| Thông số kết nối: định danh, điểm nhận, khoá (mã + vân tay), nhịp gửi, ngắt mạch <!-- [2026-12-02 09:24 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k1 / k3 --> | k3 | 3 | ◐ `PeerSettingsView` **chỉ đọc** · ảnh `that-k3-thong-so.png` · ☐ Lưu / Về mặc định / Xoay khoá (chờ ADR cấu hình kết nối) |
| Hộp thư kết nối: thư mục (Hộp đến · Đã gửi · Chờ gửi · Đệm · Cách ly · Lỗi + theo ứng dụng), danh sách hai cột Vận chuyển ≠ Nghiệp vụ, ô tìm, bốn trạng thái <!-- [2026-12-01 10:36 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 --> | k4 | 1 | ☑ `SyncMailboxScreen` (`@bizcity/web-shell/sync-mailbox`) · ảnh mã thật `that-k4-hop-thu.png`, `that-k4-dien-thoai.png` · ☑ ô lọc Chiều / Vận chuyển / Nghiệp vụ (<!-- [2026-12-02 09:21 AM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 --> `filter` / `onFilter` để app giữ trên URL) · ☐ lọc theo ngày / mã truy vết (lõi chưa nhận tham số) |
| Mở một gói: đầu thư, nội dung đã che chỉ đọc, hai biên nhận, dòng thời gian, các bản cùng mã; Thử lại (`sync:manage`) / Mở lại từ cách ly (`sync:quarantine`, thiếu quyền ⇒ khoá nói vì sao) — sheet bắt buộc lý do <!-- [2026-12-01 10:36 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 --> | k5 | 1 | ☑ `SyncPackageView` · ảnh `that-k5-mo-mot-goi.png` · ☐ "Bỏ qua gói này" (lõi chưa có action) · ☐ "Mở chứng từ" (app nối) |

## Checklist B — mã

| Mục | Trạng thái |
|---|---|
| `readAbout()`: app từ `bizcity.app.json` (thiếu ⇒ `package.json`), Open Silk từ gói lõi, commit hex rút 12 ký tự | ☑ |
| `core.meta.about` công khai, chỉ đọc, REST + MCP, đọc một lần mỗi tiến trình | ☑ |
| Không trả đường dẫn máy / biến môi trường | ☑ test |
| `OpenSilkFooter` gọi `core.meta.about`, nhãn thuần `openSilkLabel()`, chưa có số ⇒ để trống | ☑ `footer.test.mjs` 3 / 3 |
| CSS dashboard + chân trang: `DASHBOARD_CSS` / `<DashboardStyles />` (`@bizcity/web-shell/dashboard-css`), chỉ token, không hex (test tự giữ SC-UX-1) <!-- [2026-11-29 10:28 PM Johnny Chu - Chu Hoàng Anh] R-UX-14 — đợt 3 --> | ☑ `dashboard.test.mjs` 4 / 4 |
| Trang thử vẽ mã thật + chụp so mockup: `packages/web-shell/test/chup/chup-dashboard.mjs` (render máy chủ, Edge headless) | ☑ 3 ảnh `that-*.png`; khung trên / menu của web-shell không vẽ (lane T) |
| Hộp thư kết nối k4 / k5 nối `core.sync.mailbox.list / open / retry / reopen` (S002-4e); phần thuần `sync-mailbox-model.ts`; vị trí (thư mục, bản cài, gói) để app giữ trên URL qua `folder` / `peer` / `onOpen` (R-ROUTE) <!-- [2026-12-01 10:36 PM Johnny Chu - Chu Hoàng Anh] S007-I-5 k4 / k5 --> | ☑ `packages/web-shell/test/sync-mailbox.test.mjs` 5 / 5 (gồm chạy thật qua HTTP: gói ký thật ⇒ cách ly ⇒ mở lại có lý do; lỗi ⇒ xử lý lại; lý do ngắn bị từ chối) · trang chụp `test/chup/chup-hop-thu.mjs` |
| Mục kiểm trong `standard-check` | ☐ bizcity-platform |
