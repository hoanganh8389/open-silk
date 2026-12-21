---
silk: bizcity_silk_thread@1
kind: trust
property_refs: [RS-02]
id: trust.connection-lifecycle
title: Kết nối được trả lại
intent: kết nối, cursor, handle trở về mức nghỉ; không cạn pool
keywords: [RS-02, kết nối, pool, rò kết nối, cạn pool, connection leak, connection pool]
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
  concepts: [connection-lifecycle, pool-exhaustion, connection-leak]
  aliases: [cạn kết nối cơ sở dữ liệu, rò kết nối]
---

<!-- SINH TỰ ĐỘNG bởi tools/stability-silk.mjs từ docs/trust/stability-properties.json (RS-02, revision 1) — không sửa tay; sửa catalog rồi chạy lại -->

# Silk — Kết nối được trả lại

## Ý định

kết nối, cursor, handle trở về mức nghỉ; không cạn pool. Trust Silk gốc cho thuộc tính RS-02 (nhóm RS Runtime Stability, Trust T07). Chủ sở hữu kỹ thuật: packages/platform (db/client). Bất biến, phạm vi và oracle có thẩm quyền nằm ở catalog; tệp này là bản chiếu sinh máy.

## Quy tắc hiện hành

| ID | Quy tắc | Loại | Nguồn |
|---|---|---|---|
| R01 | Kết nối / cursor / handle trở về mức đã định sau khi lặng; không cạn pool (RS-02, revision 1) | invariant | `docs/trust/stability-properties.json#RS-02` · `packages/platform/test/stab-rs02-connection-hygiene.test.mjs` |

## Phạm vi áp dụng

- Phạm vi đã kiểm: runAction + db (pool thật max 10) + readWithTimeout; lô thao tác thành công / lỗi handler / lỗi SQL / hết giờ statement_timeout / chậm, độ đồng thời 1–25 (vượt cỡ pool)
- Oracle độc lập: sau khi lặng: 0 kết nối đang mượn, 0 chờ, pool ≤ 10; pg_stat_activity của CSDL thử không phiên idle in transaction / active (trừ phiên đo); mọi thao tác đúng kết cục trong hạn 8 s
- Bắt buộc ở cổng phát hành: chưa (chờ chủ duyệt) · phạm vi / oracle đã duyệt: chưa

## Cảnh báo

- Chưa huỷ yêu cầu từ phía khách (đóng socket HTTP giữa chừng) — chỉ lỗi và hết giờ phía CSDL
- Chưa đo cursor / handle tệp — chỉ kết nối CSDL
- Kết quả PASS của verifier chỉ đúng trong phạm vi ở trên; không suy rộng, không chuyển sang repo khác. Độ trưởng thành và health đọc ở docs/trust/STABILITY-MATURITY.md (máy sinh), không ghi ở đây.

## Tests

- Verifier: `packages/platform/test/stab-rs02-connection-hygiene.test.mjs` (ca có tiền tố "STAB RS-02")

## Dùng lại

Repo khác: dẫn `hoanganh8389/open-silk:trust.connection-lifecycle` kèm phiên bản và commit ghim; chạy verifier trên artifact lõi ghim với CSDL thử riêng của mình. PASS ở repo này không chứng minh repo khác.

## Nguồn

`docs/trust/stability-properties.json` · `docs/trust/STABILITY.md`
