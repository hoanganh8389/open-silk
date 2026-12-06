# UAR · 30 — Tương thích, API công khai, lỗ hổng vòng đời, chuyển đổi consumer

<!-- [2026-12-05 02:50 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — danh mục API từ hai consumer thật, ba lỗi vòng đời đã đọc thấy trong mã, đường chuyển open-cake / open-ketoan -->

## 1. Bề mặt API công khai — danh mục từ hai consumer thật

`@bizcity/platform` xuất `"./*"`: mọi tệp đều là API. R-CORE-2 đã hứa giữ các đường con đang được app dùng **tới 1.0**. UAR không siết `exports` ngay. Thay vào đó:

1. **Đo** — sinh `docs/scoreboard/api-surface.json` từ import thật của open-cake + open-ketoan (mở rộng `tools/ma-tran-app.mjs`, không viết công cụ mới).
2. **Phân loại** mỗi đường con: `stable` (giữ tới 1.0, có test hợp đồng) · `sdk` (đã có trong `@bizcity/module-sdk` ⇒ app nên đổi) · `runner` (Runner sẽ làm thay ⇒ app xoá khi lên server) · `legacy` (khu ketoan-legacy, xoá theo PHASE-004 · 50) · `internal`.
3. **Chụp** chữ ký kiểu (`.d.ts`) của nhóm `stable` + `sdk` vào release bundle; diff ở cổng phát hành (UAR-AT-10).
   <!-- [2026-12-07 08:40 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-10 --> **Đã có (bước 1 + 3):** `tools/api-surface.mjs` đo đường con từ git của app (không sửa repo app), chụp mọi export của các đường con đó vào `docs/scoreboard/api-surface.json`, `--check` ở `tools/dong-goi.mjs`. Bước 2 (phân loại `stable` / `sdk` / `runner` / `legacy`) chưa làm: hôm nay mọi đường con app dùng đều được giữ như `stable`.
4. **Sau 1.0** mới đổi `"./*"` thành danh sách tường minh.

Phân loại sơ bộ (số = số tệp import, đếm 2026-12-05):

| Đường con | open-cake | open-ketoan | Loại đề xuất | Lý do |
|---|---:|---:|---|---|
| `db/client` | ≈22 | 105 | `stable` → dần `sdk` (`ctx.data.tx`) | dùng nhiều nhất; module nên nhận giao dịch qua ctx |
| `core/actions` | 2 | 85 | `stable` | `defineAction`, `runAction`, `mountActions` |
| `db/module-db` | — | 71 | `stable` | migration / truy cập module |
| `core/auth` | 11 | 68 | `stable` | |
| `core/errors` | 2 | 63 | `sdk` | đã có `Errors` ở module-sdk |
| `core/http` | 6 | 34 | `runner` | server lo phản hồi + kiểm input |
| `core/events` | — | 26 | `stable` | |
| `system/diagnostics` | — | 24 | `stable` | |
| `db/site`, `db/site-registry`, `db/site-provisioner` | 1 | 20 / 16 / 14 | `stable` | đa site |
| `core/settings`, `core/policies`, `config/env` | — / — / 1 | 17 / 17 / 17 | `stable` | |
| `core/request-context`, `core/tracing`, `core/logger`, `core/metrics` | 5 / 3 / 2 / 2 | có | `runner` | server lắp |
| `db/migrate`, `db/paths` | 2 / 1 | có | `runner` (CLI) | `opensilk migrate` |
| `db/migrate-ketoan-legacy`, `core/authz-ketoan-legacy`, `masterdata/*`, `documents/signature.routes`, `core/masterdata-port` | — | có | `legacy` | về lại open-ketoan |
| `inspect/actions`, `core/about` | 1 / 1 | — | `runner` | server tự mount `core.meta.*` + inspector |

Tất cả 62 đường con open-ketoan dùng đều có mặt ở cả `v0.7.8` và `v0.8.0-beta.2` (đã đối chiếu tag).

## 2. Ma trận consumer

| | open-cake | open-ketoan | template / example lõi |
|---|---|---|---|
| Lõi đang khai | `v0.7.4` (đã cài 0.7.3) | `v0.7.8` | checkout (dò `packages/platform`) |
| zod / kysely | theo lõi 0.7.x | 3.25.76 / 0.27.4 | theo lõi |
| Đường lên 0.8 | nâng zod 4 (chưa mở) | LOI-0.8 đang làm | sẵn |
| Dùng `defineModule` | không | 11 module SDK | có |
| Migration nguồn | `platform` + `cake` | `platform` + `app` + hooks legacy | `core` + app |
| Đích Runner | R1 → UAR-05A | sau 0.8 → UAR-05B | R1 |

Hai app được phép chạy hai bản lõi khác nhau (đặc tả §13). Lockfile ghim mỗi app; không ép đồng bộ.

## 3. Lỗ hổng vòng đời module — đã tái hiện từ mã

Đọc `packages/platform/src/core/module-lifecycle.ts` ở `8d1d198` (giống hệt tag `v0.8.0-beta.2`). **Chưa viết test tái hiện** — test là bước đầu của việc sửa (R-PLAT-6: lỗi ⇒ một dòng LOI-DA-GAP + test chặn).

### L-UAR-1 · Ghi sổ trước khi hook chạy

```ts
await db.insertInto('module_registry').values({ key, kind: 'module', version: ver, build_hash: hash, history: … 'install' … }).execute();
await m.lifecycle?.onInstall?.(ctxOf(m, db, log));      // ném ⇒ sổ đã ghi 'installed'
…
await sql`UPDATE module_registry SET version = ${ver} … 'upgrade' …`.execute(db);
await m.lifecycle?.onUpgrade?.(ctxOf(m, db, log), { from: row.version, to: ver });  // ném ⇒ sổ đã ghi bản mới
```

- **Hậu quả:** hook lỗi ⇒ `installModules` reject, nhưng lần sau module thành `unchanged` ⇒ hook **không bao giờ chạy lại**. Đây là "installed giả" (UAR-AT-11).
- **Sửa (đề xuất):** state machine tường minh `decideModuleOp` ([20 §8](20-HOP-DONG.md#8-ba-state-machine-r-plat-6-làm-tường-minh-luật-chuyển-là-hàm-thuần-có-vector)). Ghi `status='installing'` (hoặc `upgrading`, kèm `target_version`) → hook → `status='installed'`, đặt `version` = bản mới **chỉ** ở bước cuối. Restart thấy `installing` ⇒ chạy lại hook (hook phải idempotent — đã là yêu cầu PHASE-005 · 50). **Đã sửa ở #317 không cần cột** (hook trước, sổ sau); cột trạng thái hoãn — ADR-0012 §5 Q-UAR-2. <!-- [2026-12-05 07:10 PM Johnny Chu - Chu Hoàng Anh] UAR-Q --> (0021 nay thuộc USERS-CORE.)
- **Phương án không cần migration:** dùng `history` jsonb với mục `install-started` / `install-done`; rẻ hơn nhưng khó truy vấn — chỉ nên làm nếu chủ không muốn thêm cột.

### L-UAR-2 · Module phụ thuộc vẫn cài khi module gốc lỗi migration

```ts
try { await runModuleMigrations(key, …); }
catch (e) { rep.errors.push(`${key}: …`); continue; }   // chỉ bỏ module này
```

- `planModules` chỉ chặn lỗi **kế hoạch** (thiếu / sai bản / vòng). Lỗi **lúc chạy** của A không chặn B (requires A) ở phía sau trong `order`. Chú thích đầu hàm lại nói "module sau nó trong chuỗi phụ thuộc cũng không" — mã và chú thích lệch.
- **Sửa:** giữ tập `failed`; trước mỗi module, nếu `requires.modules ∩ failed ≠ ∅` ⇒ thêm vào `failed`, `rep.blocked.push({ key, by })`, **không** chạy migration / hook. `InstallReport` thêm trường `blocked` (tương thích: trường mới). Template app hôm nay tự lọc bằng `errors.startsWith(key+':')` — bỏ được sau sửa.
- Test: UAR-AT-12.

### L-UAR-3 · Cùng phiên bản, khác băm ⇒ tự `rehash`

```ts
if (row.build_hash !== hash) await sql`UPDATE module_registry SET build_hash = ${hash} … 'rehash' …`;
rep.unchanged.push(key);
```

- Mã đổi mà phiên bản không đổi được chấp nhận im lặng. open-ketoan đã chặn chuyện này ở **lúc nạp** (`decideLoad` chặn sai băm ở production) nhưng lõi chưa chặn ở **lúc cài**.
- **Sửa:** `InstallOptions.policy: 'dev' | 'production'`. Ở production: lệch băm ⇒ `UAR_MODULE_IMMUTABLE`, không ghi; muốn chuyển tiếp phải bump phiên bản. Ở dev: giữ `rehash` + cảnh báo. Mặc định suy từ `NODE_ENV` như dev-loader.
- Test: UAR-AT-13.

### L-UAR-4 · Hai bản vòng đời module

open-ketoan có `apps/api/src/core/module-lifecycle.ts` (129 LOC) **khác** bản lõi. Trước khi sửa L-UAR-1…3 ở lõi: đối chiếu hai bản, giữ hành vi tốt hơn của bên nào (vd. `decideLoad`, `recordLoad` của open-ketoan), ghi vào LOI-DA-GAP. Không để ba bản.

### L-UAR-5 · `define*` ghi Map toàn cục lúc import

`defineEntity`, `defineScreen`, `defineSubscriber`, `defineHook`, `defineAxis`, `definePort`, `defineJob` ghi registry khi gọi. Rủi ro: thứ tự import quyết định ai thắng khi trùng, test rò trạng thái giữa tệp. **Sửa nhẹ:** `freezeRegistry()` sau bước 7 + `assertNoCollision()`; test dùng `@bizcity/testing` có `resetRegistries()` (chỉ dev). Không đổi chữ ký `define*` trước 1.0.

## 4. Nâng cấp và migration an toàn — ánh xạ đặc tả §10 vào mã có sẵn

| Đặc tả | Có sẵn | Thiếu |
|---|---|---|
| Advisory lock một DB | `pg_advisory_lock(727001)` — **cùng số** ở lõi và open-ketoan | fencing cho thao tác dài (lease) |
| Checksum, không sửa tệp đã áp | 0.8: `MIGRATION_CHECKSUM_MISMATCH`, dòng cũ chưa có dấu vân ⇒ ghi lần đầu | open-ketoan lần đầu ghi dấu vân khi lên 0.8 — làm trên **bản sao DB** trước |
| Start không migrate | open-cake ✅, open-ketoan production ✅ (`AUTO_MIGRATE=0`), dev tự migrate | server: cấm ở profile production, cho phép ở dev có cờ rõ |
| Tách vai runtime / migration / provisioning | open-cake `cake_app`, open-ketoan `ketoan_app`, template tự CREATE ROLE | lệnh chuẩn + kiểm `UAR_ROLE_PRIVILEGED` |
| Diễn tập trên bản sao | `tools/dien-tap/*` (PHASE-004 · 20, S004-W1-3b/5a) | nối vào `opensilk migrate plan --rehearse` |
| Bất biến kế toán trước / sau | open-ketoan `assertLedgerInvariants`, selfcheck ≈101 SC; lõi `tools/dien-tap/do-bat-bien.mjs` | Trust Gate gọi bộ của app, không viết lại |
| Backup / restore có thử | lõi `db/site-backup.ts` (TE-0: RELEASED) | lượt restore + đối soát (UAR-AT-20) |
| Trung hoà staging | — | danh mục tác động ngoài (hoá đơn điện tử, Zalo, POS, webhook) + chặn mặc định |

## 5. Chuyển đổi consumer — thứ tự và cổng

```text
sample độc lập (templates/minimal-app trên tarball)  ── R1
        │
        ▼
open-cake (UAR-05A)  ── cần: lõi sửa evidence/redact; cake lên 0.8; cake.crm thành defineModule
        │
        ▼
open-ketoan (UAR-05B) ── cần: LOI-0.8 xong; đổi tên @bizcity/* cục bộ; hooks legacy về app; diễn tập DB sao
        │
        ▼
repo khách + Item Master (UAR-05C) ── cần: open-ketoan phát hành dạng Distribution; tài liệu Thủy; kế toán xác nhận
```

Với mỗi consumer: đo baseline (API / action / quyền / bảng), chạy test trên **tarball** (không symlink workspace), diễn tập trên bản sao hợp lệ, so bất biến, bật bằng cờ (opt-in), xoá mã trùng **chỉ sau** parity + phát hành + bàn giao. Không xoá endpoint cũ, không đổi định danh, không sửa migration lịch sử.
