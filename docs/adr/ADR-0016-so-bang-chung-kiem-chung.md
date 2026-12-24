# ADR-0016 — Sổ bằng chứng kiểm chứng (Evidence Ledger, EL) thuộc Trust Engine

<!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P0 — ADR-0016 bản đề xuất, theo BIZCITY-EL-001 v0.1-draft (chủ giao 2026-12-07) -->

**Trạng thái:** Chấp nhận. Chủ chốt 2026-12-07 cả bốn câu hỏi ở §5, chọn đúng bốn phương án đề xuất. <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P0 — chủ chốt Q-EL-1…4 (cả bốn phương án đề xuất) -->
**Nguồn:** đặc tả BIZCITY-EL-001 v0.1-draft (07/12/2026).
**Phase:** EL-P0 (kiểm kê + ADR); chưa có mã.
**Lane:** R (lõi, công cụ Trust).
**Người đọc:** chủ, lane R / I, maintainer open-ketoan và bizcity-platform.

## 1. Bối cảnh: hôm nay đã có gì (kiểm kê EL-P0, đọc trên origin/main ngày 2026-12-07)

Kiểm kê đọc mã thật, không dựa vào lời đặc tả.
- open-silk: `ceb71e9`.
- open-ketoan và bizcity-platform: đọc trên origin/main sau `git fetch`.

### 1.1 Các nguồn đang ghi kết quả chạy

| Nguồn | Ghi gì | Lỗ hổng so với EL |
|---|---|---|
| open-silk `tools/trust-scoreboard.mjs --run` | `docs/trust/trust-evidence.json`: commit, dirty, `codeHash` (packages · tools · examples · package.json), kết quả TAP từng tệp test, exit, tóm tắt máy kiểm, `refs` repo app | **Ghi đè** mỗi lần, không có lịch sử. Lần đỏ trước bị mất khi đo lại. |
| open-silk `--gate` / `--ratchet` / `--deploy` | Cổng phát hành (so baseline) và cổng triển khai chặt theo app. Bằng chứng cũ (`codeHash` khác) ⇒ không đạt. | Đã đúng tinh thần EL-06 / EL-09, nhưng chỉ đọc được một bản chụp. |
| open-silk `tools/kiem-loi-da-gap.mjs` (FL) | `learningStateOf` chỉ cho `verified` khi có **biên nhận chạy** (PASS, commit, runId, không dirty, không cũ). `receiptsFromEvidence` dựng biên nhận từ `trust-evidence` với `runId = trust-evidence@<at>`. | `runId` không trỏ tới một lượt bất biến nào: lượt sau ghi đè lượt trước. |
| open-silk `tools/do-hieu-nang.mjs` | Đo bootstrap, p50 / p95, RSS, RSS tăng. `--json` ra stdout; `--write` ghi baseline vào `perf-budget.json`. | Không lưu chuỗi các lần đo. Số đo và ngân sách lẫn nhau khi dùng `--write`. |
| open-silk `docs/uar/50-NGHIEM-THU.md` §3 | Nhật ký lượt chạy viết tay (ngày, ref, lệnh, kết quả) | Thủ công, không có mã lượt hay băm. |
| open-silk `packages/platform/src/core/run-log.ts` | JSONL chỉ ghi thêm, **lúc app chạy**, chia theo đơn vị (`<DATA_DIR>/nhat-ky/<luồng>/<đơn vị>/<tháng>.jsonl`) | Không dùng làm nơi ghi EL: là đường runtime, hàng đợi chỉ trong một tiến trình, nằm trong dữ liệu của app. EL dùng lại **luật** của nó (tệp JSONL, chỉ ghi thêm, không tạo bảng). |
| open-silk `tools/dong-goi.mjs` | `SHA256SUMS`, `release-manifest.json` (commit, sha256 / integrity, sổ migration lõi, vân API), SBOM | Gói phát hành chưa trỏ tới lượt kiểm nào. |
| open-ketoan `tests/conformance/selfcheck.mjs` `persist()` | Lượt đủ ghi `latest/` (ghi đè), `runs/<runId>/` và một dòng `history.jsonl` `{runId, at, mode, verdict, scores, counts}`. Lượt một phần ghi `runs/<runId>-mot-phan/` và không vào lịch sử. Giữ 20 lượt. Các tệp: `scoreboard.json`, `selfcheck.json`, `diagnostics.json` (nhãn `bizcity_check_result@1`), `SCOREBOARD.md`, `.html`, `evidence.txt`. | `runId` theo **giây** (`20261207-132201`), hai lượt cùng giây trùng mã. Ghi thẳng (`writeFileSync` / `appendFileSync`), không tạm + đổi tên, không khoá. CI chỉ chạy `--lane` (một phần) nên không bao giờ có lịch sử. Không có script package.json nào gọi nó. |
| open-ketoan `apps/api/vitest.config.ts` | Chặn CSDL không mang chữ `test`; kiểm bất biến sổ sau từng tệp (`test/setup.ts` `afterAll`) | Không có reporter ghi tệp. Chỉ CI thêm `--reporter=json --outputFile=test-report.json` (artifact 30 ngày). |
| open-ketoan `docs/ops/PHAT-HANH-0.3.0.md` | Hồ sơ phát hành: SHA256SUMS, thử tải về **trên máy cục bộ** (ghi rõ "không phải CI"), bảng cổng, B-15 (build gốc không build `modules/*`) và B-16 (`db:migrate` chỉ chạy migration lõi, 11 schema module thiếu, màn module trả 500) | Hồ sơ viết tay; không có mã lượt. |
| bizcity-platform `BIZCITY-CONFORMANCE-REPORT-v1.md` | `bizcity_conformance_report@1` có JSON Schema (`schema/spine/conformance-report.schema.json`); R-REP-5: CI lưu `conformance/<app_id>.json` | Chuyên cho báo cáo chuẩn; chưa có vectors dù tài liệu nói có. |
| bizcity-platform `BIZCITY-EVIDENCE-v1.md` | `bizcity_evidence@1` = **bằng chứng kiểm toán nghiệp vụ** (chuỗi băm `audit_logs`, biên nhận, niêm phong ngày). STD-EVD-9: ghi-một-lần bằng tệp `wx` + `fsync` + `link`. | Trùng chữ "evidence" với EL. Xem câu hỏi Q-EL-1. |

### 1.2 Đặc tả nêu nhưng không có thật

| Đặc tả viết | Thực tế | Cách xử lý |
|---|---|---|
| Bài học L-195…L-198 (case study 0.3.0, §8.4) | Không có ở open-ketoan, bizcity-platform hay open-silk (kể cả `git log --all -S`). Mã L-194 đã dùng ở open-silk. | Case study dựa trên **B-15 / B-16** (có thật). Không tạo dòng FL giả để khớp đặc tả. |
| `bizcity_check_result@1`, `bizcity_check_report@1` | Không có schema ở đâu cả. Chỉ là nhãn `contract` trong đầu ra selfcheck; khuôn `check-report` được tả bằng lời ở open-ketoan `docs/standard/CONFORMANCE.md`. | EL **trỏ tới** các báo cáo đó như artifact, không định nghĩa thay họ. |
| `.bizcity/evidence/` | Quy ước `.bizcity/` đã có ở open-ketoan (gitignore `latest/`, `runs/`, `history.jsonl`) | Dùng đúng quy ước này. |
| "CI" | GitHub Actions của open-silk thất bại hạ tầng từ 2026-12-07 09:32; open-ketoan CI bị khoá vì thanh toán từ 2026-11-22 (BIZCITY-TESTING-v1). | Mọi lượt hiện là **cục bộ**. Ghi `environment.type = local`, không bao giờ ghi CI. |

## 2. Quyết định đề xuất

**D1. Không có runner mới, không service, không bảng.** EL gồm ba thứ:
- một **bộ ghi** nhỏ (chỉ `node:fs` + `node:crypto`);
- một **bộ kiểm** khuôn (validator);
- các **bộ chuyển đổi** cho công cụ đang có.

Phép kiểm vẫn do `node --test`, Vitest, selfcheck, các máy kiểm và `do-hieu-nang` làm.

**D2. Nơi đặt (Q-EL-2: đã chốt).** Bộ ghi và bộ kiểm đặt ở subpath **`@bizcity/testing/evidence`**:
- `@bizcity/testing` đã là devDependency của app (ADR-0012, S005-ML-4), nên app không thêm phụ thuộc runtime nào;
- subpath không nạp `pg`, platform hay server;
- công cụ của open-silk (`tools/`) import cùng mã đó, nên không có bản thứ hai.

**D3. Lưu cục bộ, mỗi lượt một tệp; tệp đó là nguồn sự thật.**
```
.bizcity/evidence/                 # gitignore
  runs/<run_id>/manifest.json      # bất biến sau khi chốt
  runs/<run_id>/artifacts/…        # báo cáo gốc đã lọc (TAP / JUnit / JSON Vitest / scoreboard.json …)
  history.jsonl                    # chỉ mục, dựng lại được từ manifest
```
- **`run_id`:** `<UTC yyyymmddThhmmssmmmZ>-<16 hex ngẫu nhiên>`. Duy nhất giữa tiến trình, worktree và máy; không chứa đường dẫn.
- **Chốt kiểu ghi-một-lần**, dùng lại mẫu STD-EVD-9: ghi `manifest.json.tmp-<pid>`, `fsync`, rồi `link` sang tên cuối. Tên đã có ⇒ lỗi; không ghi đè.
- **`history.jsonl`:** dòng ghi thêm có khoá tệp (`wx` lockfile, có hạn chờ). Hỏng hoặc mất thì `rebuild` từ `runs/*/manifest.json`; lượt gốc không mất.
- **Lượt dang dở:** ghi `RUNNING` vào `runs/<id>/running.json` lúc bắt đầu. Lần sau còn thấy mà không có manifest ⇒ báo `ABORTED` (suy ra; không đoán PASS). Không giết tiến trình nào.

**D4. Khuôn lượt chạy `bizcity_verification_run@1`** (Q-EL-1). Các trường như đặc tả §5.1, gọn lại, có ba điểm:
- **Trạng thái cuối:** `PASS · FAIL · SKIPPED · BLOCKED · UNKNOWN · TIMEOUT · ABORTED · ERROR`. `RUNNING` chỉ là trạng thái tạm. Ánh xạ sang `STATUSES` của Trust (`TIMEOUT / ABORTED / ERROR` ⇒ FAIL ở cổng; không có điểm).
- **Thoát 0 không đủ để PASS:** cũng phải đọc được báo cáo, không có ca fail, và công cụ không tự báo "KHÔNG ĐẠT" (cùng luật L-165 đã có ở `trust-scoreboard`).
- **Lượt chạy lại là lượt mới** (`relations.retry_of`), không xoá lượt cũ.

**D5. Ghi tự động ở lệnh chính thức** bằng reporter có sẵn của runner, không viết runner:
- **`node --test`:** ~~thêm `--test-reporter=junit --test-reporter-destination=<tệp tạm>` cạnh reporter đang dùng.~~ <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 L-199 — sửa D5 theo thử thật --> **Sửa ở P2 (L-199):** bọc **không** tiêm gì vào `NODE_OPTIONS`. Thử thật cho thấy reporter tiêm qua `NODE_OPTIONS` lan xuống mọi tiến trình node con, và công cụ con tự gọi `node --test --test-reporter=tap` (`kiem-uif` trong chính `pnpm test`) sập vì số reporter và số đích không khớp. Thay vào đó:
  - số ca đọc từ **khối tổng kết** mà reporter mặc định của `node:test` vốn in ra (`ℹ tests …` của spec, `# tests …` của tap); nhiều runner trong một chuỗi thì cộng lại; khối cụt hoặc tổng sai ⇒ UNKNOWN;
  - JUnit chỉ khi lệnh **tự** ghi ra một tệp và bọc được chỉ tệp đó (`--report-file`); JUnit lệch khối tổng kết ⇒ UNKNOWN;
  - đầu ra đã lọc lưu thành artifact `output.log` (riêng tư).
- **Vitest (app):** reporter `json --outputFile`, như CI của open-ketoan đang làm (P5).
- **Các máy kiểm `kiem-*`:** giữ đầu ra và exit; bộ chuyển đổi ghi lượt. Quét "KHÔNG ĐẠT" (L-165) bỏ qua dòng kết quả của runner, vì tên test có thể chứa chữ đó.

Lệnh `pnpm test` của open-silk đi qua một bọc mỏng `node tools/ghi-bang-chung.mjs --kind test -- <lệnh cũ>`. Bọc giữ nguyên mã thoát của lệnh cũ; nếu ghi bằng chứng hỏng thì báo riêng và thoát khác 0. Lệnh cũ chuyển sang `test:chuoi`; `test` = dựng `@bizcity/testing/evidence` (`build:evidence`, vài giây) rồi bọc, để clone sạch (CI chỉ `pnpm install` rồi `pnpm test`) có `dist/evidence` trước khi bọc nạp.

**D6. Trust.**
- `trust-scoreboard --run` ghi thêm một lượt EL (`kind: trust`) và đặt `run_id` vào `trust-evidence.json`. Tệp `trust-evidence.json` giữ nguyên khuôn và vẫn là bản chiếu cho `--gate` / `--deploy`, nên không phá giao diện cổng.
- `receiptsFromEvidence` của FL lấy `runId` thật thay cho `trust-evidence@<at>`.
- **Không có hệ tính điểm mới.**

**D7. Hiệu năng.**
- `do-hieu-nang --json` được ghi thành lượt `kind: benchmark`, kèm profile: phiên bản lõi / app, băm artifact, OS / arch, Node, Postgres, số lần chạy, yêu cầu, đường đo.
- `--write` (ghi ngân sách) **không bao giờ** chạy tự động.
- So hai lượt khác profile ⇒ kết luận `INCONCLUSIVE`, không nói nhanh / chậm hơn.

**D8. Riêng tư.** Đặc tả §6.3, EL-07:
- **manifest:** chỉ ghi siêu dữ liệu trong danh sách cho phép;
- **lệnh:** lọc bí mật (DSN, token, `KEY=`), bỏ đường dẫn máy;
- **artifact:** mặc định `private`;
- **gói công bố:** chỉ những gì đã lọc.

Không bao giờ ghi môi trường thô.

**D9. Phân lớp tin cậy.** Technical Trust (lõi) và Business Trust (app kế toán) tách riêng. Lượt kỹ thuật PASS không nâng trạng thái nghiệp vụ.

**D10. Phase.** Đi theo đặc tả §11 nhưng thứ tự theo chỗ có quyền sửa (§5):

| Phase | Repo | Nội dung |
|---|---|---|
| P1 | open-silk (+ platform nếu Q-EL-4) | Khuôn, bộ kiểm, vectors |
| P2 | open-silk | Bộ ghi + bọc `pnpm test` |
| P3 | open-silk | Trust + FL lấy `run_id` thật |
| P4 | open-silk | Hiệu năng |
| P5 | open-ketoan, theo Q-EL-3 | Ca B-15 / B-16 + selfcheck / Vitest |
| P6 | open-cake / open-kiot | Mở rộng sang hai app |
| P7 | tất cả | Gia cố |

Bảo vệ cốt lõi phải có ngay từ P2: ghi nguyên tử, lọc riêng tư, thất bại thì đóng cổng.

## 3. Không làm

Đặc tả §1.2, nhắc lại vì dễ trượt:
- không dashboard bắt buộc, không telemetry gửi đi, không đưa EL vào CSDL nghiệp vụ;
- không global shell hook, không theo dõi máy dev;
- không dựng lại lịch sử bằng số giả;
- không `VERIFIED` khi chỉ có mã, tài liệu hay mock;
- không tự nâng ngân sách hiệu năng.

## 4. Ma trận nghiệm thu EL-AT (đặc tả §12)

Trạng thái hôm nay đều là **NOT_RUN**, vì chưa có mã. Mỗi ca khi chạy sẽ ghi lệnh, `run_id`, ref, băm artifact, môi trường và giới hạn.

| ID | Phase | Repo chạy | Ghi chú |
|---|---|---|---|
| EL-AT-01 khuôn + vectors | P1 | open-silk (+ platform) | vectors hợp lệ / không hợp lệ |
| EL-AT-02 ghi lượt đạt | P2 | open-silk | `node --test` thật, số ca / thời gian / exit khớp JUnit |
| EL-AT-03 ghi lượt không đạt | P2 | open-silk | fail, skip, timeout, bị huỷ, công cụ hỏng; exit 0 giả không thành PASS |
| EL-AT-04 đủ / một phần | P2 | open-silk (+ open-ketoan P5) | lượt một phần không thay `latest` đủ |
| EL-AT-05 chạy lại / chập chờn | P2 | open-silk | fail → pass giữ cả hai, có `retry_of` |
| EL-AT-06 song song | P2 | open-silk | hai worktree / tiến trình; không trùng mã, không mất lượt; dựng lại chỉ mục khớp |
| EL-AT-07 sập / ghi hỏng | P2 | open-silk | dừng giữa chừng, thư mục chỉ đọc ⇒ không có lượt "đạt"; cổng nêu lỗi |
| EL-AT-08 bằng chứng cũ | P3 | open-silk | đổi mã / lock / test ⇒ cũ; lịch sử gốc giữ nguyên |
| EL-AT-09 toàn vẹn / nhập | P2 | open-silk | sửa byte, trùng mã khác băm, path traversal, symlink thoát ⇒ chặn; nhập cùng băm idempotent |
| EL-AT-10 riêng tư | P2 | open-silk | DSN / token / đường dẫn không lọt gói công bố |
| EL-AT-11 hạn giữ | P2 | open-silk | `gc --dry-run`; gói phát hành được ghim; artifact mất ⇒ báo `unavailable` |
| EL-AT-12 tương thích selfcheck | P5 | open-ketoan | `latest/`, `runs/`, `history.jsonl` và kết luận không đổi |
| EL-AT-13 cổng Trust | P3 | open-silk | bắt buộc không PASS / cũ / thiếu / sai phạm vi ⇒ `--deploy` chặn |
| EL-AT-14 nguồn gốc số đo | P4 | open-silk | profile đủ; so hai profile khác ⇒ cờ |
| EL-AT-15 suy giảm hiệu năng | P4 | open-silk | suy giảm cố ý ⇒ bắt; lượt fail được giữ, ngân sách không đổi |
| EL-AT-16 gói phát hành | P3 / P5 | open-silk | `verify` khớp thẻ / artifact; sửa artifact ⇒ fail |
| EL-AT-17 module đủ | P5 | open-ketoan | B-15 / B-16: thiếu build / migrate module ⇒ không PASS dù health 200 |
| EL-AT-18 Business Trust | P5 | open-ketoan | đối soát sổ / tồn / giá vốn trước-sau nâng cấp trên CSDL thử |
| EL-AT-19 nối FL / CLL | P3 | open-silk | từ dòng FL tới lượt fail, bản sửa và lượt hồi quy |
| EL-AT-20 liên kết / ngoại tuyến | P6 | app ngoài monorepo | ghi / đọc / verify khi không có mạng |
| EL-AT-21 gọn nhẹ | P2 / P7 | open-silk | không bảng, không service, không phụ thuộc runtime; đo chi phí ghi |
| EL-AT-22 tái lập | P7 | open-silk | người khác chạy công thức, thu kết quả so được; thiếu môi trường ⇒ BLOCKED |

Đột biến ưu tiên (đặc tả §12):
- bỏ ghi fail;
- bỏ kiểm bằng chứng cũ;
- giả exit 0;
- bỏ kiểm băm;
- lượt một phần cập nhật lượt đủ;
- bỏ chặn thiếu module;
- tự nâng ngân sách;
- bỏ lọc bí mật.

## 5. Câu hỏi cho chủ — đã chốt 2026-12-07

| Câu | Chốt |
|---|---|
| Q-EL-1 | Tên khuôn `bizcity_verification_run@1` |
| Q-EL-2 | Bộ ghi + bộ kiểm ở `@bizcity/testing/evidence` |
| Q-EL-3 | P5: lõi giao bộ ghi + hướng dẫn + bản vá mẫu; đội open-ketoan tự gắn vào repo của họ. Lane R không mở PR vào open-ketoan. |
| Q-EL-4 | Chuẩn gốc ở bizcity-platform (`BIZCITY-VERIFICATION-RUN-v1`, `standards.json`, trụ T7); open-silk giữ bản ghim cùng băm + máy kiểm đồng bộ |

Nội dung các câu hỏi lúc đề xuất:

- **Q-EL-1 — tên khuôn.**
  - `bizcity_evidence@1` đã là bằng chứng kiểm toán nghiệp vụ, nên `bizcity_evidence_run@1` dễ nhầm.
  - Đề xuất: **`bizcity_verification_run@1`** ("lượt kiểm chứng").
  - Tên công cụ vẫn là "Sổ bằng chứng kiểm chứng (EL)".
- **Q-EL-2 — nơi đặt bộ ghi.**
  - Đề xuất: subpath `@bizcity/testing/evidence` (D2).
  - Phương án khác: gói mới `@bizcity/evidence` (thêm một gói phải phát hành), hoặc chỉ trong `tools/` của open-silk (app không dùng được, phải chép ⇒ trùng mã).
- **Q-EL-3 — open-ketoan.**
  - Luật hiện hành của lane lõi là không sửa repo app.
  - P5 (selfcheck / Vitest / B-15 / B-16) cần sửa open-ketoan.
  - Đề xuất: lõi giao bộ ghi + hướng dẫn + PR mẫu; đội open-ketoan (Thuy2k / maintainer) gắn vào. Hoặc chủ cho phép lane R mở PR thẳng vào open-ketoan cho riêng P5.
- **Q-EL-4 — chuẩn đặt ở đâu.**
  - Đặc tả giao chuẩn cho bizcity-platform.
  - Đề xuất:
    - `docs/standard/BIZCITY-VERIFICATION-RUN-v1.md` + schema + vectors ở bizcity-platform (`standards.json`, trụ T7 Testing), là nguồn chuẩn duy nhất;
    - open-silk giữ **một bản ghim** schema cùng băm, có máy kiểm đồng bộ như `tools/uif-sync-golden.mjs`, để công cụ chạy ngoại tuyến;
    - lệch băm ⇒ máy kiểm đỏ.

## 6. Hệ quả

- Lịch sử kiểm chứng bắt đầu từ lượt đầu tiên sau P2. Không dựng lại quá khứ; trước đó chỉ có bản chụp `trust-evidence.json` và nhật ký tay §3 của UAR.
- `trust-evidence.json` vẫn được commit như hôm nay. EL cục bộ thì không (gitignore); chỉ gói phát hành đã lọc mới được công bố.
- Mỗi lượt `pnpm test` thêm vài tệp nhỏ trên đĩa. Chi phí phải đo ở EL-AT-21 trước khi đặt ngưỡng.

## 7. Bổ sung 2026-12-13: lượt cha / con của bộ chạy (PHASE-007)

<!-- [2026-12-13 02:47 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-03 — quan hệ cha trỏ tới lượt đang mở; bộ đọc báo cáo của app -->

**Trạng thái:** đề xuất, đi cùng PR PHASE-007.

- `relations.parent_run_id` được trỏ tới lượt **đang mở** (có `running.json`). Lượt con chốt trong lúc lượt cha còn chạy; lượt cha chốt sau cùng và ghi `sha256` manifest từng lượt con vào artifact `aggregate.json`. Các quan hệ khác (`retry_of`, `comparison_run_id`, `supersedes`) vẫn đòi lượt đã chốt.
- Lượt cha bị giết giữa chừng ⇒ lượt con còn đó, lượt cha hiện `ABORTED` (suy ra, như D3). Lượt con `partial` không bao giờ thay lượt đủ.
- `recordCommand` nhận `readReport` cho báo cáo không phải node:test (Vitest JSON); có nó thì số ca chỉ lấy từ tệp báo cáo.
- `source.lock_digest` đọc `pnpm-lock.yaml`, rồi `package-lock.json`, rồi `yarn.lock`.
- Không đổi khuôn `bizcity_verification_run@1`.

## 8. Bổ sung 2026-12-24: gói biên nhận đã lọc được commit (LL4 của vòng học)

<!-- [2026-12-24 10:45 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 — chủ chốt 2026-12-24 ("đồng ý"): công bố lượt test đã niêm phong vào repo để bài học lên LL4 -->

**Trạng thái:** chấp nhận (chủ chốt 2026-12-24). Không thay D3: sổ cục bộ vẫn gitignore.

**Bối cảnh.** Hợp đồng vòng học (bizcity-platform PHASE-003 · 60) đặt LL4 = `learningState: verified`: mỗi test của bài học có một lượt PASS có commit, có `run_id`, đo trên cây sạch. Hai nguồn hôm nay đều không đủ: `trust-evidence.json` chỉ phủ các tệp trong rubric Trust; sổ cục bộ thì không ai khác đọc được. Đo trên main ngày 2026-12-24: bảy bài học ở LL3, không bài nào lên LL4 (`NO_RUN_RECEIPT`).

**Quyết định.** §6 nói "chỉ gói phát hành đã lọc mới được công bố". Mục này định nghĩa gói đó cho biên nhận của bài học:
- **Nơi:** `docs/trust/bien-nhan/`, là một sổ `bizcity_verification_run@1` bình thường (`runs/<run_id>/manifest.json`, `runs/<run_id>/artifacts/*.xml`, `history.jsonl`). Không khuôn mới, không bộ đọc mới.
- **Ghi:** `node tools/cong-bo-bien-nhan.mjs --tu <sổ cục bộ> <run_id> …`. Chỉ nhận lượt `kind: test`, `status: PASS`, `source.dirty: false`, mọi ca đạt (không bỏ qua), có `relations.failure_refs` dạng `L-xxx` và có JUnit. Manifest phải qua `checkRun` (gồm R-VR-9); JUnit được quét bằng cùng danh sách `LEAKS`.
- **Lọc (D8):** chỉ chép manifest và JUnit. `output.log` cùng mọi artifact khác ở lại máy; manifest vẫn kê chúng, nên `verify` báo "unavailable", không báo lỗi.
- **Đọc:** `kiem-loi-da-gap` đọc thư mục này mặc định cho repo này và mọi repo khai bằng `--kho`, bằng chính `receiptsFromLedger` của `--so-bang-chung`. Gói evidence chưa dựng ⇒ báo, không có biên nhận (đóng, không nới).
- **Kiểm:** `node tools/cong-bo-bien-nhan.mjs --check` (test `packages/platform/test/cong-bo-bien-nhan.test.mjs`): lượt sửa tay, thiếu chỉ mục, có `output.log`, lượt không đủ điều kiện ⇒ KHÔNG ĐẠT. `.gitattributes` giữ nguyên byte (`-text`) để băm không đổi giữa các máy.
- **Biên nhận khớp theo tệp test, không theo mã bài học.** Một lượt của tệp test chặn nhiều bài học thì nâng tất cả các bài đó; `failure_refs` chỉ ghi bài nào khiến lượt được chạy.

**Không làm.** Không commit sổ cục bộ, không đổi khuôn, không chạy lại test trong CI để sinh biên nhận (CI đang khoá). Lượt được đo trên máy là `environment.type: local`; người đọc thấy rõ điều đó trong ghi chú của `learningState`.
