---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SM-03]
id: trust.migration-recovery
title: Migration lỗi dừng an toàn
intent: migration lỗi dừng an toàn và có đường khôi phục hoặc tiến tiếp
keywords: [SM-03, migration lỗi, khôi phục migration, tiến tiếp, migration failure, roll forward]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 2d2c2ecdc9963ba485c47e00d1d22a41ee14cace
updated: 2026-12-19
origin: retrospective
spec: proposed
implementation: partial
verification: reported
acceptance: not-recorded
sharing: repo
contributors: [Johnny Chu - Chu Hoàng Anh]
neuralese:
  schema: open_neuralese@1
  asset_type: trust-silk
  concepts: [migration-recovery, roll-forward, failed-migration]
  aliases: [migration hỏng giữa chừng]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SM-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Migration lỗi dừng an toàn

## Ý định

migration lỗi dừng an toàn và có đường khôi phục hoặc tiến tiếp. Trust Silk gốc cho thuộc tính SM-03 (nhóm SM Safe Migration, Trust T05). Chủ sở hữu kỹ thuật: packages/platform (db/migrate, backup). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Migration lỗi dừng an toàn và có đường khôi phục / tiến tiếp đã kiểm chứng (SM-03, revision 1) | invariant | `docs/trust/stability-properties.json#SM-03` · `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runMigrations: tệp lỗi ở vị trí và điểm lỗi sinh từ seed; tiến tiếp bằng sửa tệp rồi chạy lại
- Oracle độc lập: tệp trước áp đủ, tệp lỗi và tệp sau không để lại gì; sau khi sửa, trạng thái trùng CSDL mới chạy cùng bộ tệp
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chỉ đường tiến tiếp (sửa tệp); khôi phục bằng sao lưu thuộc RC-01
- Chưa ngắt tiến trình giữa hai tệp (sập thật) — mỗi tệp một giao dịch nên trùng với ca lỗi giữa lô
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-211` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` (ca có tiền tố "STAB SM-03")
- Test nền liên quan: `packages/platform/test/migrate.test.mjs`
- Test nền liên quan: `packages/platform/test/at20-drill-restore.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.migration-recovery` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
