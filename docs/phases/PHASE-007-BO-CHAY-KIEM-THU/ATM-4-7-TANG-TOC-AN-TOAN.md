# ATM-4 … ATM-7 — Adaptive Test Memory: tăng tốc an toàn

<!-- [2026-12-19 05:54 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4…7 — rà soát hiện trạng, roadmap, phản biện Lean (đầu bài "Adaptive Test Memory — Safe Acceleration" 19/12/2026) -->

**Thuộc:** [PHASE-007](README.md) (bộ chạy kiểm thử thích ứng) · ONE SILK RULE v0.2. **Lane:** I. **Mức:** K1 (công cụ dev, `devDependencies`, ngoài vùng tin cậy runtime).
**Mục tiêu:** Never rediscover the same impact. Never rerun what can be safely verified. Never sacrifice trust for speed.
**Luật cứng:** mọi cổng phát hành vẫn chạy đủ (`inspect --require-full`) cho tới khi chủ duyệt chính sách chứng nhận. Thiếu dữ liệu hoặc không chắc ⇒ chạy đủ phạm vi. `UNKNOWN` không bao giờ là `PASS` hay "0 lỗi".

## 1. Hiện trạng đã kiểm (19/12/2026)

Mốc: open-silk `origin/main` `ea01fc18` · bizcity-platform `ae4aa1e` · opensilk-benchmarks `2c434d6` · open-ketoan `65e76d8`.

| Có sẵn | Ở đâu | Trạng thái thật | Dùng cho |
|---|---|---|---|
| Lập phạm vi, chạy song song có cách ly CSDL, phán phạm vi đủ | `packages/testing/src/runner/{plan,run,isolate,aggregate}.ts` | VERIFIED (PHASE-007 §4) | mọi lát |
| ATM-1 `--prioritize` theo Trust Silk | `runner/priority.ts` | đo 2 lượt (#783, #788): hồi quy checksum migration lộ ở 4,4 s thay vì 198 s — **một lượt, không tuyên bố tiết kiệm** | giữ nguyên |
| ATM-2 `--shadow-since` (đề xuất, vẫn chạy đủ, đo `shadow_missed`) | `runner/shadow.ts`, `plan-memory.ts` | #790 | khung đo của ATM-7 |
| ATM-3 `shadowIgnore` + Silk chỉ ghim lại | `shadow.ts`, `config.ts` | #792; 32 ⇒ 14 tệp đề xuất | giữ |
| Đo `shadow_missed` trên 5 bản sửa cài lại | hướng dẫn §4 (#794) | **sót 5/5**: Trust Silk nêu tệp test, không nêu tệp nguồn ⇒ đề xuất 0 tệp, "không tự tin" (đúng). Theo import: trực tiếp bắt 2/5, bắc cầu 4/5 nhưng đề xuất 127–161/204 tệp; `kiem-tien.test.mjs` đọc mã như dữ liệu, không đồ thị import nào tới | lý do của ATM-4 |
| #797 | — | **không phải** benchmark chọn bóng: chứng minh #678 có test (`backup-access-retry`) nhưng test đó bỏ qua trên Windows (chế độ tệp POSIX) ⇒ ca lịch sử phải chạy trên Linux | corpus ATM-7 |
| Sổ bằng chứng `bizcity_verification_run@1`: lượt cha / con, băm, ghi-một-lần | `evidence/{record,store}.ts` | VERIFIED | nguồn duy nhất của ATM-6 |
| Dùng lại lượt nền theo (commit sạch, tên, lệnh) | `evidence/gate.ts` `findBaseline` | có, mức **cả lệnh** | ATM-6 hạ xuống mức tệp |
| Kiểm kê symbol, cạnh dùng lại tĩnh | bizcity-platform `tools/symbol-inventory.mjs` (`scan`, `uses`) | có, nạp `typescript` của repo app | ATM-4c (tuỳ đo) |
| Open Neuralese | bizcity-platform `tools/neuralese*.mjs` | tri thức nghiệp vụ / Silk, không có cạnh mã ⇒ test | không dùng cho ATM-4 (ghi rõ để không ép dùng) |
| 30 Trust Silk gốc + Stability Maturity | `docs/silk/trust.*`, `tools/stability-*.mjs` | 30/30 có kết quả; PS-01 FAIL (Q-STAB-6 C) | Silk nêu verifier ⇒ cạnh Silk → test |
| open-ketoan | `apps/api` Vitest 2.1.5, 718 tệp test, `@bizcity/testing` 0.9.6 | có `bizcity.test.json` (ATR-05, #2196) <!-- [2026-12-20 03:11 PM Johnny Chu - Chu Hoàng Anh] PHASE-007 — ATR-05 -->; 22 Silk, 1 Trust | pilot ATM-7 (cần ATR-05 trước) |
| opensilk-benchmarks | `docs/measurements/2026-12-13-bizcity-test.md` | khuôn đo: protocol, run_id, trung vị, số mẫu | nơi ghi số đo |

## 2. Phản biện Lean — quyết định thiết kế

| # | Câu hỏi | Quyết định | Vì sao |
|---|---|---|---|
| L1 | Có cần sổ / registry "impact map" không? | **Không.** Cạnh ảnh hưởng là **dữ liệu suy ra** từ mã (import), từ Trust Silk (test nó nêu) và từ luật "toàn cục" cố định; chỉ đệm lại (ATM-5), xoá đệm vẫn dựng lại được y hệt | Zero Core Duplication, One Silk Rule |
| L2 | Ai khai tệp nguồn ↔ test? | Không ai khai tay. Thêm tay vào Silk = registry trá hình, lệch mã. Chỗ đồ thị import không thấy (test đọc mã như dữ liệu, như `kiem-tien`) thì **tự phát hiện** test có đọc tệp của repo bằng `fs` ⇒ đánh dấu `broad` ⇒ luôn chạy | không bắt contributor khai metadata |
| L3 | Có thêm `typescript` / parser không? | Không cho ATM-4a: trích specifier `import` / `export … from` / `import('literal')` / `require('literal')` bằng bộ đọc nhẹ; specifier không phải chuỗi cố định ⇒ `unresolved` ⇒ test đó `broad`. Symbol-level (ATM-4c) dùng `symbol-inventory uses` của platform **chỉ khi** đo cho thấy tệp-mức quá rộng | không thêm phụ thuộc |
| L4 | Đổi nào không suy được? | Danh sách **toàn cục cố định** trong mã (không cấu hình được để nới): lockfile, `package.json`, `tsconfig*`, `bizcity.test.json`, migration / SQL, `.env*` mẫu, tệp cấu hình test runner, bản thân `packages/testing` ⇒ **chạy đủ** | thiếu chắc chắn ⇒ full scope |
| L5 | Đệm ở đâu? | `.bizcity/cache/` (đã bị git bỏ qua như `.bizcity/evidence/`), tệp JSON có `version`, `analyzer`, `fingerprint`; sai khuôn / sai phiên bản ⇒ bỏ đệm, phân tích lại | không CSDL, không service |
| L6 | Bằng chứng dùng lại lưu ở đâu? | **Không có sổ thứ hai.** ATM-6 tra trực tiếp sổ `bizcity_verification_run@1` (lượt con theo mẻ / tệp) bằng khoá vân tay ghi trong manifest con; ATM-5 chỉ đệm cạnh, không đệm kết quả | một sổ bằng chứng |
| L7 | Kết quả dùng lại hiện thế nào? | Trạng thái riêng từng tệp: `RUN_PASS` · `REUSED_VERIFIED` (kèm `run_id` nguồn) · `UNKNOWN`. Lượt có tệp dùng lại **không bao giờ** là `PASS (full)`; `--require-full` từ chối | không biến cache hit thành "vừa chạy" |
| L8 | Scoreboard đo ở đâu? | Sinh từ `plan.json` + `aggregate.json` + sổ, không đếm tay; số dự báo ghi nhãn `projected`, số chưa đo là `UNKNOWN` | không làm đẹp số |
| L9 | Contributor có bị chặn không? | Không: mọi tính năng là opt-in (`--impact`, `--reuse`, `--select`); đệm hỏng ⇒ chạy đủ, không lỗi; không có trường bắt buộc mới trong Silk hay cấu hình | không chặn người không liên quan |

## 3. Roadmap

Mỗi lát: Contract → Code → Self-check / test (có đột biến) → Record (CLAIMS, CHANGELOG, hướng dẫn, bằng chứng). Không lát nào bỏ test ở cổng phát hành.

### ATM-4 — Trust Silk Impact Mapping

| Lát | Làm gì | Nghiệm thu |
|---|---|---|
| 4a | `runner/impact.ts` (hàm thuần): đồ thị import tệp-mức của tệp test (bắc cầu, ánh xạ `dist/**.js` ⇒ `src/**.ts` theo `tsconfig` của gói), phát hiện test `broad` (đọc tệp repo bằng `fs`, specifier động), luật toàn cục L4; `plan --shadow-since --impact` ghi cạnh + lý do vào `plan.json` | AT-4a-1: trên 5 ca #794 đề xuất **có lý do** cho từng tệp đỏ (sót = 0) hoặc ghi rõ ca nào sót và vì sao; AT-4a-2: đổi tệp toàn cục ⇒ `fallback: full`; AT-4a-3: đột biến bỏ luật `broad` ⇒ ca `kiem-tien` bị sót (test bắt) |
| 4b | Gộp cạnh Trust Silk (Silk nêu verifier ⇒ cạnh Silk → test, Silk đổi ⇒ mọi test nó nêu) với cạnh import; mỗi tệp đề xuất có chuỗi lý do `source → … → test` | AT-4b: tệp đề xuất nào cũng in được ít nhất một đường; không có tệp đề xuất "không lý do" |
| 4c | (chỉ khi 4a quá rộng) thu hẹp theo symbol bằng `symbol-inventory uses` | đo trước / sau trên cùng corpus; không thu hẹp nếu làm tăng sót |

### ATM-5 — Impact Cache

| Lát | Làm gì | Nghiệm thu |
|---|---|---|
| 5a | Đệm danh sách import của **từng tệp** theo `sha256(nội dung) + analyzer version`; đồ thị dựng lại từ đệm; `.bizcity/cache/impact/<analyzer>/…` | AT-5a-1: lượt ấm cho cùng kết quả byte-như-nhau với lượt lạnh; AT-5a-2 (đột biến): sửa một tệp nguồn ⇒ đúng mục của nó bị vô hiệu, kết quả đổi đúng; AT-5a-3: đổi analyzer version / tsconfig / cấu hình ⇒ bỏ toàn bộ; đệm hỏng khuôn ⇒ bỏ, không lỗi |
| 5b | Đo `Impact Analysis Duration`, `Impact Cache Hit Rate`, `Cache Invalidation Accuracy` (so lượt ấm với lượt lạnh dựng lại trên cùng commit: lệch ⇒ false hit) | số đo ghi vào `plan.json`; lệch ⇒ lượt đó `fallback: full` và báo |

### ATM-6 — Evidence Cache (trên sổ hiện có)

| Lát | Làm gì | Nghiệm thu |
|---|---|---|
| 6a | Vân tay của tệp test = băm (nội dung tệp test + nội dung mọi tệp trong vùng ảnh hưởng + lockfile + cấu hình + phiên bản Node / nền tảng / PostgreSQL chính + phiên bản bộ chạy + phiên bản lõi); ghi vào manifest lượt con (`recipe` / `scope`, không đổi schema — kiểm với `verification-run-check` của platform trước khi chọn trường) | AT-6a: cùng đầu vào ⇒ cùng vân tay trên hai máy; đổi bất kỳ thành phần ⇒ vân tay khác (vector) |
| 6b | `run --reuse`: tệp có lượt con nguồn **PASS, cây sạch, đủ artifact, băm khớp, không flaky** (cùng vân tay từng có FAIL ⇒ flaky ⇒ không dùng lại) cùng vân tay ⇒ `REUSED_VERIFIED`, không chạy; còn lại chạy | AT-6b-1: không bao giờ dùng lại từ FAIL / SKIP / dirty / thiếu artifact (vector âm); AT-6b-2: lượt có tệp dùng lại ⇒ phán không phải `PASS (full)`, `--require-full` từ chối; AT-6b-3 (đột biến): sửa nội dung tệp nguồn trong vùng ⇒ không dùng lại |
| 6c | Đo `Evidence Cache Hit Rate`, `Verified Reuse Rate`, `Actual Test Execution Avoided`, chi phí kiểm chứng đệm, `False Cache Hit Rate` (lượt kiểm chéo: chạy lại tệp đã dùng lại, so kết quả) | false hit > 0 ⇒ tắt dùng lại tới khi sửa |

### ATM-7 — Safe Selective Testing

| Bước | Làm gì | Điều kiện qua |
|---|---|---|
| 7a Shadow | `--shadow-since --impact` (vẫn chạy đủ) trên mọi PR của lane I; ghi `shadow_missed` | — |
| 7b Đo | corpus lỗi lịch sử: 5 ca #794 + ca #678 (Linux, linux-ref) + các ca mới từ Sổ lỗi đã gặp có tệp test; mỗi ca: cài lại lỗi, chạy đủ, so đề xuất | `shadow_missed = 0` trên **toàn bộ corpus** và trên ≥ 20 thay đổi thật liên tiếp, đề xuất "tự tin" |
| 7c Pilot opt-in | `run --select` (chạy đề xuất + mọi `broad` + mọi tệp không xác định; còn lại `UNKNOWN`, không PASS) trên nhánh của người tự chọn; open-ketoan sau ATR-05 | tuần pilot không có hồi quy lọt; mỗi lượt chọn có lượt đủ đối chứng trong 24 giờ |
| 7d Mở | **chủ duyệt** chính sách | cổng phát hành vẫn `--require-full` cho tới khi có chính sách chứng nhận riêng được duyệt |

## 4. Scoreboard (sinh tự động)

| Chỉ số | Nguồn | Thực đo / dự báo | Khi không có |
|---|---|---|---|
| Full Test Duration | lượt cha đủ phạm vi, cùng commit / máy | thực đo | UNKNOWN |
| Adaptive Test Duration | lượt `--select` / `--reuse` | thực đo | UNKNOWN |
| Time to First Failure | `first_failure_ms` (ATM-1) | thực đo | UNKNOWN khi không có ca đỏ |
| Impact Analysis Duration | `plan.json` | thực đo | — |
| Impact Cache Hit Rate | `plan.json` | thực đo | UNKNOWN khi chưa bật |
| Evidence Cache Hit Rate · Verified Reuse Rate · Actual Test Execution Avoided | `aggregate.json` | thực đo | UNKNOWN |
| Missed Regression Rate | corpus 7b + lượt đối chứng | thực đo; mẫu số ghi rõ | UNKNOWN khi corpus rỗng — **không** là 0 |
| False Cache Hit Rate · Cache Invalidation Accuracy | lượt kiểm chéo 5b / 6c | thực đo | UNKNOWN |
| CPU · RAM · tài nguyên tiết kiệm | `process.resourceUsage` của tiến trình con (đã có trong bộ ghi? kiểm ở lát 6c) | thực đo | UNKNOWN |
| Chi phí kiểm chứng đệm | thời gian băm + đọc sổ | thực đo | — |
| Tỷ lệ fallback về full | `plan.json` | thực đo | — |

Số "dự báo" (ví dụ suy từ một lượt) ghi nhãn `projected` và không đưa vào OpenSilk Growth.

## 5. Benchmark

Protocol theo khuôn opensilk-benchmarks (2026-12-13): cùng máy, cùng commit, cùng dữ liệu, ≥ 3 lượt mỗi cấu hình, trung vị + khoảng, tách lạnh / ấm. Cấu hình: chạy gốc · bộ chạy song song · `--prioritize` · `--shadow-since` · `+impact` · `+impact cache` · `+reuse` · `--select`. Ca Linux chạy trên linux-ref (máy dùng chung — Q-STAB-6: số thời gian chỉ so trong cùng lượt). Chỉ số đã kiểm chứng (đủ mẫu, có run_id, sót = 0 hoặc nêu rõ) mới được chép sang OpenSilk Growth, kèm điều kiện đo.

## 6. Rủi ro đã biết

- Đồ thị import bỏ sót cạnh ngoài mã (fixture, SQL nạp bằng `readFileSync`, biến môi trường) ⇒ L2 `broad` + L4 toàn cục; corpus 7b đo phần còn sót.
- Test phụ thuộc trạng thái chung (vai PostgreSQL toàn máy chủ, cổng mạng) không lộ qua import ⇒ không dùng lại tệp `serial`.
- Flaky làm dùng lại sai ⇒ một lần FAIL cùng vân tay là đủ để cấm dùng lại.
- Windows bỏ qua test POSIX (#797) ⇒ một ca có thể "PASS" vì bị bỏ qua: SKIP không bao giờ được dùng lại; corpus có ca chạy trên Linux.

## 7. Trạng thái

Trạng thái từng lát ở [CHECKLIST.md](CHECKLIST.md), điểm và ca nghiệm thu ở [SCOREBOARD.md](SCOREBOARD.md) (sinh bằng lệnh). Bảng dưới chỉ giữ bằng chứng. <!-- [2026-12-20 09:17 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 -->

| Lát | Ghi chú | Bằng chứng |
|---|---|---|
| Rà soát + roadmap | xong | tài liệu này |
| 4a | <!-- [2026-12-19 06:16 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4a --> | `runner/impact.ts` + `plan --shadow-since REF --impact`; `test/runner-impact.test.mjs` 9/9. **AT-4a-1** (đo tĩnh, ngoại tuyến, cây hiện tại `a3bb6e42`, thay đổi = tệp nguồn của bản sửa, chưa chạy test): 5 ca #794 sót 0/5, mỗi tệp đỏ có chuỗi lý do (vd `src/db/client.ts ← test/l202-mat-ket-noi.test.mjs`); #622 [all] ⇒ FULL (`package.json`), không tính tệp toàn cục đề xuất 167/213. **AT-4a-2**: tệp toàn cục ⇒ `fallback: full` (test; đột biến bỏ luật ⇒ test đỏ). **AT-4a-3**: đột biến bỏ luật `broad` (import động / quét thư mục) ⇒ test đỏ; trên corpus, đột biến luật quét KHÔNG làm sót `kiem-tien` vì cạnh khác vẫn tới ⇒ bằng chứng là test đơn vị, không phải corpus. 40 PR gộp gần nhất: FULL 4 (tệp toàn cục), 36 còn lại đề xuất trung bình 47/213, tự tin 36/36 (xấp xỉ: vùng tính trên HEAD, không trên commit của từng PR). broad 32/213 · phân tích ~0,6–1 s · trung vị 97 tệp/test (lõi dính chặt: `env.ts` chạm 182 test). Script đo nằm ngoài repo; công cụ đo lặp lại được đi cùng 7b. Thẻ `@bizcity-impact scans` thêm ở 9 tệp lõi (chú thích, không đổi hành vi). Sót **thật** (chạy test) chưa đo — 7b |
| 4b | <!-- [2026-12-19 07:14 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b --> | Gốc đồ thị = tệp test + tệp mã mà Trust Silk nêu (verifier); thay đổi tới verifier qua import ⇒ mọi test Silk đó nêu, lý do `trust.x@v ⇐ import: … ← verifier`. Bộ chọn từ chối tệp đề xuất không lý do (lỗi, không lặng lẽ). `runner-impact.test.mjs` 11/11; đột biến bỏ cạnh verifier ⇒ test đỏ; đột biến làm mất lý do ⇒ 4 test đỏ. **Đo thật:** 30 Trust Silk của open-silk nêu 67 tệp test, **0** tệp mã; open-ketoan `origin/main` `c67448202` có 1 Trust Silk nêu verifier `tools/stab-inherit.mjs`, nhưng verifier chỉ import gói đã cài (`@bizcity/testing`, lõi trong `node_modules`) ⇒ đổi lõi hiện ở lockfile (toàn cục) ⇒ **hôm nay cạnh 4b chưa thêm test nào**; nó có tác dụng khi verifier import mã trong repo. Phụ: trên open-ketoan, test SI-02 tới 431 tệp, 5 lý do broad (dữ liệu sớm cho 7c) |
| 4c | quyết sau 7b <!-- [2026-12-19 07:14 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-4b --> | 4a đề xuất trung bình 47/213 trên 36 PR không toàn cục; chỉ thu hẹp theo symbol khi 7b cho thấy sót = 0 và lợi ích đo được |
| 5a | **đổi cách làm** <!-- [2026-12-19 07:26 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a --> | Đo trước khi xây đệm: trên open-silk (213 test, 5 lượt) phân giải đường dẫn chiếm ~70 % (530–765 / 760–1100 ms), gần như toàn `existsSync`/`statSync`. Thay bằng **cây git trong bộ nhớ** (một `git ls-files -co --exclude-standard`; không phải repo git ⇒ đọc đĩa như cũ): còn 274–333 ms, kết quả bộ lỗi và 40 PR không đổi, broad 32 không đổi; tệp mất đi chỉ là `node_modules/pg` (đổi gói đã hiện ở lockfile). open-ketoan `c67448202` (594 test): 4,0 s ⇒ ~1,5 s (cây 0,2 s; đọc tệp 874 ms, phân tích 218, phân giải 275); kết quả hai chế độ giống hệt. `plan.json` ghi `analysis_ms` (ngoài digest). Test 14/14; đột biến bỏ cây / bỏ tập thư mục đều bị bắt. **Đệm đĩa `.bizcity/cache/impact/` chưa xây**: phần còn lại để đệm tối đa là đọc + phân tích (~1,1 s trên open-ketoan) so với một lượt test nhiều phút; xây khi đo cho thấy phân tích > 5 % thời gian lượt. **Q-ATM-1: chủ đồng ý 2026-12-19** — gác đệm đĩa theo điều kiện đó. **Phát hiện cho 7c:** open-ketoan có 557/594 test broad chỉ vì 5 tệp quét thư mục / import động (`ledger.diagnostics.ts`, `vn-rulepacks/engine.mjs`, `setup-run.ts`, `mua-hang/log.ts`, `sdk-modules.ts`) ⇒ cần thẻ `@bizcity-impact` ở đó trước pilot |
| 5b | <!-- [2026-12-19 07:26 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-5a --> | `analysis_ms` đã đo; `Impact Cache Hit Rate` / `Invalidation Accuracy` chỉ có nghĩa khi có đệm (theo Q-ATM-1) |
| 6a | <!-- [2026-12-19 07:55 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6a --> | `run --fingerprint`: mỗi lượt con ghi `recipe.test_digest` (tệp test của mẻ), `recipe.config_digest`, `source.source_digest` (băm phiên bản bộ phân tích + đường dẫn + nội dung mọi tệp repo mà mẻ tới được, kể cả tệp trong thư mục được đọc); lockfile, Node, OS, CSDL đã có sẵn trong manifest. **Không thêm trường**: đúng các trường có sẵn của `bizcity_verification_run@1` (schema `additionalProperties: false`); không biết thì nằm trong `recipe.missing`. Mẻ có test broad hoặc đọc thư mục ngoài repo git ⇒ không có `source_digest` ⇒ 6b không bao giờ dùng lại. Băm tệp: blob id của git cho tệp được theo dõi chưa sửa (git đã băm trên nội dung chuẩn hoá xuống dòng), sha256 cho tệp sửa / chưa commit. Test `runner-fingerprint.test.mjs` 6/6 (hai thư mục ⇒ cùng vân tay; đổi / xoá tệp trong vùng kể cả gián tiếp ⇒ khác; ngoài vùng ⇒ như cũ; trả nội dung ⇒ trả vân tay; manifest hợp chuẩn qua `verifyRun`; CLI đầu-cuối); đột biến bỏ kiểm broad / bỏ cạnh thư mục / băm không theo nội dung đều bị bắt. **Đo:** open-silk 181/213 tệp test có `source_digest` (85 %), ~1,3–1,4 s; open-ketoan `c67448202` 32/594 (5 %, vì 557 broad — xem 5a), 5,7–8 s (dò import 3,6–3,8 s và `git ls-files` 1,3 s trên worktree vừa tạo; máy đo chung tải). Bản đầu băm byte cả repo cho test đọc gốc repo (30–60 MB, open-ketoan 12,6 s) ⇒ đổi sang blob id. **Chưa chứng minh:** cùng vân tay trên Windows và Linux (theo thiết kế blob id, chưa chạy so trên linux-ref); `fixture_digest` và phiên bản PostgreSQL vẫn `missing` |
| 6b | <!-- [2026-12-19 08:33 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6b --> | `run --reuse` (kéo theo `--fingerprint`): khoá = vân tay 6a + lockfile + OS + kiến trúc + Node + loại CSDL + phiên bản công cụ; tra **sổ bằng chứng hiện có** (`runner/reuse.ts`, không sổ thứ hai). Dùng lại chỉ khi lượt con nguồn PASS, `dirty: false`, `verifyRun` **không có vấn đề nào** (artifact mất ⇒ `complete: false`; chưa vào chỉ mục ⇒ không chứng minh được chưa sửa), lượt cha có kết quả từng tệp và băm manifest con khớp, không tệp nào hỏng / chưa chạy / skip / todo, và **chưa từng** có lượt nào cùng khoá mà không PASS (FAIL / flaky / SKIPPED / dừng ⇒ không bao giờ). Mẻ dùng lại: `REUSED_VERIFIED`, `run_id` = lượt con nguồn (`inspect` kiểm cả nó); lượt cha `full: false`, lệnh ghi `--reuse`, chỉ số `reused_batches` / `reused_files` (Actual Test Execution Avoided). Test `runner-reuse.test.mjs` 7/7: AT-6b-1 (lượt không vân tay, cây bẩn, artifact mất, skip, flaky ⇒ không dùng), AT-6b-2 (PASS không full, `inspect --require-full` từ chối), AT-6b-3 (sửa tệp gián tiếp ⇒ chạy lại). Đột biến bỏ từng luật (flaky, cây bẩn, kiểm bằng chứng, skip, "dùng lại vẫn full") đều bị bắt. Phát hiện khi viết test: `verifyRun.ok` vẫn true khi mất artifact ⇒ phải đòi không có vấn đề nào. Đo thật `packages/platform` (cùng commit, cùng máy, không sửa gì — trường hợp tốt nhất): lượt đủ `--fingerprint` 852 s (`20261219T131128341Z-3ff17eb18a864ad5`, BLOCKED vì 11 case skip chưa khai báo); hai lượt `--reuse` 316 s và 329 s (`20261219T132544913Z-0d066d16169de03c`, `20261219T132731427Z-9eaeb9e808ac5e06`; **chạy chồng nhau 3,5 phút** nên cả hai bị chậm thêm), mỗi lượt 158/213 mẻ `REUSED_VERIFIED`, 55 mẻ chạy: 32 không có digest (broad), 6 tệp có ca skip, 17 mẻ có lượt nguồn ghi `dirty: true` dù lượt cha sạch (nghi tệp tạm do test khác tạo trong vùng lúc chạy song song — chưa chứng minh, theo dõi ở 6c); BLOCKED như lượt nguồn, không full. Một cặp, máy chung: chưa phải benchmark. Chưa đo trên chuỗi PR thật (6c) và open-ketoan. |
| 6c | <!-- [2026-12-19 09:41 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-6c --> | Số đo ghi trong `aggregate.json › reuse` và chỉ số manifest: `reuse_eligible`, `reuse_hits` (Evidence Cache Hit Rate = hits / eligible), `reused_files` / `files_expected` (Verified Reuse Rate), `avoided_worker_ms` (thời gian worker của các mẻ nguồn), `reuse_lookup_ms` (chi phí đệm: vân tay + tra sổ + kiểm bằng chứng), lý do trượt đếm theo mã. `run --reuse-check`: chạy thật mọi mẻ, so từng tệp với kết quả sẽ được dùng lại ⇒ `reuse_checked` / `reuse_false_hits`; không kiểm chéo thì hai số này **vắng** (UNKNOWN, không phải 0). Trúng sai > 0 ⇒ `--reuse` tự tắt trong sổ đó tới khi có lượt kiểm chéo sạch. **Hai lỗ an toàn của 6a / 6b tìm thấy ở lát này và đã vá** (L-217): (1) vân tay không gồm tệp toàn cục (package.json, tsconfig, SQL, bộ chạy) mà 4a coi là phải chạy đủ; (2) lượt nguồn bị đổi commit / tệp giữa chừng vẫn được dùng. 17 mẻ nguồn `dirty` ở 6b: do `at33-release-check` đóng gói ngay trong cây nguồn và sửa tạm `package.json` (L-218, quan sát `git status` mỗi giây; bàn giao lane R). Test `runner-reuse.test.mjs` 14/14, bốn đột biến đều bị bắt. **Đo** `packages/platform`, cây sạch `fc9f6872`, 4 worker, máy dùng chung, một bộ ba lượt liền nhau: lượt nguồn 818 s (`20261219T140906953Z-235bb7cdd6c93e3b`, FAIL vì `sync-pull.test.mjs` đỏ một lần rồi xanh ở lượt sau ⇒ flaky, không bao giờ dùng lại); kiểm chéo 863 s (`20261219T142250458Z-10bc471cc3bb5a65`): **0 trúng sai / 167 mẻ đối chiếu**; `--reuse` 244 s (`20261219T143719212Z-a1dcacabefc3ad5f`): hit rate 167/181 (92 %), verified reuse 167/213 (78 %), tránh 2 420 s worker, chi phí đệm 4,2 s. Trượt: 32 không có vân tay, 8 dirty, 5 có ca skip, 1 flaky. Hai lượt sau BLOCKED vì 11 ca skip chưa khai (có từ trước), không lượt nào full. **Giới hạn:** kiểm chéo này ở cùng commit nên chứng minh kết quả lặp lại được, **không** chứng minh vân tay đủ đầu vào khi mã đổi (L-217 lọt đúng kiểu này); việc đó thuộc 7a / 7b. **Chuỗi PR** (dự báo `projected`, vùng ảnh hưởng của main hiện tại áp lên 40 PR gần nhất, giả định có lượt nguồn PASS sạch): 62 % mọi mẻ; 12 PR sửa mã platform trung vị 171/213 (25–177), 20 PR khác 179/213, 8 PR đổi tệp toàn cục 0. open-ketoan chưa đo `--reuse` (32/594 mẻ có vân tay). CPU / RAM của tiến trình con: bộ ghi chưa có, Node không trả `resourceUsage` của tiến trình con chạy bất đồng bộ ⇒ vẫn UNKNOWN |
| 7a | <!-- [2026-12-19 11:44 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7a --> | `bizcity-test shadow [--json]` (`runner/shadow-report.ts`) tổng hợp từ sổ bằng chứng hiện có. Lượt chỉ được tính khi chạy thật mọi tệp, dùng `--impact`, đề xuất tự tin, không rơi về chạy đủ và bằng chứng nguyên vẹn; lượt không đọc được vẫn được đếm (`unreadable`). Không có tệp đỏ ⇒ tỉ lệ sót là UNKNOWN, không phải 0. Tệp sót mà chạy lại xanh vẫn đếm là sót. Lệnh ghi trong manifest nay có `--impact`. Test `runner-shadow.test.mjs` (3 ca ATM-7a). **Đo:** 3 PR platform thật liên tiếp (#818, #819, #820) chạy lại trên lõi hiện tại, 4 worker: 3/3 lượt được tính (`20261219T153537353Z-a6957416adbbaecc`, `20261219T155509009Z-6635624e788e70ec`, `20261219T160554805Z-506a98501787dbac`), đề xuất 54,6 % số tệp, 2 tệp đỏ, **sót 1**. Tệp sót là `hai-ban-cai` (#819): chết cả tệp, không in gì; chạy lại cùng commit thì xanh 4/4 (`20261219T164146831Z-dc1f4cad603d25bf`). Nghi là L-160 (Node chết native trên Windows): chạy thẳng tệp có lần thoát 0xC0000409, nhưng sổ của lượt đỏ không giữ mã thoát nên chưa chứng minh. Tệp đỏ còn lại, `sync-pull` (#820), được đề xuất chọn; là L-219, chuỗi đo chưa có bản vá. Tỉ lệ sót thô 50 % trên n = 2, không đủ để kết luận về độ an toàn. Kiểm khoá dùng lại qua commit khác nhau: 1 lần báo xanh sai trên 293 mẻ, cùng tệp `hai-ban-cai`. Một lượt kiểm chéo độc lập khác ở cùng commit `fc4dcc8e` (`20261219T142353480Z-30fb3fece496318c`) thấy 2/175 mẻ khác: `sync-pull` (L-219, lỗi của test, đã vá) và `s046-luot-d2` (chưa rõ nguyên nhân); cả hai xanh ở lượt nguồn và lượt sau. Khai `at33-release-check` chạy một mình (`serial`, cấu hình cục bộ) thì 0 mẻ `dirty`, 175/213 mẻ dùng lại được so với 167 (xem L-218). **Giới hạn:** PR của lane I sửa bộ chạy nên luôn `fallback: full`, không đo được chọn test; vì vậy 7a chạy lại PR platform thật đã merge. PR đã merge thì xanh, nên phép thử bắt hồi quy thuộc 7b |
| 7b | corpus đã đo; còn ≥ 20 thay đổi thật liên tiếp <!-- [2026-12-20 12:56 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b --> | Gỡ từng bản sửa cũ trên nền `2a21fcd5`, chạy đủ 213 tệp. **5/5 ca: tệp test bắt đúng hồi quy đều nằm trong đề xuất.** Windows, 4 worker: #622 (`kiem-tien`) 167/213 tệp, `20261219T162101211Z-08bd64748cfc0331`; L-206 (`l206-tra-chu-module`) 169/213, `20261219T163501838Z-a7f7342015f9edbf`; L-202 (`l202-mat-ket-noi`) 196/213, `20261219T165623183Z-81bcbfe9342e61fc`; L-200 (`l200-touch-api-key`) 167/213, `20261219T171336794Z-9eb7a32fe7b75a99`. Bốn lượt này: 5 tệp đỏ, sót 0; tệp đỏ thứ năm `document-screen` (trong đề xuất) chết không in lỗi, chạy lại xanh (`20261219T174637775Z-dcf8d9e95112f1f3`). Linux (container Postgres 16, Node 24.15): #678 (`backup-access-retry`, quyền tệp 0644 thay vì 0600) 49/213. **Số thô trên Linux không bằng 0:** hai lượt, mỗi lượt sót 1 tệp không liên quan thay đổi. Lượt 1 `20261219T173552027Z-7263a7ff0d44967e`: `app-tren-ban-phat-hanh` đỏ vì bản clone thiếu tag (trên commit nền: thiếu tag đỏ, đủ tag xanh). Lượt 2 `20261219T174511441Z-c63e6937ac4750f4`, đủ tag, 6 worker: `auth-token-actions` đỏ vì ngưỡng thời gian 40 ms (L-220), chạy lại xanh (`20261219T175546675Z-e2ddd406af65b8f5`). **Chưa đạt tiêu chí sót = 0**, nên 7d vẫn đóng. Đề xuất trung bình 82 % số tệp ở 4 ca Windows: lợi ích còn nhỏ; 4c (thu hẹp theo symbol) quyết sau khi đủ 20 thay đổi thật |
| 7c | mã xong, pilot chưa chạy (ATR-05 đã xong; chờ bản phát hành có `--select`) <!-- [2026-12-19 11:56 PM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7c --> | `run --shadow-since REF --impact --select` (`runner/select.ts`): chỉ chạy tệp đề xuất (gồm mọi tệp broad); tệp hoãn là UNKNOWN (`plan.deferred`, vấn đề `FILES_DEFERRED`) nên lượt không bao giờ PASS: mọi tệp chọn xanh ⇒ thoát 3, có tệp đỏ ⇒ 1; `--require-full` từ chối. Đề xuất không tự tin hoặc có tệp toàn cục đổi ⇒ chạy đủ. Không trộn với `--reuse` / `--batch`. `bizcity-test shadow` ghép mỗi lượt chọn với lượt đủ cùng commit sạch trong 24 giờ và nêu tệp hoãn mà đỏ. Test 4 ca ATM-7c, 4 đột biến đều bị bắt (có bản đối chứng) |
| 7d | chủ 2026-12-20: **chưa duyệt**, đợi đủ 20 thay đổi thật <!-- [2026-12-20 09:25 AM Johnny Chu - Chu Hoàng Anh] Q-ATM-2 --> | |

### Thay đổi thật đo bằng lượt bóng (mục tiêu ≥ 20 liên tiếp, sót = 0)

<!-- [2026-12-20 09:34 AM Johnny Chu - Chu Hoàng Anh] ONE-SILK ATM-7b -->

| # | Thay đổi | Đề xuất chạy | Tệp đỏ | Bắt được | Sót | Đọc kết quả |
|---|---|---|---|---|---|---|
| 1 | PR #853 (L-221), Windows, 5 worker | 56 / 214 | 3 | 2 | 1 | Không đỏ nào do thay đổi này: 2 tệp sập native (L-160), 1 ca đo thời gian (L-222). Tệp sót `sync-inbound` là một trong hai tệp sập, chạy riêng xanh. Lượt này **không** tính vào chuỗi sót = 0; chuỗi lúc đó 0 / 20. |
| 2 | PR #855 (L-223), Linux, 5 worker, `20261220T040533528Z-b416435517fac2ec` <!-- [2026-12-20 11:18 AM Johnny Chu - Chu Hoàng Anh] ATM-7b --> | 56 / 214 | 0 | 0 | 0 | **Tính: chuỗi 1 / 20.** 1084 ca đạt, 19 ca bỏ qua (lượt là BLOCKED, không phải PASS). Không có tệp đỏ nên tỉ lệ sót vẫn UNKNOWN. |
| 3 | Sửa `--retry-of` (mã bộ chạy), Linux, 5 worker, `20261220T041254534Z-0f729378472edc2f` | 214 / 214 | 0 | 0 | 0 | Không tính: thay đổi chạm bộ chạy nên đề xuất chạy đủ (`fallback_full`). Chuỗi vẫn 1 / 20. |

Việc phát hiện thêm: `--retry-of` từ chối chạy lại mẻ của một lượt có `--shadow-since --impact` dù chạy bóng không đổi số mẻ; thông báo lại nói do `--prioritize`. Đã sửa <!-- [2026-12-20 11:02 AM Johnny Chu - Chu Hoàng Anh] ATM-7b -->: lượt chạy lại mang đề xuất của lượt gốc.
