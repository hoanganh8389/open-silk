# Canon và chuẩn — áp cho open-core

<!-- [2026-11-27 11:20 PM Johnny Chu - Chu Hoàng Anh] C1 — chỗ trỏ tới luật cấp trên; repo này không giữ bản sao -->

| Tài liệu | Ở đâu |
|---|---|
| Canon chung (R-CANON-17 ba vai nền) | [open-hub/docs/canon](https://github.com/hoanganh8389/open-hub/blob/main/docs/canon/README.md) |
| Chuẩn kỹ thuật + bộ kiểm (open-platform) | [bizcity-platform/docs/standard](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/README.md) |
| Kế hoạch tách lõi C0–C8 | [bizcity-platform NC-003](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/research/NC-003-TACH-OPEN-CORE.md) |
| Luật của repo này | [AGENTS.md](../../AGENTS.md) (R-PLAT-1…5, R-CORE-1…3) |
| Luật tiền — bảo toàn số cho kế toán (R-MONEY-7…13; 1…6 ở open-ketoan) <!-- [2026-11-29 10:04 PM Johnny Chu - Chu Hoàng Anh] R-MONEY-7…13 — bảy nguyên tắc bảo toàn số (chủ chốt) --> | [docs/R-MONEY.md](../R-MONEY.md) |

<!-- [2026-12-06 10:57 AM Johnny Chu - Chu Hoàng Anh] UIF-CANON-1 -->
## Nghiệp vụ viết thêm (kế toán, kho, POS…) đi theo UIF

| Cần gì | Ở đâu |
|---|---|
| Canon (R-STD-UIF-17…22) | [bizcity-platform §2c](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-ITEM-LIFECYCLE-v1.md) |
| Khuôn để bắt đầu | `templates/item-business-app` — `node tools/opensilk-template.mjs create <tên-app> --template item-business-app --to <thư mục>` |
| Cổng chạy trong CI của app | `node <open-silk>/tools/kiem-uif-ung-dung.mjs --app . --strict` (app cũ: `--ghi` một lần để lập sổ nợ, từ đó chỉ được giảm) |
| Hướng dẫn viết | [docs/guides/ITEM-LIFECYCLE.md](../guides/ITEM-LIFECYCLE.md) |
