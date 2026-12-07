# PHASE-006 — Bàn soi (Open-Core Inspector): soi một yêu cầu từ action tới SQL, ngay trong tiến trình

<!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — lane I: Bàn soi; khảo sát mã lõi @ 2e49b2b, thiết kế, checklist. Chỉ tài liệu. -->

> **Trạng thái:** ◐ thiết kế **đã chốt** (Q-P6-1…5, 2026-11-29); đang làm S006-I0-3 / I1. <!-- [2026-11-29 02:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — chủ chốt Q-P6-2…5 (2026-11-29 02:47 PM): "chốt và tiếp" — nhận cả bốn đề xuất --> <!-- [2026-11-29 02:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — chủ chốt Q-P6-1 (2026-11-29 02:40 PM): "commit và mở lane 3" -->
> **Lane:** I (mới, [LANES §9](../LANES.md)). **Giữ chỗ:** [CLAIMS](../CLAIMS.md) · ADR-0006 (đề xuất).
> **Tài liệu:** [10 · Thiết kế](10-THIET-KE.md) · [20 · Lớp cache chung](20-CACHE-CHUNG.md) <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> · [40 · Hoàn thiện lane I](40-HOAN-THIEN-LANE-I.md) <!-- [2026-12-02 02:08 PM Johnny Chu - Chu Hoàng Anh] LANE-I-HT --> · [CHECKLIST](CHECKLIST.md) · [ADR-0006](../../adr/ADR-0006-ban-soi.md) · [ADR-0007](../../adr/ADR-0007-cache-chung.md).
> **Nguồn yêu cầu:** bản thiết kế "Open-Core — Business Application Framework" (2026-11-29) §7 và Wave 4 (INS-0…INS-4); [tuyên ngôn](../../FOUNDATION.md) giá trị 10 "Observable by Design", **FND-12**, kịch bản nghiệm thu 6. <!-- [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] FOUNDATION -->

## 1. Việc này để làm gì

Người viết module trên open-core cần trả lời được, **không cần dựng Tempo / Loki**:

1. Yêu cầu này chậm ở đâu: action nào, bước nào, câu SQL nào?
2. Câu SQL đó do **dòng mã nào** gọi, lặp mấy lần, có dấu hiệu N+1 không?
3. Lỗi này thuộc module nào, mã lỗi gì, là từ chối đúng luật hay sự cố?
4. Chứng từ / sự kiện nào sinh ra từ yêu cầu này, giao đi chưa?

Đó là việc WordPress Query Monitor làm cho PHP. Lõi hiện **chưa** làm được câu 2 và chỉ làm được câu 1, 3, 4 khi có đủ bộ giám sát ngoài.

## 2. Khảo sát mã lõi (đọc trực tiếp `origin/main` @ `2e49b2b`, 2026-11-29; #47 merge sau đó không đổi các tệp ở bảng này)

**Kết luận chính: lõi đã có gần đủ đường ống quan sát. Bàn soi KHÔNG dựng kênh sự kiện thứ hai — nó gắn thêm một chỗ nghe vào đường đã có.**

| Thứ đã có trong lõi | Ở đâu | Làm được | Thiếu cho Bàn soi |
|---|---|---|---|
| Truy vết OpenTelemetry, span ở chín khớp nối S1–S9 | `core/tracing.ts` (tệp **duy nhất** import `@opentelemetry/*`, R-OBS-7) | span `action <id>`, `step <module>.<tên>`, `db <loại> <bảng>`, `event publish`, gọi ra ngoài; `traceparent` qua outbox | chỉ có đường **xuất đi** (OTLP); không có chỗ nghe tại chỗ |
| Danh sách thuộc tính được phép rời tiến trình | `TRACE_ATTRIBUTES`, `AllowlistExporter` | chặn dữ liệu, SQL, tham số ra khỏi tiến trình | đúng — Bàn soi phải giữ luật này |
| Span CSDL | `traceDbQuery` gọi từ `log` của Kysely (`db/client.ts`) | loại câu + bảng + thời gian | **không** có dấu vân câu, **không** có nơi gọi, không gom trùng |
| Số đo Prometheus | `core/metrics.ts` (`observeDbQuery`, `Counter`…) | tổng theo loại câu | không theo yêu cầu |
| Ngữ cảnh yêu cầu | `core/request-context.ts` (AsyncLocalStorage: `requestId`, `correlationId`, `siteId`, `tenantId`) | nối log ↔ bằng chứng ↔ sự kiện | đủ dùng |
| Tự chẩn đoán L1 / L3 | `system/diagnostics.ts` — `registerDiagnostics(checks)` | **phép kiểm toàn vẹn** chạy READ ONLY, lưu lượt | **không phải** móc đo đạc theo yêu cầu (xem §3) |
| Bàn điều tra (PHASE-019 của open-ketoan) | hợp đồng `contracts/ban-dieu-tra.ts` (`DEV_SCREENS` `/dev/*`), quyền `devtools:read`, vai `developer`, biến `DEVTOOLS_TEMPO_URL` / `DEVTOOLS_LOKI_URL` | tra mã, nhật ký, lỗi theo module, sự kiện — **đọc từ Tempo / Loki** | cần bộ giám sát ngoài; không có SQL theo nơi gọi; phần API / web còn ở open-ketoan |
| Nhật ký JSONL | `core/run-log.ts` | lưu lượt chạy không cần bảng | dùng cho gói truy vết (I-3) |
| Lỗi trình duyệt | `contracts/loi-trinh-duyet.ts` | lỗi React gửi về máy chủ, đã che dữ liệu | dùng lại luật che |

**Hai chỗ bản thiết kế 2026-11-29 hiểu chưa đúng mã thật** (đã sửa trong thiết kế này):

1. `registerDiagnostics` **không** phải điểm mở rộng để phát sự kiện chẩn đoán. Nó đăng ký phép kiểm toàn vẹn (migration, chuỗi băm bằng chứng). Bàn soi không dùng nó làm đường ống.
2. Giao diện `DiagnosticEvent` + `DiagnosticsSink` đề xuất ở bản thiết kế sẽ thành **đường ống thứ hai song song với OpenTelemetry**. Lõi đã bọc action, bước, CSDL, sự kiện bằng span. Bàn soi nghe **span đã kết thúc** và thêm một kênh "chi tiết tại chỗ" rất hẹp cho thứ span không được mang (dấu vân SQL, nơi gọi).

## 3. Bàn soi khác Bàn điều tra thế nào

| | Bàn điều tra (đã có) | Bàn soi (phase này) |
|---|---|---|
| Câu hỏi | "hôm qua có chuyện gì, ở đơn vị nào" | "yêu cầu tôi vừa bấm chạy thế nào" |
| Nguồn | Tempo, Loki, Prometheus, CSDL | bộ đệm vòng **trong tiến trình** |
| Cần hạ tầng | bộ giám sát | không |
| Chi tiết SQL | loại câu + bảng | thêm dấu vân, câu đã chuẩn hoá, nơi gọi, số lần lặp |
| Thời gian giữ | theo bộ giám sát | vài chục yêu cầu gần nhất, mất khi khởi động lại |
| Người dùng | người vận hành, người sửa lỗi sau sự cố | người đang viết module |
| Quyền | `devtools:read` | `devtools:read` (dùng lại, không thêm quyền) |

Hai thứ nối nhau bằng `traceId`: từ Bàn soi mở được "Tra mã" của Bàn điều tra và ngược lại. Bàn soi **không** thay Bàn điều tra.

## 4. Phạm vi

**Làm:** bộ thu tại chỗ, dấu vân SQL + nơi gọi, gom trùng / nghi N+1 / chậm, đọc qua action (REST + MCP), gói truy vết đã che dữ liệu, khối giao diện trong web-shell.

**Không làm:**
- không bảng mới, không migration (bộ đệm trong bộ nhớ; gói truy vết ghi JSONL bằng `run-log`);
- không phụ thuộc mới (OpenTelemetry và `node:crypto` đã có);
- không gói mới ở I-0…I-2 (đường con mới `@bizcity/platform/inspect/*`, khớp `exports "./*"` sẵn có);
- không đổi `TRACE_ATTRIBUTES` để đưa SQL ra ngoài tiến trình;
- không `EXPLAIN ANALYZE` trên CSDL thật;
- không phát hành, không đổi phiên bản (việc của lane R).

## 5. Vì sao không giẫm chân hai lane đang chạy

Đo trên ba thư mục làm việc và các PR đang mở, `origin/main` @ `408b5a0`, lúc 2026-11-29 02:29 PM <!-- [2026-11-29 02:29 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — đo lại sau khi #47 (web-shell) merge trong lúc viết tài liệu -->:

| Lane | Đang làm | Tệp đang chạm | Bàn soi có chạm không |
|---|---|---|---|
| R (`D:/projects/open-core`, nhánh `feat/s005-ml-1-module-sdk`) | PR #48 S004-W2-8 `@bizcity/accounting-contracts` và #45 S004-W2-6b đang mở; đang viết S005-ML-1 (`packages/module-sdk/`); kế tiếp phát hành 0.7.0 | `packages/accounting-contracts/**`, `packages/module-sdk/**`, `contracts/src/{catalog-hint,findings,legal-basis,index}.ts`, `tools/{dong-goi,ma-tran-app,kiem-ranh-gioi}.mjs`, `package.json`, `ranh-gioi.json` | **không** |
| T (`D:/projects/oc-lane`, nhánh `feat/s005-f3-3-man-chung-tu`) | S005-F3-2 `@bizcity/web-shell` đã merge (#47 @ `408b5a0`); đang viết S005-F3-3 (`src/entity/document-screen.ts`) | `packages/platform/src/entity/**`, `packages/web-shell/**`, `docs/scoreboard/dx.*` | **không** ở I-0…I-4; I-5 (khối giao diện) đi qua yêu cầu gửi lane T |
| I (`D:/projects/oc-ins`) | phase này | `packages/platform/src/inspect/**` (mới), `packages/platform/test/inspect*.test.mjs` (mới), `docs/phases/PHASE-006-*`, ADR-0006 | — |

Kiểm bằng lệnh: `git diff --name-only origin/main...origin/<nhánh>` của #48 và #45 **không có** `core/tracing.ts`, `db/client.ts`, `config/env.ts`, `contracts/src/errors.ts`. Hai PR đó đang xung đột với `main` ở `CHANGELOG.md` (và #48 ở `LANES.md`, `package.json`) **từ trước** khi có lane I — do #47 merge; chỗ xung đột là đầu `CHANGELOG` và đầu LANES §8, lane I không viết ở hai chỗ đó.

Ba chỗ chạm tệp có sẵn, đều **chỉ thêm** và nhỏ ([10 · §6](10-THIET-KE.md)):

| Tệp | Thêm gì | Khi nào |
|---|---|---|
| `core/tracing.ts` | hàm `addLocalSpanSink` + một bộ xử lý rẽ nhánh trong `initTracing` | S006-I1-1 |
| `db/client.ts` | một lời gọi thứ ba trong `log` của Kysely | S006-I1-2 |
| `config/env.ts` | một khoá `INSPECTOR` | S006-I1-1 |

Không tệp nào trong ba tệp này nằm trong PR đang mở của lane R hay lane T. Lane I **không merge** ba thay đổi đó trong cửa sổ đóng băng phát hành 0.7.0 (LANES §7.3).

## 6. Đợt làm (mỗi đợt ≤ 4 bước, ra một thứ thấy được)

| Đợt | Ra cái gì | Phụ thuộc |
|---|---|---|
| **I-0** Hợp đồng | ADR-0006 chấp nhận; luật che dữ liệu có vector; giữ chỗ | chủ chốt Q-P6-1…5 |
| **I-1** Bộ thu + SQL | một action chạy ⇒ đọc được cây span + câu SQL có dấu vân, nơi gọi, nhóm trùng | I-0 |
| **I-2** Đọc ra | `core.inspect.*` (REST + MCP), lọc theo đơn vị, quyền `devtools:read` | I-1 |
| **I-3** Gói truy vết | một tệp JSON đã che, dán cho người / agent sửa lỗi | I-2 |
| **I-4** Chứng từ + sự kiện | từ `doc_ref` ra sự kiện, lần giao, lần thử lại | I-2; phần xuyên app chờ S004-W5 của lane T |
| **I-5** Khối giao diện | thanh Bàn soi trong web-shell | web-shell đã có (#47); chờ lane T mở khe gắn khối |
| **I-6** Chế độ an toàn cho bản chạy thật | lấy mẫu, hạn giờ, ghi bằng chứng mỗi lần bật, ngân sách đo được | I-2; máy chủ `@bizcity/server` (S004-W3-1 của lane R) cho phần HTTP |
| **I-7** Khối Cache | gọi, khoá đã che, tỉ lệ trúng, lý do huỷ, thời gian (tuyên ngôn §3) | lớp cache chung `defineCache` — **lane I** (Q-FND-1 chốt), [20 · Lớp cache chung](20-CACHE-CHUNG.md) <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> |

Việc chi tiết và điều kiện nghiệm thu: [CHECKLIST](CHECKLIST.md).

## 7. Câu hỏi chờ chủ chốt

| Mã | Câu hỏi | Đề xuất |
|---|---|---|
| Q-P6-1 | Mở lane thứ ba (I) cho Bàn soi, làm ở `D:/projects/oc-ins`? | **chốt: có** (chủ 2026-11-29 02:40 PM) |
| Q-P6-2 | Nghe span có sẵn thay vì dựng `DiagnosticEvent` riêng như bản thiết kế 2026-11-29? | **chốt: nghe span** (một đường ống) |
| Q-P6-3 | I-0…I-4 nằm trong `@bizcity/platform/inspect/*`, chưa tách gói `@bizcity/inspector`? | **chốt: chưa tách**; xét lại ở I-5 cùng lane R |
| Q-P6-4 | Bản chạy thật: mặc định tắt hẳn; bật cần cờ theo instance + quyền + hạn giờ (I-6)? | **chốt: có** |
| Q-P6-5 | Giữ câu SQL đã chuẩn hoá (không có giá trị) trong bộ nhớ ở chế độ `dev`? Ở chế độ lấy mẫu chỉ giữ dấu vân + loại câu + bảng. | **chốt: có** |

## 8. Nghiệm thu cả phase

Trên module mẫu `golden`: cố ý viết một vòng lặp gọi năm câu giống nhau và một lỗi kiểm dữ liệu. Người làm (hoặc agent) chỉ dùng Bàn soi phải chỉ ra được: tên action, tệp và dòng gọi, số lần lặp = 5 (nhãn "trùng" + "nghi N+1"), mã lỗi. <!-- [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S006-I1 — 5 lần cho khớp ngưỡng nghi N+1 mặc định; I1 đã chứng minh trên action thử, chưa trên golden --> Gói truy vết xuất ra không có số điện thoại, email, token, tham số SQL. Tắt Bàn soi ⇒ kết quả mọi action giống hệt, `pnpm test` không đổi số ca đạt.

Kịch bản 6 của tuyên ngôn (FOUNDATION §8) chia theo đợt: lỗi SQL và action không quyền ⇒ I-1 / I-2; sync trễ ⇒ I-4 (chờ S004-W5); bão cache miss ⇒ I-7 (chờ FND-11). Chi phí luôn đo bằng mốc (CHECKLIST), không đặt ngưỡng từ ước lượng. <!-- [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] FOUNDATION -->
