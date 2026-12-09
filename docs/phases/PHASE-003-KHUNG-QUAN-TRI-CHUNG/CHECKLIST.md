# PHASE-003-KHUNG-QUAN-TRI-CHUNG — checklist

<!-- [2026-11-28 06:33 PM Johnny Chu - Chu Hoàng Anh] PHASE-003 — nguồn trạng thái từng việc của phase. -->

> Ký hiệu: ☐ chưa làm · ◐ đang / có một phần · ☑ xong (có bằng chứng ở README) · ⛔ bị chặn.

| Mã | Việc | Trạng thái |
|---|---|---|
| S003-1 | chuẩn `bizcity_list@1` (0.1 bản nháp → 0.2 schema + vector) | ◐ |
| S003-2 | `user_meta` ở migration lõi + `ctx.userMeta` <!-- [2026-12-01 10:55 PM Johnny Chu - Chu Hoàng Anh] S003-2 --> | ◐ PR mở (`feat/s003-2-user-meta`): bảng `user_meta_values` (0017, tên khác `user_meta` của Cake có chủ ý như 0008), `registerUserMetaKeys`, `ctx.userMeta`, `core.me.meta.*`; open-cake dời dữ liệu theo expand → backfill → chuyển ở repo Cake |
| S003-3 | `registerScreens` / `registerMenu` + `/api/v1/man-hinh`, `/api/v1/menu` | ⛔ dời từ open-ketoan khi NT-HT-003 trả chỗ |
| S003-4 | `defineListAction` + xuất CSV / XLSX + MCP chỉ đọc | ◐ lõi xong: `defineListAction` + xuất csv / json / ndjson, 57 / 57; còn xlsx, xuất nền, MCP đã sẵn sàng (đọc), ListScreen (S003-6) |
| S003-5 | hook lõi mới (danh sách đóng) | ☐ |
| S003-6 | `@bizcity/web-shell`: ListScreen, FilterBar, SavedViews, menu, màn bốn bước | ☐ |
| S003-7 | open-cake dùng khung chung | ☐ |
| S003-8 | open-ketoan dùng khung chung | ☐ |
| S003-9 | hoạt động (chatter) — `document_activities` + `ctx.documents.note / activities` (lõi xong, chờ màn) | ◐ |
| S003-10 | nhập chung có chạy thử | ☐ |
| S003-11 | việc nền + định kỳ | ☐ |
| S003-12 | `bizcity_ux@1` — token, khung, màn mẫu (f1–f20 chủ đã duyệt 2026-11-28; Q-UX-1 theo mockup) | ◐ |
| S003-13 | scoreboard + màn Tình trạng nền tảng | ◐ |
| S003-14 | trục chứng từ: `defineDocumentType`, meta đầu phiếu (`business_documents.meta`, khoá khai trong loại — không thêm bảng), `document_versions`, `document_activities` (NC-007 §3) | ◐ lõi xong: 0005, `document-spine.ts`, `ctx.documents.create / update / transition / note / archive / restore`, test 6 ca; 0.5.0 đã phát hành; open-cake dùng (yêu cầu đặt hàng, phản chiếu — chạy thật 199 / 199); còn màn + open-ketoan lên 0005 (R-FLOW) |
| S003-15 | thanh công cụ + "Tất cả bộ lọc" + cây đơn vị trong `<ListScreen>`; `archive / restore / purge` (NC-007 §4) | ◐ S003-15a (#528, lane I): Lưu trữ… (hỏi xác nhận) / Khôi phục ở chi tiết, phạm vi Đang dùng / Đã lưu trữ ở danh sách trên URL (`f.archived_at.null=false`), self-check `docs/tools/luu-tru.selfcheck.js`. S003-15b (#540): thanh công cụ theo f15 (Thêm | Nạp · Xuất ▾ · Nhập | khe app) + nút lưu trữ hàng loạt theo phạm vi (hỏi xác nhận / khôi phục) <!-- [2026-12-09 07:58 PM Johnny Chu - Chu Hoàng Anh] S003-15b -->. S003-15c (#546): ô "Kỳ" trong sheet Tất cả bộ lọc (f16) — 10 kỳ đặt sẵn + Tuỳ chọn cho bộ lọc ngày "trong khoảng", self-check `docs/tools/ky-loc.selfcheck.js` <!-- [2026-12-09 08:25 PM Johnny Chu - Chu Hoàng Anh] S003-15c -->. S003-15d (PR này): "📌 Ghim bên trái" — ngăn bộ lọc ghim cạnh danh sách, nhớ theo máy, điện thoại không ghim, self-check `docs/tools/ghim-loc.selfcheck.js` <!-- [2026-12-09 08:36 PM Johnny Chu - Chu Hoàng Anh] S003-15d -->. Còn: purge, Nhân bản, In, Thùng rác (lõi chưa có action — lane T), cây đơn vị (S003-18); chạy self-check trên trình duyệt (SKIP) <!-- [2026-12-08 09:57 PM Johnny Chu - Chu Hoàng Anh] S003-15a --> |
| S003-16 | `bizcity_issues@1` + màn Nhật ký & trace, Lỗi & sửa lỗi (NC-007 §5) | ☐ |
| S003-17 | `media` + trình điều khiển S3-compatible (R2 / S3 / MinIO) + màn Media (NC-007 §6) | ☐ |
| S003-18 | `ledger_ref {book, org_unit_code}` + cây đơn vị + catalog feed / đề xuất từ kế toán (NC-007 §1–2) | ☐ |
| S003-19 | `Money` + `fx_rate` ở trục chứng từ (đa tiền tệ, Q-ERP-1 chốt có — NC-007 §8) | ◐ lõi xong: `currency` / `fx_rate` / `total_fc` (0005), contracts `currencyDigits` / `roundCurrency` / `toBaseAmount`, `resolveMoney`; còn bảng tỷ giá phía kế toán, spine 1.3 |
| S003-20 | tìm chứng từ chuẩn hoá `core.document.list` + `core.document.export` (một ListDef, S003-4) + `list-query.ts` (NC-006 §3, NC-007 §3) | ◐ lõi xong; palette ⌘K ở web-shell ◐ S003-20a (#529, lane I): `MenuSearch` + `records` gọi `core.search.query`, nhóm theo nguồn, đường chi tiết suy từ metadata màn (`hrefFromScreens`), self-check `docs/tools/tim-ban-ghi.selfcheck.js` (trình duyệt SKIP); S003-20b (#533): khớp đúng tên / mã / số chứng từ lên đầu (so không dấu, bỏ khoảng trắng / gạch); S003-20c (#534): nhóm "Thao tác" — lệnh "Thêm …" suy từ màn có form + action create; còn: app đưa `SEARCH_ACTIONS` vào mountActions (việc của app) <!-- [2026-12-09 12:02 AM Johnny Chu - Chu Hoàng Anh] S003-20c --> <!-- [2026-12-08 11:38 PM Johnny Chu - Chu Hoàng Anh] S003-20b --> <!-- [2026-12-08 10:23 PM Johnny Chu - Chu Hoàng Anh] S003-20a --> |
| S003-21 | người dùng · đăng nhập · vai theo đơn vị ở lõi (`core.auth.*`, `core.users.*`, `core.roles.*`) — [thiết kế 50](50-NGUOI-DUNG-DANG-NHAP-VAI.md) <!-- [2026-12-04 09:00 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE --> | ☐ thiết kế + mockup u1…u9 chờ chủ duyệt; bước đầu: mở rộng chuẩn `bizcity_users@1` 1.2.0 |
