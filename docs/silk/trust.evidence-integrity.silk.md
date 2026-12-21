---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [FP-02]
id: trust.evidence-integrity
title: Bằng chứng hỏng không thành PASS
intent: bằng chứng thiếu, hỏng hay bị sửa không được nhận là PASS
keywords: [FP-02, bằng chứng, sổ bằng chứng, giả mạo, evidence, evidence ledger, tamper]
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
  concepts: [evidence-integrity, evidence-ledger, tamper-detection]
  aliases: [báo đạt mà không có lượt chạy]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (FP-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Bằng chứng hỏng không thành PASS

## Ý định

bằng chứng thiếu, hỏng hay bị sửa không được nhận là PASS. Trust Silk gốc cho thuộc tính FP-02 (nhóm FP Failure Prevention, Trust T07, T08, T09). Chủ sở hữu kỹ thuật: packages/testing (evidence). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Bằng chứng thiếu / hỏng / bị sửa không được nhận là PASS (FP-02, revision 1) | invariant | `docs/trust/stability-properties.json#FP-02` · `packages/testing/test/stab-fp02-evidence-integrity.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: sổ bằng chứng cục bộ (@bizcity/testing/evidence) một lượt đã chốt
- Oracle độc lập: "nhận là PASS" = verifyRun ok + complete + manifest PASS (điều kiện bên dùng sổ), không đọc mã bộ kiểm
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Sổ cục bộ không ký: sửa manifest rồi ghi lại băm ở history.jsonl không bị phát hiện (ca known-limit). Ảnh chụp công khai cần chữ ký / CI độc lập trước khi tính mức evidence cao hơn LOCAL_REPORTED
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/testing/test/stab-fp02-evidence-integrity.test.mjs` (ca có tiền tố "STAB FP-02")
- Test nền liên quan: `packages/testing/test/el-ghi.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.evidence-integrity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
