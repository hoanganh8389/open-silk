---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [SM-02]
id: trust.migration-idempotency
title: Chạy lại migration an toàn
intent: chạy lại migration đã áp không lặp hiệu ứng, checksum đúng
keywords: [SM-02, chạy lại migration, checksum, migration idempotent, rerun]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 733a47fc2108976669779555da7121a5461e6ea2
updated: 2026-12-24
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
  concepts: [migration-idempotency, checksum, rerun]
  aliases: [chạy migration hai lần]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (SM-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Chạy lại migration an toàn

## Ý định

chạy lại migration đã áp không lặp hiệu ứng, checksum đúng. Trust Silk gốc cho thuộc tính SM-02 (nhóm SM Safe Migration, Trust T05). Chủ sở hữu kỹ thuật: packages/platform (db/migrate). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Chạy lại migration đã áp không lặp hiệu ứng và không đổi checksum trái phép (SM-02, revision 1) | invariant | `docs/trust/stability-properties.json#SM-02` · `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runMigrations (một nguồn thử) trên CSDL trống; tệp có hiệu ứng không lặp lại được (dòng log)
- Oracle độc lập: mỗi tệp đúng một dòng log + một dòng sổ; checksum dòng sổ không đổi qua các lần chạy lại; sửa tệp đã áp ⇒ MIGRATION_CHECKSUM_MISMATCH
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-211` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-sm02-sm03-migration-runner.test.mjs` (ca có tiền tố "STAB SM-02")
- Test nền liên quan: `packages/platform/test/migrate.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.migration-idempotency` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
