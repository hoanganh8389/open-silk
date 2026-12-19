# PHASE-009 · 56 — UIU-05c Silk Native Completion Gate — Never Waste Discovery

<!-- [2026-12-18 01:59 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c — chủ giao 18/12 "Silk Native Completion Gate — Never Waste Discovery"; kế hoạch sau khi rà origin/main của open-silk 10a322be, bizcity-platform a7aebc5, open-ketoan (main + dev), open-cake 5403ec0, open-kiot c3ff81b -->

Mục tiêu: mọi việc nghiệp vụ kết thúc với **một quyết định Silk đã kiểm** (CREATE / EVOLVE / REUSE / NO-OP) đi cùng PR. Agent làm việc này, contributor không phải viết Silk bằng tay. Không ép tạo Silk mới, không tạo Silk rác để tăng số đếm.

Nguyên tắc: One Silk Rule · Dual Silk Growth · Work-Integrated Distillation · Never Waste Discovery · Zero Core Duplication · Less Rediscovery.

Ranh giới:
- Logic kiểm **một chỗ duy nhất**: `bizcity-platform/tools/silk.mjs` + `tools/lib/silk-*.mjs`.
- open-silk chỉ điều phối (`bizcity tool run`, ghim commit Platform, khối AGENTS / mẫu PR được quản lý).
- App kế thừa qua khối quản lý và hook sẵn có.
- **Không thêm runtime, CSDL hay sổ mới**: số đo đi qua Evidence Ledger (`bizcity_verification_run@1`), biên nhận `tool run --receipt` và bảng chỉ số phase sẵn có.

## 1. Hiện trạng (đã rà, 18/12)

### Đã có, dùng lại

| Mảnh | Nơi | Ghi chú |
|---|---|---|
| `silk gate` | Platform `tools/lib/silk-gate.mjs` | NOT_BUSINESS / COVERED / MISSING / INVALID / UNKNOWN; `--strict` thoát 1; NO-OP cần lý do ≥ 8 ký tự |
| `intake start / report` | `lib/silk-intake-record.mjs` | biên nhận trước mã, chứng bằng tổ tiên Git (#281) |
| `intake assets` (One Silk B, #293) | `lib/silk-intake-assets.mjs` | nhiều quyết định Business + Trust mỗi việc; VERSION_NOT_BUMPED, CREATE_EXISTED, CHANGED_WITHOUT_REASON |
| `intake-gate` (bộ chấm cohort) | `lib/silk-intake-gate.mjs` | kiểm từng loại quyết định mạnh nhất hiện có, nhưng chỉ dùng cho cohort |
| `silk new --origin retrospective` | `lib/silk-new.mjs` | chặn trùng ý định, kiểm nguồn |
| `silk kpi --since` | `silk-gate.mjs intake()` | đếm create / evolve / reuse / no_op / missing theo merge |
| `bizcity tool run` | open-silk `packages/cli/src/{toolchain,inheritance}.mjs` | ghim Platform, danh sách thao tác cho phép |
| Bảng chỉ số phase | `phase-scoreboard.mjs`, `phase-receipts.mjs` | hàng intake có sẵn; `knowledge_integrity`, `time_manual_cost`, `agent_efficiency` chưa nối |

### Chỗ hở

1. **Logic quyết định nằm ở ba nơi.**
   - `silk gate` không kiểm việc tăng version, chỉ mục, trùng lặp, nguồn, hay bằng chứng của REUSE.
   - `intake assets` có kiểm version nhưng không nằm trong danh sách cho phép và chưa có ở commit ghim.
   - `intake-gate` mới là "khác" (`!=`), không phải "lớn hơn".
   - Một EVOLVE không đổi gì vẫn ra COVERED.
2. **Chỉ nhận diện nghiệp vụ theo đường dẫn** (`domain/`, `BUSINESS-SPEC.md`, `NT-*.md`, migration). Ví dụ KHO13 (`apps/api/src/phan-he/mua-hang/phan-tich-chuyen-kho.ts`, commit thẳng vào `dev`) ra NOT_BUSINESS.
3. **Hook che kết quả.**
   - open-ketoan `nhacSilk()` gọi bản Platform đặt cạnh, ở chế độ văn bản, nên mọi mã thoát khác 0 đều thành "BỎ QUA". MISSING vì thế không phân biệt được với việc thiếu công cụ.
   - open-cake không có bước Silk. open-kiot không có hook (đang tạm dừng).
4. **`tool run silk.gate`** không cho truyền `--pr-body` hay `--strict`, nên gate chỉ thấy commit, không thấy trường Silk của PR.
5. **Ghim `028fbc92` cũ hơn One Silk A/B.** Khối AGENTS của chính open-silk và skill `business-silk-intake` vẫn trỏ tới `../bizcity-platform`.
6. **Mẫu PR:**
   - Chỉ open-ketoan có dòng `**Silk:**`, và dòng đó cho phép "bỏ trống nếu không chạm nghiệp vụ", nên trường trống không phân biệt được với quyết định bị bỏ sót.
   - Mẫu PR được quản lý (`templates/loi-truoc/`) không có dòng này.
7. **Ghi công hồi cứu:** `silk new` không ghi được PR / commit gốc và người đóng góp.

### Bằng chứng tri thức bị bỏ lỡ (open-ketoan, merge 16–18/12)

| Nhóm | PR | Người làm | Hiện trạng |
|---|---|---|---|
| Kho | KHO13 tồn max → nhu cầu chuyển kho (8e8717cd0, vào `main` qua #2006) | Thuy2k | không có Silk, không có PR riêng |
| Kho | #2014 NT-KHO-017 kiểm kê quét mã (mã hàng → barcode → mã NCC) | TrongKien125 | trường Silk trống |
| Kho | #1939 NT-KHO-016 | TrongKien125 | trống |
| Kế toán | #1888 #1905 #1915 #1917 #1930 #1932 NT-KT-001 phân bổ chi phí chung; #2000 NT-KT-002 | TrongKien125 | trống |
| Chứng từ | #1955 #1969 DIEUCHINH "Lập điều chỉnh / Huỷ" | Thuy2k | trống |
| Mua hàng | #1951 CSTM chính sách thương mại NCC | Thuy2k | trống |
| Bán hàng | #1933 NT-BH-128, #1934 NT-BH-129, #1947 #1972 NT-BH-130 P1–P2, #1974 NT-BH-131, #1978 NT-BH-132 | H-Joyy | `NO-OP` với lý do "không đụng lõi, không migration", là lý do kỹ thuật chứ không nói gì về tri thức |
| Bán hàng | #1988 #1992 #1995 #1997 NT-BH-130 P3–P5, #1906 NT-BH-127 | H-Joyy | trống |
| Nhân sự | `hr.payroll` R01→R24, khoảng 38 commit, version vẫn `0.1.0` | WizardTDK | có EVOLVE, nhưng không tăng version |

Ước lượng (suy luận, chưa đo bằng công cụ): khoảng 19 PR nghiệp vụ để trống, 6 PR NO-OP không có lý do tri thức, 7 PR có quyết định hợp lệ (đều là `hr.payroll`). Con số chính thức sẽ do lượt chạy bóng ở §3 SCG-6 đưa ra.

### CLAIMS đang giữ, phải tôn trọng

- **open-ketoan PHASE-044 (khanhtd):** giữ `docs/silk/hr.payroll.silk.md` và `docs/silk/index.json`. Phase này **không sửa** `hr.payroll`, chỉ đề xuất cho người giữ chỗ.
- **open-ketoan KHO13 (Thủy) và NT-KHO-017 (kiennt):** phạm vi là mã nguồn, không có `docs/silk`. Silk hồi cứu được thêm bằng PR riêng, chờ chủ duyệt.
- **open-ketoan UIU-07b** (`scripts/moi-truong-dev.mjs`) là chỗ của lane R, nhưng PR #2004 đang chờ chủ duyệt. Việc sửa hook đi sau #2004.
- **open-silk:** UIU-01 / UIU-03 / UIU-04 (`inheritance*`, `cli.mjs`, khối AGENTS) đều thuộc lane R, tức chính phase này.

## 2. Vòng đời mặc định của một việc nghiệp vụ

1. Agent nhận yêu cầu.
2. `tool run intake.start`: tìm (`find`, `dupes`, thư viện) rồi ghi biên nhận trước mã. Một việc có thể có nhiều quyết định, Business lẫn Trust, qua `--assets id=DECISION`.
3. Ghi quyết định trước khi code; commit biên nhận là tổ tiên của commit mã đầu tiên.
4. Code và test.
5. Chưng cất: agent sửa Silk (EVOLVE / CREATE), hoặc ghi dòng `Silk:` (REUSE / NO-OP).
6. `tool run silk.gate`: kiểm version, nguồn, quan hệ, chỉ mục và bằng chứng theo đúng loại quyết định.
7. Silk xong cùng PR nghiệp vụ. Trường `Silk:` của PR là dòng gate đọc.

## 3. Các lát (mỗi lát một PR nhỏ)

| Mã | Repo | Nội dung | Ai merge |
|---|---|---|---|
| SCG-0 | open-silk | Tài liệu này + CLAIMS + CHECKLIST | lane R tự merge |
| SCG-1 | Platform | Kiểm quyết định theo loại, gộp vào `silk gate` bằng cách gọi lại phần kiểm của `intake assets` (không viết lần hai) — xem bảng §4. Thêm hai thứ: cấu hình đường nghiệp vụ theo repo (`docs/silk/gate.json`, `business_paths`), và trường mẫu trống được coi là MISSING | lane R tự merge |
| SCG-2 | Platform | `silk gate --shadow`: chạy gate trên một danh sách PR đã merge, đầu vào là JSON xuất sẵn từ `gh` (công cụ không gọi mạng). Mỗi PR một dòng, kèm cột "nghi báo nhầm" | lane R tự merge |
| SCG-3 | Platform | `silk new --origin retrospective --from <repo>#<pr>@<sha> --contributor gh:<login>`: ghi công và nguồn gốc. Hồi cứu không bao giờ được tính là native | lane R tự merge |
| SCG-4 | open-silk | Dời ghim lên Platform mới. Danh sách cho phép thêm `silk.gate --pr-body-file`, `intake.assets` và `silk.gate --shadow`. Mẫu PR quản lý có dòng `Silk:`. Khối AGENTS dùng `tool run` (đóng UIU-04b). Skill thêm bước `intake start` và gate. Phát hành 0.9.6 (chủ ký) | lane R tự merge, chủ ký bản |
| SCG-5 | open-ketoan, open-cake | Hook gọi `bizcity tool run silk.gate` ở chế độ **chỉ báo**, in MISSING / INVALID / UNKNOWN khác với BỎ QUA. Ghim 0.9.6 | **chủ duyệt** |
| SCG-6 | open-silk (báo cáo) | Chạy bóng trên mọi PR đã merge 16–18/12 (open-ketoan main + dev, open-cake), đếm báo nhầm, rồi **đề xuất** chuyển sang bắt buộc | chủ quyết định |
| SCG-7 | open-ketoan | Hồi cứu: với từng ứng viên ở §1, chạy `dupes` trước, rồi EVOLVE hoặc CREATE với `origin: retrospective`, ghi công đúng người, dẫn PR / commit gốc. `hr.payroll` chuyển cho khanhtd (PHASE-044) | **chủ duyệt** |
| SCG-8 | open-silk + Platform | Bảng chỉ số: các hàng §5 lấy từ `silk kpi`, biên nhận gate và Evidence Ledger | lane R tự merge — ☑ 19/12: `phase scoreboard` đọc biên nhận `silk.shadow` / `silk.kpi`; lượt đo đầu ở [58](58-SCG-SCOREBOARD.md) |
| SCG-9 | open-silk + Platform | `silk evolve`: EVOLVE bằng lệnh (thêm Rnn, nâng minor, ghi công, nguồn ở HEAD) thay cho sửa tay | lane R tự merge — ☑ 19/12: Platform #299; open-silk allowlist `silk.evolve` + ghim Platform `0338dee5` (PR này). Chưa phát hành: vào bản sau 0.9.7 <!-- [2026-12-19 07:37 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-9 --> |

Không lát nào bật `--strict` trên toàn hệ sinh thái. Việc bắt buộc ở hook hay CI chỉ làm sau SCG-6, khi chủ đã duyệt.

## 4. Quy tắc kiểm theo loại quyết định (SCG-1)

| Quyết định | Đạt khi | Không đạt |
|---|---|---|
| CREATE | Tệp Silk mới nằm trong diff; `silk check` đạt; `dupes` = NONE, hoặc có `distinct_from`; chỉ mục đã cập nhật; mọi nguồn tồn tại | id đã có (CREATE_EXISTED), trùng ý định, thiếu chỉ mục, nguồn không có |
| EVOLVE | Tệp nằm trong diff; quy tắc hoặc ý định đổi so với base; `version` head **lớn hơn** base (semver) | VERSION_NOT_BUMPED; EVOLVE_WITHOUT_CHANGE (tệp đổi mà tri thức không đổi); version giảm |
| REUSE | id có ở repo, hoặc `owner/repo:id` giải được qua thư viện ở commit ghim; nếu ghi `@version` thì version phải khớp; bằng chứng dùng là quy tắc được dẫn (`R03`) hoặc test trỏ tới Silk | id lạ; version lệch; id ngoài repo không giải được ⇒ UNKNOWN (không bao giờ COVERED) |
| NO-OP | Lý do ≥ 8 ký tự, không phải câu mẫu, và diff không chạm quy tắc đã dẫn | thiếu lý do; câu mẫu / trường để nguyên chú thích; diff chạm quy tắc đã dẫn ⇒ INVALID (hôm nay chỉ là cảnh báo; đổi khi chủ duyệt SCG-6) |
| (không có) | không có tín hiệu nghiệp vụ ⇒ NOT_BUSINESS | có tín hiệu ⇒ MISSING |

Bất kể chế độ nào, MISSING, INVALID và UNKNOWN đều không bao giờ ra PASS.

Hai trường hợp không bị chặn vô lý:
- PR thuần UI, tài liệu, refactor hay nâng gói đều ra NOT_BUSINESS theo đường dẫn.
- Bản vá khẩn cấp không đổi quy tắc ghi `Silk: NO-OP — hotfix: <mô tả>`.

Liệu "lý do NO-OP chỉ mang tính kỹ thuật" có nên bị coi là INVALID hay không thì **SCG-6 đo trước**, chưa chặn.

## 5. Bảng chỉ số (SCG-8, Evidence Ledger sẵn có)

| Hàng | Nguồn | Ghi chú |
|---|---|---|
| Business Task Coverage | `silk kpi --since` (covered / business) | |
| Missing Silk Decision Rate | kpi `missing[]` / business | |
| Native Capture Rate | kpi `native` / (`native` + `retrospective`) | Silk hồi cứu không vào UIU-05b |
| Reuse / Evolve / Create / NO-OP | kpi `intake` | |
| Version Integrity | gate VERSION_NOT_BUMPED / EVOLVE_WITHOUT_CHANGE | |
| Cross-repo Reuse | REUSE `owner/repo:id` đã giải được | |
| Rediscovery Avoided | số REUSE + EVOLVE có `find` / `dupes` trước mã (biên nhận intake) | đếm sự kiện, **không** quy ra tiền hay token |
| Chi phí quy trình | thời gian chạy gate và intake (biên nhận `tool run`); token = **UNKNOWN** cho tới khi opensilk-benchmarks đo | không ước lượng |

## 6. Nghiệm thu (UIU-05c)

- **AT-SCG-1**, test âm, mỗi ca phải ra MISSING / INVALID / UNKNOWN chứ không COVERED:
  - trường `Silk:` trống;
  - trường để nguyên chú thích mẫu;
  - NO-OP không lý do;
  - NO-OP câu mẫu;
  - EVOLVE không tăng version;
  - EVOLVE không đổi tri thức;
  - CREATE trùng id;
  - CREATE thiếu chỉ mục;
  - REUSE id lạ;
  - REUSE sai version;
  - biên nhận intake giả (sha lệch, hoặc không phải tổ tiên của commit mã);
  - công cụ không có ⇒ UNKNOWN.
- **AT-SCG-2:** lượt chạy bóng trên PR thật 16–18/12 có số báo nhầm ghi rõ, và có đề xuất bắt buộc gửi chủ.
- **AT-SCG-3:** hook của app phân biệt MISSING / INVALID / UNKNOWN với BỎ QUA, và không gọi bản Platform đặt cạnh khi CLI ≥ 0.9.6.
- **AT-SCG-4:** AGENTS, skill và mẫu PR đồng bộ qua khối quản lý (`agents-block.write`), không sửa tay.
- **AT-SCG-5:** không thêm runtime, CSDL hay sổ mới (kiểm bằng diff).
- **UIU-05b** vẫn là cổng riêng: pilot cohort cần contributor thật làm việc thật. Phase này chỉ chuẩn bị đường đi. Silk hồi cứu không bao giờ được tính.

## 7. Câu hỏi cho chủ (Q-SCG)

<!-- [2026-12-18 07:00 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c Q-SCG --> **Chủ trả lời 18/12:**
- **Q-SCG-1:** chỉ đường API. open-ketoan thêm `apps/api/src/phan-he/**` vào `docs/silk/gate.json` qua PR app, chủ rà.
- **Q-SCG-2:** **chưa chặn**. Sau 0.9.6, hook app chỉ nhắc. Bậc 1 xét lại sau một lượt chạy bóng nữa.
- **Q-SCG-3:** giữ là lời nhắc (NOOP_REASON_TECHNICAL), không INVALID.
- **Q-SCG-4:** giao khanhtd trong PHASE-044. Lane R chỉ ghi chú, không sửa `hr.payroll`.

<!-- [2026-12-18 06:40 PM Johnny Chu - Chu Hoàng Anh] PHASE-009 UIU-05c SCG-6 --> Số liệu cho Q-SCG-1…3 và đề xuất bắt buộc theo bậc: [57-SCG-SHADOW-REPORT.md](57-SCG-SHADOW-REPORT.md).

- **Q-SCG-1:** Đường nghiệp vụ của open-ketoan có tính cả `apps/api/src/phan-he/**` và `apps/web/src/phan-he/**`? Đề xuất: chỉ tính API; web để SCG-6 đo trước.
- **Q-SCG-2:** Sau SCG-6, bật bắt buộc ở đâu trước: hook trước khi đẩy của app, hay CI khi có lại thanh toán? Mặc định là chưa bật.
- **Q-SCG-3:** NO-OP với lý do chỉ mang tính kỹ thuật ("không đụng lõi") khi diff có tín hiệu nghiệp vụ: chuyển thành INVALID sau SCG-6?
- **Q-SCG-4:** `hr.payroll` đề xuất lên `0.2.0` (R10–R24) và đổi `contributors` thành `gh:WizardTDK`. Việc này giao khanhtd trong PHASE-044, hay chủ cho phép lane R làm?
