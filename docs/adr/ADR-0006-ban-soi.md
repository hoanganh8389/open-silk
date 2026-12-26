# ADR-0006 — Bàn soi: nghe span tại chỗ, không dựng đường ống chẩn đoán thứ hai

<!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] ADR-0006 — lane I, PHASE-006: Bàn soi nghe span OpenTelemetry có sẵn + kênh chi tiết SQL trong bộ nhớ; không phụ thuộc mới, không bảng mới. ĐỀ XUẤT, chờ chủ chốt. -->

**Trạng thái:** Chấp nhận — chủ chốt Q-P6-1…5 ngày 2026-11-29. <!-- [2026-11-29 02:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — chủ chốt Q-P6-2…5 (2026-11-29 02:47 PM): "chốt và tiếp" — nhận cả bốn đề xuất --> ([PHASE-006 §7](../phases/PHASE-006-BAN-SOI/README.md)).
**Liên quan:**
- [PHASE-006 · 10](../phases/PHASE-006-BAN-SOI/10-THIET-KE.md);
- ADR-0010 của open-ketoan (OpenTelemetry từ lõi; R-OBS-7, R-OBS-8), đã theo mã sang `core/tracing.ts`;
- PHASE-019 của open-ketoan (Bàn điều tra), hợp đồng ở `contracts/ban-dieu-tra.ts`;
- R-PLAT-5 (phụ thuộc mới cần ADR) — ADR này **không** thêm phụ thuộc.

## 1. Bối cảnh

- Người viết module cần xem một yêu cầu chạy thế nào (action, bước, câu SQL, nơi gọi, lỗi) mà không dựng bộ giám sát.
- Lõi đã bọc span ở mọi khớp nối và chỉ cho thuộc tính trong danh sách được phép rời tiến trình. Câu SQL và tham số bị cấm rời tiến trình.
- Bản thiết kế 2026-11-29 đề xuất giao diện `DiagnosticEvent` / `DiagnosticsSink` riêng và coi `registerDiagnostics` là điểm mở rộng. Đọc mã thật: `registerDiagnostics` là sổ **phép kiểm toàn vẹn**, không phải đường ống đo đạc.

## 2. Quyết định

1. **Một đường ống.** Bàn soi nghe span đã kết thúc qua `addLocalSpanSink` ở `core/tracing.ts`. Không có giao diện sự kiện chẩn đoán thứ hai.
2. **Hai tầng dữ liệu.** Thuộc tính span vẫn qua danh sách cho phép. Chi tiết SQL (dấu vân, câu đã chuẩn hoá, nơi gọi) đi kênh riêng, **chỉ ở trong bộ nhớ của tiến trình**; không qua bộ xuất, không vào log, không vào số đo. `TRACE_ATTRIBUTES` không đổi vì Bàn soi.
3. **Không bao giờ giữ tham số SQL.** Câu được chuẩn hoá (chuỗi và số ⇒ `?`) trước khi giữ; có vector kiểm.
4. **Không bảng, không migration, không phụ thuộc mới, không gói mới** ở I-0…I-4. Mã ở đường con `@bizcity/platform/inspect/*`.
5. **Mặc định tắt.** `INSPECTOR=dev` bị từ chối khi `NODE_ENV=production`. Bản chạy thật chỉ có chế độ lấy mẫu (I-6): không câu, không nơi gọi, có cờ theo instance, hạn giờ, ghi bằng chứng.
6. **Đọc qua action** `core.inspect.*` với quyền `devtools:read` đã có; chỉ trả trace của đơn vị người gọi.
7. **Hỏng Bàn soi không hỏng action.** Mọi lời gọi chỗ nghe bọc `try / catch`; bộ đệm có trần, đầy thì bỏ và đếm.
8. **Bàn soi không thay Bàn điều tra.** Bàn điều tra đọc lịch sử từ bộ giám sát; Bàn soi đọc vài chục yêu cầu gần nhất trong tiến trình. Nối nhau bằng `traceId`.

## 3. Phương án đã cân

| Phương án | Vì sao không chọn |
|---|---|
| `DiagnosticEvent` + `DiagnosticsSink` riêng | hai nguồn sự thật cho cùng một khớp nối; module mới phải phát hai lần |
| Thêm câu SQL vào thuộc tính span | phá ADR-0010 §4: câu SQL rời tiến trình theo bộ xuất |
| Bảng lịch sử trace trong CSDL | thêm bảng cho thứ Tempo đã làm; ghi CSDL trên đường nóng |
| Gói `@bizcity/inspector` ngay từ đầu | chạm `package.json`, `dong-goi`, phiên bản — đúng vùng lane R đang phát hành 0.7.0 |
| Gắn bộ đo `pg` của OpenTelemetry | phụ thuộc mới; ghi câu SQL vào span |

## 4. Hệ quả

- `core/tracing.ts` có thêm một hàm công khai; kiểu của SDK vẫn không lộ ra ngoài tệp (R-OBS-7 giữ nguyên).
- `db/client.ts` gọi thêm một hàm mỗi câu SQL; chi phí khi tắt phải đo (S006-I1-4), không ước lượng.
- Câu SQL chạy ngoài span cha không hiện ở Bàn soi (giới hạn của `traceDbQuery` hiện tại).
- Tách gói và chế độ cho bản chạy thật là quyết định sau, cần ADR bổ sung hoặc sửa ADR này.

## 5. Sửa đổi 1 — chế độ lấy mẫu cho bản chạy thật (S006-I6-1) <!-- [2026-11-29 09:34 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 -->

Chủ đồng ý hướng 2026-11-29 ("lấy mẫu theo tỷ lệ, không câu SQL, bật tắt có hạn giờ và ghi bằng chứng" — "merge và tiếp").

1. **`INSPECTOR=sampled`** được phép ở `NODE_ENV=production`. Bật chế độ nhưng **không thu gì** cho tới khi có cờ.
2. **Cờ theo tiến trình, có hạn giờ:** action ghi `core.inspect.sample` (`POST /api/v1/system/inspect/sample`) đặt `{ rate, minutes }` hoặc `{ off: true }`. Trần **≤ 20 %** yêu cầu, **1 … 60 phút**; hết hạn tự gỡ. Khởi động lại ⇒ mất cờ (không lưu).
3. **Ai đặt được:** cờ tác động mọi đơn vị trong tiến trình ⇒ dùng lại cổng Vận hành của Bàn điều tra (Q019-2): `DEVTOOLS_OPS=true` + chủ đơn vị + bản cài **đúng một** đơn vị, cộng quyền `devtools:read`. Bản cài nhiều đơn vị: chưa mở (chờ vai trò vận hành liên đơn vị, Q018-6). Không mở qua MCP: agent không tự bật.
4. **Bằng chứng:** là action ghi ⇒ mỗi lần bật / tắt một dòng `audit_logs` (ai, lúc nào, tỷ lệ, bao lâu) qua đường bằng chứng chung của `runAction`.
5. **Thu gì khi có cờ:** quyết theo `traceId` (8 hex đầu / 2³² < tỷ lệ) ⇒ mọi span / câu của cùng một yêu cầu cùng được thu hoặc cùng bỏ. Câu SQL: chỉ dấu vân + loại + bảng + thời gian + lỗi; **không câu** (`text` rỗng), **không nơi gọi** (không lấy stack). Đọc ra vẫn theo đơn vị người gọi.
6. **Chưa có:** chuyển trace lấy mẫu ra bộ giám sát (vẫn chỉ trong bộ nhớ tiến trình); ngưỡng chi phí chặn trong `pnpm test` (S006-I6-2, cần mốc S006-I1-4).
7. **Điều kiện vận hành** <!-- [2026-11-29 09:48 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 — chủ đồng ý các đề xuất gỡ rủi ro 2026-11-29 -->:
   - <!-- [2026-11-29 10:19 PM Johnny Chu - Chu Hoàng Anh] S006-I1-4 --> **Mốc đã có (S006-I1-4, CHECKLIST "Mốc chi phí — golden"):** `sampled` chưa cờ và cờ 20 % nằm trong nhiễu (≈ 2 ms) so với không truy vết; bộ nhớ không tăng. Lần đầu trên bản thật: cờ 5 %, xem số đo HTTP của bộ giám sát.
   - (trước đó) **Không đặt cờ trên bản thật cho tới khi có mốc chi phí S006-I1-4** (chế độ `sampled` không cờ thì không thu gì, nên bật `INSPECTOR=sampled` trước vẫn an toàn). ADR này ghi "đo trước, không ước lượng"; mã đã có trước mốc, cờ thì chờ mốc.
   - **Cờ theo từng tiến trình.** Chạy từ hai bản API trở lên ⇒ đặt cờ trên từng bản (gọi vào từng bản), `core.inspect.traces` báo bản đang trả lời có cờ hay không. Lưu cờ chung (bảng cài đặt có hạn giờ) chỉ làm khi thật sự có ≥ 2 bản — cùng luật Q-CACHE-1.
   - Quyền: action ghi đang dùng `devtools:read` + cổng Vận hành vì lõi chưa có `devtools:write`; đã xin lane R thêm quyền này (LANES §9.4).
   - <!-- [2026-12-26 05:31 PM Johnny Chu - Chu Hoàng Anh] LANES 970(1) --> **Đã có `devtools:write`** (rủi ro cao, 2026-12-26): `core.inspect.sample` đòi `devtools:write` + cổng Vận hành; các action đọc giữ `devtools:read`.
