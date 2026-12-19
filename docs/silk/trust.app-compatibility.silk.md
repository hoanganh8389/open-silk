---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [BC-03]
id: trust.app-compatibility
title: App chạy trên artifact lõi
intent: app đã chứng nhận chạy đúng trên artifact lõi phù hợp
keywords: [BC-03, app, chứng nhận app, artifact lõi, smoke, app compatibility, upgrade]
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
  concepts: [app-compatibility, app-smoke, core-artifact]
  aliases: [nâng lõi xong app lỗi]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (BC-03, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — App chạy trên artifact lõi

## Ý định

app đã chứng nhận chạy đúng trên artifact lõi phù hợp. Trust Silk gốc cho thuộc tính BC-03 (nhóm BC Backward Compatibility, Trust T01, T04). Chủ sở hữu kỹ thuật: tools (ma-tran-app), app. Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | App đã chứng nhận qua smoke runtime / nghiệp vụ khi dùng artifact lõi tương thích (BC-03, revision 1) | invariant | `docs/trust/stability-properties.json#BC-03` · `packages/platform/test/stab-bc03-app-smoke.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: app trong approved_budget.certify_first (hiện personal-assets) × hai thẻ phát hành v* mới nhất: toàn bộ test của app trên worktree của thẻ (tools/app-tren-ban-phat-hanh.mjs, bỏ qua ⇒ không đạt) + smoke examples/<app>/test/smoke/restore.smoke.mjs trên cùng lõi phát hành: tạo → đọc lại qua API → sổ yêu cầu + sổ kiểm toán → pg_dump → khôi phục vào CSDL cách ly → vân dữ liệu khớp
- Oracle độc lập: hợp đồng viết tay từ approved_budget (Q-STAB-4 A): công cụ A04 in KẾT LUẬN: ĐẠT và smoke có ca qua, 0 ca bỏ qua, ở cả thẻ mới nhất (positive) và thẻ liền trước (systematic); vân dữ liệu (fingerprintDatabase của lõi phát hành) của bản khôi phục khớp bản gốc
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chỉ personal-assets; open-cake chờ UAR-05A, open-ketoan chờ UAR-05B
- Không phụ thuộc seed: 5 seed DEEP lặp cùng một phép thử
- Smoke chạy qua app.inject, chưa qua HTTP thật; app trong repo, chưa phải repo ngoài
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-bc03-app-smoke.test.mjs` (ca có tiền tố "STAB BC-03")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.app-compatibility` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
