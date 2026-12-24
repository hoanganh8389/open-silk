---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RL-02]
id: trust.verification-completeness
title: Không bỏ qua phép kiểm bắt buộc
intent: mọi phép kiểm bắt buộc được chạy; bỏ qua hay một phần không thành PASS
keywords: [RL-02, kiểm bắt buộc, bỏ qua test, release gate, skipped test, mandatory check]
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
  concepts: [verification-completeness, release-gate, skipped-check]
  aliases: [test bị bỏ qua vẫn báo đạt]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RL-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Không bỏ qua phép kiểm bắt buộc

## Ý định

mọi phép kiểm bắt buộc được chạy; bỏ qua hay một phần không thành PASS. Trust Silk gốc cho thuộc tính RL-02 (nhóm RL Release Stability, Trust T04, T09). Chủ sở hữu kỹ thuật: packages/cli, packages/testing. Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Mọi phép kiểm bắt buộc được chạy và có bằng chứng hợp lệ; bỏ qua / một phần / rỗng không thành PASS đủ (RL-02, revision 1) | invariant | `docs/trust/stability-properties.json#RL-02` · `packages/cli/test/stab-rl01-rl02-release.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: judgeRuns trên biên nhận sinh từ seed (PASS / FAIL / SKIPPED / UNKNOWN / ERROR / TIMEOUT / không biên nhận, ca bỏ qua / todo) + releaseCheck đầu-cuối (bản lõi git tạm, bộ phát hành tạm, CSDL thử cục bộ / từ xa / không có, app, commit lượt chạy)
- Oracle độc lập: bước pass ⇔ có lượt, mọi lượt PASS, Σ bỏ qua + todo = 0; ĐẠT ⇔ mọi bước pass + bộ phát hành khớp commit + CSDL thử cục bộ + có app + lượt trên đúng commit
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- exec giả lập biên nhận — không chạy lệnh thật của từng bước (đã có ở release-gate.test)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-213` (KG · P2, đã sửa)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-234` (SO · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/cli/test/stab-rl01-rl02-release.test.mjs` (ca có tiền tố "STAB RL-02")
- Test nền liên quan: `packages/cli/test/release-gate.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.verification-completeness` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
