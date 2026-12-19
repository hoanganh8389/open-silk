---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RC-01]
id: trust.restore-integrity
title: Khôi phục giữ bất biến
intent: khôi phục từ sao lưu giữ bất biến tại điểm khôi phục
keywords: [RC-01, sao lưu, khôi phục, backup, restore, pg_dump, rpo]
version: 0.1.0
language: vi
repo: hoanganh8389/open-silk
commit: 21926d2552c4fb64603dbd3a63625f19f6416079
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
  concepts: [restore-integrity, backup, point-in-time]
  aliases: [khôi phục xong lệch số]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RC-01, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Khôi phục giữ bất biến

## Ý định

khôi phục từ sao lưu giữ bất biến tại điểm khôi phục. Trust Silk gốc cho thuộc tính RC-01 (nhóm RC Recovery, Trust T05, T06). Chủ sở hữu kỹ thuật: packages/platform (backup). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Khôi phục giữ bất biến tại điểm khôi phục (RC-01, revision 1) | invariant | `docs/trust/stability-properties.json#RC-01` · `packages/platform/test/stab-rc01-restore.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: backupSite + drillRestore thật (pg_dump / pg_restore trong container thử, TEST_PG_CONTAINER), khôi phục vào database cách ly
- Oracle độc lập: dòng đọc từ database cách ly = mô hình JS tại điểm sao lưu (không chứa ghi sau ảnh chụp); Σ tiền = bảng tổng tại điểm khôi phục; độc lập với vân của manifest
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Không có container có pg_dump ⇒ ca bị bỏ qua ⇒ BLOCKED, không PASS
- Chưa đo RPO / RTO theo ngân sách đã duyệt (chưa có ngân sách)
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-rc01-restore.test.mjs` (ca có tiền tố "STAB RC-01")
- Test nền liên quan: `packages/platform/test/at20-drill-restore.test.mjs`

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.restore-integrity` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
