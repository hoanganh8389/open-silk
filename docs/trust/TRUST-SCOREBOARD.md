# Trust Foundation Scoreboard — bản máy sinh

<!-- SINH TỰ ĐỘNG bởi tools/trust-scoreboard.mjs — không sửa tay; sửa thước đo ở docs/trust/trust-rubric.json rồi chạy lại -->

Thước đo **0.6-draft** (trọng số 9 trụ cột: chủ duyệt 2026-12-05, số ADR do lane R cấp; trọng số từng phép kiểm do lane I đặt, chưa duyệt). Bằng chứng: commit `6896a2c620` (cây làm việc có thay đổi chưa commit lúc đo) · node v24.15.0 · CSDL thử có · đo lúc 2026-12-06T16:16:49.153Z.

Điểm bảo thủ: chỉ PASS có điểm; bỏ qua / chưa chạy / chưa có bằng chứng / bằng chứng cũ không bao giờ thành PASS. Mỗi phạm vi tính riêng.

## Phạm vi `core`

**Điểm 93.0 / 100 · độ phủ 100.0 % · blocker 1 · TẠM (provisional) — không cấp chứng nhận**

| Trụ cột | Trọng số | Điểm | Độ phủ | Phép kiểm |
|---|---:|---:|---:|---|
| T01 Stable Extension & Boundaries | 12 | 9.0 | 100.0 % | ✓ `T01.slots` PASS<br>✓ `T01.module-sdk` PASS<br>✓ `T01.ranh-gioi` PASS<br>✗ `T01.public-api` FAIL |
| T02 Database Lean & Integrity | 15 | 15.0 | 100.0 % | ✓ `T02.checksum` PASS<br>✓ `T02.schema-snapshot` PASS<br>✓ `T02.luoc-do` PASS<br>✓ `T02.money` PASS<br>✓ `T02.lean-v0` PASS |
| T03 Security & Isolation | 12 | 12.0 | 100.0 % | ✓ `T03.action-negative` PASS<br>✓ `T03.roles` PASS<br>✓ `T03.bao-mat` PASS |
| T04 Compatibility-12 | 15 | 11.0 | 100.0 % | ✓ `T04.vectors` PASS<br>✓ `T04.identity` PASS<br>⚠ `T04.matrix-cake` WARN<br>✓ `T04.matrix-ketoan` PASS |
| T05 Safe Migration & Recovery | 12 | 12.0 | 100.0 % | ✓ `T05.restore` PASS<br>✓ `T05.rehearsal` PASS |
| T06 Continuity & Data Authority | 12 | 12.0 | 100.0 % | ✓ `T06.reconcile` PASS<br>✓ `T06.inbox` PASS<br>✓ `T06.buckets` PASS |
| T07 SelfCheck & Diagnosis | 8 | 8.0 | 100.0 % | ✓ `T07.status` PASS<br>✓ `T07.inspect` PASS |
| T08 Safe SelfFix | 6 | 6.0 | 100.0 % | ✓ `T08.f1-loop` PASS<br>✓ `T08.guards` PASS |
| T09 Engineering Memory & Regression | 8 | 8.0 | 100.0 % | ✓ `T09.ledger-check` PASS<br>✓ `T09.ledger-tool` PASS |

### Blocker (1)

- `T01.public-api` **FAIL** — Bề mặt công khai của lõi: danh sách tên + chữ ký (docs/trust/be-mat-cong-khai.json) — mất · đổi chữ ký · app dùng mà chưa khai ⇒ không đạt (TE0-6): mã thoát 1 — ✗ CHƯA KHAI platform/db/migrate#MigrationHooks — app dùng (open-ketoan) mà chưa có trong bề mặt / ✗ CHƯA KHAI contracts/index#PartnerInput — app dùng (open-ketoan) mà chưa có trong bề mặt / ✗ CHƯA KHAI contracts/index#ERROR_CODES — app dùng (open-ketoan) mà chưa có trong bề mặt

### Nợ nâng cấp đã chấp nhận (1) — không điểm, không blocker tới hạn chót

- `T04.matrix-cake` **WARN** — Tương thích với open-cake: khớp tên import + khớp kiểu trên lõi đang sửa (tools/ma-tran-app.mjs --only cake): nợ nâng cấp đã chấp nhận tới 2027-01-03 (open-cake ghim @bizcity/platform 0.7.4 + kysely 0.27; lõi 0.8 dùng kysely 0.28 — thay đổi phá vỡ đã công bố ở 0.8.0-beta.1 (chủ chốt 2026-12-05: nợ nâng cấp có hạn chót)) — mã thoát 1 · open-cake@6b5022fb5a — ── open-cake / khớp tên: 73 import · thiếu 0 / khớp kiểu: mốc 0 lỗi · trên lõi đang sửa 42 · MỚI 42 · hết 0 / KẾT LUẬN: KHÔNG ĐẠT 

## Phạm vi `app:personal-assets`

**Điểm 81.7 / 100 · độ phủ 100.0 % · blocker 1 · TẠM (provisional) — không cấp chứng nhận** · N/A 2 phép kiểm · 18 điểm trụ cột N/A bỏ khỏi mẫu số

| Trụ cột | Trọng số | Điểm | Độ phủ | Phép kiểm |
|---|---:|---:|---:|---|
| T01 Stable Extension & Boundaries | 12 | 12.0 | 100.0 % | ✓ `A01.modules` PASS |
| T02 Database Lean & Integrity | 15 | 15.0 | 100.0 % | ✓ `A02.data` PASS |
| T03 Security & Isolation | 12 | 12.0 | 100.0 % | ✓ `A03.isolation` PASS |
| T04 Compatibility-12 | 15 | 0.0 | 100.0 % | ✗ `A04.matrix` FAIL |
| T05 Safe Migration & Recovery | 12 | 12.0 | 100.0 % | ✓ `A05.upgrade` PASS<br>✓ `A05.module-upgrade` PASS |
| T06 Continuity & Data Authority | 12 | N/A | — | – `A06.continuity` NOT_APPLICABLE |
| T07 SelfCheck & Diagnosis | 8 | 8.0 | 100.0 % | ✓ `A07.doctor` PASS<br>✓ `A07.ready` PASS |
| T08 Safe SelfFix | 6 | N/A | — | – `A08.selffix` NOT_APPLICABLE |
| T09 Engineering Memory & Regression | 8 | 8.0 | 100.0 % | ✓ `A09.memory` PASS |

### Blocker (1)

- `A04.matrix` **FAIL** — App chạy trên bản lõi ĐÃ PHÁT HÀNH mới nhất (thẻ v*), không chỉ trên lõi đang sửa: test của app với OPENSILK_CORE trỏ worktree ở thẻ (tools/app-tren-ban-phat-hanh.mjs): mã thoát 1 — app-tren-ban-phat-hanh: 8 tệp · 25 qua · 1 trượt · 0 bỏ qua trên v0.8.0-beta.7 / KẾT LUẬN: KHÔNG ĐẠT

## Chi tiết bằng chứng

| Phép kiểm | Phạm vi | Bắt buộc | Trọng số | Trạng thái | Bằng chứng | Ghi chú |
|---|---|---|---:|---|---|---|
| `T01.slots` Khe mở rộng web-shell chỉ được thêm (slots.lock.json) | core | có | 3 | PASS | `packages/web-shell/test/slots.test.mjs` | 7 ca: 7 qua · 0 trượt · 0 bỏ qua |
| `T01.module-sdk` Hợp đồng module-sdk (manifest, vòng đời) | core | có | 3 | PASS | `packages/platform/test/module-sdk.test.mjs` | 5 ca: 5 qua · 0 trượt · 0 bỏ qua |
| `T01.ranh-gioi` Ranh giới import / chủ sở hữu tệp (kiem-ranh-gioi --check --strict) | core | có | 3 | PASS | `node tools/kiem-ranh-gioi.mjs --check --strict` | mã thoát 0 |
| `T01.public-api` Bề mặt công khai của lõi: danh sách tên + chữ ký (docs/trust/be-mat-cong-khai.json) — mất · đổi chữ ký · app dùng mà chưa khai ⇒ không đạt (TE0-6) | core | có | 3 | FAIL | `node tools/be-mat.mjs --check` | mã thoát 1 — ✗ CHƯA KHAI platform/db/migrate#MigrationHooks — app dùng (open-ketoan) mà chưa có trong bề mặt / ✗ CHƯA KHAI contracts/index#PartnerInput — app dùng (open-ketoan) mà chưa có trong bề mặt / ✗ CHƯA KHAI contracts/index#ERROR_CODES — app dùng (open-ketoan) mà chưa có trong bề mặt |
| `T02.checksum` Migration đã áp không bị sửa (checksum), thứ tự, quay lui | core | có | 4 | PASS | `packages/platform/test/migrate.test.mjs` | 12 ca: 12 qua · 0 trượt · 0 bỏ qua |
| `T02.schema-snapshot` Ảnh chụp lược đồ theo từng mục (DB-01) | core | có | 3 | PASS | `packages/platform/test/schema-snapshot.test.mjs` | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `T02.luoc-do` Lệch lược đồ lõi ↔ app bị bắt theo định nghĩa (DB-02) | core | có | 3 | PASS | `packages/platform/test/kiem-luoc-do.test.mjs` | 2 ca: 2 qua · 0 trượt · 0 bỏ qua |
| `T02.money` Bất biến tiền (làm tròn một lần, cân Nợ / Có) | core | có | 3 | PASS | `packages/platform/test/money-invariants.test.mjs` | 6 ca: 6 qua · 0 trượt · 0 bỏ qua |
| `T02.lean-v0` DB Lean v0 (tĩnh): chỉ mục trùng / tiền tố thừa, khoá ngoại không chỉ mục, bảng không khoá chính, tenant_id NULL — trên CSDL chỉ có migration lõi (--strict: mọi phát hiện là không đạt) | core | có | 2 | PASS | `node tools/kiem-lean.mjs --strict` | mã thoát 0 |
| `T03.action-negative` Ca âm: vượt đơn vị, thu quyền, lách qua MCP, chèn SQL, khoá chống gửi lặp theo người | core | có | 5 | PASS | `packages/platform/test/action-negative.test.mjs` | 7 ca: 7 qua · 0 trượt · 0 bỏ qua |
| `T03.roles` Vai và quyền | core | có | 3 | PASS | `packages/platform/test/roles.test.mjs` | 3 ca: 3 qua · 0 trượt · 0 bỏ qua |
| `T03.bao-mat` Máy kiểm bảo mật (bí mật, đường nguy hiểm) | core | có | 4 | PASS | `node tools/kiem-bao-mat.mjs --check` | mã thoát 0 |
| `T04.vectors` Vector hợp đồng đồng bộ + định danh (chép từ bizcity-platform) | core | có | 5 | PASS | `packages/platform/test/sync-vectors.test.mjs` | 6 ca: 6 qua · 0 trượt · 0 bỏ qua |
| `T04.identity` Vector định danh | core | có | 2 | PASS | `packages/platform/test/identity-vectors.test.mjs` | 5 ca: 5 qua · 0 trượt · 0 bỏ qua |
| `T04.matrix-cake` Tương thích với open-cake: khớp tên import + khớp kiểu trên lõi đang sửa (tools/ma-tran-app.mjs --only cake) | core | có | 4 | WARN | `node tools/ma-tran-app.mjs --strict --only cake --cake ${OPENSILK_CAKE_DIR} --cake-ref origin/main` | nợ nâng cấp đã chấp nhận tới 2027-01-03 (open-cake ghim @bizcity/platform 0.7.4 + kysely 0.27; lõi 0.8 dùng kysely 0.28 — thay đổi phá vỡ đã công bố ở 0.8.0-beta.1 (chủ chốt 2026-12-05: nợ nâng cấp có hạn chót)) — mã thoát 1 · open-cake@6b5022fb5a — ── open-cake / khớp tên: 73 import · thiếu 0 / khớp kiểu: mốc 0 lỗi · trên lõi đang sửa 42 · MỚI 42 · hết 0 / KẾT LUẬN: KHÔNG ĐẠT  |
| `T04.matrix-ketoan` Tương thích với open-ketoan: khớp tên import + khớp kiểu trên lõi đang sửa (tools/ma-tran-app.mjs --only ketoan) | core | có | 4 | PASS | `node tools/ma-tran-app.mjs --strict --only ketoan --ketoan ${OPENSILK_KETOAN_DIR} --ketoan-ref origin/main` | mã thoát 0 · open-ketoan@4e24a9e8bb |
| `T05.restore` Diễn tập sao lưu → khôi phục, đối soát dữ liệu + lược đồ (TE0-5) | core | có | 6 | PASS | `packages/platform/test/dien-tap-khoi-phuc.test.mjs` | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `T05.rehearsal` Diễn tập nâng cấp có đo bất biến (sổ, danh mục, chứng từ) | core | có | 6 | PASS | `packages/platform/test/dien-tap.test.mjs` | 12 ca: 12 qua · 0 trượt · 0 bỏ qua |
| `T06.reconcile` Đối chiếu trục giữa hai bản cài | core | có | 4 | PASS | `packages/platform/test/sync-reconcile.test.mjs` | 6 ca: 6 qua · 0 trượt · 0 bỏ qua |
| `T06.inbox` Nhận một lần, không hiệu ứng nửa vời, chủ trục theo epoch | core | có | 4 | PASS | `packages/platform/test/sync-inbox.test.mjs` | 8 ca: 8 qua · 0 trượt · 0 bỏ qua |
| `T06.buckets` Đối chiếu theo vùng | core | có | 4 | PASS | `packages/platform/test/sync-buckets.test.mjs` | 7 ca: 7 qua · 0 trượt · 0 bỏ qua |
| `T07.status` Phép kiểm không chạy được ⇒ UNKNOWN / BLOCKED, không đọc như lỗi dữ liệu | core | có | 4 | PASS | `packages/platform/test/inspect-repair.test.mjs` (1 ca) | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `T07.inspect` Bàn soi: trùng / N+1 / chậm, gói truy vết có quét PII | core | có | 4 | PASS | `packages/platform/test/inspect.test.mjs` | 7 ca: 7 qua · 0 trượt · 0 bỏ qua |
| `T08.f1-loop` Vòng F1: phát hiện ⇒ kế hoạch ⇒ áp ⇒ kiểm lại độc lập | core | có | 3 | PASS | `packages/platform/test/inspect-repair.test.mjs` (1 ca) | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `T08.guards` Chặn trước khi áp (kế hoạch bị sửa, hết hạn, thiếu quyền, lỗi đã đổi) + mức rủi ro F0…F4 | core | có | 3 | PASS | `packages/platform/test/inspect-repair.test.mjs` (2 ca) | 2 ca: 2 qua · 0 trượt · 0 bỏ qua |
| `T09.ledger-check` Sổ lỗi đúng khuôn, mức phòng không vượt bằng chứng, sổ nợ không tăng | core | có | 4 | PASS | `node tools/kiem-loi-da-gap.mjs --check` | mã thoát 0 |
| `T09.ledger-tool` Bản ghi tri thức + vòng đời từ bằng chứng | core | có | 4 | PASS | `packages/platform/test/kiem-loi-da-gap.test.mjs` | 40 ca: 40 qua · 0 trượt · 0 bỏ qua |
| `A01.modules` Module thả vào: khám không ghi, cài khi người duyệt, tắt chặn mọi đường, mã bị sửa không nạp | app:personal-assets | có | 12 | PASS | `examples/personal-assets/test/modules.test.mjs` | 5 ca: 5 qua · 0 trượt · 0 bỏ qua |
| `A02.data` Dữ liệu thật: thêm / sửa / lưu trữ ghi PostgreSQL (đọc lại bằng kết nối mới), tổng chính xác bỏ dòng lưu trữ, cùng khoá chống gửi lặp ⇒ một dòng | app:personal-assets | có | 15 | PASS | `examples/personal-assets/test/personal-assets.test.mjs` (1 ca) | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `A03.isolation` Cô lập do máy chủ: không gian khác thấy 0 dòng, mã của không gian khác ⇒ 404, người xem ghi ⇒ 403, không khoá / khoá sai ⇒ 401, nút do máy chủ tính | app:personal-assets | có | 12 | PASS | `examples/personal-assets/test/personal-assets.test.mjs` (1 ca) | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `A04.matrix` App chạy trên bản lõi ĐÃ PHÁT HÀNH mới nhất (thẻ v*), không chỉ trên lõi đang sửa: test của app với OPENSILK_CORE trỏ worktree ở thẻ (tools/app-tren-ban-phat-hanh.mjs) | app:personal-assets | có | 15 | FAIL | `node tools/app-tren-ban-phat-hanh.mjs --app examples/personal-assets` | mã thoát 1 — app-tren-ban-phat-hanh: 8 tệp · 25 qua · 1 trượt · 0 bỏ qua trên v0.8.0-beta.7 / KẾT LUẬN: KHÔNG ĐẠT |
| `A06.continuity` Liên tục / chủ dữ liệu giữa các app | app:personal-assets | có | 12 | NOT_APPLICABLE | na | app không có trục đồng bộ hay dữ liệu dùng chung với app khác (không gọi core.sync.*) — chủ duyệt lý do 2026-12-05 |
| `A08.selffix` Sửa an toàn | app:personal-assets | có | 6 | NOT_APPLICABLE | na | app không khai recipe sửa; lỗi của app chuyển đúng chủ (F4), không giảm điểm theo §11.2 — chủ duyệt lý do 2026-12-05 |
| `A09.memory` Bài học của app có test chặn tái phát còn thật: mọi dòng "đã sửa" nhắc personal-assets đạt P ≥ 2 và tệp test được nêu còn trong repo | app:personal-assets | có | 8 | PASS | `node tools/kiem-loi-da-gap.mjs --app personal-assets` | mã thoát 0 |
| `A05.upgrade` Đổi thêm cột giữ dữ liệu cũ | app:personal-assets | có | 6 | PASS | `examples/personal-assets/test/upgrade.test.mjs` | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `A05.module-upgrade` Nâng module | app:personal-assets | có | 6 | PASS | `examples/personal-assets/test/module-upgrade.test.mjs` | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |
| `A07.doctor` doctor: lỗi kết nối / mật khẩu / CSDL thiếu nói rõ cách sửa | app:personal-assets | có | 4 | PASS | `examples/personal-assets/test/doctor.test.mjs` | 2 ca: 2 qua · 0 trượt · 0 bỏ qua |
| `A07.ready` Sẵn sàng nói thật (CSDL, lược đồ, RLS) và màn đúng khai báo đã duyệt | app:personal-assets | có | 4 | PASS | `examples/personal-assets/test/personal-assets.test.mjs` (1 ca) | 1 ca: 1 qua · 0 trượt · 0 bỏ qua |

## Thay đổi thước đo

- 0.1-draft (2026-12-04): Bản đầu: 9 trụ cột T01…T09 theo §11.2; phạm vi core + app:personal-assets; bằng chứng dùng lại test / máy kiểm sẵn có.
- 0.2-draft (2026-12-04): T04.matrix: từ "chưa có bằng chứng" sang máy kiểm thật tools/ma-tran-app.mjs (cần OPENSILK_KETOAN_DIR, OPENSILK_CAKE_DIR trỏ repo app trên máy đo; thiếu ⇒ SKIPPED). Không đổi trọng số.
- 0.3-draft (2026-12-05): Phạm vi app:personal-assets: thêm A02.data (DX-AT-04), A03.isolation (DX-AT-05), A07.ready (DX-AT-03; A07.doctor 8 → 4 trong trụ T07); A06 / A08 N/A có lý do (chủ duyệt 2026-12-05); A04 / A09 khai missing kèm lý do. Không đổi trọng số trụ cột.
- 0.4-draft (2026-12-05): Chính sách T04 (chủ duyệt 2026-12-05): T04.matrix tách T04.matrix-cake (nợ nâng cấp kysely 0.27 → 0.28 tới 2027-01-03, chỉ khi lỗi đúng hình: thiếu 0 export, ≤ 42 lỗi kiểu mới) + T04.matrix-ketoan (không nợ). A09.memory: máy kiểm kiem-loi-da-gap --app personal-assets. Không đổi trọng số trụ cột. Hai máy kiểm ma trận chạy --strict (không --strict thì lỗi kiểu mới chỉ báo, thoát 0 ⇒ PASS giả — L-165). T02.lean-100 (chưa có) ⇒ T02.lean-v0: tools/kiem-lean.mjs --strict (DB Lean v0 tĩnh); bản có tải (DB-08) để sau.
- 0.5-draft (2026-12-05): A04.matrix: từ "chưa có bằng chứng" sang tools/app-tren-ban-phat-hanh.mjs — test của app trên thẻ phát hành mới nhất (chủ duyệt theo đề xuất 2026-12-05). Không đổi trọng số.
- 0.6-draft (2026-12-05): T01.public-api: từ "chưa có bằng chứng" sang tools/be-mat.mjs --check — bề mặt công khai của lõi (hạt giống: import THẬT của examples + open-cake + open-ketoan) với chữ ký đọc từ .d.ts; MẤT / ĐỔI / CHƯA KHAI ⇒ không đạt. Không đổi trọng số.
