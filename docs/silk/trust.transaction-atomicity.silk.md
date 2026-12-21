---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [TS-01]
id: trust.transaction-atomicity
title: Huỷ giao dịch không để lại dấu
intent: rollback không để lại hiệu ứng nửa vời
keywords: [TS-01, giao dịch, rollback, huỷ, nửa vời, atomicity, transaction]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: b67bffcfa8e6902c6a6d43ea06373f45a3b1e689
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
  concepts: [atomicity, rollback, partial-write]
  aliases: [ghi nửa chừng, rollback còn sót dữ liệu]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (TS-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Huỷ giao dịch không để lại dấu

## Ý định

rollback không để lại hiệu ứng nửa vời. Trust Silk gốc cho thuộc tính TS-01 (nhóm TS Transaction Safety, Trust T02, T06). Chủ sở hữu kỹ thuật: packages/platform (event engine, actions). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Giao dịch bị huỷ không để lại hiệu ứng nào thuộc giao dịch đó (TS-01, revision 1) | invariant | `docs/trust/stability-properties.json#TS-01` · `packages/platform/test/stab-ts-transaction.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: giao dịch action / Event Engine trên một Postgres; emitEvent + ghi bảng trong trx
- Oracle độc lập: mô hình đếm từ kế hoạch đã sinh (không đọc mã Event Engine); đọc CSDL bằng kết nối riêng
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Không có giới hạn đã khai trong catalog.
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-ts-transaction.test.mjs` (ca có tiền tố "STAB TS-01")
- Test nền liên quan: `packages/platform/test/event-engine-spec.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.transaction-atomicity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
