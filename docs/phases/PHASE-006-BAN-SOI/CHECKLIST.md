# PHASE-006 — checklist

<!-- [2026-11-29 02:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — nguồn trạng thái từng việc của lane I. Mỗi đợt ≤ 4 bước, ra một thứ thấy được. -->

> Ký hiệu: ☐ chưa làm · ◐ đang / có một phần · ☑ xong (có mã + test chạy thật + bằng chứng) · ⛔ bị chặn. Tài liệu không phải "xong".
> Mã `INS-n` là mã ở bản thiết kế 2026-11-29; cột "Gốc" chỉ chỗ.

| Mã | Việc | Lane | Gốc | Trạng thái |
|---|---|---|---|---|
| **I-0** | **Hợp đồng** | | | |
| S006-I0-1 | Khảo sát mã lõi + thiết kế + lane I ở LANES §9 + giữ chỗ CLAIMS | I | INS-0 | ☑ tài liệu + lane mở + chủ chốt Q-P6-1…5 (2026-11-29); PR #49 |
| S006-I0-2 | ADR-0006 chuyển "Đề xuất" ⇒ "Chấp nhận" (dòng ở `docs/adr/README.md` đã có, ghi "Đề xuất") | I | INS-0 | ☑ chấp nhận 2026-11-29 |
| S006-I0-3 | Vector che dữ liệu: bộ câu SQL có số điện thoại / email / token ⇒ câu chuẩn hoá mong đợi (tệp JSON trong `packages/platform/test/inspect/`) <!-- [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S006-I1 --> | I | INS-0 | ☑ `test/inspect/sql-vectors.json` 9 ca + 9 chuỗi cấm + 2 cặp cùng dấu vân; `inspect-sql.test.mjs` 6 / 6. Đưa lên bizcity-platform làm vector chung: cùng S006-I3-1 |
| **I-1** | **Bộ thu + SQL** | | | |
| S006-I1-1 | `addLocalSpanSink` ở `core/tracing.ts` + khoá `INSPECTOR` ở `config/env.ts`; từ chối `dev` khi `NODE_ENV=production` | I | INS-1 | ☑ `LocalSpan`, `addLocalSpanSink`, `localSpanSinkErrors`, bộ xử lý rẽ nhánh luôn gắn; `INSPECTOR` (`''` / `off` / `dev`); ca kiểm khởi động bản thật dừng với `INSPECTOR=dev` |
| S006-I1-2 | `inspect/sql.ts`: chuẩn hoá, `fingerprint`, nơi gọi; một dòng ở `db/client.ts` | I | INS-1 | ☑ `normalizeSql`, `fingerprintSql`, `callerOf`, `isControlSql`; `db/client.ts` gọi `inspectDbQuery`; thêm `currentSpanId` ở `tracing.ts` (gắn câu vào đúng span action) |
| S006-I1-3 | `inspect/collector.ts`: bộ đệm vòng có trần, gom trùng / nghi N+1 / chậm, đếm bỏ | I | INS-1 | ☑ `enableInspector` / `disableInspector` / `listInspectorTraces` / `getInspectorTrace` / `inspectorStats`; tự bật khi `INSPECTOR=dev`; lọc theo đơn vị; ẩn trace `core.inspect.*` |
| S006-I1-4 | Test trên Postgres thật (action lặp 5 câu + 1 lỗi kiểm dữ liệu) + đo mốc chi phí | I | INS-1 | ☑ <!-- [2026-11-29 10:19 PM Johnny Chu - Chu Hoàng Anh] S006-I1-4 --> `inspect.test.mjs` 6 / 6 + mốc trên module `golden` thật, năm chế độ, mỗi chế độ một tiến trình (bảng "Mốc chi phí — golden" dưới); công cụ `packages/platform/test/inspect/do-moc.mjs` |
| **I-2** | **Đọc ra** | | | |
| S006-I2-1 | `core.inspect.traces`, `core.inspect.trace`; quyền `devtools:read`; Bàn soi tắt ⇒ `NOT_READY` có sẵn (bỏ ý thêm mã `INSPECTOR_OFF`: không cần đụng `errors.ts` / BIZCITY-ERRORS) <!-- [2026-11-29 03:21 PM Johnny Chu - Chu Hoàng Anh] S006-I2 --> | I | INS-2 | ☑ `src/inspect/actions.ts`, `INSPECTOR_ACTIONS` (app tự `mountActions`); `GET /api/v1/system/inspect/traces`, `…/traces/:traceId`; MCP + `ai: 'read'` |
| S006-I2-2 | Test cô lập: đơn vị A không đọc được trace của đơn vị B; không quyền ⇒ từ chối; lời gọi `core.inspect.*` không bị thu | I | INS-2 | ☑ `inspect-actions.test.mjs` 7 / 7 trên Postgres; thêm ca "action không quyền hiện trên Bàn soi" (kịch bản 6, FOUNDATION §8) |
| S006-I2-3 | Khối action / quyền trên cây span: quyết định quyền, trạng thái chống gửi trùng (đọc thuộc tính span đã có; thiếu thuộc tính nào thì ghi yêu cầu, không tự thêm vào `actions.ts`) | I | INS-2 | ☑ <!-- [2026-11-29 08:38 PM Johnny Chu - Chu Hoàng Anh] S006-I2-3 --> `TraceDetail.actions` (`core.inspect.trace`): mỗi span action một khối — effect, dry-run, kết quả + mã lỗi, `authz` (allowed / denied / unauthenticated suy từ mã), chống gửi trùng (new / replayed), action cha, SQL + đệm + bước thuộc riêng action. Thiếu trên span: quyền cụ thể action đòi ⇒ yêu cầu lane R (LANES §9.4). `inspect-actions.test.mjs` 13 / 13 |
| **I-3** | **Gói truy vết** | | | |
| S006-I3-1 | Đề xuất `bizcity_trace_pack@1` ở bizcity-platform (chuẩn + vector) <!-- [2026-11-29 07:59 PM Johnny Chu - Chu Hoàng Anh] S006-I3-1 --> | I | INS-3 | ☑ bizcity-platform #46 đã merge: `BIZCITY-TRACE-PACK-v1.md` `0.1.0-draft` (T5) <!-- [2026-11-29 08:09 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 --> |
| S006-I3-2 | `core.inspect.pack` + test "không có dữ liệu": quét gói bằng mẫu số điện thoại / email / token / đường dẫn tuyệt đối <!-- [2026-11-29 08:09 PM Johnny Chu - Chu Hoàng Anh] S006-I3-2 --> | I | INS-3 | ☑ `inspect/pack.ts` (dựng · cắt trần 512 KB · tự quét) + action `core.inspect.pack` (REST `…/traces/:traceId/pack` + MCP, `devtools:read`, ghi một dòng `audit_logs`); `inspect-pack.test.mjs` 6 / 6 (TP-2, 3, 4, 7) + `inspect-actions.test.mjs` 11 / 11 (TP-1, 5, 6). Vector tệp JSON ở bizcity-platform: khi chuẩn được chấp nhận |
| **I-4** | **Chứng từ + sự kiện** | | | |
| S006-I4-1 | Trace ⇒ `event_outbox` (theo `trace_parent`) + `audit_logs` (theo `trace_id`): loại sự kiện, lần giao, lỗi cuối <!-- [2026-11-29 06:57 PM Johnny Chu - Chu Hoàng Anh] S006-I4-1 --> | I | INS-3 | ☑ action `core.inspect.links` (REST `/api/v1/system/inspect/traces/:traceId/links` + MCP, `devtools:read`); `inspect-actions.test.mjs` 9 / 9: thấy sự kiện + bằng chứng, không trả `data` / `before` / `after`, đơn vị khác 0 dòng, tắt ⇒ `NOT_READY` |
| S006-I4-2 | `doc_ref` ⇒ phiên bản + `document_links` trong cùng CSDL; link sang `core.trace.lookup` | I | INS-3 · S004-W4-4 (lane T) | ⛔ chờ S004-W4-4 |
| S006-I4-3 | Sổ nhận, feed, đối soát, epoch chủ dữ liệu | I | INS-3 · S004-W5, S004-DB (lane T) | ⛔ chờ lane T |
| **I-5** | **Khối giao diện** | | | |
| S006-I5-1 | Mockup HTML thanh + bảng Bàn soi (bốn trạng thái, máy bàn + điện thoại), chủ duyệt <!-- [2026-11-29 06:37 PM Johnny Chu - Chu Hoàng Anh] S006-I5-1 --> | I | INS-1 | ☑ <!-- [2026-12-01 08:50 PM Johnny Chu - Chu Hoàng Anh] S006-I5 Q-I5-3 — đối chiếu mã: Q-I5-1 thẻ Đệm có · Q-I5-2 thanh thu gọn, nhớ trong máy có · Q-I5-4 sheet đáy điện thoại có · Q-I5-3 LỆCH (ngưỡng 2, cứng) ⇒ sửa: mặc định 3, INSPECTOR_DUP_MIN --> `docs/ui/mockup-src/ban-soi.html` năm khung i1…i5, ảnh `docs/ui/mockup-shots/i1…i5-ban-soi-*.png`; Q-I5-1…4 chủ chấp nhận theo đề xuất, PR mockup đã merge ("merge và tiếp, đồng ý đề xuất") <!-- [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> |
| S006-I5-2 | Khe gắn khối ở web-shell (bản #47 chưa có khe nào) | **I** (chuyển chủ web-shell, LANES 2026-11-30) | S005-F3-2 | ☑ <!-- [2026-12-02 02:22 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> khe `shell:footer:before` (S007-V-6) + app mẫu `examples/web` đặt `<Slot>` và cắm thanh khi máy chủ có `core.inspect.*`; trên trình duyệt thật khe `.bz-slot` (`display:contents`) làm thanh lọt cột menu ⇒ app cho khối trong khe suốt bề ngang. Bằng chứng: self-check Edge thật 8 / 8 PASS; tắt Bàn soi ⇒ 8 SKIP; bỏ luật bề ngang ⇒ bước 7 FAIL |
| S006-I5-3 | Khối Bàn soi vẽ từ `core.inspect.*` <!-- [2026-11-30 05:56 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> | I | INS-1, INS-2 | ☑ <!-- [2026-12-02 02:22 PM Johnny Chu - Chu Hoàng Anh] S006-I5-3 --> thanh + 6 thẻ + 4 trạng thái (inspector-bar, `inspector-bar.test.mjs`) · chạy thật trên app mẫu: `ban-soi-app-mau.test.mjs` (HTTP + Postgres: trace của chính lời gọi, SQL chuẩn hoá, gói sạch, thanh vẽ được) · self-check [`docs/tools/ban-soi.selfcheck.js`](../../tools/ban-soi.selfcheck.js) trên Edge thật 8 / 8 PASS · ảnh `docs/ui/mockup-shots/that-i-app-mau.png` · sửa: mở bảng ⇒ đọc lại danh sách (trước báo "chưa có lượt" dù máy chủ có 8). Còn ngoài lane I: app thật (open-cake / open-ketoan) gắn sau phát hành |
| S006-I5-4 | Bàn soi **bật mặc định** cho mọi app (chủ chốt 2026-12-08) + mở ở đúng một lượt từ ngoài <!-- [2026-12-08 11:48 PM Johnny Chu - Chu Hoàng Anh] S006-I5-4 --> | I | yêu cầu open-ketoan (`docs/core/07-ban-soi.md`, H4) | ◐ máy chủ: `INSPECTOR` trống / không đặt ⇒ `dev` khi `NODE_ENV=development`, tắt khi test / production, `off` tắt trên máy dev (`resolveInspectorMode`, `inspect-mac-dinh.test.mjs` 2 / 2) · giao diện: `OpenSilkFooter` gắn sẵn thanh (`auto`: lỗi / không quyền / chưa gắn `core.inspect.*` ⇒ ẩn; `inspector={false}` bỏ), một trang một thanh, thanh tự mang CSS · `?soi=<traceId>&soi_the=<thẻ>` (R-ROUTE, F5 về đúng lượt, Back đóng), `openInspector(traceId, tab?)`, `inspectorHref()`; bỏ trống thẻ ⇒ Lỗi nếu lượt có lỗi, không thì Tổng quan (`ban-soi-mo-tu-ngoai.test.mjs` 5 / 5). Còn: self-check trình duyệt thật cho `?soi=`, open-ketoan nâng lõi khi lane R phát hành |
| **I-7** | **Khối Cache** (tuyên ngôn §3, FND-11) <!-- [2026-11-29 03:11 PM Johnny Chu - Chu Hoàng Anh] FOUNDATION --> | | | |
| S006-I7-1 | Khối Cache trên Bàn soi: vùng tên, trúng / trượt, khoá đã băm, lý do huỷ, thời gian nạp <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 / S006-I7-1 --> | I | FND-11, FND-12 | ☑ mỗi lần đọc `defineCache` trong yêu cầu vào trace (`cache`, `cacheGroups`, `cacheReads` / `cacheHits`; khoá = 8 hex SHA-256); `core.inspect.caches` (`GET /api/v1/system/inspect/caches`) trả số đếm theo vùng tên; `inspect-cache.test.mjs` 4 / 4 |
| **C** | **Lớp cache chung** (FND-11, [20](20-CACHE-CHUNG.md), ADR-0007) <!-- [2026-11-29 03:45 PM Johnny Chu - Chu Hoàng Anh] S006-C0-1 --> | | | |
| S006-C0-1 | Khảo sát bộ đệm của lõi + ADR-0007 + thiết kế | I | FND-11 | ☑ PR #61 merge @ `ba1c5b0`; ADR-0007 vẫn **đề xuất** tới khi chủ chốt hết Q-C-3 |
| S006-C0-2 | Sửa lỗi khoá đệm vai trò thiếu site (`role-assignments.ts`) | I viết · **R / chủ duyệt** | — | ☑ PR #59 đã merge @ `06d5698` (chủ duyệt); test hỏng trước sửa / đạt sau sửa, `pnpm test` 168 / 168 <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C0-2 — chủ: "merge luôn 59, 61 và tiếp" --> |
| S006-C1-1 | `@bizcity/platform/cache`: `defineCache` (phạm vi site / tenant / global, hạn, phiên bản, LRU, chống dồn nạp, số đo) + test cô lập site / đơn vị <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C1-1 --> | I | ADR-0007 | ☑ `src/cache/cache.ts`, `listCaches`, số đo `bizcity_cache_requests_total` / `bizcity_cache_evictions_total`; `cache.test.mjs` 10 / 10 (không CSDL) |
| S006-C1-4 <!-- [2026-11-29 04:45 PM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — đổi từ C1-2: trùng mã với "đơn vị tường minh" đã đi vào PR #68 --> | Huỷ sau commit (`afterCommit` ở `runAction` hoặc đường sự kiện) | I viết · R duyệt `actions.ts` | Q-C-3 | ☑ <!-- [2026-12-01 10:13 PM Johnny Chu - Chu Hoàng Anh] S006-C1-4 — huỷ đệm sau commit --> `bumpSession`, `forgetSession`, `forgetRoles`, `forgetAllRoles` nhận `ctx` (tuỳ chọn) ⇒ xoá ngay + xoá lại qua `ctx.afterCommit`; test tái hiện đọc chen trước commit (`cache-sau-commit.test.mjs`) |
| S006-C2-1 | Dời đệm vai trò bổ sung (`role-assignments.ts`) sang `defineCache` <!-- [2026-11-29 03:50 PM Johnny Chu - Chu Hoàng Anh] S006-C2-1 --> | I viết · chủ tệp duyệt | — | ☑ hai vùng tên `core.authz.extra-roles` (cùng version + cùng ngày) / `core.authz.extra-roles-ttl` (15 s); API ngoài giữ nguyên; `role-cache-site.test.mjs` 2 / 2; `pnpm test` 178 / 178 |
| S006-C2-2 | Dời `session-state.ts` sang `defineCache` (vùng `core.auth.session-state`, hạn 15 s; người dùng không tồn tại vẫn không đệm; `bumpSession` / `forgetSession` giữ chữ ký — open-ketoan đang gọi) <!-- [2026-11-29 04:22 PM Johnny Chu - Chu Hoàng Anh] S006-C2-2 / S006-I7-1 --> | I viết · chủ tệp duyệt | — | ☑ `session-state.test.mjs` 4 / 4 (tệp chưa từng có test; ba ca hành vi cũng đạt trên mã cũ) |
| S006-C1-2 | `scope: 'tenant'` nhận đơn vị tường minh `{ tenantId }` (lấy từ `ctx.tenant.id`): `runAction` gọi thẳng (MCP / CLI) không có đơn vị trong ngữ cảnh yêu cầu; truyền khác ngữ cảnh ⇒ ném | I | ADR-0007 | ☑ `cache.test.mjs` 11 / 11 |
| S006-C1-3 | Khớp chuẩn `bizcity_cache@1`: `CACHE=off` + bộ test xanh khi tắt (SC-CACHE-P2); hạn mặc định và trần 5 phút (R-CACHE-3); `invalidatedBy` bắt buộc (R-STD-CACHE-4); tên `get / set / del / wrap` (R-STD-CACHE-1) <!-- [2026-11-29 05:07 PM Johnny Chu - Chu Hoàng Anh] S006-C1-3 --> | I | `BIZCITY-CACHE-v1` | ☑ `cache.test.mjs` 15 / 15; `pnpm test` bật đệm 199 / 199, `CACHE=off` 184 đạt + 15 bỏ qua có lý do (đều là ca kiểm chính cơ chế đệm), 0 hỏng. Còn: lớp adapter redis (chuẩn chỉ cần khi ≥ 2 bản API), xoá sau commit (S006-C1-4) |
| S006-C2-3…4 | Dời bóng quyền + phân hệ tắt (lane R), khai báo thư viện + workflow (thứ tự 20 §4) | I viết · chủ tệp duyệt | — | ☐ |
| **I-6** | **Chế độ an toàn cho bản chạy thật** | | | |
| S006-I6-1 | Chế độ `sampled`: tỷ lệ, không câu, không nơi gọi; cờ theo instance có hạn giờ; ghi bằng chứng mỗi lần bật / tắt | I | INS-4 | ☑ <!-- [2026-11-29 09:34 PM Johnny Chu - Chu Hoàng Anh] S006-I6-1 --> `INSPECTOR=sampled` + action ghi `core.inspect.sample` (cổng Vận hành, ≤ 20 %, 1 … 60 phút, bằng chứng mỗi lần bật / tắt); quyết theo `traceId`; không câu, không nơi gọi. `inspect-sampled.test.mjs` 4 / 4; ADR-0006 §5 |
| S006-I6-2 | Ngưỡng chi phí chặn trong `pnpm test`, đặt từ mốc đo S006-I1-4 | I | INS-4 | ☑ <!-- [2026-11-29 10:28 PM Johnny Chu - Chu Hoàng Anh] S006-I6-2 — chủ: "đồng ý cách đó" --> **Không** ngưỡng thời gian trong `pnpm test` (nhiễu ≈ 2 ms ⇒ chập chờn). Chặn xác định đã có: trần trace / câu / đệm (`inspect.test.mjs` "trần bộ đệm"), `sampled` không cờ ⇒ 0 trace (`inspect-sampled.test.mjs`). Mỗi lần phát hành chạy `do-moc.mjs` và dán bảng (yêu cầu lane R thêm vào quy trình phát hành, LANES §9.4) |
| S006-I6-3 | Span yêu cầu HTTP ở máy chủ lõi (hiện `startServerSpan` do app gọi) | **R** | S004-W3-1 | ⛔ chờ `@bizcity/server` |

## Cổng trước khi merge (mọi PR có mã của lane I)

```bash
git merge origin/main
pnpm test                                                      # có TEST_DATABASE_URL, 0 bỏ qua; gồm kiem-ranh-gioi --strict
node ../bizcity-platform/tools/standard-check.mjs --repo .
pnpm run ma-tran -- --ketoan ../open-ketoan --cake ../open-cake   # --strict phải ĐẠT (MỚI 0)
git diff --name-only origin/main                               # chỉ có tệp trong LANES §9.2
```

Thêm cho lane I: test `inspect-tat.test.mjs` — `INSPECTOR` tắt ⇒ kết quả bộ `golden` giống hệt từng byte so với khi không nạp mã Bàn soi.

## Bằng chứng

| Việc | Ngày | Lệnh | Kết quả |
|---|---|---|---|
| S006-I0-1 | 2026-11-29 | đọc `origin/main` @ `2e49b2b`, bắt kịp `408b5a0`; `git diff --name-only origin/main...origin/<nhánh>` của #45, #48; `git merge-tree origin/main origin/<nhánh>` | bảng ở README §2, §5; #45, #48 không chạm tệp lane I; xung đột của chúng với `main` có từ trước lane I |
| S006-I1 | 2026-11-29 03:06 PM | `TEST_DATABASE_URL=… pnpm test` (Postgres 16, `oc-test-pg`) | ĐẠT — 139 / 139, 0 bỏ qua; gồm `kiem-khung`, `kiem-ranh-gioi --check` + `--strict`, `scoreboard`, `scoreboard-dx`, ba `tsc` |
| S006-I1 | 2026-11-29 03:06 PM | `node --test inspect-sql.test.mjs inspect.test.mjs` | ĐẠT — 12 / 12, 0 bỏ qua |
| S006-I1 | 2026-11-29 03:06 PM | `node ../bizcity-platform/tools/standard-check.mjs --repo .` | ĐẠT — 0 chặn, 1 cảnh báo có sẵn (SC-STD-3 chưa có selfcheck) |
| S006-I1 | 2026-11-29 03:06 PM | `pnpm run ma-tran -- --ketoan ../open-ketoan-main --cake ../open-cake --strict` | ĐẠT — open-ketoan khớp tên 647 · thiếu 0 · kiểu MỚI 0; open-cake 67 · 0 · MỚI 0 |
| S006-I2 | 2026-11-29 03:21 PM | `TEST_DATABASE_URL=… pnpm test` | lần 1: 150 / 151 — hỏng ở mức tệp `dien-tap-buoc.test.mjs` (lane R), chạy riêng 5 / 5 ĐẠT; lần 2 cả bộ: **ĐẠT 155 / 155, 0 bỏ qua** — chập chờn, không do lane I |
| S006-I2 | 2026-11-29 03:21 PM | `node --test inspect-actions.test.mjs` | ĐẠT 7 / 7 |
| S006-I2 | 2026-11-29 03:21 PM | `standard-check` · `ma-tran --strict` | ĐẠT 0 chặn · open-ketoan MỚI 0, open-cake MỚI 0 |
| S006-I0-1 | 2026-11-29 | `node tools/kiem-khung.mjs` | ĐẠT — 0 chặn, 17 cảnh báo (có sẵn). **Chưa chạy** `pnpm test` có CSDL, `standard-check`, `ma-tran` (chỉ tài liệu) |

## Mốc chi phí (S006-I1-4) <!-- [2026-11-29 03:06 PM Johnny Chu - Chu Hoàng Anh] S006-I1 -->

Node 24.15.0, Windows, Postgres 16 trong Docker trên cùng máy. Một action đọc chạy 5 câu SQL; 1 000 lượt mỗi chế độ sau 100 lượt khởi động; hai vòng. Truy vết bật (không bộ xuất).

| Chế độ | P50 | P95 |
|---|---|---|
| `INSPECTOR` tắt (bộ xử lý rẽ nhánh rỗng) | 5,03–5,25 ms | 6,11–6,59 ms |
| `INSPECTOR=dev` | 6,19–6,35 ms | 7,80–7,93 ms |

- Bật `dev` thêm khoảng 1,1 ms P50 cho 5 câu (≈ 0,2 ms một câu), phần lớn là lấy stack để tìm nơi gọi.
- Bộ nhớ heap đo quá nhiễu (13–54 MB tăng giữa các vòng, cả khi tắt) — **chưa dùng được**; đo lại bằng cách khác ở S006-I6-2.
- **Chưa đo:** chế độ "không nạp mã Bàn soi" (so với "tắt"). Ngưỡng chặn đặt ở S006-I6-2, không đặt từ một lần đo trên máy dev.

## Mốc chi phí — golden (S006-I1-4) <!-- [2026-11-29 10:19 PM Johnny Chu - Chu Hoàng Anh] S006-I1-4 -->

Windows, Postgres 16 trong Docker cùng máy. Một lượt = thêm Nhóm khách (action ghi: bằng chứng + sự kiện) + đọc lại + danh sách. Khởi động 100 lượt rồi đo; heap đo sau khi ép dọn rác. Chạy lại: `TEST_DATABASE_URL=… node packages/platform/test/inspect/do-moc.mjs`.

N = 1000 lượt / chế độ / vòng, 2 vòng · Node v24.15.0 · win32
| Chế độ | P50 (ms) | P95 (ms) | Heap tăng trong lúc đo (MB) | Trace giữ lại |
|---|---|---|---|---|
| không truy vết (OTEL tắt, không span) | 17,20–19,22 | 22,08–24,81 | -1,05–0,63 | 0 / 0 |
| `INSPECTOR` tắt (truy vết bật) | 17,46–19,77 | 20,31–24,30 | 0,71–0,71 | 0 / 0 |
| `INSPECTOR=dev` | 19,87–23,32 | 25,87–31,76 | -1,00–-0,97 | 50 / 50 |
| `INSPECTOR=sampled`, chưa đặt cờ | 17,62–20,02 | 22,89–27,05 | 0,69–0,70 | 0 / 0 |
| `INSPECTOR=sampled`, cờ 20 % | 18,10–18,16 | 23,57–23,97 | -1,00–0,71 | 50 / 50 |

Đọc số:
- **Nhiễu giữa hai vòng của cùng một chế độ ≈ 2 ms** (vd không truy vết 17,20 rồi 19,22). Chênh lệch dưới mức đó không phân biệt được trên máy dev.
- **`dev`** thêm ≈ 2,5–4 ms P50 / lượt — chủ yếu lấy stack tìm nơi gọi; đúng lý do chỉ cho máy dev.
- **`off`, `sampled` chưa cờ, `sampled` cờ 20 %**: nằm trong nhiễu so với không truy vết.
- **Bộ nhớ không tăng** (±1 MB); số trace giữ lại đúng trần 50 ⇒ bộ đệm có trần như thiết kế.
- ⇒ Điều kiện ADR-0006 §5.7 ("không đặt cờ trên bản thật trước khi có mốc") **đã có mốc**: cờ ≤ 20 % không đo được chi phí trên máy dev. Bản thật vẫn nên đặt cờ thấp (5 %) trong lần đầu và xem số đo HTTP của bộ giám sát.
