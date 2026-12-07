 ✅ chốt | ✅ chốt | ✅ chốt | ✅ chốt | ✅ chốt | ✅ chốt |# Lane I — hoàn thiện theo chuẩn: phân tích trước khi làm

<!-- [2026-12-02 02:08 PM Johnny Chu - Chu Hoàng Anh] LANE-I-HT — tài liệu phân tích: ba câu chờ chủ ở k1 / k3, rồi kế hoạch hoàn thiện năm mảng theo thứ tự chủ chốt -->

**Người đọc:** chủ chương trình (duyệt phương án) và lane T / R (phần phụ thuộc).
**Đọc từ:** `origin/main` @ `9d1d565` (2026-12-02, sau #208 · #210 · #211 · #213 · #216).
**Thứ tự chủ chốt (2026-12-02):** ① Bàn soi → ② giao diện chung → ③ dashboard + chân trang → ④ kết nối → chủ dữ liệu → ⑤ cache.
**Trạng thái tài liệu:** <!-- [2026-12-02 02:16 PM Johnny Chu - Chu Hoàng Anh] LANE-I-HT — chủ chốt: đồng ý theo đề xuất --> **chủ chốt 2026-12-02 02:16 PM: đồng ý theo mọi đề xuất** (§7). Q-K-1 = A · Q-K-2 = A · Q-K-3 = A · Q-L-1 có · Q-L-2 có · Q-C-5 không Redis. Lane I làm theo §8; phần lõi của Q-K-1 / Q-K-2 đã gửi lane T (LANES 2026-12-02).

---

## 0. Ba câu chờ chủ ở màn Kết nối (k1 / k3)

Màn **Liên kết ứng dụng (k1)** và **Thông số kết nối (k3)** đã có trên `main`, nhưng chỉ đọc. Bốn nút đang khoá: Tạm dừng / Chạy lại, Thử kết nối, Lưu, Xoay khoá. Lane T có thể làm phần lõi của ba nút đầu, nhưng mỗi nút đổi một thứ mà lane không được tự quyết: thêm chỗ lưu, đổi hợp đồng giữa các bản cài, hoặc đổi cách cấu hình. Vì vậy lane T dừng lại chờ chủ.

Bối cảnh chung: kết nối tới một bản cài khác hiện được **khai trong mã của app** bằng `registerPeer({ instance, url, on, lane, key })`. Ngắt mạch chỉ nằm trong bộ nhớ tiến trình. Gói gửi đi nằm ở `event_deliveries`, theo đơn vị (`tenant_id`).

### Q-K-1 · Lưu trạng thái "tạm dừng" ở đâu?

**Vấn đề.** Người vận hành bấm **Tạm dừng** khi bên kia đang bảo trì hoặc khi thấy gửi sai. Trạng thái này:
- phải **bền** qua khởi động lại (khác ngắt mạch, vốn tự mở lại);
- phải ghi được **ai, lúc nào, vì sao**;
- không được làm **mất gói**: gói vẫn xếp hàng và không bị tính là thử hỏng;
- phải theo **đơn vị**: đơn vị A dừng gửi không được dừng luôn gói của đơn vị B.

Lõi hiện không có chỗ lưu nào như vậy.

| Phương án | Cách làm | Được | Mất |
|---|---|---|---|
| **A (đề xuất)** | Lưu vào kho cài đặt có sẵn `setting_values`, phạm vi **đơn vị**. Khoá `bizcity.sync.peer.<instance>.paused` = `{ by, at, reason }`. Bộ gửi bỏ qua (không nhận việc) mọi gói `peer.<instance>` của đơn vị đang dừng. `resume` xoá khoá. Ghi bằng chứng `audit_logs`. | Không bảng mới, không migration. Có sẵn lịch sử phiên bản và căn cứ. Đúng phạm vi đơn vị. | Bộ gửi phải đọc cài đặt mỗi vòng. Phải đệm bằng `defineCache` và huỷ đệm sau commit (đã có từ S006-C1-4). |
| B | Cột hoặc bảng mới (`sync_peer_state`) | Truy vấn trực tiếp | Thêm migration và bảng cho một cờ. Trái hướng "không bảng mới khi kho có sẵn giữ được". |
| C | Không lưu: tạm dừng chỉ trong bộ nhớ, như ngắt mạch | Rẻ nhất | Khởi động lại là mất. Không theo đơn vị. Không đúng nghĩa "tạm dừng". |

**Đề xuất: A.** Lane T làm lõi (`core.sync.peers.pause` / `resume`, quyền `sync:manage`, ghi có lý do). Lane I mở khoá nút ở k1 / k3 và hiện "Tạm dừng bởi …, lúc …, lý do …". Phần đọc đã có sẵn ở `peerStatus`.

### Q-K-2 · "Thử kết nối" gửi gì sang bên kia?

**Vấn đề.** Nút **Thử kết nối** phải trả lời một câu: *ngay bây giờ, bên kia có nhận và trả biên nhận khớp cho gói của mình không?* Câu này gồm ba ý: tới được địa chỉ, chữ ký đúng, bên kia chấp nhận. Muốn biết thật thì phải gửi một gói có chữ ký qua đúng đường gửi.

Nhưng mọi gói hiện có đều là **sự kiện nghiệp vụ**. Bên nhận sẽ cất vào sổ nhận, xử lý, và nó hiện trong hộp thư như một gói thật. Hợp đồng `bizcity_sync@1` (chuẩn chung ở repo bizcity-platform) chưa có loại gói nào để "thử mà không ghi gì". Thêm một loại gói là đổi hợp đồng, nên phải qua chủ.

| Phương án | Cách làm | Được | Mất |
|---|---|---|---|
| **A (đề xuất)** | Thêm vào `bizcity_sync@1` (bản 1.x, chỉ thêm) một **phong bì thử** `kind: 'ping'`. Phong bì này không phải sự kiện. Bên nhận kiểm chữ ký và `target` như gói thật, trả biên nhận `inbox: 'ping'`, **không cất gì**. Bên nhận đời cũ trả 4xx ⇒ màn nói "bên kia chưa hỗ trợ thử; xem biên nhận của gói thật gần nhất". | Thử đúng đường thật. Không bẩn hộp thư hay sổ nhận. Bản cũ không hỏng. | Phải sửa chuẩn ở bizcity-platform (chủ duyệt) và cả hai bên phải nâng lõi mới thử được. |
| B | Gửi một sự kiện thật loại `bizcity.sync.ping` qua hàng gửi | Không đổi phong bì | Bẩn: hiện ở hộp thư, sổ giao và số đếm. Bên nhận phải khai xử lý riêng. Lẫn với nghiệp vụ. |
| C | Không thử. Chỉ dựa "biên nhận khớp cuối" (đã có ở k1) và mã đối chiếu 4 số (đã có, k2b) | Không đổi gì | Không biết kết nối có chạy khi chưa có gói thật nào. Không kiểm được ngay sau khi sửa khoá. |

**Đề xuất: A.** Nếu chủ muốn chờ, chọn **C** cho tới 1.0: bỏ nút Thử kết nối khỏi k1 và ghi lý do. Hiện màn đã báo "Chưa có biên nhận khớp" khi gửi mà chưa có biên nhận.

### Q-K-3 · Có cho sửa thông số kết nối từ màn hình không? (cần ADR)

**Vấn đề.** Mockup k3 có nút **Lưu** cho điểm nhận (URL) và nhịp gửi (`Lane`: hạn chờ, số lần thử, thời gian giãn, ngưỡng ngắt mạch). Hiện các giá trị này nằm **trong mã app** (`registerPeer`). Cho màn ghi đè là đổi mô hình cấu hình:
- có **hai nguồn sự thật** (mã và CSDL), nên phải có luật ưu tiên và nút "Về mặc định";
- **URL sửa được trên màn là rủi ro an ninh**: người có quyền quản trị có thể trỏ gói (kèm chữ ký) tới máy lạ;
- nhiều tiến trình cùng chạy phải thấy cùng giá trị.

| Phương án | Cách làm | Được | Mất |
|---|---|---|---|
| **A (đề xuất cho tới 1.0)** | Giữ cấu hình trong mã / biến môi trường của app. k3 **chỉ đọc** vĩnh viễn. Bỏ nút Lưu khỏi mockup, ghi lý do. Không cần ADR. | Một nguồn sự thật. Không mở bề mặt an ninh mới. | Đổi nhịp gửi phải sửa cấu hình app và khởi động lại. |
| B | ADR: chỉ cho sửa **số** của `Lane` (trong khung cứng), lưu ở `setting_values` theo đơn vị. Thứ tự ưu tiên: màn > mã > mặc định. URL vẫn trong mã. | Người vận hành chỉnh nhịp gửi được, không mở URL | Thêm ADR, luật ưu tiên, nút "Về mặc định", test đồng bộ nhiều tiến trình |
| C | ADR: toàn bộ kết nối (URL, khoá) trong CSDL, quản lý từ màn | Linh hoạt nhất | Lớn nhất. Đụng an ninh (URL, khoá). Không hợp giai đoạn này. |

**Đề xuất: A**, xét lại B khi có người vận hành thật cần chỉnh nhịp gửi. **Xoay khoá** đã có đường ở open-setup (C7). k3 giữ nút này ở dạng khoá kèm chỉ dẫn, như hiện nay.

---

## 1. Thước đo "xong theo chuẩn" cho mọi mảng

Một mảng chỉ được ghi ☑ khi đủ bốn lớp. Đây là cách đọc DDV cho phần giao diện:

| Lớp | Câu hỏi | Bằng chứng |
|---|---|---|
| Đĩa | Mã có, đúng chuẩn (`bizcity_ux@1`, `bizcity_cache@1`, `bizcity_trace_pack@1`, ADR liên quan)? | test thuần + bộ kiểm `kiem-*` |
| Lõi | Lời gọi thật đi qua HTTP + quyền + Postgres? | test HTTP (action-client ⇒ Fastify ⇒ Postgres), **không SKIP** trên `main` |
| Chạy | Màn được **gắn vào một app chạy thật** và đúng URL (R-ROUTE)? | app mẫu `examples/web` gắn màn |
| Trình duyệt | Người vận hành dán một lệnh vào DevTools và thấy bảng PASS / FAIL / SKIP? | `docs/tools/<mảng>.selfcheck.js` chỉ đọc |

**Khoảng trống chung lớn nhất:** hiện **chưa có self-check trình duyệt nào** (`docs/tools/` chưa có tệp). App mẫu `examples/web` mới gắn mỗi chân trang. Vì vậy mọi mảng dưới đây đều có một bước "gắn vào app mẫu + self-check". Đề xuất dùng **một** app mẫu làm chỗ thử chung cho cả năm mảng, không dựng app riêng cho từng mảng.

---

## 2. Bàn soi (Inspector) — thứ tự ①

**Chuẩn:** ADR-0006, `10-THIET-KE.md`, `bizcity_trace_pack@1` (`30-CHUAN-GOI-TRUY-VET.md`).

**Đã có (☑):**
- thu span, SQL đã che, gom câu trùng và nghi N+1;
- bộ đệm vòng có trần;
- action `core.inspect.traces / trace / links / pack / caches / sample`, cô lập theo đơn vị;
- chế độ `sampled`, cấm `dev` ở production;
- khối cache trên Bàn soi.

Tổng cộng 21 mục ☑ ở CHECKLIST PHASE-006.

**Thiếu so với chuẩn:**

| # | Thiếu | Mục | Ai |
|---|---|---|---|
| B1 | Thanh Bàn soi (`registerInspectorBar` + khe `shell:footer:before`) **chưa gắn vào app nào chạy thật**. Ảnh hiện có là ảnh render máy chủ. | S006-I5-2 · I5-3 ◐ | I |
| B2 | Không có self-check trình duyệt cho Bàn soi | luật bằng chứng | I |
| B3 | **Bơm lỗi**: kịch bản cố ý tạo câu trùng, từ chối quyền, thử lại, trễ, epoch cũ để thấy chúng hiện trên Bàn soi | S007-I-4 | I |
| B4 | Phép thử 6: cô lập trace + cache giữa đơn vị **và giữa instance**. Hiện có test rải rác (lọc theo đơn vị, phạm vi tenant), chưa gom thành một bộ test âm | S007-I-3 | I |
| B5 | Đối chiếu OM16 (mười hai khối chẩn đoán): khối nào có, khối nào chờ | S007-I-1 | I |
| B6 | `doc_ref` ⇒ phiên bản + liên kết chứng từ; sổ nhận / feed / đối soát trên Bàn soi | S006-I4-2 · I4-3 ⛔ | chờ lane T |
| B7 | Span yêu cầu HTTP ở máy chủ lõi | S006-I6-3 ⛔ | chờ `@bizcity/server` (lane R) |

**Phương án (4 bước, mỗi bước một PR):**
1. **Gắn vào app mẫu.** `examples/web` đặt `<Slot name="shell:footer:before" ctx={{ call }} />` và gọi `registerInspectorBar()`. Máy chủ mẫu bật `INSPECTOR=dev` khi không phải production. Test: tải trang thật ⇒ thanh hiện, mở một trace.
2. **Self-check** `docs/tools/ban-soi.selfcheck.js` (chỉ đọc). Kiểm: `core.inspect.traces` trả `enabled`, môi trường, một trace có nhóm SQL, gói `core.inspect.pack` qua tự quét (không email / số điện thoại / token). Bảng PASS / FAIL / SKIP; Bàn soi tắt ⇒ SKIP có lý do.
3. **Bơm lỗi (B3)** trong app mẫu. Action thử chỉ có ở chế độ dev, mỗi action gây đúng một loại lỗi. Test HTTP khẳng định mỗi loại hiện đúng nhãn trên trace và không lộ giá trị tham số.
4. **Phép thử 6 + OM16 (B4, B5).** Một tệp test âm gom: đơn vị A không đọc được trace / cache / gói của B; instance khác không dùng chung đệm. Bảng đối chiếu OM16 ghi vào CHECKLIST.

**Nghiệm thu:** I5-2, I5-3, S007-I-1, I-3, I-4 ☑. B6 và B7 vẫn ⛔ và ghi rõ chờ ai.

**Tiến độ** <!-- [2026-12-02 02:35 PM Johnny Chu - Chu Hoàng Anh] S007-I-4 -->

| Bước | Trạng thái | Bằng chứng |
|---|---|---|
| 1 Gắn app mẫu | ☑ #222 | `ban-soi-app-mau.test.mjs` 2 / 2; ảnh `that-i-app-mau.png`; sửa thanh lọt cột menu + bảng không đọc lại |
| 2 Self-check | ☑ #222 | `docs/tools/ban-soi.selfcheck.js`: Edge thật 8 / 8 PASS · tắt ⇒ 8 SKIP · bỏ luật bề ngang ⇒ bước 7 FAIL |
| 3 Bơm lỗi | ☑ #223 | `examples/ban-soi-thu` (chỉ khi `INSPECTOR=dev`) + `ban-soi-bom-loi.test.mjs` 6 / 6 + `docs/tools/ban-soi-bom-loi.selfcheck.js` (chế độ ghi, bật bằng `window.BZ_BOM_LOI = 'co'`): Edge thật 7 PASS + 1 SKIP (epoch cũ ⇒ chờ S006-I4-3) |
| 4 Phép thử 6 + OM16 | ◐ PR này <!-- [2026-12-02 03:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-1 / S007-I-3 --> | `packages/platform/test/inspect-co-lap.test.mjs` 4 / 4 (trace · liên kết · gói · đệm giữa đơn vị; tiến trình khác không thấy đệm); bảng OM16 ngay dưới. `core.inspect.caches` nay chỉ trả số của đơn vị người gọi; cả tiến trình qua cổng Vận hành (Q-I-6 chốt) <!-- [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 --> |

**Đối chiếu khả năng chẩn đoán (OM16)** <!-- [2026-12-02 03:05 PM Johnny Chu - Chu Hoàng Anh] S007-I-1 / S007-I-3 -->

| Khối / yêu cầu | Bàn soi hôm nay | Bằng chứng / chờ |
|---|---|---|
| Tổng quan lượt | ☑ thời gian, số câu, lỗi, từ chối, câu trùng / N+1, đệm | `inspect.test.mjs`, thanh trên app mẫu |
| SQL | ☑ câu chuẩn hoá (không giá trị), dấu vân, nơi gọi, thời gian, cờ trùng / N+1 / chậm / hỏng | `inspect-sql`, `ban-soi-bom-loi`; **chưa có số dòng trả về** |
| Đệm | ☑ trúng / trượt / lỗi, khoá băm, số đếm vùng tên | `inspect-cache`; số đếm theo đơn vị (Q-I-6 chốt) |
| Action | ☑ hiệu lực, kết quả, gửi trùng new / replayed, bước | `inspect-actions`, `ban-soi-bom-loi` |
| Quyền | ◐ đã qua / bị từ chối / chưa đăng nhập; **quyền cụ thể action đòi chưa có trên span** | chờ lane R (thuộc tính span ở `core/actions.ts`) |
| Module / phiên bản | ☑ lõi, app, module, migration cuối | ô Môi trường |
| API / HTTP | ⛔ span yêu cầu HTTP ở máy chủ lõi | S006-I6-3, chờ `@bizcity/server` (lane R) |
| Việc nền (jobs) | ☐ chưa có khối | chưa lên kế hoạch — cần nguồn từ lõi |
| Sự kiện | ☑ sự kiện đã đẩy + bằng chứng theo trace | `core.inspect.links` |
| Chứng từ | ⛔ `doc_ref` ⇒ phiên bản + liên kết | S006-I4-2, chờ S004-W4-4 (lane T) |
| Đồng bộ & chủ dữ liệu | ⛔ sổ nhận, feed, epoch | S006-I4-3, chờ lane T |
| Soi xuyên app | ◐ traceparent đi qua outbox và lời gọi ra ngoài; **chưa có màn ghép trace hai bản cài** | chờ S004-W4-4 (`core.trace.lookup`) |
| Che dữ liệu trước khi giữ · bộ đệm có trần · lấy mẫu · cấm `dev` ở bản thật · quyền `devtools:read` | ☑ | `inspect-sql` vector, `inspect.test` trần, `inspect-sampled`, `env.ts` |
| Gói truy vết cho AI (không tự chạy mã) | ☑ `bizcity_trace_pack@1`, tự quét | `inspect-pack` |
| Bơm lỗi: câu trùng · từ chối quyền · chậm · hỏng · gửi trùng | ☑ | #223 |
| Bơm lỗi: migration hỏng trên CSDL thử · peer thử lại · epoch cũ | ☐ · ⛔ · ⛔ | migration: chưa làm; peer / epoch: chờ khối Đồng bộ (S006-I4-3) |
| Chi phí khi tắt · trần bộ nhớ | ☑ mốc đo S006-I1-4, test trần | — |
| Sức khoẻ chỉ đọc | ☑ `/api/v1/system/health`, `/health/ready` có sẵn ở lõi (không thuộc Bàn soi) | — |

---

## 3. Giao diện chung (V) — thứ tự ②

**Chuẩn:** ADR-0005 (web-shell React), `bizcity_ux@1` (R-UX-5…15), `bizcity_list@1`.

**Đã có:**
- `ListScreen` (lọc, sắp, con trỏ trên URL, chọn nhiều + thao tác hàng loạt), `FormSheet`, `DetailScreen`, `ScreenRenderer`;
- `RefPicker` / `RefLabel`;
- sổ kiểu trường (`field-kinds.ts`, số thập phân theo ADR-0009);
- `action-client` (khoá chống gửi trùng);
- `ui-kit` (Sheet, Confirm, State, Locked, PIN);
- khe mở rộng (V-6 ☑), lớp phủ (V-4 ☑);
- hai app mẫu: sổ tài sản, đơn xin nghỉ.

**Thiếu:**

| # | Thiếu | Mục | Phụ thuộc |
|---|---|---|---|
| G1 | **Đối chiếu** form / kiểu trường / bảng với API web-shell đã phát hành và với `core.meta.screens`: kiểu trường nào lõi khai mà web-shell chưa vẽ, nhãn giá trị, quyền theo trường | V-1 ☐ | — |
| G2 | Phần còn lại của V-2: danh sách việc chưa được kê. Phải rút từ G1 và từ hai app mẫu | V-2 ◐ | — |
| G3 | **View đã lưu** (bộ lọc + cột + sắp có tên) theo **người**. Có thể dựng ngay trên `core.me.meta.*` (S003-2, #207 đã merge), không cần lõi mới. | V-3 ☐ | — |
| G4 | View đã lưu theo **tổ chức / đơn vị** (dùng chung) | V-3 ☑ | <!-- [2026-12-03 07:28 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 --> xong: menu ★ Bộ lọc có phần "Dùng chung · đơn vị" (test HTTP 3 / 3, self-check 5 / 5) · lõi có `core.views.shared.*` (#247) · <!-- [2026-12-03 06:48 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 G4 --> mockup v1…v4 chủ duyệt 2026-12-03: [`docs/ui/BO-LOC-DUNG-CHUNG.md`](../../ui/BO-LOC-DUNG-CHUNG.md) |
| G5 | **Màn Cài đặt vẽ từ registry**: kho cài đặt `settings.ts` có, nhưng chưa có action công khai để liệt kê khoá + kiểu + giá trị | V-3 ◐ | <!-- [2026-12-03 12:04 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G5 --> ◐ PR này: màn "Cài đặt chung" chỉ đọc đúng f9 trên `core.settings.values` / `.get` (#241, #247); sửa / lịch sử chờ mockup |
| G6 | Mockup cho G3–G5 (luật "giao diện trước": chưa có mockup chủ duyệt thì chưa viết mã) | — | chủ duyệt · <!-- [2026-12-03 12:10 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> ◐ mockup sửa / lịch sử cài đặt: [`docs/ui/CAI-DAT.md`](../../ui/CAI-DAT.md) (s1…s4, chủ duyệt 2026-12-03) <!-- [2026-12-03 12:29 AM Johnny Chu - Chu Hoàng Anh] S007-V-3 G6 --> ☑ sửa + lịch sử đã làm (PR này) |

**Tiến độ:** <!-- [2026-12-02 03:33 PM Johnny Chu - Chu Hoàng Anh] S007-V2-1…3 --> bước 1 ◐: bảng [`docs/ui/DOI-CHIEU-WEB-SHELL.md`](../../ui/DOI-CHIEU-WEB-SHELL.md) + test `doi-chieu-kieu-truong.test.mjs`; sửa luôn V2-1…3 (datetime, số lẻ cột tiền, nhãn trạng thái). Còn V2-4 (ô thêm bộ lọc) và V2-5 (trường mở rộng) cần mockup; V2-6 chờ chủ; V2-7 chờ lõi.


<!-- [2026-12-02 06:47 PM Johnny Chu - Chu Hoàng Anh] S007-V-3 --> **Cập nhật:** V2-4 ☑ (#227, sheet "Tất cả bộ lọc"). **G3 ◐ (PR này):** "★ Bộ lọc của tôi" lưu theo người qua `core.me.meta`; app khai khoá json và truyền `viewsKey`. Còn: khoá chung do lõi khai (để app không phải tự khai), G4 bộ lọc theo đơn vị, G5 màn Cài đặt — đã gửi lane T (LANES 2026-12-02).

<!-- [2026-12-02 07:54 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 --> **Cập nhật:** V2-5 ◐ (PR này): "Thông tin thêm" e1…e4 theo mockup đã duyệt; self-check 5 PASS / 0 FAIL / 1 SKIP ở cả máy tính và điện thoại. Còn "Áp cho" tổ chức / chi nhánh — chờ lane T chỉ nguồn danh sách (LANES §9.4).

**Phương án:**
1. **V-1 (G1, G2):** bảng đối chiếu `docs/ui/DOI-CHIEU-WEB-SHELL.md` (kiểu trường × danh sách / form / chi tiết × đã vẽ / thiếu) + test "mọi kiểu trường lõi khai đều có cách vẽ". Kết quả là danh sách việc V-2 còn lại.
2. **Mockup V-3** (view đã lưu + màn Cài đặt): bốn trạng thái, máy tính + điện thoại, chủ duyệt.
3. **View cá nhân (G3)** trên `core.me.meta`: lưu, đổi tên, xoá, đặt mặc định; vị trí view giữ trên URL. Gửi yêu cầu lane T cho G4 và G5.
4. **Màn Cài đặt (G5)** khi lõi có action. Gắn tất cả vào app mẫu + self-check.

---

## 4. Dashboard + chân trang — thứ tự ③

**Chuẩn:** R-UX-13 (chân trang), R-UX-14 (dashboard), R-UX-15 (Liên kết ứng dụng) trong `bizcity_ux@1`; `docs/ui/KHUNG-DASHBOARD-CHAN-TRANG.md`.

**Đã có:**
- `core.meta.about`, `OpenSilkFooter`, `DashboardScreen` (bốn trạng thái mỗi thẻ, thẻ lỗi không kéo thẻ khác), CSS chỉ dùng token;
- ảnh mã thật d1 / d3 / d4;
- app mẫu đã gắn chân trang.

**Thiếu:**

| # | Thiếu | Ai |
|---|---|---|
| D1 | App mẫu **chưa gắn `DashboardScreen`** ⇒ chưa có bằng chứng chạy thật / trình duyệt | I |
| D2 | Self-check: chân trang có số từ `core.meta.about`, bốn trạng thái thẻ | I |
| D3 | Mục kiểm R-UX-13 trong `standard-check` (bizcity-platform) | I viết, chủ duyệt (repo khác) |
| D4 | Ghi "chủ duyệt" cho R-UX-14 / 15 ở lần sửa chuẩn kế tiếp | I, chủ duyệt |
| D5 | open-cake, open-ketoan gắn `core.meta.about` + chân trang | sau đổi nguồn của lane R, chủ ra lệnh |
| D6 | Trang Liên kết ứng dụng d5 / d6 (sợi chỉ, ma trận trục × app, đối chiếu) | chờ nguồn dữ liệu lõi (lane T, §5 của tài liệu khung) |

**Phương án:**
1. ☑ <!-- [2026-12-02 07:10 PM Johnny Chu - Chu Hoàng Anh] S007-③ --> App mẫu gắn `DashboardScreen` với thẻ thật của sổ tài sản / đơn xin nghỉ (D1). Sửa kèm: `DashboardCardView` nay giữ `meta` của phong bì danh sách (trước bỏ mất ⇒ thẻ số không đếm được bằng `count=exact`).
2. ☑ `docs/tools/dashboard.selfcheck.js` (D2): Edge thật 5 PASS + 1 SKIP.
3. PR bizcity-platform: mục kiểm R-UX-13 + ghi chủ duyệt R-UX-14 / 15.
4. D5 khi lane R đổi nguồn xong. D6 khi lõi có nguồn.

---

## 5. Kết nối → chủ dữ liệu — thứ tự ④

**Chuẩn:** ADR-0003 (giao nhận, biên nhận khớp), ADR-0001 (ranh giới master data), `docs/ui/CHU-DU-LIEU.md`, mockup `ket-noi.html` k1…k5.

**Đã có:**
- k4 / k5 hộp thư + mở gói + lọc ☑;
- k1 / k3 chỉ đọc ◐: đã chạy thật với #217 trên bản gộp thử; trên `main` chờ #217;
- k2b đối chiếu khoá bằng mã 4 số;
- Chủ dữ liệu: c2, bước 2 của c3, c6, c7, c8 ☑;
- c1, trạng thái giao lời mời của c3 (chờ #214), c4, c5 ◐.

**Thiếu:**

| # | Thiếu | Phụ thuộc |
|---|---|---|
| K1 | Test HTTP của k1 và c3 đang **SKIP** trên `main` | #217, #214 (lane T) merge |
| K2 | Nút Tạm dừng / Thử kết nối / Lưu | Q-K-1, Q-K-2, Q-K-3 (§0) |
| K3 | k5 "Bỏ qua gói này" | lõi chưa có action |
| K4 | c4 / c5 chưa chạy thật trọn vòng: duyệt ánh xạ ⇒ kích hoạt trên **hai bản cài thật**, rồi theo chủ mới trên bản thứ ba | E2E ba CSDL (S007-T-7, lane T) |
| K5 | Kết nối + Chủ dữ liệu chưa gắn vào app nào. Vị trí (thư mục, gói, trục) chưa nối URL thật (R-ROUTE) | — |
| K6 | Self-check chỉ đọc cho cả hai màn | — |

<!-- [2026-12-02 08:19 PM Johnny Chu - Chu Hoàng Anh] S007-④ K5 / K6 --> **Cập nhật (PR này):** K1 ☑ (#214, #217 đã vào `main`: hai test HTTP chạy thật, web-shell 143 đạt · 0 bỏ qua) · K2 ◐ (Q-K-3: bỏ nút Lưu ở k3; Tạm dừng / Thử kết nối còn khoá kèm lý do tới khi #218 / #229 vào `main`) · K5 ☑ app mẫu gắn k1 / k3 / k4 / k5 + Chủ dữ liệu trên URL (`examples/web/ket-noi-view.mjs`) · K6 ☑ `docs/tools/ket-noi.selfcheck.js` + `chu-du-lieu.selfcheck.js`. Còn K3 (lõi), K4 (E2E lane T). <!-- [2026-12-02 11:02 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 --> **K2 ◐ (PR này):** #218 / #229 đã vào `main` ⇒ Thử kết nối · Tạm dừng / Chạy lại mở trên k1 (theo dòng, đúng mockup) và k3; Đối soát (#234) ở PR sau. <!-- [2026-12-02 11:50 PM Johnny Chu - Chu Hoàng Anh] S007-④ K2 Đối soát --> **K2 ☑:** Đối soát nối theo #234 — ô số "Đối soát gần nhất", "⟳ Đối soát tất cả", "Đối soát ngay" theo dòng (chỉ bản cài có trục khai nguồn đối soát); self-check mục 5 so ô số với máy chủ.

**Phương án:**
1. Khi #214 / #217 vào `main`: chạy lại web-shell, hai test HTTP phải **PASS** (hết SKIP). Ghi vào hai tài liệu UI.
2. App mẫu gắn k1 → k3 → k4 / k5 và Chủ dữ liệu, mỗi màn một đường dẫn (`?plugin=…&r=…`). Mở khoá các nút theo quyết định Q-K-1…3.
3. `docs/tools/ket-noi.selfcheck.js` + `docs/tools/chu-du-lieu.selfcheck.js` (chỉ đọc: `core.sync.peers.list`, `core.sync.mailbox.list`, `core.authority.list`).
4. E2E hai / ba bản cài (dùng fixture S007-T-7 khi lane T có): đóng băng ⇒ mã 4 số ⇒ ánh xạ ⇒ kích hoạt ⇒ theo chủ mới.

---

## 6. Cache — thứ tự ⑤

**Chuẩn:** ADR-0007, `20-CACHE-CHUNG.md`, `bizcity_cache@1`.

**Đã có:**
- `defineCache` (phạm vi site / tenant / global, hạn ≤ 5 phút, khai `invalidatedBy`, LRU, chống dồn nạp, `CACHE=off`);
- dời vai trò bổ sung + trạng thái phiên;
- **huỷ đệm sau commit** (S006-C1-4, #202);
- khối cache trên Bàn soi.

**Thiếu:**

| # | Thiếu | Ai |
|---|---|---|
| C1 | Bảng đối chiếu §7 của `20-CACHE-CHUNG.md` **đã cũ**: R-CACHE-5 (xoá sau commit) vẫn ghi ❌ dù #202 đã làm | I |
| C2 | Dời bóng quyền + phân hệ tắt sang `defineCache` (S006-C2-3) | I viết, **lane R duyệt** (tệp của R) |
| C3 | Dời khai báo thư viện + workflow (`scope: 'global'`, S006-C2-4) | I |
| C4 | Đối chiếu OM13 (cache / cài đặt / lưu trữ), S007-I-2: không bắt buộc Redis khi chạy riêng, khoá có instance / đơn vị / phiên bản quyền | I |
| C5 | Cô lập cache giữa instance: gộp vào phép thử 6 ở §2 bước 4 | I |
| C6 | Adapter Redis (R-STD-CACHE-1 ◐): tài liệu đã chốt "không Redis ở C0–C3" | **chủ quyết** (Q-C-5) |

<!-- [2026-12-02 08:23 PM Johnny Chu - Chu Hoàng Anh] S007-⑤ C1 / C4 --> **Cập nhật (PR này):** C1 ☑ §7 sửa theo mã hiện tại · C4 ☑ §8 đối chiếu OM13 — phát hiện mới cho C2: `module-lifecycle.ts` xoá đệm phân hệ tắt **trong** giao dịch, trước commit (cùng loại lỗi S006-C1-4) · C5 ☑ đã gộp ở phép thử 6 (`inspect-co-lap.test.mjs`). <!-- [2026-12-02 08:27 PM Johnny Chu - Chu Hoàng Anh] S006-C2-4 --> C3 ☑ khai báo thư viện + tệp workflow dời sang `defineCache` (`global`), thêm `wrapSync` cho hàm nạp đồng bộ. <!-- [2026-12-02 08:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2-3 --> C2 ◐ (PR này, **lane R duyệt**): phân hệ tắt + bật / tắt shadow dời sang `defineCache`; phân hệ tắt xoá lại sau commit.

**Phương án:**
1. Sửa §7 (C1) + đối chiếu OM13 (C4) trong cùng PR tài liệu.
2. C2 (một PR, lane R duyệt).
3. C3.
4. Bộ kiểm "không ai dùng `new Map()` làm đệm ngoài `defineCache`" (R-STD-CACHE-1) trong `kiem-*`. <!-- [2026-12-02 09:52 PM Johnny Chu - Chu Hoàng Anh] S006-C2 bước 4 --> ☑ `tools/kiem-dem.mjs` (+ `kiem-dem.test.mjs`): bắt Map cấp module có tên cache / memo hoặc giá trị mang `at: number`; trên `main` bắt đúng 4 chỗ, không bắt nhầm sổ đăng ký nào. Gắn vào `pnpm test` là việc lane R (`package.json`).

---

## 7. Câu chờ chủ (gom)

| Mã | Câu | Đề xuất ⇒ **chốt 2026-12-02** |
|---|---|---|
| Q-K-1 | Tạm dừng kết nối lưu ở đâu? | A — `setting_values`, phạm vi đơn vị · ✅ **chốt** |
| Q-K-2 | Thử kết nối gửi gì? | A — phong bì `ping` trong `bizcity_sync@1` 1.x · ✅ **chốt A** |
| Q-K-3 | Có sửa thông số kết nối từ màn không? | A — không, k3 chỉ đọc, bỏ nút Lưu khỏi mockup; xét lại B sau · ✅ **chốt** |
| Q-L-1 | Cập nhật checklist PHASE-007 ở kho nội bộ (đang cũ từ 2026-11-29)? | có — lane I sửa dòng của lane I · ✅ **chốt** |
| Q-L-2 | Dùng **một** app mẫu `examples/web` làm chỗ thử chung cho cả năm mảng? | có · ✅ **chốt** |
| Q-C-5 | Adapter Redis cho cache có trong 1.0 không? | không — giữ trong tiến trình; ghi R-STD-CACHE-1 là "memory đủ cho 1.0" · ✅ **chốt** |
| Q-I-6 '+st+' | `core.inspect.caches` trả số đếm đệm của **cả tiến trình** (mọi đơn vị): người dev đơn vị A thấy mức hoạt động của B (không khoá, không giá trị). Sửa thế nào? | **đề xuất:** đếm theo đơn vị trong `defineCache` (tệp của lane I) và chỉ trả số của đơn vị người gọi; số toàn tiến trình chỉ qua cổng Vận hành (như `core.inspect.sample`) · ✅ **chốt 2026-12-02: đếm theo từng đơn vị** — đã làm <!-- [2026-12-02 03:22 PM Johnny Chu - Chu Hoàng Anh] Q-I-6 --> |

## 8. Thứ tự PR dự kiến

| Thứ tự | PR | Mảng | Chờ |
|---|---|---|---|
| 1 | Bàn soi gắn app mẫu + self-check | ① | — |
| 2 | Bơm lỗi + phép thử 6 + OM16 | ① | — |
| 3 | V-1 bảng đối chiếu + test | ② | — |
| 4 | Mockup V-3 (view đã lưu + Cài đặt) | ② | chủ duyệt |
| 5 | View cá nhân trên `core.me.meta` | ② | mockup 4 |
| 6 | Dashboard gắn app mẫu + self-check | ③ | — |
| 7 | Kết nối + Chủ dữ liệu gắn app mẫu + self-check; mở khoá nút theo Q-K | ④ | #214, #217, Q-K-1…3 |
| 8 | Cache §7 + OM13 + C2 / C3 | ⑤ | lane R duyệt C2 |

Ngoài phạm vi lane I, chỉ gửi yêu cầu: B6, B7, G4, G5, K3, K4, D3 (repo khác), D5, D6.
