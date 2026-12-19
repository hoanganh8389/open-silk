# Stability — bốn thuộc tính BLOCKED: điều chủ cần quyết

<!-- [2026-12-18 08:41 PM Johnny Chu - Chu Hoàng Anh] STAB gỡ blocker — gói quyết định cho RS-01 · PS-01 · PS-03 · BC-03; mọi con số là ĐỀ XUẤT, chưa duyệt -->

> Trạng thái: **chủ đã duyệt phương án A cho cả bốn quyết định (2026-12-18)** <!-- [2026-12-18 08:51 PM Johnny Chu - Chu Hoàng Anh] STAB Q-STAB A -->. Lời chủ trong phiên làm việc: "duyệt phương án A". Agent ghi quyết định vào trường `approved_budget` của `docs/trust/stability-properties.json` (catalog 0.7-draft) theo đúng lời chủ; phương án B không được chọn.
> Agent không tự đặt ngân sách, không tự duyệt, không gỡ `blocked` khi chưa có quyết định của chủ.
> Catalog: [stability-properties.json](stability-properties.json) · bảng sinh: [STABILITY-MATURITY.md](STABILITY-MATURITY.md) · đặc tả: [STABILITY.md](STABILITY.md).

Sau [#805](https://github.com/hoanganh8389/open-silk/pull/805), 26/30 thuộc tính PASS và DI-03 đã gỡ được bằng mã. Bốn thuộc tính còn lại không gỡ được bằng mã, vì oracle của chúng là **một con số do chủ duyệt** (ngân sách, SLO) hoặc **một danh sách app do chủ duyệt**. Thiếu oracle thì một verifier chỉ đo được xu hướng, không kết luận được PASS hay FAIL.

## Số tham khảo đã đo (máy dev, KHÔNG phải bằng chứng)

Số dưới đây chỉ giúp chọn bậc độ lớn cho ngân sách. Đây là máy dev chạy nhiều việc khác cùng lúc, không phải máy đo cố định, nên không dùng làm bằng chứng PASS.

`TEST_DATABASE_URL=… DO_MOC_N=300 node packages/platform/test/inspect/do-moc.mjs`, đo 2026-12-18 trên `main` `87d89626`, Node v24.15.0, win32, Postgres 16.15 chạy trong container cục bộ. Một lượt gồm: thêm một Nhóm khách (ghi, có bằng chứng và sự kiện), đọc lại, rồi đọc danh sách. Lượt chạy gồm 2 vòng, mỗi vòng 300 lượt.

| Chế độ | P50 (ms) | P95 (ms) | Heap tăng trong lúc đo (MB) |
|---|---|---|---|
| không truy vết | 16,83–17,32 | 18,32–19,16 | 0,42–0,45 |
| `INSPECTOR=sampled`, cờ 20 % | 17,32–18,78 | 18,73–22,10 | 0,42–0,46 |

Chưa đo: RSS, p99, tỉ lệ lỗi dưới tải song song, độ sâu hàng đợi, hạn xả tồn đọng.

## Bốn quyết định

Mỗi quyết định gồm: đề xuất, công cụ dùng lại (không thêm engine hay runner), và chỗ ghi duyệt. Phương án A là phương án khuyên dùng.

### Q-STAB-1 · RS-01 ngân sách heap / RSS

- **Hồ sơ tải đề xuất:** dùng lại lượt của `do-moc.mjs` (module golden thật), chạy tuần tự 10 000 lượt, có 100 lượt khởi động trước khi đo.
- **A (khuyên dùng):**
  - heapUsed sau khi ép dọn rác, cuối so với đầu: tăng ≤ 5 MB.
  - Đo heap 10 điểm cách đều: độ dốc ≤ 0,5 MB trên 1 000 lượt.
  - RSS tăng ≤ 64 MB.
  - Bậc độ lớn lấy từ mức 0,4 MB / 300 lượt đã đo, nhân biên an toàn khoảng 10 lần cho máy khác.
- **B:** chỉ dùng heap (bỏ RSS), vì RSS trên Windows dao động theo bộ cấp phát.
- **Cần thêm:** một máy đo cố định (đề xuất hồ sơ `linux-ref` như `do-slo-dx.mjs`). Ngân sách đo trên máy dev không được tính.
- **Verifier sẽ làm:** một tệp `stab-rs01-*.test.mjs` gọi lại lượt của `do-moc`. Ca systematic là đường cong heap theo seed. Ca negative là bản mutant giữ tham chiếu (rò rỉ có chủ ý), bản này phải bị bắt.

### Q-STAB-2 · PS-01 SLO độ trễ / tỉ lệ lỗi

- **Hồ sơ tải đề xuất:** dùng lại lượt `do-moc`, 1 000 lượt × 4 luồng song song, cơ sở dữ liệu có 10 000 dòng sẵn trong bảng của module golden.
- **A (khuyên dùng):**
  - p95 ≤ 50 ms, p99 ≤ 100 ms.
  - Tỉ lệ lỗi = 0 trên mọi lượt (lượt hỏng vẫn tính vào mẫu số, như `do-slo-dx`).
  - p95 tuần tự đã đo là 18–22 ms; nhân 2–2,5 lần để chừa chỗ cho tải song song.
- **B:** chỉ đặt ngưỡng tương đối: p95 không tăng quá 20 % so với lượt nền đã ký trên cùng máy. Cách này không cần chọn số tuyệt đối, nhưng cần lưu lượt nền.
- **Quy tắc thống kê:** chỉ công bố p95 khi có ít nhất 20 mẫu, cùng ngưỡng với `MIN_P95` của `do-slo-dx.mjs`; p99 cần ít nhất 100 mẫu.

### Q-STAB-3 · PS-03 hàng đợi / thử lại / hạn xả tồn đọng

- **Hồ sơ tải và ngắt đề xuất:**
  - Phát 1 000 sự kiện bền vững.
  - Ngắt dispatcher bằng SIGKILL trong 10 giây (dùng lại cách ngắt của RS-03 / RC-02, tệp `stab-rs03-worker-isolation`, `stab-crash-durability`).
  - Khởi động lại.
- **A (khuyên dùng):**
  - Tồn đọng xả hết trong ≤ 60 giây sau khi khởi động lại.
  - Tỉ lệ thử lại ≤ 1 % số sự kiện.
  - Độ sâu hàng đợi lớn nhất ≤ số sự kiện đã phát (không nhân bản).
  - **Chưa đo các số này lần nào;** cần chạy đo một lượt trước khi chốt.
- **B:** chỉ chốt "xả hết, không mất, không trùng" (đã có ở RC-02 / RS-03) và để hạn xả ở mức báo cáo, không làm cổng chặn.

### Q-STAB-4 · BC-03 app được chứng nhận

- **Hiện trạng:** `docs/trust/ma-tran-ung-dung.json` có `open-cake` (chờ UAR-05A) và `open-ketoan` (chờ UAR-05B) ở chế độ `ngoai`. `tools/ma-tran-ban-phat-hanh.mjs` ghi hai ô này là SKIPPED, không tính đạt.
- **A (khuyên dùng):**
  - Chứng nhận trước `examples/personal-assets`: chế độ `a04` chạy được ngay, dùng `--strict` trên artifact đã phát hành.
  - Thêm `open-cake` và `open-ketoan` khi UAR-05A/B xong.
  - Bộ smoke tối thiểu cho mỗi app: tạo, đọc lại, một hành động ghi sổ, khôi phục bản sao lưu trên cơ sở dữ liệu mẫu.
- **B:** chờ UAR-05 xong rồi chứng nhận cả ba cùng lúc.
- **Ghi chú:** cả hai phương án cần CI hoặc một máy chạy repo app. Repo app thuộc lane khác, lane I không tự sửa.

## Sau lượt linux-ref đầu <!-- [2026-12-18 09:29 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 -->

PS-01 vượt SLO trên linux-ref (ca dương p95 65,3 ms, một biến thể systematic 51,7 ms > 50 ms). Chủ chọn (2026-12-18): **giữ SLO, PS-01 ở FAIL, coi là việc tối ưu hiệu năng** — ghi ở `approved_budget.on_fail` của PS-01, việc mở là PERF-PS01 ở CLAIMS. Không nới SLO, không đổi hồ sơ tải.

## Kết quả sau khi viết verifier <!-- [2026-12-18 10:16 PM Johnny Chu - Chu Hoàng Anh] STAB BC-03 -->

| Mã | Thuộc tính | Kết quả | Ở đâu |
|---|---|---|---|
| Q-STAB-1 | RS-01 | PASS (linux-ref, 5 seed) | #810 |
| Q-STAB-2 | PS-01 | FAIL — chủ giữ SLO, PERF-PS01 | #810 |
| Q-STAB-3 | PS-03 | PASS (linux-ref, đo trước khi chốt) | #810 |
| Q-STAB-4 | BC-03 | PASS (v0.9.6 + v0.9.5, 5 seed) | #812 |

## PERF-PS01 · phân rã độ trễ và Q-STAB-5 <!-- [2026-12-18 10:46 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 -->

Đo bằng `packages/platform/test/inspect/do-ps01.mjs` (đổi một yếu tố mỗi cấu hình, p95 từng bước) và `inspect/do-ps01-plan.mjs` (kế hoạch truy vấn thật qua `auto_explain`, CSDL thử cách ly). Lượt linux-ref `stab-20261218T154430Z` (1 000 lượt, ms):

| Cấu hình | p95 | p99 | p95 tạo | p95 đọc lại | p95 danh sách | chờ pool |
|---|---|---|---|---|---|---|
| hồ sơ đã duyệt | 61,2 | 74,4 | 46,1 | 3,5 | 46,1 | 0 / 10 |
| 1 luồng | 19,3 | 22,7 | 8,5 | 1,3 | 9,6 | 0 / 10 |
| không đọc danh sách | 27,6 | 36,5 | 21,1 | 6,0 | — | 0 / 10 |
| không có dòng sẵn | 22,8 | 40,8 | 16,5 | 4,0 | 3,7 | 0 / 10 |
| hồ sơ đã duyệt + `ANALYZE` sau nạp | **22,3** | 46,8 | 16,8 | 3,6 | **3,6** | 0 / 10 |
| hồ sơ đã duyệt (lặp lại, cuối lượt) | 30,1 | 46,5 | 18,8 | 6,5 | 3,7 | 0 / 10 |

Nguyên nhân chính đọc được:

1. **Bước danh sách chạy trên thống kê bảng cũ.** Ngay sau khi nạp 10 000 dòng, Postgres còn ước 24 dòng cho đơn vị ⇒ chọn Bitmap Heap Scan đọc cả 10 000 dòng rồi sắp xếp (5,1 ms mỗi lần khi chỉ một luồng). Sau `ANALYZE`: Index Scan trên `UNIQUE (tenant_id, code)` + Incremental Sort, đọc 52 dòng, **0,17 ms**. Index đã đủ; không thiếu index.
2. **CPU bão hoà:** 4 luồng Node + Postgres trên 2 CPU — bước tạo p95 46 ms ở hồ sơ đã duyệt, 8,5 ms khi 1 luồng. Pool không phải nút cổ chai (không có yêu cầu chờ).
3. Một lượt đơn lẻ dao động (lặp lại cùng hồ sơ: 30,1 so với 61,2) — kết luận đọc theo chiều, không theo một con số.

**Q-STAB-5 (chờ chủ quyết).** PS-01 đang đo đúng lúc thống kê bảng chưa cập nhật (ngay sau bước nạp của chính test). Ba phương án:

| | Phương án | Ai làm | Hệ quả |
|---|---|---|---|
| A | Giữ điều kiện đo như hiện nay (tương ứng "người dùng mở danh sách ngay sau khi nhập 10 000 dòng"); lõi tự `ANALYZE` bảng sau một lượt nhập / ghi hàng loạt lớn | lane sở hữu lõi (`packages/platform/src`, đường nhập) | PS-01 phản ánh cả ca sau-nhập; cần đổi mã lõi và đo lại |
| B | Hồ sơ tải chạy `ANALYZE` sau bước nạp (trạng thái ổn định, như bảng sản xuất đã có thống kê); ca sau-nhập đo riêng ở một thuộc tính khác | lane I (verifier PS-01) | đổi điều kiện đo của SLO đã duyệt ⇒ chỉ làm khi chủ duyệt, ghi vào `approved_budget`; không phải nới SLO |
| C | Giữ nguyên, tối ưu bước tạo (CPU) trước | lane sở hữu lõi | 1 luồng đã đạt; 4 luồng/2 CPU vẫn có thể vượt |

Khuyên: **A** (sửa đúng nguyên nhân, giữ SLO và hồ sơ đã duyệt). PS-01 vẫn FAIL cho tới khi có lượt linux-ref DEEP mới; không chạy lại cho tới khi xanh.

**Chủ chọn A (2026-12-18).** <!-- [2026-12-18 11:06 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-5 A --> Kiểm trước khi làm: vai chạy của app (ADR-0013, không làm chủ bảng) gọi `ANALYZE` trên PG 16 chỉ nhận `WARNING: permission denied to analyze … skipping it` — không lỗi, không làm gì. Vì vậy A cần một hàm `SECURITY DEFINER` của lõi. Thiết kế đề xuất: [ADR-0020](../adr/ADR-0020-lam-moi-thong-ke-sau-nhap.md) (chờ chủ duyệt D2 — hàm có quyền cao — và lane R nhận mã lõi). PS-01 vẫn FAIL.

**Sau khi làm A (2026-12-19).** <!-- [2026-12-19 03:37 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01-R --> Chủ duyệt D2 và giao làm luôn phần lõi. ADR-0020 đã vào mã (migration 0027, `packages/platform/src/db/refresh-stats.ts`); PS-01 nạp 10 000 dòng qua đường nhập của lõi. Lượt DEEP linux-ref `stab-20261219T083054Z` (commit `fb777c88`):

| Seed | Ca dương p95 / p99 (ms) | Systematic (3 biến thể) | Kết quả |
|---|---|---|---|
| 20261218 | 57,8 / 78,0 | đạt (p95 tối đa 48,3) | FAIL |
| 7 | 54,1 / 84,7 | đạt | FAIL |
| 99 | 47,0 / 77,9 | đạt | PASS |
| 3 | 42,9 / 58,6 | đạt | PASS |
| 20270101 | 48,6 / 72,9 | đạt | PASS |

Trước ADR-0020: ca dương 53–72 ms ở mọi seed, một biến thể systematic 51,7 ms. Nay systematic 15 / 15 đạt; ca dương (4 luồng trên 2 CPU) còn sát / vượt 50 ms ở 2 / 5 seed ⇒ **PS-01 vẫn FAIL**. Phần còn lại theo phân rã hôm trước là CPU bão hoà ở bước tạo (1 luồng: tạo p95 8,5 ms; 4 luồng: 46 ms). Việc tiếp của PERF-PS01: đo bước tạo (số câu SQL mỗi lần tạo, sự kiện, nhật ký) để biết phần nào tối ưu được.

**Phân rã tiếp (2026-12-19 chiều) — Q-STAB-6.** <!-- [2026-12-19 05:25 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-6 --> Đo bằng `packages/platform/test/inspect/do-ps01-create.mjs` và `do-ps01.mjs` trên linux-ref; bằng chứng ở `../linux-evidence/stab-20261219T1004*`, `…T1006*`, `…T1022*` và lượt DEEP `stab-20261219T101536Z`.

1. **Bước tạo:** 10 câu SQL / lần (begin, xoá khoá idempotency quá hạn, ghi khoá, kiểm trùng mã, insert, nhật ký kiểm toán, hoạt động, outbox, cập nhật phản hồi, commit), 7,8 ms tường một luồng, mỗi câu 0,3–0,7 ms; Node bận ~4 ms (Kysely dựng câu ~0,8, ghi socket ~0,8, lõi ~0,3).
2. **Bỏ 2 câu** (xoá khoá quá hạn + kiểm trùng mã, nhánh thử nghiệm không merge): **không lợi đo được** — ba lượt "gốc" cùng mã đã lệch p95 28,8–67,5 ms.
3. **Lặp hồ sơ đã duyệt 5 lần** (seed qua đường nhập): p95 27,7–30,6 ms, đều đạt.
4. **DEEP lại** (commit `2c0334c0`, ghi tải): ca dương 41,5 / 46,2 / 37,4 / **51,0** / **81,0** ms; seed 99 một biến thể 2 luồng **75,3 ms** trong khi 4 luồng 33 ms ⇒ **PS-01 vẫn FAIL**. Tải máy ảo (`/proc/loadavg`) thấp, 3,2–4,8 / 16 — nhưng đó là tải của máy ảo WSL2, không thấy tranh chấp của Windows bên dưới.
5. **Tắt `synchronous_commit`** xen kẽ 3 cặp: 33,4–53,4 ms so với 30,2–39,1 ms khi bật ⇒ **không phải độ trễ fsync**. Ở lượt chậm mọi bước cùng chậm 1,5–2× (đọc lại một dòng 4,9 → 9,9 ms) ⇒ máy ảo bị bớt CPU, không phải một đường mã.

Kết luận: mã sau ADR-0020 cho p95 ~28–40 ms khi máy đo yên; máy linux-ref hiện tại (container trên máy dev dùng chung) không cho kết luận ổn định ở biên 50 ms. Không đổi SLO, không đổi verifier khi chưa có quyết định:

| Phương án | Làm gì | Ai | Hệ quả |
|---|---|---|---|
| A | Máy đo riêng (máy Linux thật hoặc VM không dùng chung), giữ verifier và SLO | chủ cấp máy | kết luận tin được; tốn máy |
| B | Hiệu chuẩn trong lượt: chạy một tải CPU cố định trước / sau mỗi ca; lệch quá ngưỡng ⇒ lượt **không hợp lệ** (UNKNOWN, không PASS / FAIL) | lane I (verifier) | dùng tiếp máy dev; thêm luật và ngưỡng cần duyệt |
| C | Giữ nguyên | — | PS-01 dao động FAIL / PASS theo lúc chạy |

Khuyên: **A** nếu có máy; nếu không, **B**. Chưa làm cái nào.

**Chủ chọn C (2026-12-19): giữ nguyên.** <!-- [2026-12-19 05:33 PM Johnny Chu - Chu Hoàng Anh] PERF-PS01 Q-STAB-6 C --> SLO, hồ sơ tải và verifier PS-01 không đổi; PS-01 giữ kết quả của lượt DEEP mới nhất (hiện FAIL, `stab-20261219T101536Z`) và có thể đổi PASS / FAIL theo lúc chạy trên linux-ref. Không chạy lại để lấy kết quả xanh; lượt DEEP sau chạy theo lịch thường, bằng chứng ghi đúng như đo. PERF-PS01 đóng phần tối ưu mã (ADR-0020 đã vào lõi; bỏ câu SQL không lợi đo được).

## Máy linux-ref <!-- [2026-12-18 09:05 PM Johnny Chu - Chu Hoàng Anh] STAB RS-01 / PS-01 -->

Một container `postgres:16` (Debian bookworm) chạy trên máy dev, giới hạn cgroup **2 CPU + 4 GiB** (`--cpus=2 --memory=4g`), Node 22, Postgres chạy ngay trong container, mã lấy từ commit đã commit. Verifier RS-01 / PS-01 tự kiểm `STAB_MACHINE=linux-ref`, Linux, `cpu.max = 200000 100000`, `memory.max = 4294967296`; sai một điều ⇒ bỏ qua ⇒ BLOCKED, không PASS. Chạy: `sh tools/stab-linux-ref.sh RS-01,PS-01` (gộp vào bằng chứng bằng `stability-maturity --only`). Đây là cấu hình cố định trên cùng một máy vật lý, không phải máy đo riêng (ghi ở known_gaps); chủ muốn máy khác thì đổi định nghĩa ở đây và trong `_stab-load.mjs`.

## Cách ghi duyệt

Quyết định ghi ở `approved_budget: { by, date, decision, source, … }` của từng thuộc tính; `tools/stability-maturity.mjs` bắt khuôn thiếu. `approved_budget` không phải `review` mức bằng chứng M0–M5 và không gỡ `blocked`: thuộc tính chỉ hết BLOCKED khi có verifier đọc ngân sách đó và một lượt DEEP trên máy linux-ref. PS-03: phương án A yêu cầu đo một lượt trước khi chốt.

| Mã | Thuộc tính | Phương án khuyên | Đã đo? | Chủ quyết |
|---|---|---|---|---|
| Q-STAB-1 | RS-01 | A | heap 300 lượt (dev) | ☑ A (2026-12-18) |
| Q-STAB-2 | PS-01 | A | p50 / p95 tuần tự (dev) | ☑ A (2026-12-18) |
| Q-STAB-3 | PS-03 | A, sau một lượt đo | chưa | ☑ A (2026-12-18) |
| Q-STAB-4 | BC-03 | A | ma trận hiện có (SKIPPED ngoài) | ☑ A (2026-12-18) |
