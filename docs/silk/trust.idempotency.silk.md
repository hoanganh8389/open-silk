---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [TS-03]
id: trust.idempotency
title: Thử lại không nhân đôi
intent: retry sau lỗi, hết giờ hay sập không nhân đôi hiệu ứng nghiệp vụ
keywords: [TS-03, thử lại, retry, ghi trùng giao dịch, idempotency, hết giờ, timeout, replay]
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
  concepts: [idempotency, transaction-retry, duplicate-effect, event-replay, worker-crash]
  aliases: [ghi trùng giao dịch, retry sau commit, đồng bộ trùng đơn hàng]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (TS-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Thử lại không nhân đôi

## Ý định

retry sau lỗi, hết giờ hay sập không nhân đôi hiệu ứng nghiệp vụ. Trust Silk gốc cho thuộc tính TS-03 (nhóm TS Transaction Safety, Trust T02, T06). Chủ sở hữu kỹ thuật: packages/platform (event engine). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Thử lại sau lỗi / hết giờ / sập không nhân đôi hiệu ứng nghiệp vụ (TS-03, revision 1) | invariant | `docs/trust/stability-properties.json#TS-03` · `packages/platform/test/stab-ts-transaction.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: subscriber nội bộ của Event Engine, thử lại tới maxAttempts; không phủ bộ giao tới app khác (S002-4b)
- Oracle độc lập: mỗi sự kiện đúng một hiệu ứng + một sự kiện con + việc giao done (đếm CSDL)
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-233` (HD · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ts-transaction.test.mjs` (ca có tiền tố "STAB TS-03")
- Test nền liên quan: `packages/platform/test/event-engine-spec.test.mjs`
- Test nền liên quan: `packages/platform/test/sync-inbox.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.idempotency` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
