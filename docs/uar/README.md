# UAR — Universal App Runner (Open Silk)

<!-- [2026-12-05 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — mục lục bộ tài liệu UAR; nguồn yêu cầu: đặc tả "OpenSilk — Universal App Runner Foundation" của chủ (2026-12-04) -->

> **One Core. One Runner. Infinite Applications.** AI builds. OpenSilk runs. Trust Engine verifies. Open-Setup operates.
>
> **Mục tiêu:** một app nghiệp vụ chạy trên lõi đã phát hành, **không chép lõi, không tự viết bootstrap**. Repo nghiệp vụ chỉ còn manifest, module, kernel nghiệp vụ, migration của mình và test.

**Trạng thái (2026-12-05):** UAR-00 xong bản nháp gồm audit, hợp đồng, kiến trúc, kế hoạch và nghiệm thu. [ADR-0012](../adr/ADR-0012-universal-app-runner.md) đang **đề xuất**. Chưa có dòng mã nào. Chưa ca nghiệm thu nào chạy.

| Tệp | Nội dung | Đọc khi |
|---|---|---|
| [00-AUDIT-GAP](00-AUDIT-GAP.md) | Hiện trạng có bằng chứng (file:symbol, ref SHA) của lõi, open-cake, open-ketoan; khoảng trống | trước mọi việc |
| [10-KIEN-TRUC](10-KIEN-TRUC.md) | **Cấu trúc repo lõi, repo nghiệp vụ (open-cake, open-ketoan), repo khách** theo UAR; chiều phụ thuộc; Composer / Runner / Open-Setup | thiết kế, nhận việc |
| [20-HOP-DONG](20-HOP-DONG.md) | `bizcity.app.json` + `runner`, `bizcity.lock.json`, mã lỗi `UAR_*`, `createServer`, 10 bước khởi động, facade registry, health, state machine, CLI | viết mã |
| [30-TUONG-THICH-CHUYEN-DOI](30-TUONG-THICH-CHUYEN-DOI.md) | Danh mục API từ import thật, ma trận consumer, lỗ hổng vòng đời L-UAR-1…5, migration an toàn, thứ tự chuyển đổi | sửa lõi, chuyển app |
| [40-KE-HOACH-PHASE-LANE](40-KE-HOACH-PHASE-LANE.md) | Gắn việc cũ (W3, ML, UC, S019), critical path, ước lượng, phát hành R0–R4, trả lời 10 câu §20, ba PR kế tiếp | lập kế hoạch |
| [50-NGHIEM-THU](50-NGHIEM-THU.md) | UAR-AT-01…35 gắn mã có sẵn, scoreboard, nhật ký lượt chạy | nghiệm thu |
| [AT-26-OPEN-CAKE-TREN-RUNNER](AT-26-OPEN-CAKE-TREN-RUNNER.md) <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 --> | open-cake trên Runner đo từ phía lõi (`tools/do-open-cake-runner.mjs`): kết quả ba chế độ, bản nháp `main.ts`, việc còn lại của maintainer | chuyển open-cake sang `createServer` |

**Không** có tệp riêng cho release runbook và ví dụ bàn giao: phát hành nằm ở 40 §4, ví dụ repo nằm ở 10 §3–5. Gộp lại để không trùng.

## Năm điều cần nhớ

1. Lõi **đã có** gần đủ mảnh lắp; UAR chủ yếu là **gom lại** thành `@bizcity/server` và **rút lên** những gì open-ketoan / open-cake đã chạy tốt.
2. Start **không bao giờ** migrate hay cài module ở production; đó là thao tác riêng, có vai riêng.
3. Một manifest (`bizcity.app.json` + khối `runner`), một lockfile sinh ra; muốn đổi chuẩn thì PR ở bizcity-platform trước.
4. Framework Registry là **facade chỉ đọc** trên các registry sẵn có; không bảng DB mới.
5. Sổ cái, Kernel, migration lịch sử của open-ketoan **không đổi**; Runner chỉ thay phần lắp ráp.
