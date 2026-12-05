<!-- [2026-12-05 06:16 PM Johnny Chu - Chu Hoàng Anh] DT-UI-0 — chốt thiết kế Dual Trust UI trong View Framework: chủ duyệt mockup t01–t10 và đồng ý hai đề xuất LDT §16.2 (2026-12-05: "đồng ý và duyệt mockup"). PR tài liệu này đi trước PR mã (đụng thư viện dùng chung web-shell). -->
# Dual Trust UI trong View Framework

Chuẩn gốc: [Dual Trust UI](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/canon/DUAL-TRUST-UI-STANDARD.md) (DTUI-01..14) và [Lean Dual Trust](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/canon/LEAN-DUAL-TRUST-CANON.md) ở bizcity-platform. Tài liệu này chốt **cách làm trong open-silk**: chỗ đặt mã, hợp đồng dữ liệu, thứ tự làm. Chưa có dòng mã nào.

## 1. Mockup đã duyệt (chủ duyệt 2026-12-05)

Nguồn: `mockup-src/dual-trust/*.dc.html`. Ảnh chụp bằng Edge headless: `mockup-shots/t01…t10-*.png`. Tất cả là **mockup**, dữ liệu demo: số 9 tài sản và 131.120.000 đ lấy từ ảnh chụp app mẫu, chỉ để minh hoạ.

| Ảnh | Màn | Hồ sơ |
|---|---|---|
| [t01](mockup-shots/t01-tong-quan-ca-nhan.png) | Tổng quan tài sản cá nhân: nút Tin cậy gọn, thẻ số liệu có nguồn | Personal |
| [t02](mockup-shots/t02-ngan-bang-chung.png) | Ngăn bằng chứng của một số liệu | Personal |
| [t03](mockup-shots/t03-trung-tam-tin-cay.png) | Trung tâm tin cậy: lớp Kỹ thuật + lớp Nghiệp vụ, chọn phạm vi kế toán | Personal |
| [t04](mockup-shots/t04-xem-truoc-thao-tac.png) | Xem trước thao tác (dry-run), không bút toán giả | Personal |
| [t05](mockup-shots/t05-bien-nhan-thiet-lap.png) | Biên nhận thiết lập | Personal |
| [t06](mockup-shots/t06-loi-chua-kiem-chung.png) | Thất bại, quá hạn, không quyền, mất kết nối, thiếu phép kiểm | Personal |
| [t07](mockup-shots/t07-dien-thoai.png) | Di động 390 px | Personal |
| [t08](mockup-shots/t08-quan-an-business.png) | Quán ăn có kế toán (fixture) — tái dùng thành phần | Business |
| [t09](mockup-shots/t09-chuoi-enterprise.png) | Chuỗi đa chi nhánh: chọn chi nhánh / sổ, tab, Ctrl K | Enterprise |
| [t10](mockup-shots/t10-trinh-thiet-lap.png) | Trình thiết lập chung, bước chọn quy mô | mọi hồ sơ |

Duyệt mockup **không phải** duyệt phát hành (DTUI §8).

## 2. Hiện trạng (P0, chỉ đọc mã, commit `6fbe219`)

- web-shell đã có: màn theo metadata (`components.tsx`), `DashboardScreen` + thẻ KPI (`dashboard.tsx`), slot (`slots.tsx`, có `shell:header:trailing`), `Sheet` (`ui-kit.tsx`), inspector, footer phiên bản.
- web-shell **chưa có**: khung app (mỗi app tự vẽ, vd `examples/personal-assets/web/pa.mjs`), hồ sơ giao diện, mọi thành phần tin cậy. Thẻ dashboard không mang nguồn.
- Nguồn thật cho trạng thái đã có ở lõi: health / ready (app tự viết; lõi làm ở UAR-01, TE0-7), `core.module.list` (health / enabled), registry chẩn đoán `system/diagnostics.ts`, biên nhận ghi `{evidenceId, hash, at}` (`core/audit.ts`), dry-run `?dryRun=1` (`core/actions.ts`), `modules.lock.json`, `approval.json`, `bizcity.template.lock.json`.
- open-ketoan `apps/web` có App Shell đầy đủ (SideNav, ModuleBar, TabWorkspace, MenuSearch Ctrl K): dùng làm **mẫu hành vi**, không chép mã (khác stack).

## 3. Quyết định

| Mã | Quyết định |
|---|---|
| D-DT-1 | **Không gói mới.** Thành phần đặt trong `packages/web-shell/src/trust/` và `packages/web-shell/src/shell/`, xuất qua cổng web-shell hiện có. |
| D-DT-2 | **`TrustStatus` bảy trạng thái** (DTUI §7): `verified`, `failed`, `not_verified`, `stale`, `not_applicable`, `unavailable`, `not_authorized`. Nhãn tiếng Việt: Đã kiểm chứng, Thất bại, Chưa kiểm chứng, Quá hạn, Không áp dụng, Không có nguồn, Không có quyền. Luôn có chữ + biểu tượng, không chỉ màu. Màu xanh **chỉ** cho `verified`. |
| D-DT-3 | **`verified` chỉ khi** phép kiểm có `evidence_ref`, `observed_at`, và chưa quá `expires_at`. Thiếu một trong ba ⇒ `not_verified` / `stale`. Hàm suy trạng thái nằm ở một chỗ, có test; thành phần UI không tự suy. |
| D-DT-4 | **Gộp không dùng phần trăm.** Một cổng bắt buộc `failed` ⇒ lớp đó `failed`. Thiếu phép kiểm bắt buộc ⇒ `not_verified`. Mất nguồn ⇒ `unavailable`, không giữ kết quả xanh cũ. |
| D-DT-5 | **Nguồn trạng thái ở máy chủ**, đọc theo quyền (DTUI-07): một action chỉ đọc `core.trust.summary` trả danh sách `TrustCheck {check_id, layer: technical\|business, subject, required, outcome, observed_at, expires_at, evidence_ref, reason_code, next_action}` dựng từ các nguồn ở §2. Cùng action cho MCP (DTUI-13), `ai: 'allow'` chỉ đọc. Đây là action lõi mới ⇒ thuộc lane T, làm sau khi UAR-01 có health / ready lõi. |
| D-DT-6 | **Thẻ số liệu có nguồn**: thẻ KPI nhận thêm `evidence?: {semantic, source, calc?, status?}`. Không khai ⇒ thẻ vẫn hiện số, nhãn Chưa kiểm chứng. Trạng thái lấy từ `core.trust.summary`, app không tự đặt. |
| D-DT-7 | **Phạm vi kế toán**: `accounting_applicability: required \| conditional \| not_applicable \| undetermined` trong khai báo app; mặc định `undetermined`. `bizcity.template.json` là schema đóng ⇒ thêm trường cần sửa chuẩn `bizcity_template@1` ở bizcity-platform trước. |
| D-DT-8 | **Hồ sơ giao diện** `ui.profile: personal \| business \| enterprise`, tách khỏi `runner.profile` của UAR (hồ sơ chạy). Personal: menu gọn, không tab, không chi nhánh. Business: nhóm menu, thao tác nhanh theo năng lực. Enterprise: thêm chọn chi nhánh / sổ, tab, Ctrl K. |
| D-DT-9 | **Xem trước thao tác** chỉ cho action có dry-run; action không có dry-run thì không hiện nút xem trước và nói rõ. Máy chủ kiểm lại khi xác nhận. Không vẽ bút toán khi app không kết nối Open-Kế toán. |
| D-DT-10 | **Biên nhận thiết lập** đọc `modules.lock.json`, `approval.json`, `bizcity.template.lock.json` qua một action chỉ đọc; không tự sinh mã duyệt. |

## 4. Thứ tự làm (mỗi bước một PR)

1. **DT-UI-1** (lane I): `trust/status.ts` (D-DT-2…4, test bảng trạng thái + "False Verified State = 0"), `AppTrustEntry`, `TrustCenter` trên `Sheet`, thẻ KPI nhận `evidence` (D-DT-6). Nguồn tạm: health / ready + `core.module.list` qua action đã có; chưa có `core.trust.summary` thì mọi phép kiểm hiện `not_verified`, không xanh. Gắn vào `examples/personal-assets`; chụp so t01, t03, t06.
2. **DT-UI-2** (lane T): action `core.trust.summary` (D-DT-5) + test quyền / tách không gian.
3. **DT-UI-3**: ngăn bằng chứng (t02), biên nhận thiết lập (t05).
4. **DT-UI-4**: khung app dùng chung + hồ sơ (D-DT-8); app thứ hai (`templates/minimal-app`) dùng lại, không chép (t08, chứng minh tái dùng).
5. **DT-UI-5**: xem trước thao tác (t04); hồ sơ Enterprise (t09); trình thiết lập (t10).

Mỗi bước: test thành phần + test hợp đồng máy chủ, ảnh chụp **thật** tách riêng ảnh mockup (`that-*.png`), ghi chỉ số vào bảng chỉ số (bản đồ ở bizcity-platform `docs/standard/metrics/LEAN-DUAL-TRUST-SCOREBOARD-MAP.md`).

## 5. Không làm

- Không framework UI thứ hai, không dịch vụ tin cậy riêng, không gói mới.
- Không dấu xanh tự khai, không điểm tin cậy phần trăm.
- Không đưa ngữ nghĩa kế toán (định khoản, PostingGate) vào web-shell: phần đó ở open-ketoan.
- Không chuyển App Shell của open-ketoan trong đợt này (đợt riêng theo ADR-0024 của open-ketoan).

## 6. DT-UI-1 đã làm (2026-12-05)

<!-- [2026-12-05 07:14 PM Johnny Chu - Chu Hoàng Anh] DT-UI-1 — thành phần tin cậy trong web-shell + gắn personal-assets; ảnh chụp thật tách khỏi mockup. -->

| Phần | Tệp |
|---|---|
| Mô hình trạng thái thuần (D-DT-2…4), bộ chuyển `/health/ready` | `packages/web-shell/src/trust-model.ts` |
| `TrustBadge`, `AppTrustEntry`, `TrustCenter`, `TrustPanel` (trên `Sheet`), `useTrustChecks` | `packages/web-shell/src/trust.tsx`, `trust-css.tsx` |
| Thẻ số có nguồn (D-DT-6): `KpiCard.evidence`, `DashboardScreen.trust` | `packages/web-shell/src/dashboard.tsx` |
| Chữ vi / en (khoá `trust.*`) | `packages/web-shell/src/shell-messages.ts` |
| Gắn app tham chiếu: nút Tin cậy, `?trust=1` mở thẳng Trung tâm tin cậy, nguồn `/health/ready`; phạm vi kế toán `undetermined` | `examples/personal-assets/web/pa.mjs`, `cards.mjs`, `web/app.css` |
| Test (không CSDL): bảng trạng thái, **False Verified State = 0** trên mọi tổ hợp trường, gộp, phạm vi kế toán, render | `packages/web-shell/test/trust.test.mjs` |

**Ảnh chụp thật** (app chạy trên CSDL thử dùng một lần, Edge headless, dữ liệu mẫu của app: 7 tài sản): [that-t01](mockup-shots/that-t01-tong-quan-tin-cay.png), [that-t03](mockup-shots/that-t03-trung-tam-tin-cay.png), [that-t07](mockup-shots/that-t07-dien-thoai.png); bản xem thử không có máy chủ thật ⇒ "Không có nguồn": [that-t06](mockup-shots/that-t06-khong-co-nguon.png). Mọi phép kiểm đang là **Chưa kiểm chứng**: `/health/ready` là quan sát tức thời, chưa có biên nhận lưu lại — đúng D-DT-3, không xanh.

**Lệch so với chốt, ghi rõ:**
- D-DT-6 nói thẻ không khai nguồn cũng hiện "Chưa kiểm chứng". Bản này chỉ hiện dòng nguồn cho thẻ **có** `evidence`, để không đổi giao diện các app khác đang dùng `DashboardScreen`. Bật mặc định cho mọi thẻ số: đợt sau, khi chủ duyệt.
- D-DT-1 nói thư mục `src/trust/`; bản này đặt tệp phẳng `trust-model.ts`, `trust.tsx`, `trust-css.tsx` theo quy ước sẵn có của web-shell (mỗi tệp một đường xuất `@bizcity/web-shell/<tên>`, như `dashboard` / `dashboard-css`).
- Dải môi trường "APP CHẠY THẬT · DEMO" của personal-assets đổi từ nền xanh sang nền trung tính: xanh chỉ dành cho "Đã kiểm chứng" (DTUI §3).

**Còn lại:** DT-UI-2 (`core.trust.summary` ở máy chủ, lane T, sau UAR-01), DT-UI-3…5 như §4.

## 7. DT-UI-2 đã làm (2026-12-05)

<!-- [2026-12-05 07:36 PM Johnny Chu - Chu Hoàng Anh] DT-UI-2 — core.trust.summary (D-DT-5) và kết quả đầu tiên trên app thật. -->

`packages/platform/src/core/trust-summary.ts`: action chỉ đọc `core.trust.summary` cho Trung tâm tin cậy. Nó chạy các phép kiểm kỹ thuật **có sẵn** của lõi (chẩn đoán L1 / L3, sức khoẻ module), **lưu lượt** vào nhật ký vận hành và trả từng phép kiểm kèm mã bằng chứng `trust-run:<id>`. Chi tiết và lý do từng quyết định: CHANGELOG.

**Kết quả đầu tiên trên personal-assets** (ảnh thật [that-dt2-trung-tam-tin-cay](mockup-shots/that-dt2-trung-tam-tin-cay.png), [that-dt2-tong-quan](mockup-shots/that-dt2-tong-quan.png)): ba phép kiểm đạt và có biên nhận lần đầu hiện **Đã kiểm chứng** (CSDL ghi được, chuỗi băm bằng chứng, tách đơn vị bằng RLS); các phép không có dữ liệu để xét hiện **Chưa kiểm chứng**; hai phép kiểm migration hiện **Không có nguồn** nên cả lớp kỹ thuật là **Không có nguồn**, không xanh. Lý do thật: **L-169** (chẩn đoán migration của lõi không biết nguồn migration của app). Màn đang nói đúng điều hệ thống biết, kể cả khi điều đó chưa đẹp.

**Quyết định thêm so với bản chốt:**
- Phép kiểm "không có gì để xét" (R-DIAG-7: rỗng ≠ đạt) **không bắt buộc**: không tạo xanh, cũng không chặn cả lớp.
- Mã bằng chứng chỉ có khi lượt lưu được. Lưu lỗi ⇒ trả kết quả nhưng không mã ⇒ web-shell không bao giờ hiện xanh.
- Chữ trả ra che đường dẫn máy chủ và chuỗi kết nối (một đường dẫn tuyệt đối đã lọt ra ở lần chụp đầu; test khoá lại).

**Chưa có:** lớp **nghiệp vụ** (kế toán) — không thuộc lõi, repo có kế toán gắn thêm phép kiểm lớp `business`; sửa gốc L-169; ngăn bằng chứng đọc `runId` (DT-UI-3); chỉ số "Time to Evidence" chưa đo.

## 8. L-169 và L-170: để lớp kỹ thuật xanh thật (2026-12-06)

<!-- [2026-12-06 03:25 AM Johnny Chu - Chu Hoàng Anh] L-169 — sửa gốc hai điều khiến Trung tâm tin cậy không thể xanh trên app thật. -->

Kết quả ở §7 cho thấy hai lý do thật khiến lớp kỹ thuật không đạt, cả hai đã sửa; ảnh thật sau khi sửa: [that-l169-trung-tam-tin-cay](mockup-shots/that-l169-trung-tam-tin-cay.png), [that-l169-tong-quan](mockup-shots/that-l169-tong-quan.png).

- **L-169** — chẩn đoán migration của lõi không biết nguồn migration của app. App tự viết (không dùng `createServer`) **phải gọi `registerMigrationSources(sources)`** với đúng danh sách nguồn mà nó đưa cho `runMigrations`, nếu không hai phép kiểm L1 sẽ báo "không chạy được".
- **L-170** — web-shell so giờ quan sát (máy chủ) với đồng hồ máy khách nên lệch giờ làm lượt vừa tạo không xanh. Phản hồi nay có `serverTime`; app đưa nó cho `useTrustChecks` (xem `examples/personal-assets/web/pa.mjs`).

**Hiện trạng trên personal-assets:** lớp **Kỹ thuật = Đã kiểm chứng** (năm phép kiểm bắt buộc có biên nhận: CSDL ghi được, chuỗi băm bằng chứng, hai phép migration, tách đơn vị bằng RLS). Các phép không có gì để xét và phân hệ Bảo hiểm (không khai phép kiểm sức khoẻ) hiện **Chưa kiểm chứng**, không bắt buộc. Lớp **Nghiệp vụ** vẫn **Chưa kiểm chứng** (phạm vi kế toán chưa xác định) nên nút chung **vẫn "Chưa kiểm chứng"**: đúng, vì đây mới là một nửa của Dual Trust.

## 9. DT-UI-3 đã làm (2026-12-06): ngăn bằng chứng và biên nhận

<!-- [2026-12-06 05:40 AM Johnny Chu - Chu Hoàng Anh] DT-UI-3 — mockup t02 chủ duyệt 2026-12-05, dựng trên dữ liệu thật của personal-assets. -->

| Phần | Tệp |
|---|---|
| Mô hình thuần: khuôn mã bằng chứng, trạng thái thẻ số, dữ kiện ngăn bằng chứng, biên nhận | `packages/web-shell/src/evidence-model.ts` |
| `EvidenceDrawer` (một thẻ số), `RunReceiptDrawer` / `RunReceiptBody` (một lượt kiểm) | `packages/web-shell/src/evidence.tsx` |
| Nối vào thẻ số và Trung tâm tin cậy | `dashboard.tsx`, `trust.tsx`, `trust-css.tsx`, `shell-messages.ts` |
| App tham chiếu: cách tính của hai thẻ, nối hai ngăn | `examples/personal-assets/{cards.mjs,web/pa.mjs}` |
| Test (không CSDL) | `packages/web-shell/test/evidence.test.mjs` |

**Ảnh chụp thật**: [that-dt3-ngan-bang-chung](mockup-shots/that-dt3-ngan-bang-chung.png) (Tổng giá mua: nghĩa, nguồn, cách tính, "Mã bằng chứng: Chưa có", và hai lý do chưa kiểm chứng), [that-dt3-bien-nhan](mockup-shots/that-dt3-bien-nhan.png) (một lượt kiểm đọc lại bằng mã lượt: 9 phép kiểm, 5 đã kiểm chứng, 4 chưa).

**Điều nó nói thẳng**: con số "Tổng giá mua" vẫn **Chưa kiểm chứng**, vì không có biên nhận nào cho phép cộng tổng hợp. Biên nhận hiện có là của các **phép kiểm kỹ thuật** của lõi, không phải của con số kinh doanh. Muốn con số xanh thì cần một phép kiểm đối chiếu tổng với từng bản ghi, có biên nhận riêng; ngăn bằng chứng sẽ hiện nó khi app khai `evidenceRef`.

**Lệch so với mockup t02**: mockup có nút "Chạy phép kiểm chỉ đọc" trong ngăn; chưa làm (chưa có phép kiểm cho con số). Dòng "Dữ liệu tính đến" đổi thành "Lấy lúc" (giờ trình duyệt lúc tải thẻ, chỉ để tham khảo, không phải mốc bằng chứng).

**Chưa làm**: biên nhận thiết lập (t05) — cần action đọc `approval.json`, `modules.lock.json`, `bizcity.template.lock.json` của TỪNG app, nên làm riêng; xem trước thao tác (t04); phép kiểm cho con số kinh doanh.

## 10. DT-UI-4 (2026-12-06): phép kiểm nghiệp vụ của app, con số xanh thật

<!-- [2026-12-06 08:00 AM Johnny Chu - Chu Hoàng Anh] DT-UI-4 — lớp nghiệp vụ nhận phép kiểm của app; thẻ số lấy trạng thái từ phép kiểm sau nó. -->

**Cơ chế.** App đăng ký phép kiểm bằng `registerTrustProbes`; `core.trust.summary` chạy chúng sau phép kiểm của lõi, trong giao dịch chỉ đọc của đơn vị, và đưa biên nhận như mọi phép kiểm khác. Thẻ số khai `evidence.check: "<id phép kiểm>"`; trạng thái và mã bằng chứng của thẻ lấy từ phép kiểm đó, không do app tự đặt.

**personal-assets.** `examples/personal-assets/trust.mjs`: phép kiểm `personal.totals-reconcile` lấy hai con số mà màn hình đang hiện (số tài sản, tổng giá mua, cộng ở PostgreSQL), đọc lại từng bản ghi của cùng workspace, cộng giá mua bằng số nguyên (BigInt) trong app rồi so. Lệch ⇒ thất bại, nêu đúng mục lệch, không in số tiền. Giá không phải số đồng nguyên hoặc quá `MAX_ROWS` bản ghi ⇒ "chưa kiểm chứng", không đoán.

**Ảnh thật** ([tổng quan](mockup-shots/that-dt4-tong-quan.png), [ngăn bằng chứng](mockup-shots/that-dt4-ngan-bang-chung.png), [Trung tâm tin cậy](mockup-shots/that-dt4-trung-tam-tin-cay.png)): hai thẻ số và nút Tin cậy hiện **Đã kiểm chứng**; ngăn bằng chứng của "Tổng giá mua" có mã `trust-run:<id>` và nút "Xem biên nhận".

**Hai điều phải nói rõ.**
1. **Kế toán "không áp dụng" là cách đọc của lane I.** `scope.json` (chủ duyệt mockup 2026-12-03) đặt "accounting entries" ngoài phạm vi và ghi "posts nothing to a ledger". Từ đó app khai `ACCOUNTING = "not_applicable"`. Nếu chủ muốn app này có sổ, đổi giá trị đó và lớp nghiệp vụ sẽ lập tức trở về "Chưa kiểm chứng" (quy tắc mới ở web-shell).
2. **Nút "Tin cậy: Đã kiểm chứng" nói về phạm vi hẹp.** Nó có nghĩa: các phép kiểm BẮT BUỘC đang đăng ký (năm phép của lõi, một phép nghiệp vụ) đều đạt và có biên nhận còn hạn. Nó không nói app "an toàn" hay "đúng" nói chung; phép không có gì để xét và phân hệ không khai sức khoẻ vẫn nằm trong danh sách ở trạng thái "Chưa kiểm chứng". Nhãn nút chưa nêu phạm vi và giờ; việc đó để đợt sau.

**Chưa làm**: biên nhận thiết lập (t05); xem trước thao tác (t04); một phép kiểm "app có hỏng thật thì thấy hỏng" ở mức app thật (hiện chỉ ở hàm so khớp thuần: dữ liệu trong cùng một bảng không thể lệch nhau nếu không sửa tay CSDL); nhãn nút nêu phạm vi và giờ.

## 11. DT-UI-5 (2026-12-06): biên nhận thiết lập (t05)

<!-- [2026-12-06 12:15 AM Johnny Chu - Chu Hoàng Anh] DT-UI-5 — action chỉ đọc core.setup.receipt; màn biên nhận thiết lập; chủ xác nhận kế toán "không áp dụng" cho personal-assets (2026-12-06). -->

**Chủ đã xác nhận** (2026-12-06): personal-assets khai `ACCOUNTING = "not_applicable"`. Nhãn nút "Tin cậy: …" giữ nguyên, không thêm phạm vi / giờ.

**Cơ chế (D-DT-10).** App khai ba hàm đọc bằng `registerSetupSources({ approval, modules, template })`; `core.setup.receipt` chuẩn hoá và chỉ trả: lần duyệt gần nhất (người, thời điểm, bản, mã đặc tả, ghi chú), thành phần đã khoá (mã, phiên bản, băm), khuôn nguồn (tên, phiên bản, lõi, băm). Không trả nội dung đặc tả, đường dẫn, tham số khuôn. Không có tệp duyệt ⇒ "chưa có lần duyệt nào": hệ thống không bao giờ tự sinh mã duyệt.

**Màn hình.** `SetupReceiptDrawer` mở từ Trung tâm tin cậy ("Xem biên nhận thiết lập") hoặc `?setup=1`. Phần "Điều kiện trước khi dùng thật" chỉ nói điều tệp ghi: "Đã ghi" / "Chưa có" / "Không có nguồn"; test nghiệm thu và diễn tập khôi phục luôn "Chưa có nguồn đo" vì chưa có nơi đo. Không có dấu xanh trong màn này: đã ghi không phải đã kiểm chứng.

**Ảnh thật**: [that-dt5-bien-nhan-thiet-lap.png](mockup-shots/that-dt5-bien-nhan-thiet-lap.png) (app chạy trên PostgreSQL, tệp duyệt và khoá module thật của app; app mẫu không sinh từ khuôn nên mục "Khuôn đã dùng" nói thẳng là không có tệp khoá).

**Chưa làm**: xem trước thao tác (t04); điều kiện "test nghiệm thu" và "diễn tập khôi phục" chưa có nguồn đo; khoá khuôn của app sinh từ `templates/minimal-app` chưa nối (app đó chưa gọi `registerSetupSources`).
