# AT-26 — open-cake trên Universal App Runner: đo từ phía lõi

<!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] UAR-AT-26 — báo cáo đo phía lõi (chủ chọn 2026-12-07: đo, KHÔNG sửa repo open-cake) -->

**Người đọc:** maintainer open-cake (UAR-05A, `40-KE-HOACH-PHASE-LANE.md`) và lane R.
**Trạng thái AT-26:** PARTIAL. Đã chứng minh open-cake ngang bằng khi chạy trên Runner, nhưng app chưa đổi đường khởi động. Phần còn lại là việc của maintainer, ở §4.

## 1. Đo gì, đo thế nào

`node tools/do-open-cake-runner.mjs --tgz <thư mục .tgz lõi>`:

- Clone open-cake vào thư mục tạm, mặc định lấy `main` trên GitHub. Repo open-cake không bị sửa.
- Trỏ `@bizcity/*` về các `.tgz` lõi, **cùng kiểu** các gói lõi trỏ nhau (URL Release, hoặc `file:` khi đóng bằng `--goc`). Nếu khác kiểu, app sẽ có hai bản lõi.
- Chạy **nguyên bộ test của open-cake** ở ba chế độ:

| Chế độ | App chạy thế nào |
|---|---|
| `legacy` | đường hôm nay: Fastify + `runtime.ts` của cake |
| `core` | mọi action qua `runAction` của lõi (công tắc có sẵn của cake `CAKE_CORE_RUNTIME=all`) |
| `runner` | app dựng bằng `createServer` của `@bizcity/server` (vỏ đo `VO_RUNNER` trong công cụ, chỉ nằm trong bản clone tạm) |

- Kèm một phép đột biến: tắt vỏ Runner. Khi đó các test tầng HTTP phải không đạt, chứng tỏ chế độ `runner` thật sự đi qua `createServer`.
- Tiêu chí **ngang bằng**: `core` và `runner` không hỏng thêm test nào so với `legacy`, và không đạt ít hơn. Test đã hỏng sẵn ở `legacy` là lỗi của app, được liệt kê riêng.

## 2. Kết quả (2026-12-07, open-cake `b0d6296`, Windows 11, Node 24, Postgres thật)

| Lõi | legacy | core | runner | Đột biến |
|---|---:|---:|---:|---|
| `0.8.0-beta.10` đã phát hành | 211 / 212 | 211 / 212 | **210 / 212** | bị bắt |
| bản đang sửa (PR này) | 211 / 212 | 211 / 212 | **211 / 212** | bị bắt (73 test tầng HTTP đi qua `createServer`) |

- **Lõi phải sửa (đã sửa trong PR này):** trên beta.10, Runner không gắn action đọc của Bàn soi (`core.inspect.*`). Vì vậy `GET /api/v1/system/inspect/traces` trả 404, và test `core-reads.http.test.ts` (Bàn soi) hỏng. Hợp đồng `30-TUONG-THICH-CHUYEN-DOI.md` §2 đã ghi "server tự mount `core.meta.*` + inspector". Bản sửa: `createServer` gắn các action đọc (`traces / trace / caches / links / pack`) theo mặc định; `core.inspect.sample` là action ghi nên không gắn. App tắt được bằng `inspectorActions: false`. Ghi ở L-192.
- **Hỏng sẵn ở đường cũ, của app:** `apps/api/test/loi-dev.test.ts` › "plan: mọi gói workspace…". Test gọi `await import(TOOL)` với đường dẫn Windows thô (`C:\…`), nên trên Windows báo `SyntaxError: Invalid or unexpected token`. Trên CI Linux thì đạt. Cách sửa phía app: `await import(pathToFileURL(TOOL).href)`.
- Trước khi có `do-open-cake-runner`, em đã đo tay trên open-cake `4bf6c85` (lõi beta.8 rồi beta.10): `legacy` 209 / 209, `core` 209 / 209. Đột biến `runAction` của lõi ném lỗi ⇒ `core` còn 145 / 209, tức 64 test đi qua lõi.

## 3. Vỏ Runner: bản nháp `main.ts` cho open-cake

Vỏ đo (`VO_RUNNER` trong `tools/do-open-cake-runner.mjs`) có dạng `createServer({ migrations: [{ name: 'cake', dir }], extend })`.

**Lõi lo, nên app bỏ khỏi `buildApp`:**
- Fastify và logger;
- `registerRequestContext`, `registerErrorHandler`, `registerObservability`;
- `authPlugin`;
- `/api/v1/system/health` và `/health/ready` (migration của app khai qua `migrations`);
- `mountCoreReads`, gồm `core.meta.about` và Bàn soi.

**App gắn qua `extend`, không đổi:**
- `registerAuthRoutes`, `registerFileRoutes`;
- `registerActions(app, ALL_ACTIONS, handlers)`;
- route `/api/v1/evidence/:id`, `/api/v1/system/actions`, `/api/v1/system/core-routes`;
- `registerIngress`, `registerClientErrors`, `registerPosEvents`, `registerDiagnostics`, `registerStream`.

`registerCakeAuthz()` gọi trước `createServer`.

Khác đường cũ, có chủ ý: thân `/api/v1/system/health` là của lõi, theo khuôn BIZCITY-API-v1 `{ ok, data: { status, state, time, kernel, …healthInfo } }` thay cho `{ app, version }` <!-- [2026-12-09 07:46 PM Johnny Chu - Chu Hoàng Anh] S045-13 H1/H2 — trước là { state, core } không vỏ data -->; app muốn giữ `app` / `version` thì truyền `createServer({ healthInfo })`. Web của cake không đọc thân này, vì nó chỉ dùng `core-routes` và `system/actions`. Bên giám sát ngoài thì cần đổi theo.

## 4. Việc còn lại để AT-26 ⇒ VERIFIED (maintainer open-cake)

1. Đổi đường khởi động sang `createServer`, theo §3. Giữ đường cũ chạy song song cho tới khi bộ test xanh trên cả hai đường, như open-ketoan làm ở PHASE-045 B3b với `main-uar.ts`.
2. Chuyển 3 vòng nền trong `server.ts` sang `loops` của Runner, để có lease và không chạy trùng khi nhiều bản API cùng chạy. Ba vòng là:
   - `retryQueuedOrders`, 60 giây;
   - `retryChannelCommands`, 15 giây;
   - `reconcileSentOrders`, 300 giây.

   Bộ test hiện không phủ các vòng này.
3. Sửa `loi-dev.test.ts` cho Windows (§2).
4. Về sau, theo `10-KIEN-TRUC.md` §3: `runtime.ts` chuyển sang `mountActions` của lõi, rồi bỏ `core-bridge.ts`. Lõi đã có điều kiện cần: `defineAction({ evidenceInput: 'hash' })` (L-03), để bằng chứng không ghi `after = { input }` thô. <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP L-03 -->
5. Chạy `node tools/do-open-cake-runner.mjs` trên bản lõi phát hành kế tiếp. Khi đã đổi đường khởi động, chạy bộ test của open-cake trực tiếp trên đường mới.
