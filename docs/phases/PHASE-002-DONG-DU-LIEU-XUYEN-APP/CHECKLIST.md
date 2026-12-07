# PHASE-002-DONG-DU-LIEU-XUYEN-APP — checklist

<!-- [2026-11-28 05:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 — nguồn trạng thái từng việc của phase. -->

> Ký hiệu: ☐ chưa làm · ◐ đang / có một phần · ☑ xong (có bằng chứng ở README) · ⛔ bị chặn.

| Mã | Việc | Trạng thái |
|---|---|---|
| S002-0 | mã bản cài ổn định ở lõi (Node Identity — bizcity-platform NC-009 #1, Q-SP-5): `selfInstance()`, `BIZCITY_INSTANCE`, `configureInstance()`; `registerPeer.from` và `catalogModule.instance` bỏ trống được <!-- [2026-11-30 08:36 PM Johnny Chu - Chu Hoàng Anh] S002-0 --> | ☑ #137 <!-- [2026-12-01 02:30 PM Johnny Chu - Chu Hoàng Anh] T18 --> |
| S002-1 | khớp lược đồ bảng lõi (`tools/kiem-luoc-do.mjs`) — bảng chứng từ đã ở 0001 | ☑ |
| S002-2 | kiểu `*Ref`, `DocLink`, `QtyLine` ở `@bizcity/contracts` | ☑ |
| S002-3 | khung changefeed `registerSyncFeed` | ☐ |
| S002-4 | gửi / nhận chứng từ xuyên app — chia năm việc dưới đây ([ADR-0003](../../adr/ADR-0003-dong-bo-giao-nhan.md)) <!-- [2026-11-30 07:15 PM Johnny Chu - Chu Hoàng Anh] S002-4 — chia theo ADR-0003 --> | ☐ |
| S002-4a | bộ ca đặc tả Event Engine trên Postgres thật (T01, T02, T06, T07, T21) | ☑ #123 `4c00d1f` (pnpm test 300 / 300) |
| S002-4b | bộ giao tới app khác: nhận – gửi – chốt, không giao dịch mở khi gọi mạng; giãn nhịp có jitter; lớp lỗi; làn theo app đích; webhook app ngoài dùng chung (migration 0012) | ☑ #128 `26f7307` + #130 `b3c0bfb` (pnpm test 341 / 341 trên main); ngắt tạm đích lỗi liên tiếp: <!-- [2026-12-01 05:22 PM Johnny Chu - Chu Hoàng Anh] S002-4b ngắt mạch --> PR `feat/s002-4b-ngat-mach` (`peer-circuit.test.mjs`) |
| S002-4c | điểm nhận chung + sổ nhận: chữ ký cặp bản cài, nhận trùng trả biên nhận cũ, cùng mã khác nội dung ⇒ 409 + cách ly (migration 0013) | ☑ #139 `8895073` (nhận + chống trùng + biên nhận giao nhận) |
| S002-4d | khung thử hai bản cài / hai CSDL + một luồng chứng từ đi hết (ghi rõ *fixture*) | ☑ #151 (hai tiến trình, hai CSDL thật; *fixture*) · ba bản cài: PR `feat/t18-ba-ban-cai` <!-- [2026-12-01 02:30 PM Johnny Chu - Chu Hoàng Anh] T18 --> |
| S002-4e | đệm, cách ly, biên nhận nghiệp vụ; action phát lại / mở lại có bằng chứng; API đọc cho màn hộp thư | ☑ phần 1 #142 `4afcc61` + phần 2 #143 `f3599da` (hộp thư: xem, mở gói, thử lại, mở lại từ cách ly; quyền module `sync:manage`, `sync:quarantine`) |
| S002-4f | <!-- [2026-12-03 12:18 AM Johnny Chu - Chu Hoàng Anh] SYNC-PULL --> kéo từ chủ: digest + feed có ký giữa các bản cài, nhật ký thay đổi có xid (migration 0018), chỉ chủ phục vụ — `bizcity_sync@1` §5b | ◐ PR `feat/sync-pull` (`sync-pull.test.mjs` 8 / 8, đột biến 8 / 8); chuẩn bizcity-platform #56 chờ duyệt; còn hạn giữ nhật ký, đối chiếu theo vùng |
| S002-5 | `core.trace.lookup` | ◐ <!-- [2026-12-04 06:50 PM Johnny Chu - Chu Hoàng Anh] S002-5 --> PR `feat/trace-lookup`: action lõi chỉ đọc (`documents:read`, `GET /api/v1/trace`, MCP / trợ lý chỉ đọc) — chuỗi `document_links` hai chiều có trần, phiên bản, gói gửi / nhận, gợi ý app kế, "Không xem được" ngoài phạm vi vai; `trace-lookup.test.mjs` 7 / 7, đột biến 6 / 6. Còn: màn bàn điều tra ở web-shell (lane I, S006-I4-2) gọi lần lượt các bản cài |
| S002-6 | `tools/kiem-doc-ref.mjs` | ☐ |
| S002-7 | open-cake dùng đường chung | ☐ |
| S002-7b | app mẫu khai phát / nhận qua SDK, không tự viết transport <!-- [2026-11-30 07:15 PM Johnny Chu - Chu Hoàng Anh] S002-4 --> | ☐ |

## Mã nghiệm thu
<!-- [2026-11-30 07:15 PM Johnny Chu - Chu Hoàng Anh] S002-4 — ma trận nghiệm thu T01–T23 (ADR-0003 §6); số lượng trong ca là mục tiêu test, không phải cam kết năng lực -->

Một ca chỉ ☑ khi có lệnh + mã thoát + commit trong PR. Cột **NC-008** là mã đã có ở bizcity-platform — ca đạt thì đóng cả hai.

| Mã | Kịch bản | Bất biến | NC-008 | Việc | Trạng thái |
|---|---|---|---|---|---|
| T01 | nghiệp vụ bên gửi huỷ giao dịch | không sự kiện ma | — | S002-4a | ☑ #123 |
| T02 | sập sau commit, trước khi giao | sự kiện còn, giao tiếp được | SYNC-03 | S002-4a | ☑ #123 |
| T03 | bên nhận commit rồi mất phản hồi | gửi lại cùng mã; một dòng sổ nhận, một hiệu ứng | SYNC-03 | S002-4c, 4d | ☑ #139 (một CSDL) + PR 4d (hai CSDL, mất phản hồi thật) |
| T04 | cùng sự kiện 100 lần đồng thời | một hiệu ứng; cùng biên nhận | SYNC-02 | S002-4c, 4d | ☑ #139 |
| T05 | cùng mã, khác nội dung | 409 + cách ly; không ghi đè | SYNC-05 | S002-4c | ☑ #139 |
| T06 | sập giữa giao dịch handler | huỷ hết hiệu ứng tại chỗ; chạy lại an toàn | SYNC-03 | S002-4a, 4e | ☑ #123 (nội bộ) + #142 (sổ nhận) |
| T07 | nhiều worker, hết hạn giữ chỗ, khởi động lại | không xử lý trùng; việc bỏ dở được nhận lại | SYNC-04 | S002-4a, 4b | ☑ #123 (hai dispatcher) + #128 (giữ chỗ hết hạn) |
| T08 | app đích tắt 24 giờ mô phỏng, tồn 10 000 chứng từ | bên gửi vẫn làm việc; không mất trong hạn giữ; bắt kịp + đối soát đủ | SYNC-04 | đo tải | ☐ |
| T09 | một sự kiện nhiều app đích, một app lỗi | trạng thái theo người nhận; app khoẻ vẫn nhận | — | S002-4b | ☑ #128 |
| T10 | đến sai thứ tự / hổng phiên bản | phát hiện hổng; đệm / kéo bù | SYNC-02 | S002-4e, S002-3 | ☐ |
| T11 | thiếu danh mục / chờ duyệt | đã nhận, chưa xử lý; phụ thuộc rõ; xử lý lại có kiểm soát | DOC-04 | S002-4e | ☑ #142 |
| T12 | sai schema / chính sách / xung đột chủ | không chạy nghiệp vụ; từ chối hoặc cách ly đúng lớp | SYNC-05 | S002-4c, 4e | ☑ #142 |
| T13 | giả mạo app, khoá hết hạn, vượt đơn vị | không nhận, không lộ; xoay / thu hồi khoá, chống phát lại | SYNC-06 | S002-4c | ☑ #139 |
| T14 | phát lại vào kế toán, kỳ khoá, chứng từ trùng | không ghi sổ hai lần; không vòng qua Accounting Kernel; biên nhận nghiệp vụ đúng | DOC-05 | S002-4e (kế toán giả) · open-ketoan (thật) | ☑ #142 |
| T15 | snapshot khi nguồn đang ghi + tiếp con trỏ | không mất thay đổi ở ranh giới | SYNC-01, SYNC-08 | S002-3 | ☐ |
| T16 | dọn, lưu trữ rồi phát lại | chống trùng theo chính sách + định danh nghiệp vụ vẫn chặn | — | đo tải | ☐ |
| T17 | chuyển chủ, chủ cũ ghi muộn | không ghi hai chủ; kiểm epoch | MD-06 | S004-DB-4 | ◐ <!-- [2026-11-30 09:34 PM Johnny Chu - Chu Hoàng Anh] S007-T-11 — chuyển chủ dữ liệu (S004-DB-4) --> lõi: chủ cũ ghi ⇒ AXIS_READ_ONLY, epoch cũ ⇒ STALE_EPOCH (`handover.test.mjs`); chưa chạy hai bản cài |
| T18 | ba app, ba CSDL, một app tắt | truy vết + đối soát đủ; không JOIN chéo; không broker | E2E-01…03 | S002-4d → S004-DB | ☑ <!-- [2026-12-01 02:30 PM Johnny Chu - Chu Hoàng Anh] T18 --> *fixture* `ba-ban-cai.test.mjs`: ba tiến trình, ba CSDL, chuỗi A ⇒ B ⇒ C, C tắt rồi bật; truy vết bằng correlationId / causationId đọc từng CSDL riêng, đối soát số gói từng chặng; tra cứu bằng công cụ chờ S002-5 |
| T19 | nâng cấp N / N−1 | hỗ trợ hoặc từ chối an toàn; diễn tập migration | MIG-01, REL-01 | phát hành | ☐ |
| T20 | app mới dùng SDK | khai module + handler; không tự dựng giao tiếp | — | S002-7b | ☐ |
| T21 | việc đầu của một subject chết | subscriber nội bộ: việc sau vẫn giao (giữ); giao tới app khác: chặn subject của app đó | — | S002-4a (nội bộ), 4b | ☑ #123 (nội bộ) + #128 (app khác) |
| T22 | app đích trả lời chậm | không giao dịch nào mở, không dòng nào bị khoá trong lúc gọi mạng; đích khác không chậm theo | — | S002-4b | ☑ #128 |
| T23 | tiến trình chết giữa handler, lặp lại | bộ đếm bắt đầu tăng; quá ngưỡng ⇒ dừng, báo | — | S002-4b | ☑ #128 |
