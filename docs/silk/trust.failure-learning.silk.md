---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [FP-01]
id: trust.failure-learning
title: Lỗi đã đóng có bảo vệ
intent: lỗi nghiêm trọng đã đóng có nguyên nhân gốc, test hồi quy và bằng chứng
keywords: [FP-01, sổ lỗi, bài học, test hồi quy, failure ledger, lesson learned]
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
  concepts: [failure-learning, failure-ledger, regression-test]
  aliases: [lỗi đã sửa nhưng không có test]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (FP-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Lỗi đã đóng có bảo vệ

## Ý định

lỗi nghiêm trọng đã đóng có nguyên nhân gốc, test hồi quy và bằng chứng. Trust Silk gốc cho thuộc tính FP-01 (nhóm FP Failure Prevention, Trust T07, T08, T09). Chủ sở hữu kỹ thuật: tools (kiem-loi-da-gap), docs/LOI-DA-GAP.md. Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Lỗi nghiêm trọng đã đóng có nguyên nhân gốc, test hồi quy và bằng chứng phân biệt trước / sau sửa (FP-01, revision 1) | invariant | `docs/trust/stability-properties.json#FP-01` · `packages/platform/test/stab-fp01-failure-ledger.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: tools/kiem-loi-da-gap.mjs: parse + check trên sổ lỗi sinh từ seed; learningStateOf trên bản ghi + biên nhận sinh từ seed
- Oracle độc lập: luật chữ của sổ (trạng thái, GỐC, P ≤ bằng chứng, mở ⇒ P0, đường vòng ≤ P1, đã sửa / luật ≥ P1, đã sửa < P2 ⇒ nợ); verified ⇔ mọi test tra ra một tệp và có biên nhận PASS sạch của chính lỗi
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chưa chạy đối chứng đỏ/xanh (đưa lỗi trở lại) cho dòng sổ — dùng fl-doi-chung.json đã có
- Nguyên nhân gốc xác nhận bởi người duyệt, không kiểm được bằng máy
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-fp01-failure-ledger.test.mjs` (ca có tiền tố "STAB FP-01")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.failure-learning` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
