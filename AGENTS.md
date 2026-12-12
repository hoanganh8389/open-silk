# AGENTS.md — Open Silk (repo `open-silk`)

<!-- [2026-11-29 08:14 PM Johnny Chu - Chu Hoàng Anh] BRAND — Open Silk: sợi chỉ đỏ của dữ liệu doanh nghiệp (docs/BRAND.md) -->

<!-- [2026-11-27 11:20 PM Johnny Chu - Chu Hoàng Anh] C1 — luật cho người và agent làm trên mã lõi; R-PLAT-1…5 chép nguyên mã từ bizcity-platform (không đặt lại). -->

Đọc: [README](README.md) → [NC-003](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/research/NC-003-TACH-OPEN-CORE.md) (kế hoạch C0–C8) → [canon §2.2](https://github.com/hoanganh8389/open-hub/blob/main/docs/canon/BIZCITY-OPEN-CANON-v1.md) → [bản đồ chuẩn](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/README.md).

<!-- [2026-12-03 12:00 AM Johnny Chu - Chu Hoàng Anh] TAM-NHIN — chủ chốt ngôn ngữ: open-silk chuẩn tiếng Anh (quốc tế), open-ketoan tiếng Việt (bản địa) -->
## Ngôn ngữ (global vs local)

- **Open Silk là lõi quốc tế: tiếng Anh trước.** `README.md` và mọi chữ công khai mới (mô tả repo, release note, tài liệu cho dev) viết bằng tiếng Anh; bản tiếng Việt ở `README.vi.md`, hai bản liên kết qua lại và phải đổi cùng nhau.
- Tiêu đề README: `# Open Silk — Start with 90% done`, dòng dưới "One business document. One business application." / "Một tài liệu nghiệp vụ. Một ứng dụng doanh nghiệp."; câu 90% luôn kèm "design target, not a measured result" / "mục tiêu thiết kế, chưa phải kết quả đo".
- **open-ketoan (xây trên Open Silk) giữ tiếng Việt, bản địa.** Không chuyển tài liệu open-ketoan sang tiếng Anh.
- Tài liệu kỹ thuật cũ trong `docs/` còn tiếng Việt: giữ nguyên, thêm bản tiếng Anh dần; tên bảng, cột, biến vẫn tiếng Anh như cũ.

## Vị trí

**open-platform** (`bizcity-platform`: chuẩn + bộ kiểm) quy định → **Open Silk** (repo `open-silk`, repo này) hiện thực và phải qua bộ kiểm đó → app = open-core + module → **open-setup** cấp instance. Repo này **không** chứa chuẩn (đổi chuẩn ⇒ PR ở open-platform trước) và **không** chứa nghiệp vụ.

<!-- [2026-11-28 12:24 AM Johnny Chu - Chu Hoàng Anh] NC-004 — trụ cột xuyên doanh nghiệp, open-core bảo đảm (canon R-CANON-18) -->
## Trụ cột xuyên doanh nghiệp (lõi phải bảo đảm)

**Trụ cột xuyên doanh nghiệp (canon R-CANON-18, [NC-004](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/research/NC-004-TRU-COT-XUYEN-DOANH-NGHIEP.md)) — không app nào định nghĩa lại:**
- `qty` luôn quy về **đơn vị nhỏ nhất** (tỷ lệ 1); `unit` / `unitQty` / `unitRatio` chỉ để hiện; số lượng `numeric(18,4)`, tỷ lệ `(18,6)`, tiền `(18,2)`.
- `tenant ↔ blog_id` một-một; chuỗi nhiều cửa hàng = nhiều tenant; chi nhánh / kho / phòng ban là cây `branches` trong tenant.
- `contact_id` ↔ `partner.code` theo SPINE §4; `item_id` ULID bất biến.
- Chứng từ: `doc_ref` `<module>.<type>:<id>` + `version` + `content_hash`, bốn bảng, `document_links`, workflow YAML `<module>.<type>.workflow.yaml`; gửi đi với `Idempotency-Key = <doc_ref>@<version>` + `traceparent`.
- Vai quyền, cài đặt, meta / bản ghi mềm, tệp, API, MCP, **bốn bước kết nối open-hub** (`bizcity_hub_setup@1`), đệm, kiểm, bàn điều tra: dùng của lõi.
- **R-CORE-4** trụ nào app cần mà lõi chưa có ⇒ thêm ở lõi (bảng ở `migrations` lõi, kiểu ở `@bizcity/contracts`, action / `register*` ở `@bizcity/platform`) theo NC-004 §7; không để app tự dựng bản riêng.
- **R-CORE-5** đường `/api/v1/setup/*` và màn bốn bước (`@bizcity/web-shell`, `bizcity_hub_setup@1`) là của lõi — kế toán, HRM, cake, POS dùng chung, không app nào vẽ lại; app chỉ khai bước ② ③ ④ của mình. **Sẵn sàng = cả bốn bước Đạt.** <!-- [2026-11-28 02:36 PM Johnny Chu - Chu Hoàng Anh] NC-004 Q-PIL-8 — ready = bốn bước; bước ④ = lớp phân quyền khoanh phạm vi -->
- **R-CORE-7** <!-- [2026-11-28 06:44 PM Johnny Chu - Chu Hoàng Anh] R-CANON-19 — một chuẩn REST + JSON + React trên open-core --> Open Silk là **hạ tầng** của mọi app (canon R-CANON-19): REST từ `defineAction` / `defineListAction` ([`bizcity_list@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-LIST-v1.md) — `q`, `f.<cột>.<phép>`, `sort`, con trỏ, xuất csv / xlsx / json / ndjson), JSON chuẩn (`ListPage`, `ListQuery`), React ở `@bizcity/web-shell` (`ListScreen`, `useListQuery`, menu, bốn bước). Hiện thực phải qua vector `schema/list/` của open-platform.
- **R-CORE-8** <!-- [2026-11-28 09:21 PM Johnny Chu - Chu Hoàng Anh] PHASE-004 — R-CORE-8 (chủ 2026-11-28) --> **Core sở hữu hạ tầng chứng từ, app sở hữu loại chứng từ và nghiệp vụ.** Lõi quản lý `business_documents`, `document_versions`, `document_links`, `document_activities` và vòng đời chung; open-cake khai loại *Yêu cầu đặt hàng*, open-ketoan khai loại mua hàng, thanh toán… và **quy tắc ghi sổ**. Lõi **không** chứa logic ledger, costing, kho, công nợ, vai / vai ký kế toán: nghiệp vụ gọi qua **cổng** (`definePort` / `ctx.port`) hoặc **mở rộng khai báo** (kiểu bảng, thang cài đặt, vai ký, mã lỗi). Hai app trao đổi bằng định danh + sự kiện + chứng từ, không đọc CSDL của nhau. Chi tiết: [PHASE-004 · 30](docs/phases/PHASE-004-CORE-DOC-LAP/30-RANH-GIOI-CORE.md).
- **R-CORE-9** <!-- [2026-11-29 12:26 AM Johnny Chu - Chu Hoàng Anh] ADR-0001 --> **Danh mục: lõi giữ khung, kế toán giữ dữ liệu** ([ADR-0001](docs/adr/ADR-0001-ranh-gioi-master-data.md)). Lõi có hợp đồng định danh (`item_id` ULID, mã có phiên bản, ĐVT nhỏ nhất, `EntityRef`), bất biến MD-1…MD-5 và cổng `masterdata`; **không** tạo bảng danh mục, không đọc `branches` / `warehouses` / `items` bằng SQL. open-ketoan là chủ (bảng, luật SKU, cây đơn vị, kho, phân kho); app khác giữ bản chiếu theo `item_id`, đề xuất = chứng từ `catalog.proposal`.
- **R-CORE-10** <!-- [2026-11-29 01:19 AM Johnny Chu - Chu Hoàng Anh] S005-BX-3 — chủ 2026-11-29, PHASE-005 · 95, bizcity_core_first@1 --> **Lõi trước — bánh xe đóng góp.** Tối ưu app (open-ketoan, open-cake, open-kiot…) đồng thời hoàn thiện lõi: thứ phổ thông tra lõi trước khi viết; chưa có ⇒ đường A (vào lõi) / B (`core-candidate`) / C (nghiệp vụ) ghi ở ô "Lõi hay app?" của PR; lõi rút ứng viên lên (test, release, ghi app nguồn) và app xoá bản trùng. Ở chính repo này: PR rút có nhãn `rut-len-loi`, duyệt ≤ 1 ngày làm việc; CHANGELOG ghi mục "Đến từ app". Khối chung ở cuối tệp.
- **R-CORE-6** bước ④ Guru = **lớp phân quyền ở giữa**: app khai chiều phạm vi (`registerAgentScope`: twin-brain `vault`, open-ketoan `module[]` + vai / chi nhánh / kho, open-cake tài khoản kênh, POS cửa hàng); lõi lưu phạm vi đã chọn và MCP chỉ mở tool trong phạm vi đó, giao với quyền vai của người dùng.
- Thang phạm vi cài đặt: `install → site → tenant → branch → user` + bậc app khai (`registerSettingScopes`); `doc_ref` theo spine 1.2; nhân viên tạm ở `user_meta` (trục `employee` ghi nợ).

## Luật

- **Lane** <!-- [2026-11-29 12:29 AM Johnny Chu - Chu Hoàng Anh] LANES --> Open Silk có hai lane làm song song: **R** (ranh giới + tương thích open-ketoan) và **T** (ba trụ cột Danh mục · Chứng từ · Đồng bộ). Trước khi nhận việc đọc [docs/phases/LANES.md](docs/phases/LANES.md) (ai làm gì, luật sửa tệp chung, bàn giao) và giữ chỗ ở [docs/phases/CLAIMS.md](docs/phases/CLAIMS.md) (việc, số migration, số ADR, số R-CORE).

- **R-PLAT-1** không import gói nghiệp vụ (`@ketoan/*`, `@open-ketoan/*`, `@cake/*`, `@open-cake/*`); không chuỗi nghiệp vụ cứng (`ketoan`, `crm`, `kt_`, `cake_`) — đọc từ `PlatformConfig` / cấu hình app. `tools/kiem-khung.mjs` chặn.
- **R-PLAT-2** app gắn nghiệp vụ qua cổng đăng ký (`register*`, migration `sources` + `hooks`, `AppDatabase` gộp khai báo).
- **R-PLAT-3** thêm vào lõi chỉ khi ≥ 2 app cần hoặc là hạ tầng chung theo canon; ADR ở `docs/adr/`.
- **R-PLAT-4** mọi thay đổi: dấu R-SIG `[YYYY-MM-DD HH:MM AM/PM Johnny Chu - Chu Hoàng Anh] <CODE> — …` theo giờ máy thật (**không** tên agent / model), mức K0–K3, CHANGELOG, test ma trận app đang dùng (open-cake; open-ketoan từ C6).
- **R-PLAT-5** không thêm phụ thuộc khi chưa có lý do trong ADR.
- **R-PLAT-6** <!-- [2026-11-30 11:25 PM Johnny Chu - Chu Hoàng Anh] R-PLAT-6 — chủ chốt: luôn tìm state machine ngầm và làm tường minh --> **Tìm hết state machine ngầm và làm chúng tường minh** — đây là cách tìm lỗi chính. Trước khi sửa / thêm mã, liệt kê mọi cột / cờ / biến có ≥ 2 giá trị đổi theo thời gian (trạng thái chứng từ, `deleted` / `archived_at`, `version`, `epoch`, `data_authority.state`, con trỏ feed, khoá idempotency, khoá giữ chỗ giao nhận…). Với mỗi cái: viết tập trạng thái, bước chuyển hợp lệ, ai được chuyển, bất biến; luật chuyển là **hàm thuần có vector** (vd `decideTransition`, `decideApply`), không rải `if` ở nhiều nơi. Trục nhiều bên cùng ghi (chủ dữ liệu, đồng bộ, giao nhận) có mô hình TLA+ ở `docs/models/` và bộ duyệt mọi trạng thái tới được `tools/kiem-mo-hinh.mjs` trong `pnpm test`. Lỗi tìm thấy ⇒ một dòng ở [docs/LOI-DA-GAP.md](docs/LOI-DA-GAP.md) + một test chặn tái phát.
- **R-CORE-1** một số phiên bản cho mọi `packages/*/package.json` (Q-CORE-4); `tools/kiem-khung.mjs` chặn lệch.
- **R-CORE-2** đường con công khai đang được app dùng (`db/client`, `core/actions`, `core/auth`, `core/errors`, `db/module-db`…) giữ nguyên tới 1.0; đổi ⇒ tệp chuyển tiếp một bản + CHANGELOG.
- **R-CORE-3** migration lõi ở `migrations/core/`, theo dõi có cột `source`; không giả định dãy số của app.
- Chỉ qua PR; không đẩy thẳng `main` khi đã có mã. Không ghi attribution AI vào commit / PR.

## Trước khi xong việc

```bash
pnpm install
pnpm test                                                     # kiem-khung + test các gói
node ../bizcity-platform/tools/standard-check.mjs --repo .    # bộ kiểm của open-platform
pnpm run ma-tran -- --ketoan ../open-ketoan --cake ../open-cake   # ma trận app (S001-1): đổi mã lõi ⇒ báo lỗi MỚI ở open-ketoan / open-cake (R-PLAT-4)
```

<!-- [2026-12-10 10:01 PM Johnny Chu - Chu Hoàng Anh] LCQ-03 — khối "Lõi trước" thêm mục 5 "Thư viện trước" (bizcity_code_quality@1 §10), đồng bộ bằng bizcity-platform/tools/agents-block.mjs -->
<!-- [2026-12-10 11:52 PM Johnny Chu - Chu Hoàng Anh] LCQ-03 — mục 5 "Thư viện trước" trỏ lệnh tra `symbol-inventory find` (theo bản ghim), trang bizcity.vn/developers/ và skill library-first; đồng bộ bằng bizcity-platform/tools/agents-block.mjs -->
<!-- bizcity:loi-truoc@1 — khối chung do bizcity-platform phát (bizcity_core_first@1 1.3, bizcity_capability_learning@1, bizcity_code_quality@1 §10). Sửa ở bizcity-platform/templates/loi-truoc/AGENTS-khoi.md; đồng bộ vào repo bằng `node ../bizcity-platform/tools/agents-block.mjs --repo . --write` (không sửa tay trong khối); SC-STD-4 kiểm dấu này. -->
## Lõi trước — bánh xe đóng góp

Làm app thì lõi lớn lên: tối ưu open-ketoan, open-cake, open-kiot… là đồng thời hoàn thiện lõi **open-silk** (tên cũ open-core); app làm sau hưởng toàn bộ thành quả.

```text
① App phát triển (nghiệp vụ mới) ─► ② Phát hiện năng lực chung ─► ③ Rút lên lõi (test · release) ─► ④ App dùng lại, xoá bản trùng ─┐
        ▲                                                                                                                      │
        └──────────────────────────────── app sau viết ít hơn ◄────────────────────────────────────────────────────────────────┘
```

1. **Trước khi viết thứ phổ thông** (danh sách, form, nhập / xuất, cài đặt, meta, quyền, chứng từ, sự kiện, đồng bộ, thông báo, báo cáo, CLI…): tra lõi, ca học năng lực và sổ lỗi — `node open-silk/tools/tim-loi.mjs <từ khoá>` (action, export + đường import, CHANGELOG; gõ tiếng Việt được), ca ở `bizcity-platform/docs/learning/cases/`, bài học ở `open-silk/docs/LOI-DA-GAP.md`; ứng viên đã dò ở `open-silk/docs/scoreboard/UNG-VIEN-LOI.md`. (`bizcity doctor --tim` sẽ gói `tim-loi` khi có gói CLI lõi.) Lõi có ⇒ **dùng**, không viết lại.
2. **Lõi chưa có ⇒ chọn đúng một đường**, ghi vào ô **"Lõi hay app?"** của mẫu PR:
   - **A — đề xuất vào lõi:** *năng lực* mới khi ≥ 2 app cần, hoặc hạ tầng chung; *bất biến / enforcement* trong vùng tin cậy khi có ADR trả lời đủ bảy câu Core Admission (LDT §3.1), dù mới một app phát hiện. A là **đề xuất**: chỉ sửa lõi khi ca đã được duyệt; mở PR ở open-silk (nhãn `rut-len-loi`), app dùng chế độ `core-dev` (`bizcity dev link-core`) trong lúc chờ bản phát hành.
   - **B — ứng viên lõi:** mới một app cần nhưng rõ là phổ thông ⇒ viết trong `src/core-candidate/`, đầu tệp `@bizcity-core-candidate <mô tả>`, không chuỗi nghiệp vụ cứng — để rút lên được nguyên tệp.
   - **C — nghiệp vụ:** chỉ app này có nghĩa ⇒ viết ở app như thường.
3. **Ghi lại để app sau không phải làm lại** (sổ học năng lực; lõi dò ứng viên bằng `open-silk/tools/ung-vien-loi.mjs`):
   - PR chọn A / B / C hoặc chạm thư mục lõi ⇒ điền đủ các dòng CLL trong ô "Lõi hay app?" của mẫu PR (đã tra gì, lõi có đổi không — `yes` / `no` / `unknown`, không đoán `no`); repo đã có biên nhận work item thì ghi thêm mảnh `capability_learning`.
   - Gặp **tín hiệu học** — làm trùng thứ đã có, không tìm ra năng lực, thiếu nền tảng / điểm mở rộng, nghiệp vụ dùng chung, cách làm đáng dùng lại (kể cả khi việc thành công), thiếu kiểm chứng, cần sửa lõi ⇒ ghi một quan sát `docs/learning/obs-<NNNN>.json` theo schema `bizcity-platform/schema/capability-learning/`.
   - **Không** ghi cho thao tác nhỏ; sửa lỗi thuần đi sổ lỗi (Failure Ledger), có cả hai thì liên kết. Agent **không** tự phân loại chính thức, không tự duyệt, không tự cấp mã ca, không giả bằng chứng (SKIP / UNKNOWN không phải PASS).
4. **Rút lên lõi** có test chạy thật, CHANGELOG lõi ghi app nguồn ⇒ **app xoá bản riêng** khi lên bản lõi kế tiếp (codemod `open-silk/tools/doi-nguon/` nếu đổi đường import), ghi tệp đã xoá vào dòng "Dùng lại / dọn bản trùng" của PR.
5. **Thư viện trước — mỗi PR làm thư viện giàu thêm** (`bizcity_code_quality@1` §10; bizcity-platform PHASE-005 · 30):
   - **Việc nghiệp vụ mới (app mới hoặc lát mới): BUSINESS-SPEC → CAPABILITY-MAP trước code.** Người nghiệp vụ ghi docs/BUSINESS-SPEC.md bằng ví dụ có số; agent lập docs/CAPABILITY-MAP.md (repo chưa có hai tệp này ⇒ tạo từ bộ mẫu Starter khi làm việc nghiệp vụ mới đầu tiên): mỗi năng lực một dòng — câu tra VI / EN, bản lõi ghim, kết quả, quyết định REUSE / ADAPT / A / B / C, lý do; không còn dòng "chưa quyết" khi mở PR code. Tra theo ý định đúng bản ghim: `node ../bizcity-platform/tools/library-agent.mjs search "<ý định>" --release <bản ghim>`; báo `INDEX_STALE` ⇒ kiểm source tại tag, không dùng kết quả bản cũ; tra trượt ⇒ ghi câu tra để đưa vào ca đánh giá của thư viện. Bộ mẫu: `bizcity-platform/templates/business-app-starter/` (kit: `node tools/opensilk.mjs starter`). <!-- [2026-12-11 11:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — BAS-07: Starter vào khối chung cho mọi repo -->
   - **Bằng chứng nghiệm thu ghi bằng Evidence Ledger của lõi:** `npx bizcity-evidence run --kind acceptance -- <lệnh test>` (`@bizcity/testing`, ADR-0016) — không tự viết bộ ghi lượt; run_id dán vào ACCEPTANCE / PR. <!-- [2026-12-11 11:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-006 — BAS-07: pilot đã lỡ viết trùng (obs-0004) -->
   - **Tra trước khi viết** symbol dùng lại được (hàm, kiểu, action, sự kiện, hook, component): tra theo **phiên bản lõi đang ghim** (không phải bản mới nhất), bằng tên, từ đồng nghĩa Việt / Anh và năng lực — vd "mã serial", "định danh từng chiếc", "IMEI". Lệnh: `node ../bizcity-platform/tools/symbol-inventory.mjs find "<từ khoá>" --repo open-silk --release <bản ghim>` (thư viện công khai, so không dấu; trang đọc: bizcity.vn/developers/; skill `library-first`). Ghi câu tra, kết quả, quyết định (dùng lại / mở rộng / mới A · B · C) vào dòng **"Tra thư viện"** của mẫu PR. Không thấy ≠ không có: ghi phạm vi đã tra (thư viện chỉ có API công khai — tra thêm `git grep` lõi ở đúng tag). **Dán biên nhận vào PR:** `node ../bizcity-platform/tools/library-agent.mjs search "<ý định>" --release <bản ghim> --receipt` in một dòng chạy lại được; dán vào mục "Tra thư viện", kể cả khi ra `NOT_FOUND`. Câu tra nêu ý định, không chứa dữ liệu khách. <!-- [2026-12-12 04:46 PM Johnny Chu - Chu Hoàng Anh] MAT-07b — đợt thử biên nhận, chỉ nhắc (Q-MAT-3) -->
   - **Mã và tri thức cùng một PR:** symbol mới hoặc đổi hợp đồng ⇒ TSDoc / JSDoc nói trách nhiệm, vai trò (16 nhóm FND … ADP), đầu vào / đầu ra / lỗi / tác động (đọc, ghi, sự kiện, I/O); đổi hành vi ⇒ ghi lý do và mức tương thích. Không chép tài liệu máy sinh về mã nguồn; không tách hàm vụn để đẹp số.
   - **Giữ lịch sử, ghi công thật:** đổi tên / dời / gộp / tách ⇒ ghi ánh xạ cũ → mới trong PR; không xoá export gọi động chỉ vì không thấy nơi gọi. Công lao theo bằng chứng (PR, review, đặc tả nghiệp vụ, test, oracle) — người góp nghiệp vụ không viết mã vẫn được ghi; không suy tác giả từ `git blame`; **không** ghi tên agent / model ở bất cứ đâu (R-NO-AI-ATTRIBUTION, R-SIG).
   - **Chưa biết thì ghi `UNKNOWN`** — không bịa phiên bản, tác giả, test, "API công khai" hay bất biến nghiệp vụ. Không lộ dữ liệu khách, email, bí mật.
   - Repo có `bizcity.code-quality.json` ⇒ trước PR chạy `node ../bizcity-platform/tools/code-quality-check.mjs check --repo .`; nợ mới / nợ tăng không qua (R-STD-LCQ-1, 2).

Sổ học năng lực chỉ áp cho repo dùng lõi open-silk. App PHP / WordPress (plugin `bizcity-*`): "lõi" = hợp đồng + vector chung ở bizcity-platform và PHP SDK chung; cùng bốn bước, không ghi CLL.
Giữ chỗ việc ở lõi: `open-silk/docs/phases/CLAIMS.md` · chia lane: `open-silk/docs/phases/LANES.md` · chuẩn: [`bizcity_core_first@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-CORE-FIRST-v1.md) · [`bizcity_capability_learning@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-CAPABILITY-LEARNING-v1.md).
<!-- /bizcity:loi-truoc -->
