---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RL-01]
id: trust.artifact-integrity
title: Phát hành đúng artifact đã kiểm
intent: artifact phát hành trùng digest với artifact đã kiểm và có chữ ký hợp lệ
keywords: [RL-01, phát hành, chữ ký, digest, artifact, release signature, tamper]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: e4f63a720220305e158e5528f4456696d09bf877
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
  concepts: [artifact-integrity, release-signature, digest]
  aliases: [gói phát hành bị tráo]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RL-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Phát hành đúng artifact đã kiểm

## Ý định

artifact phát hành trùng digest với artifact đã kiểm và có chữ ký hợp lệ. Trust Silk gốc cho thuộc tính RL-01 (nhóm RL Release Stability, Trust T04, T09). Chủ sở hữu kỹ thuật: packages/cli (release). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Artifact phát hành trùng digest với artifact đã chạy kiểm bắt buộc, chữ ký hợp lệ (RL-01, revision 1) | invariant | `docs/trust/stability-properties.json#RL-01` · `packages/cli/test/stab-rl01-rl02-release.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: bộ phát hành dựng tạm (_release-fixture) ≥ 0.9.1, ký bằng khoá ssh-keygen TẠM; cổng nhận = checkRelease (SC-UC-1/2) + verifyReleaseSignature
- Oracle độc lập: nhận ⇔ bộ không bị sửa và chữ ký của người ký trong tệp signers khớp manifest
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Khoá ký tạm của test, không phải khoá phát hành thật
- Chưa cài gói tgz đã nhận rồi so hành vi (chỉ băm + chữ ký)
- Lỗi đã gặp `docs/LOI-DA-GAP.md#L-213` (KG · P2, đã sửa)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/cli/test/stab-rl01-rl02-release.test.mjs` (ca có tiền tố "STAB RL-01")
- Test nền liên quan: `packages/cli/test/release-signature.test.mjs`
- Test nền liên quan: `packages/cli/test/release-gate.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.artifact-integrity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
