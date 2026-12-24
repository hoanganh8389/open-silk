---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [DI-02]
id: trust.effect-uniqueness
title: Một thao tác, một hiệu ứng
intent: một thao tác nghiệp vụ không có nhiều hiệu ứng đã commit
keywords: [DI-02, trùng, ghi trùng, nhân đôi, khoá idempotency, duplicate, uniqueness, idempotency key]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 171de1ace6b02cbffe5a42c98e456a6d9bb10855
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
  concepts: [effect-uniqueness, duplicate-effect, idempotency-key]
  aliases: [ghi trùng chứng từ, tạo hai phiếu]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (DI-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Một thao tác, một hiệu ứng

## Ý định

một thao tác nghiệp vụ không có nhiều hiệu ứng đã commit. Trust Silk gốc cho thuộc tính DI-02 (nhóm DI Data Integrity, Trust T02). Chủ sở hữu kỹ thuật: packages/platform (sync-inbox, actions). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Một thao tác nghiệp vụ không tạo hơn một hiệu ứng đã commit trong phạm vi định danh (DI-02, revision 1) | invariant | `docs/trust/stability-properties.json#DI-02` · `packages/platform/test/stab-di02-idempotency.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runAction ghi (golden phiếu yêu cầu), khoá idempotency theo (đơn vị, action, khoá), người gọi + nội dung, lần lượt / song song
- Oracle độc lập: đọc CSDL bằng kết nối riêng: ≤ 1 phiếu mỗi (đơn vị, khoá); có phiếu ⇔ có lần thành công; mọi lần thành công cùng docRef, cùng người lập, cùng nội dung
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Không có giới hạn đã khai trong catalog.
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-di02-idempotency.test.mjs` (ca có tiền tố "STAB DI-02")
- Test nền liên quan: `packages/platform/test/sync-inbox.test.mjs`
- Test nền liên quan: `packages/platform/test/action-negative.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.effect-uniqueness` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
