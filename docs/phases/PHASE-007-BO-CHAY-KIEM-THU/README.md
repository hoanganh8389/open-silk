# PHASE-007 — Bộ chạy kiểm thử thích ứng (Adaptive Test Runner)

<!-- [2026-12-13 02:45 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-00 — kiểm kê, capability map, quyết định thiết kế, trạng thái nghiệm thu (đầu bài "OpenSilk Adaptive Test Runner" 13/12/2026) -->

<!-- [2026-12-13 04:38 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — chủ duyệt phase, merge #692 và bizcity-platform#186 -->
**Trạng thái:** chủ dự án duyệt ngày 13/12/2026. ATR-01…03 có mã (PR #692). <!-- [2026-12-13 10:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — ATR-04 / 06 / 07 và làm cứng -->ATR-04 (pilot), ATR-06 (đo), ATR-07 (hướng dẫn) đã làm ở đợt hai cùng ngày; ATR-05 chờ bản phát hành open-silk có `bizcity-test`.
**Đầu bài:** "OpenSilk Adaptive Test Runner — kiểm chứng nhanh hơn, không giảm độ tin cậy" (13/12/2026). Đầu bài là tiêu chí nghiệm thu, không thay luật repo.
**Lane:** R. **Mức:** K1 (thêm mới + một khe trong bộ ghi bằng chứng).

## 1. Kiểm kê (origin/main `29057553`, 2026-12-13)

| Có sẵn | Ở đâu | Quyết định |
|---|---|---|
| Chạy một lệnh: timeout, huỷ, dọn cây tiến trình, log đã lọc, ghi một lượt | `packages/testing/src/evidence/record.ts` `recordCommand` | **REUSE** — mỗi mẻ là một lượt con; không viết bộ chạy tiến trình thứ hai |
| Sổ lượt, artifact, băm, ghi-một-lần, khoá | `evidence/store.ts` | **REUSE** + sửa nhỏ (§3 ①) |
| Khuôn `bizcity_verification_run@1` | bizcity-platform, bản ghim ở `evidence/chuan-ghim.ts` | **REUSE** — không thêm trường, không đổi schema |
| `testDbName` + `TEST_DB_SUFFIX` | `packages/testing/src/index.ts` | **REUSE** — mỗi mẻ một hậu tố |
| `freshDb` | như trên | không gọi từ bộ chạy: nó đặt `process.env` và `DROP DATABASE … WITH (FORCE)` không kiểm chủ; app vẫn gọi trong tiến trình test riêng |
| `runPool` | `conformance/pool.ts` | không dùng được: worker thread chung `process.env`, bộ chạy cần tiến trình riêng |
| Sharding của runner | Vitest `--shard`, Node `--test-shard` | không dùng: chia cố định theo số làn, không cân tải, không chứng minh được phạm vi |
| Mẻ 40 tệp, mỗi mẻ một CSDL | script phát hành open-ketoan 0.6.0 (ngoài repo) | **ADAPT** — cùng cách chia, thêm chạy song song, đối chiếu phạm vi, bằng chứng |
| Phán PASS / FAIL cả phạm vi | không có | **A** — `runner/aggregate.ts` (hàm thuần) |
| Lập kế hoạch, cách ly CSDL theo lượt | không có | **A** — `runner/{plan,isolate,batch,run}.ts` |

Tra thư viện (`library-agent` theo bản ghim): **chưa chạy** — tra bằng `git grep` trên `origin/main` của open-silk, open-ketoan, bizcity-platform, opensilk-benchmarks, opensilk-skills: không có bộ chạy song song tương đương.

**Core Admission:** đường A, công cụ dev (`devDependencies`), không nằm trong vùng tin cậy runtime, không thêm phụ thuộc, không thêm bảng / service. Người cần đầu tiên: open-ketoan (539 tệp, 14 mẻ tuần tự). App thứ hai: chưa đo.

## 2. Thiết kế

```text
bizcity.test.json ─► plan (phạm vi đóng băng: tệp, mẻ, commit, lock, băm test + cấu hình)
                       └─ Vitest: đối chiếu với `vitest list --filesOnly`, lệch ⇒ dừng
                  ─► hàng đợi mẻ ─► N làn (mỗi mẻ: CSDL riêng, env riêng, một lượt con)
                                     warmup (tuỳ chọn) → song song → mẻ độc quyền (khoá toàn máy chủ)
                  ─► judgeRun (thiếu / trùng / thừa / lệch nguồn / skip không khai / dọn lỗi ⇒ không PASS)
                  ─► lượt cha: plan.json + aggregate.json (run_id + sha256 từng lượt con)
```

- **Mẻ trong hàng đợi thay cho cân theo lịch sử thời lượng:** làn rảnh lấy mẻ kế tiếp, tự cân tải. Cân theo lịch sử (ATR-08) để sau.
- **`node:test`:** mỗi tệp một mẻ. **Vitest:** mẻ `batchSize` tệp, đọc reporter JSON có sẵn; `--no-file-parallelism` bên trong.
- **Trần worker:** số yêu cầu, hạ theo 8 / CPU / RAM trống / kết nối PostgreSQL trống, in lý do. Mặc định 1. Không có `auto`.
- **An toàn CSDL:** chỉ `TEST_DATABASE_URL`, host cục bộ hoặc đã khai; `DATABASE_URL` của máy bị gỡ khỏi tiến trình con; tên chứa `test` và dấu lượt + mẻ; chỉ xoá CSDL mang đúng dấu đó.
- **Full PASS** = `PASS` + phạm vi đủ + cây sạch. Cổng phát hành dùng `bizcity-test inspect --run-id … --require-full`.
- **Lùi lại:** lệnh test cũ không đổi; bỏ bộ chạy là về như trước.

## 3. Chỗ khác đầu bài, cần chủ biết

1. **Lượt cha mở trước, lượt con chốt trong lúc cha còn chạy** (đầu bài §5) không ghi được trên sổ cũ: `commitRun` đòi lượt cha đã chốt (`RELATION_UNKNOWN`). Đã sửa: riêng `parent_run_id` được trỏ tới lượt đang mở ([ADR-0016 §7](../../adr/ADR-0016-so-bang-chung-kiem-chung.md)).
2. **Bộ ghi không đọc được Vitest** (`UNKNOWN / REPORT_UNREADABLE`) và **không băm `package-lock.json`**. Đã thêm `readReport` và `lockDigest`.
3. **Bố trí:** không xuất subpath `./runner`; chỉ có lệnh `bizcity-test` (chưa app nào cần API).

## 4. Trạng thái nghiệm thu

| AT | Trạng thái | Bằng chứng (test trong `packages/testing/test/`) | Còn thiếu |
|---|---|---|---|
| 01 | VERIFIED trên mẫu | `runner-plan`; đối chiếu với Vitest 2.1.5 thật (chạy tay) | — |
| 02 | VERIFIED trên mẫu | `runner-run`: native = 1 worker = 4 worker | app thật |
| 03 | VERIFIED trên mẫu | `runner-pg`: 1 / 2 / 4 worker, PostgreSQL 16 thật | oracle / bất biến app thật |
| 04 | VERIFIED trên mẫu | `runner-pg`: hai lượt đồng thời | — |
| 05 | VERIFIED | `runner-plan`, `runner-run` | — |
| 06 | IMPLEMENTED | env riêng từng tiến trình; `serial` do app khai | không tự phát hiện trạng thái dùng chung; chưa thử RLS |
| 07 | VERIFIED một phần | timeout mẻ / cả lượt, fail-fast, trần worker, không CSDL mồ côi, cây tiến trình khi quá giờ, SIGINT ⇒ ABORTED (Linux), worker chết ⇒ `FILE_NOT_RUN`, `clean` (PostgreSQL thật) | chưa đo đĩa; SIGINT chưa thử trên Windows; chưa thử ngắt giữa lúc mẻ có CSDL |
| 08 | VERIFIED trên mẫu | 540 tệp, manifest qua `verification-run-check` | vector cross-run ở platform |
| 09 | VERIFIED | đột biến `judgeRun`, sửa trộm manifest con | — |
| 10 | VERIFIED | `runner-run`: lượt đỏ còn nguyên, chạy lại là một phần | — |
| 11 | VERIFIED một phần | không có mật khẩu / đường dẫn app trong bằng chứng | chưa rà mọi loại log |
| 12 | VERIFIED trên máy cục bộ (LOCAL_ONLY) | chuỗi `pnpm test` đầy đủ: run `20261213T085047438Z-4758d932bcd187e1`, commit `ec3d9280`, 1764 ca = 1751 đạt · 0 đỏ · 13 bỏ qua; các máy kiểm tĩnh | CI chưa chạy (khoá thanh toán); `code-quality-check` đỏ sẵn trên `main` (2 nợ cũ), phase này không thêm |
| 13 | VERIFIED trên pilot nhỏ | `opensilk-pilot` (lõi phát hành 0.8.0-beta.20): chạy gốc = 1 = 2 worker = 6/6 ca, `inspect --require-full` mã 0 (mục 8) | app lớn hơn; open-ketoan |
| 14 | VERIFIED | mục 8 và [opensilk-benchmarks#30](https://github.com/hoanganh8389/opensilk-benchmarks/pull/30): protocol, run_id, trung vị, số mẫu, lượt đỏ | chỉ một bộ test, một máy |
| 15 | DOCUMENTED | [hướng dẫn](../../guides/ADAPTIVE-TEST-RUNNER.md), một lệnh, một tệp cấu hình | chưa có người ngoài dùng, chưa có biên nhận áp dụng |

Speedup trên app thật: **UNKNOWN** (pilot quá nhỏ). Trên bộ test lõi xem mục 8; không dùng làm tuyên bố chung.

## 5. Bản nháp adapter cho open-ketoan (chưa áp, chưa chạy)

```json
{
  "repo": "open-ketoan", "runner": "vitest", "dir": "apps/api", "roots": ["test"], "suffix": [".test.ts"],
  "serial": ["test/site-", "test/uar-g4-site", "test/b10-", "test/db-migration-", "test/ketoan-legacy-ban-sao", "test/nt-dm-001-"],
  "batchSize": 40, "warmup": true,
  "database": { "env": "DATABASE_URL", "prefix": "kt_test" }
}
```

Rủi ro phải kiểm ở pilot:
- Test `site-*` tạo **vai theo slug cố định**, vai là của cả máy chủ ⇒ phải nằm trong `serial`; hai lượt chạy đồng thời chỉ an toàn nhờ khoá máy chủ của mẻ độc quyền.
- Tiền tố CSDL ≤ 38 ký tự vì test còn nối `_pctl2`, `_kp_<giờ>`.
- Migration tạo vai dùng chung cả máy chủ: `warmup` che lần tạo đầu, `GRANT` đồng thời vẫn có thể va (`tuple concurrently updated`).
- Test in "KẾT LUẬN: KHÔNG ĐẠT" ra màn hình sẽ làm mẻ thành FAIL (luật L-165 của bộ ghi).
- Bộ chạy bị giết cứng để lại CSDL mang dấu lượt: dọn bằng `bizcity-test clean --run-id <id>`.
- Đã chạy `plan` (không chạy test) trên open-ketoan `v0.6.0` (`1938d287b`): 540 tệp, 14 mẻ, 1 mẻ chạy riêng, khớp `vitest list`; mọi tệp tạo / đổi vai CSDL nằm trong `serial`.
- Test tự dựng CSDL từ `TEST_DATABASE_URL` mà viết `DATABASE_URL ??=` phải trỏ `database.env` sang tên khác (đã gặp ở mục 8).

## 6. Việc kế tiếp

- [x] Chủ duyệt phase và phạm vi (ATR-00)
- [x] ATR-01 planner + dry-run · [x] ATR-02 bể tiến trình, cách ly · [x] ATR-03 bằng chứng cha / con (phần open-silk)
- [x] ATR-03 phần platform: luật + vector cross-run — [bizcity-platform#186](https://github.com/hoanganh8389/bizcity-platform/pull/186), chủ duyệt đổi chuẩn 13/12/2026
- [x] ATR-04 pilot trên `opensilk-pilot` (chưa làm release candidate: cần chủ quyết phát hành open-silk)
- [ ] ATR-05 adapter open-ketoan — 0.6.0 đã phát hành; còn chờ bản open-silk có `bizcity-test`, rồi theo R-FLOW của open-ketoan
- [ ] ATM-4…7 tăng tốc an toàn (Impact Mapping, Impact Cache, Evidence Cache, Safe Selective Testing): [roadmap + phản biện Lean](ATM-4-7-TANG-TOC-AN-TOAN.md) <!-- [2026-12-19 05:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4…7 -->
- [x] ATR-06 đo native / 1 / 2 / 4 · [x] ATR-07 hướng dẫn opt-in · [ ] ATR-08 (tuỳ kết quả) bộ lập mẻ theo lịch sử, `auto`

## 7. Các lượt kiểm trên container (13/12/2026)

Lịch sử lượt đỏ giữ nguyên ở đây. Thư mục bằng chứng của lượt 1 và 2 đã bị ghi đè khi dùng lại thư mục tạm, chỉ còn số đếm và tên ca.

| Lượt | run_id | Kết quả | Ca đỏ và nguyên nhân |
|---|---|---|---|
| 1 | `20261213T074534974Z-e8196db044451f69` | FAIL: 1744 đạt · 7 đỏ · 13 bỏ qua | 3 ca `runner-pg` (fixture thiếu `allowHosts`, đã sửa); AT-16 ca 2 (test ghi cứng `127.0.0.1`); AT-30, AT-31 (kho pnpm thiếu metadata); EL-AT-10 (thư mục làm việc `/w` quá ngắn) |
| 2 | không ghi lại | FAIL: 1748 đạt · 3 đỏ · 13 bỏ qua | DX-AT-08 (PostgreSQL tin kết nối `localhost`); AT-30, AT-31 (như lượt 1) |
| 3 | `20261213T085047438Z-4758d932bcd187e1` | PASS: 1751 đạt · 0 đỏ · 13 bỏ qua | môi trường đã chỉnh: `localhost` phải có mật khẩu, kho pnpm làm ấm trước |

## 8. Pilot và số đo (13/12/2026, đợt hai)

<!-- [2026-12-13 10:04 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 ATR-04 / ATR-06 -->

**Pilot** `opensilk-pilot` `e8b9bf8` (bản clone tạm, chỉ thêm `bizcity.test.json`), 2 tệp / 6 ca, mỗi cấu hình 3 lần: chạy gốc 4,8–6,4 s; 1 worker 5,4–7,2 s; 2 worker 5,8–6,4 s. Không nhanh hơn. Lượt 2 worker `20261213T122015060Z-16b61dbde61b859e` qua `inspect --require-full`.

**Bộ test lõi** (`packages/platform`, 180 tệp / 955 ca, container 4 CPU):

| Cách chạy | Số lượt | Giây (trung vị) | CPU s (trung vị) | RAM đỉnh MB (trung vị) |
|---|---|---|---|---|
| gốc | 5 | 644 | 336 | 996 |
| 1 worker | 2 | 712 | 354 | 1066 |
| 2 worker | 2 | 346 | 330 | 1127 |
| 4 worker | 2 | 296 | 458 | 1283 |

So với gốc: 1 worker chậm hơn khoảng 10%, 2 worker nhanh khoảng 1,9 lần, 4 worker khoảng 2,2 lần nhưng tốn thêm khoảng 40% CPU so với 2 worker. Mặc định vẫn là 1 worker. Một lượt đo trước đó đỏ 3 ca vì cấu hình đo sai; chi tiết ở repo benchmarks.
