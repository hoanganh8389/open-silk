# Phase của Open Silk (repo `open-silk`)

<!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] BRAND — Open Silk: sợi chỉ đỏ của dữ liệu doanh nghiệp (docs/BRAND.md) -->

<!-- [2026-11-28 04:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-001 — mục lục phase. -->

> <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> **Bức tranh chung:** [lộ trình + cột mốc](../ROADMAP.md) · [tiến độ kỹ thuật theo lớp / phase / lane](../PROGRESS.md) · [phương án kỹ thuật của nhân](../KERNEL.md) · [hệ sinh thái](../ECOSYSTEM.md).
>
> <!-- [2026-11-29 12:29 AM Johnny Chu - Chu Hoàng Anh] LANES --> **Ai làm việc nào:** [LANES.md](LANES.md) (lane R ranh giới / lane T ba trụ cột, luật sửa tệp chung, bàn giao) · **giữ chỗ:** [CLAIMS.md](CLAIMS.md).
>
> <!-- [2026-12-18 11:12 PM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — mỗi phase có scoreboard --> **Scoreboard mỗi phase (bắt buộc, chủ 2026-12-18):** mọi phase có scoreboard chấm điểm và theo dõi tiến độ, sinh từ `CHECKLIST.md` + kết quả test thật — chuẩn ở [SCOREBOARD-PHASE.md](SCOREBOARD-PHASE.md).

| Phase | Mục tiêu | Trạng thái |
|---|---|---|
| [PHASE-001](PHASE-001-OPEN-KETOAN-TREN-OPEN-CORE/README.md) | open-ketoan chạy trên open-core (bỏ bản `packages/platform` riêng), ma trận open-ketoan × open-cake | ◐ phân tích xong |
| [PHASE-002](PHASE-002-DONG-DU-LIEU-XUYEN-APP/README.md) | dòng dữ liệu xuyên app: bảng chứng từ ở lõi, gửi / nhận chứng từ chung, changefeed chung, truy nguồn liên app <!-- [2026-11-28 05:18 PM Johnny Chu - Chu Hoàng Anh] PHASE-002 --> | ☐ kế hoạch |
| [PHASE-004](PHASE-004-CORE-DOC-LAP/README.md) | Core độc lập: open-ketoan lên Core release (bản đồ tương thích + diễn tập trên bản sao CSDL), ranh giới sạch (R-CORE-8), Server / Module SDK, Document Kernel, Event / Sync <!-- [2026-11-28 09:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 — R-CORE-8 (chủ 2026-11-28) --> | ◐ tài liệu xong |
| [PHASE-003](PHASE-003-KHUNG-QUAN-TRI-CHUNG/README.md) | khung quản trị chung: `user_meta`, màn × thao tác, menu, hook, danh sách / lọc / xuất (`bizcity_list@1`), web-shell <!-- [2026-11-28 06:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-003 --> | ☐ kế hoạch |
| [PHASE-005](PHASE-005-KHUNG-UNG-DUNG-KHAI-BAO/README.md) | khung ứng dụng khai báo: Entity Registry (`defineEntity` / `extendEntity`), View Framework (`defineScreen`), Module Lifecycle, Scoreboard DX — developer chỉ viết nghiệp vụ <!-- [2026-11-29 12:53 AM Johnny Chu - Chu Hoàng Anh] PHASE-005 --> | ◐ thiết kế đã chốt (Q-P5-1…14, 2026-11-29); việc kế tiếp S005-F0 |
| [PHASE-006](PHASE-006-BAN-SOI/README.md) | Bàn soi (Inspector): soi một yêu cầu trong tiến trình — action, bước, câu SQL theo nơi gọi, câu trùng / nghi N+1, lỗi, sự kiện; nghe span có sẵn, không bảng, không phụ thuộc mới — lane I <!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 --> | ◐ I-0, I-1, I-2, I-7 + lớp cache chung C0…C2-2 đã merge (#49…#69); còn giao diện, gói truy vết, khớp chuẩn `bizcity_cache@1` <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN --> |
| [PHASE-007](PHASE-007-BO-CHAY-KIEM-THU/README.md) | Bộ chạy kiểm thử thích ứng `bizcity-test`: chạy bộ test theo mẻ song song, mỗi mẻ một CSDL, bằng chứng cha / con — lane R <!-- [2026-12-13 02:49 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 --> | đã duyệt <!-- [2026-12-13 04:38 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 duyệt -->, ATR-01…03 |
| [PHASE-008](PHASE-008-SILK-UI-CONSOLIDATION/README.md) | Silk UI Consolidation — Zero Core Duplication: mỗi năng lực giao diện chung (bảng, thanh danh sách, lọc / phạm vi, hộp thoại, ô nhập theo ngôn ngữ, chứng từ, khung) chỉ một bản ở `@bizcity/web-shell`, app chỉ còn adapter; đi cùng open-ketoan PHASE-047 — lane R <!-- [2026-12-15 02:54 PM Johnny Chu - Chu Hoàng Anh] PHASE-008 SUC-00 --> | chủ duyệt 2026-12-15; SUC-00 xong, SUC-01…09 = S047-44…53 (Võ Hoàng) |
| [PHASE-009](PHASE-009-UNIVERSAL-INHERITANCE-UPGRADE/README.md) | Universal Inheritance & Upgrade — One Core. One Upgrade. All compatible capabilities: `bizcity upgrade plan / apply / verify` brings runtime packages, agent guidance, Neuralese, Silk Ledger, Lint and Trust tooling to an app at one verified pin set — lane R <!-- [2026-12-15 11:14 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-00 --> | approved 2026-12-15; UIU-00 done |
