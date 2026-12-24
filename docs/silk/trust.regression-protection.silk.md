---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RL-03]
id: trust.regression-protection
title: Hồi quy đã biết không quay lại
intent: hồi quy nghiêm trọng đã biết không tái xuất hiện trong ứng viên
keywords: [RL-03, hồi quy, regression, so lượt, baseline, regression gate]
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
  concepts: [regression-protection, baseline-compare, regression-gate]
  aliases: [lỗi cũ quay lại sau khi sửa]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RL-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Hồi quy đã biết không quay lại

## Ý định

hồi quy nghiêm trọng đã biết không tái xuất hiện trong ứng viên. Trust Silk gốc cho thuộc tính RL-03 (nhóm RL Release Stability, Trust T04, T09). Chủ sở hữu kỹ thuật: packages/testing (evidence gate). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Hồi quy nghiêm trọng đã biết không tái xuất hiện trong ứng viên thuộc phạm vi chứng nhận (RL-03, revision 1) | invariant | `docs/trust/stability-properties.json#RL-03` · `packages/testing/test/stab-rl03-regression-gate.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: compareRuns trên lượt THẬT của sổ bằng chứng (recordCommand chạy một bộ node:test 6 ca sinh từ seed vào sổ tạm)
- Oracle độc lập: ngữ nghĩa tập: mới = C\B, còn = C∩B, đã sửa = B\C; REGRESSION ⇔ C\B khác rỗng
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chưa so lượt trên hai commit khác nhau (cùng cây tạm)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-242` (TG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/testing/test/stab-rl03-regression-gate.test.mjs` (ca có tiền tố "STAB RL-03")
- Test nền liên quan: `packages/testing/test/el-gate.test.mjs`
- Test nền liên quan: `packages/testing/test/el-so-sanh.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.regression-protection` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
