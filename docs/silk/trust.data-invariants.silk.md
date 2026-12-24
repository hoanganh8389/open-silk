---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [DI-03]
id: trust.data-invariants
title: Dữ liệu thoả ràng buộc
intent: dữ liệu nhận vào thoả ràng buộc, quan hệ và bất biến đã khai
keywords: [DI-03, ràng buộc, bất biến dữ liệu, tổng dòng, số chứng từ, constraint, invariant, data integrity]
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
  concepts: [data-invariants, constraints, line-total, numbering-gap]
  aliases: [tổng dòng lệch tổng chứng từ, dãy số chứng từ bị hở]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (DI-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Dữ liệu thoả ràng buộc

## Ý định

dữ liệu nhận vào thoả ràng buộc, quan hệ và bất biến đã khai. Trust Silk gốc cho thuộc tính DI-03 (nhóm DI Data Integrity, Trust T02). Chủ sở hữu kỹ thuật: packages/platform (money, schema). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Dữ liệu được nhận thoả ràng buộc, quan hệ và bất biến đã khai (DI-03, revision 1) | invariant | `docs/trust/stability-properties.json#DI-03` · `packages/platform/test/stab-di03-data-invariants.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: documentSpine.create có dòng tiền (VND, 0 chữ số lẻ), một đơn vị
- Oracle độc lập: BigInt trên chuỗi: nhận ⇔ mọi dòng là số nguyên có dấu và Σ dòng = tổng; nhận ⇒ tổng CSDL đúng bằng đầu vào; cả bảng: tiền tệ ISO, tỷ giá > 0, dãy số chứng từ liền
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chỉ tiền 0 chữ số lẻ, số tới 10^12; chưa sinh tiền nhiều chữ số lẻ / ngoại tệ
- Dòng âm hợp lệ theo R-MONEY-11 (giảm giá); oracle ban đầu sai ở điểm này và đã sửa theo hợp đồng
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-212` (KG · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-228` (HD · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-229` (HD · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-232` (TG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-di03-data-invariants.test.mjs` (ca có tiền tố "STAB DI-03")
- Test nền liên quan: `packages/platform/test/money-invariants.test.mjs`
- Test nền liên quan: `packages/platform/test/money-rounding-oracle.test.mjs`
- Test nền liên quan: `packages/platform/test/schema-snapshot.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.data-invariants` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
