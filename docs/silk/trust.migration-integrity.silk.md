---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SM-01]
id: trust.migration-integrity
title: Migration giữ dữ liệu
intent: migration chỉ đổi phần được duyệt, giữ dữ liệu cần bảo toàn
keywords: [SM-01, migration, di trú, lược đồ, mất dữ liệu khi nâng, schema migration]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 5afdc91bf18627049e86864e3925bb8bff62d499
updated: 2026-12-21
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
  concepts: [migration-integrity, schema-change, data-preservation]
  aliases: [nâng cấp làm mất cột dữ liệu]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SM-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Migration giữ dữ liệu

## Ý định

migration chỉ đổi phần được duyệt, giữ dữ liệu cần bảo toàn. Trust Silk gốc cho thuộc tính SM-01 (nhóm SM Safe Migration, Trust T05). Chủ sở hữu kỹ thuật: packages/platform (db/migrate). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Migration chỉ đổi phần được duyệt, giữ nguyên dữ liệu cần bảo toàn (SM-01, revision 1) | invariant | `docs/trust/stability-properties.json#SM-01` · `packages/platform/test/stab-sm01-migration-integrity.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runMigrations trên CSDL trống; bảng một app; migration chỉ THÊM
- Oracle độc lập: dấu vân tính từ dữ liệu đã sinh trong JS, so với dòng đọc lại sau khi nâng
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Không có giới hạn đã khai trong catalog.
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-sm01-migration-integrity.test.mjs` (ca có tiền tố "STAB SM-01")
- Test nền liên quan: `packages/platform/test/at28-core-upgrade-drill.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.migration-integrity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
