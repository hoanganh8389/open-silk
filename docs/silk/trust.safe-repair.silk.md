---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [FP-03]
id: trust.safe-repair
title: Tự sửa trong phạm vi
intent: SelfFix chỉ sửa phạm vi được phép và kiểm lại độc lập
keywords: [FP-03, tự sửa, selffix, kế hoạch sửa, repair, self repair]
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
  concepts: [safe-repair, selffix, repair-plan]
  aliases: [tự sửa nhầm dữ liệu đơn vị khác]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (FP-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Tự sửa trong phạm vi

## Ý định

SelfFix chỉ sửa phạm vi được phép và kiểm lại độc lập. Trust Silk gốc cho thuộc tính FP-03 (nhóm FP Failure Prevention, Trust T07, T08, T09). Chủ sở hữu kỹ thuật: packages/platform (inspect/repair). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | SelfFix chỉ sửa phạm vi được phép, kiểm lại độc lập; kế hoạch cũ / trái phép không gây hiệu ứng (FP-03, revision 1) | invariant | `docs/trust/stability-properties.json#FP-03` · `packages/platform/test/stab-fp03-selffix-scope.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: planRepair / applyRepair thật với hai phép kiểm thử (chỉ đọc thế giới bộ nhớ) + recipe F1 (dữ liệu sinh ra) và F2; runDiagnostics trên CSDL thử cách ly
- Oracle độc lập: bảng trạng thái theo biến thể (ADR-0015 D1–D3); recipe chạy 0 / 1 lần đúng oracle; chỉ đơn vị trong kế hoạch gốc bị đổi; bảng bảo vệ không đổi; VERIFIED ⇔ kiểm lại sạch
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Kế hoạch không dùng-một-lần: chỗ lệch giống hệt quay lại trong hạn ⇒ áp lại được (known-gap, bàn giao lõi)
- Chưa có recipe F1 thật thứ hai; recipe thử thay recipe lõi
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-fp03-selffix-scope.test.mjs` (ca có tiền tố "STAB FP-03")
- Test nền liên quan: `packages/platform/test/inspect-repair.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.safe-repair` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
