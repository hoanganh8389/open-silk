# UAR · 20 — Hợp đồng: manifest, lockfile, server handle, health, operation, registry

<!-- [2026-12-05 02:05 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — hợp đồng logic của Universal App Runner; mọi tên / trường là ĐỀ XUẤT, chốt ở ADR-0012 + bizcity-platform trước khi viết mã -->

> **Trạng thái: ĐỀ XUẤT.** Không trường nào dưới đây có trong mã hôm nay (trừ chỗ ghi "đã có"). Đổi chuẩn `bizcity_app@1` / `bizcity_module@1` ⇒ PR ở **bizcity-platform trước** (AGENTS "Vị trí": repo này không chứa chuẩn), rồi mới hiện thực ở open-silk.
>
> Nguyên tắc: **một nguồn khai báo, phần còn lại sinh ra và được kiểm.** Không tạo manifest thứ hai mang cùng sự thật.

| Sự thật | Nguồn duy nhất | Sinh ra / được kiểm |
|---|---|---|
| App là gì, dùng lõi nào, Distribution nào, module nào | `bizcity.app.json` (mở rộng `bizcity_app@1`) | `bizcity.lock.json` |
| Thư viện npm, phiên bản thật đã cài | `package.json` + `pnpm-lock.yaml` | lockfile UAR đối chiếu, không ghi lại |
| Module: khoá, phiên bản, requires, actions, screens, migrations, lifecycle | `defineModule(...)` trong mã module (đã có, `module-sdk/src/index.ts:114`) | snapshot registry trong artifact |
| Quyền | `defineModule.permissions` / `registerModulePermissions` (đã có) | `bizcity.authz.json` (open-cake đã sinh bằng `pnpm authz:manifest`) |
| Migration đã áp | bảng sổ migration + checksum (đã có, `db/migrate.ts`) | `migrations` trong lockfile |

---

## 1. `bizcity.app.json` — mở rộng `bizcity_app@1` (minor, tương thích ngược)

Trường mới đều **tuỳ chọn**; manifest cũ (open-cake, open-ketoan, open-silk hôm nay) vẫn hợp lệ. Thiếu khối `runner` ⇒ app chưa chạy bằng UAR, `opensilk validate` chỉ nhắc (R-GATE-9 kiểu "mặc định cho phép, báo khi sai").

```jsonc
{
  "schema": "bizcity_app@1",
  "id": "open-cake",                       // app_id — bất biến qua commit (đã có)
  "version": "0.2.0",
  "runtime": "node-ts",                    // đã có
  "axes": { "...": "đã có, giữ nguyên" },
  "contracts": ["bizcity_spine@1", "..."], // đã có

  "runner": {                              // MỚI — chỉ app chạy bằng UAR mới khai
    "core": "^0.9.0",                      // khoảng semver lõi; khoá thật ở lockfile
    "distribution": null,                  // app độc lập: null. Extension khách: { "id": "open-ketoan", "range": "^1.4.0" }
    "modules": "./modules.mjs",            // tệp xuất danh sách module TĨNH (import tĩnh, không quét thư mục ở production)
    "migrations": [                        // nguồn migration ngoài module (lịch sử app, ADR cho phép)
      { "name": "cake", "dir": "db/migrations", "legacy": true }
    ],
    "capabilities": ["documents", "storage", "scheduler"],
    "profile": "standard",                 // hồ sơ chạy: standard | worker | api-only (chốt ở ADR)
    "web": { "dist": "apps/web/dist" }     // tuỳ chọn: tệp tĩnh web-shell
  }
}
```

Luật:

- `runner.modules` trỏ **một** tệp ES module xuất `export default [modA, modB]` — giống `templates/minimal-app/modules.mjs` hôm nay nhưng không qua dev-loader. Production cấm `createDropInLoader` (đã cấm: `dev-loader.ts` từ chối khi `NODE_ENV=production`).
- `runner.migrations[].legacy = true` cho phép nguồn migration ở schema `public` của app có lịch sử (open-cake `01xx`, open-ketoan). Module **mới** đi `runModuleMigrations` (schema `mod_<key>`, RLS bắt buộc — đã có). Không ép chuyển lịch sử sang schema module (đặc tả §10.1).
- Không có secret, DSN, khoá API trong manifest. Cấu hình chạy đi qua biến môi trường đã khai (`extendEnv`, đã có `config/env.ts:249`).
- `distribution` chỉ dùng cho **repo khách** dựng trên một Distribution (vd. `computer-shop-extension` trên open-ketoan). open-cake / open-ketoan tự là Distribution nên để `null`.

## 2. `bizcity.lock.json` — sinh bởi `opensilk plan`, không viết tay

```jsonc
{
  "schema": "bizcity_app_lock@1",
  "app": { "id": "open-cake", "version": "0.2.0", "sourceCommit": "89cf459…" },
  "core": {
    "version": "0.9.0",
    "packages": {                           // lấy từ pnpm-lock (integrity) + release
      "@bizcity/platform": { "url": "https://github.com/hoanganh8389/open-silk/releases/download/v0.9.0/bizcity-platform-0.9.0.tgz", "integrity": "sha512-…" },
      "@bizcity/server":   { "url": "…", "integrity": "sha512-…" }
    }
  },
  "coreDigest": "sha256:…",                // UAR-AT-31: vân mã lõi đã cài (dist platform + server); cùng phiên bản khác mã ⇒ lệch
  "distribution": null,                     // UAR-AT-31: repo khách trên Distribution ⇒ { "id": "open-ketoan", "version": "1.4.2", "digest": "sha256:…" }
  "modules": [                              // thứ tự = planModules (topo + tie-break theo khoá)
    { "key": "cake.crm", "version": "1.0.0", "hash": "sha256:…", "requires": { "core": "^0.9.0" } }
  ],
  "migrations": [                           // checksum CRLF→LF như db/migrate.ts
    { "source": "core", "file": "0020_….sql", "sha256": "…" },
    { "source": "cake", "file": "0109_files.sql", "sha256": "…" }
  ],
  "toolchain": { "node": "22.12.0", "pnpm": "9.15.9" },
  "configSchema": "sha256:…",               // băm schema env (core + extendEnv của app)
  "registry": "sha256:…",                   // băm snapshot registry (§6)
  "digest": "sha256:…"                      // băm canonical của mọi khối trên (bỏ generatedAt)
}
```

Luật (khớp đặc tả §4.2):

- <!-- [2026-12-08 03:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-31 --> Ba phiên bản độc lập: lõi (`core.version` + `coreDigest`), Distribution (`distribution`), module của app (`modules[]`). Module khai khoảng (`requires`), lock ghim số; đổi một phần ⇒ `verifyLock` nêu đúng phần đó.
- Băm module dùng **đúng** `hashModuleDir` hiện có (`module-lifecycle.ts`), không chế cách băm mới.
- `digest` tính trên JSON canonical (khoá sắp xếp, không timestamp). Cùng đầu vào ⇒ cùng digest — test UAR-AT-04.
- `opensilk start` (production) đọc lockfile; bất kỳ lệch nào (hash module, checksum migration, phiên bản lõi đã cài khác `core.version`) ⇒ **không ready**, mã lỗi có cấu trúc.
- Không có "cập nhật hash để hợp thức hoá": cùng `version` khác `hash` ở production bị chặn (sửa đường `rehash` — xem [30 §3](30-TUONG-THICH-CHUYEN-DOI.md#3-lỗ-hổng-vòng-đời-module-đã-tái-hiện-từ-mã)).

## 3. Lỗi có cấu trúc của Composer / Runner

Dùng khung `Errors` + `findings` sẵn có (`@bizcity/contracts` findings, `Errors` của module-sdk). Mã đề xuất (tiền tố `UAR_`, đăng ký trong sổ phát hiện, có `remedy`):

| Mã | Khi nào | Gợi ý sửa |
|---|---|---|
| `UAR_MANIFEST_INVALID` | `bizcity.app.json` sai schema | trường + đường JSON |
| `UAR_CORE_RANGE_UNSATISFIED` | lõi đã cài ngoài `runner.core` | phiên bản thoả gần nhất (không tự chọn latest) |
| `UAR_MODULE_MISSING` / `_CYCLE` / `_DUPLICATE` / `_VERSION` | từ `planModules().errors` (đã có) | module + requires |
| `UAR_LOCK_DRIFT` | hash / checksum / integrity lệch lockfile | chạy `opensilk plan`, review diff |
| `UAR_CONFIG_MISSING` / `_DEV_IN_PROD` | env thiếu, cờ dev ở production | tên biến (không in giá trị) |
| `UAR_DB_IDENTITY` | DB không phải DB của app / site | `app_id` mong đợi vs thấy |
| `UAR_SCHEMA_PENDING` / `_CHECKSUM` | còn migration chưa áp / tệp đã áp bị sửa | `opensilk migrate plan` |
| `UAR_ROLE_PRIVILEGED` | vai runtime là superuser / BYPASSRLS / CREATEROLE (`fail` ở production); hoặc vai ĐĂNG NHẬP đặc quyền rồi `DB_SET_ROLE` xuống — `RESET ROLE` thoát được (`warn`, chỉ production) <!-- [2026-12-06 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 L-175 --> | tách vai (§10.1 đặc tả); đăng nhập thẳng bằng vai không đặc quyền |
| `UAR_ROLE_DDL` | vai runtime đổi được lược đồ: chủ bảng / view / sequence, có CREATE trên một schema, hoặc CREATEDB (`warn` mọi hồ sơ) <!-- [2026-12-06 05:50 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-17 L-175 --> | chạy migration bằng vai chủ riêng; vai runtime chỉ được cấp DML |
| `UAR_REGISTRY_COLLISION` | cổng / phép kiểm bị một nhà cung cấp KHÁC thay mà không khai `replaces` (production dừng ở bước 7; dev cảnh báo) <!-- [2026-12-06 08:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 --> | bỏ một bên, hoặc khai `{ replaces: "<lý do>" }` ở bên thay có chủ ý |
| `UAR_MODULE_BLOCKED` | module phụ thuộc module lỗi | module gốc lỗi |
| `UAR_BACKUP_INVALID` / `UAR_ARTIFACT_MISMATCH` / `UAR_RESTORE_TARGET_NOT_EMPTY` <!-- [2026-12-11 12:06 AM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) --> | xuất / khôi phục app giữa hai nơi chạy: bản xuất hỏng hoặc lệch sau khôi phục · bộ phát hành khác · CSDL đích không trống ([AT-32](AT-32-XUAT-KHOI-PHUC.md)) | chép lại bản xuất · triển khai đúng bộ phát hành (hoặc `--allow-other-artifact` rồi `migrate apply`) · CSDL mới trống |

## 4. `createServer` — handle của Runner (`@bizcity/server`, S004-W3-1)

```ts
// ĐỀ XUẤT — tên chốt ở ADR-0012
import { createServer } from '@bizcity/server';
import manifest from '../bizcity.app.json' with { type: 'json' };
import modules from '../modules.mjs';

const server = await createServer({
  manifest,                 // hoặc root: process.cwd() — đọc bizcity.app.json + bizcity.lock.json
  modules,                  // danh sách tĩnh; không quét thư mục
  lock: 'required',         // 'required' (production) | 'warn' (dev)
  extend: (app) => {},      // lối thoát có kiểm: route ngoài action (HMAC ingress, octet-stream…)
});
await server.start();       // listen; bước 1–10 ở §5
// server.status(): { state, startedAt, modules: {...}, checks: [...] }
// server.ready(): Promise<void>     — chờ READY
// server.drain(): Promise<void>     — thôi nhận việc mới, chờ việc đang chạy
// server.close(): Promise<void>     — giải phóng pool, worker, telemetry
// server.app: FastifyInstance       — chỉ cho test (inject); không phải API ổn định
```

`extend` tồn tại vì open-cake cần parser riêng (raw JSON cho HMAC `/ingress/v1/touch`, octet-stream cho tệp) — xem [00 §3](00-AUDIT-GAP.md). Mọi route qua `extend` vẫn đi qua request-context, error handler và cổng module (`moduleGate` — đã có ở `module-registry.ts:157` nhưng chưa ai dùng).

## 5. Trình tự khởi động — ánh xạ vào mã đã có

| Bước | Làm gì | Dùng lại (đã có) | Thêm mới |
|---|---|---|---|
| 1 Discover | đọc manifest + lockfile | `inspectModuleDir`, `planModules` | đọc / kiểm lockfile |
| 2 Config | kiểm env **trước** khi import `db/client` | schema trong `config/env.ts` | tách schema thuần (không side effect) ra `config/schema.ts`; server `await import()` phần có side effect **sau** bước này |
| 3 Preflight | lõi đã cài vs `runner.core`, digest, profile | `satisfies`, `CORE_VERSION` | so integrity |
| 4 Connect | mở pool; kiểm vai không đặc quyền | `db/client` (`pool`, `tenantPool`), `DB_SET_ROLE` | kiểm `rolsuper / rolbypassrls / rolcreaterole` (template app đang tự làm) |
| 5 Schema verify | còn migration chờ / checksum lệch ⇒ không ready; **không tự migrate** | `pendingMigrations(pool, {sources})` (open-cake đang dùng ở `/health/ready`) | — |
| 6 Load | import tĩnh module theo plan; không chạy install hook | `registerModules`, `gateModule`, `decideLoad` (có, chưa ai gọi) | gọi `decideLoad` với lockfile |
| 7 Register | actions, screens, subscribers, jobs, quyền | `mountActions`, `registerActions`, `registerModulePermissions`, `registerRoles` | gom về một chỗ, theo thứ tự plan |
| 8 Assemble | Fastify + zod compiler + context + auth + error + meta + health | `setValidatorCompiler`, `registerRequestContext`, `registerErrorHandler`, `authPlugin`, `core.meta.*` | route health lõi (TE0-7) |
| 9 SelfCheck | L1 checks | `diagnostics.ts:389-470` (`MIGRATIONS_PENDING`, `MIGRATION_CHECKSUM`, `DB_WRITABLE`, `TENANT_ISOLATION`, `MODULES_CACHE_FRESH`…) | nối vào readiness |
| 10 Activate | listen; bật runtime sự kiện + vòng nền của app (`loops`) | `core/events.ts` (`startEventRuntime`, `registerEventLoop`), `core/jobs.ts`, outbox / inbox (ADR-0003) | `leased()` (UAR-01c) cho vòng chưa tự claim dòng; vòng đã `SKIP LOCKED` không cần lease |

Lỗi ở bước *n* ⇒ đóng mọi tài nguyên của bước 1…*n−1* rồi ném lỗi `UAR_*`. Khởi động lại không chạy `onInstall` / migration.

## 6. Framework Registry — facade chỉ đọc, không bảng mới

Đặt ở `packages/platform/src/core/registry-index.ts` (lõi, để `core.meta.*` dùng được cả khi chưa có server) — **ĐỀ XUẤT**, chốt ở ADR-0012.

```ts
interface RegistryDescriptor {
  kind: 'entity'|'action'|'screen'|'menu'|'permission'|'document'|'hook'|'event'|'job'
      | 'settings'|'port'|'module'|'axis'|'cache'|'diagnostic';
  key: string;              // có namespace của module chủ
  ownerModule: string;      // 'core' cho của lõi
  version: string;
  visibility: 'public' | 'internal';
  dependencies: string[];
  requiredPermissions: string[];
  lifecycleScope: 'application' | 'site' | 'tenant';
}
function describeRegistry(opts?: { kinds?: string[]; scope?: AuthContext }): RegistryDescriptor[];
function registrySnapshot(): { digest: string; items: RegistryDescriptor[] };   // JSON canonical
function freezeRegistry(): void;   // gọi ở bước 7 xong; define* sau đó ⇒ lỗi
```

- **Nguồn sự thật vẫn là registry chuyên biệt** đã có: `entity.ts:139`, `actions.ts:374`, `screen.ts:61`, `hooks.ts:35`, `events.ts:121`, `jobs.ts:62`, `settings.ts:80`, `ports.ts:57`, `auth.ts:75`, `roles.ts:28`, `document-spine.ts:40`, `axes.ts:46`, `cache.ts:114`, `diagnostics.ts:149`, `module-lifecycle.ts:32`. Facade chỉ có adapter đọc.
- **Trùng khoá:** <!-- [2026-12-06 08:55 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-08 L-176 --> phần lớn registry NÉM khi khác đối tượng cùng khoá (nạp lại cùng đối tượng thì bỏ qua). Hai registry THAY thay vì ném: cổng (`providePort`) và phép kiểm (`registerDiagnostics`) — thay có chủ ý thì khai `replaces`; thay không khai ⇒ ghi vào `portOverrides()` / `diagnosticOverrides()`. Facade `checkRegistry()` gom thành `UAR_REGISTRY_COLLISION`; server chạy ở bước 7 (sau `extend`): production dừng, dev cảnh báo ở readiness (`registry`). Trùng đường HTTP: Fastify ném lúc lắp (`FST_ERR_DUPLICATED_ROUTE`). Test: `packages/server/test/at08-collision.test.mjs`.
- **Lưu ở đâu:** in-memory (tái tạo mỗi lần start); snapshot JSON + digest trong artifact và lockfile; **không** bảng DB. Trạng thái bền vững vẫn ở bảng sẵn có (`module_registry`, `tenant_modules`, settings, audit).
- **Lộ ra:** action `core.meta.registry` (đọc, theo quyền và phạm vi; module tắt ⇒ ẩn tool ghi) bên cạnh `core.meta.entities / screens / menu / about` đã có. MCP liệt kê tool từ cùng nguồn (`listActions` đã ghi chú "cho /system/capabilities, MCP" nhưng chưa có route).

## 7. Health

| Đường | Ai gọi | Nội dung | Trạng thái |
|---|---|---|---|
| `GET /api/v1/system/health` | công khai, liveness | `{ ok, version, app }` — không DSN, không tenant | ABSENT ở lõi (chỉ có trong `SITELESS_PATHS`); open-cake tự viết tĩnh |
| `GET /api/v1/system/health/ready` | công khai, readiness | `{ ok, code }`; 503 khi bước 5 / 9 chưa đạt | ABSENT ở lõi; open-cake + template tự viết |
| `core.system.diagnostics` | quản trị / agent có quyền | danh sách check + evidence | check có ở `diagnostics.ts`, route chưa |

Module **optional** lỗi ⇒ `DEGRADED` (không chặn readiness, như template app hôm nay); module **required** lỗi ⇒ không ready. Khai `required` trong `runner.modules` (chốt ở ADR).

## 8. Ba state machine (R-PLAT-6: làm tường minh, luật chuyển là hàm thuần có vector)

| Đối tượng | Trạng thái | Hàm thuần | Lưu ở |
|---|---|---|---|
| Artifact | `DECLARED → RESOLVED → BUILT → VERIFIED`, `FAILED`, `BLOCKED` | `decideArtifact(prev, event)` | lockfile + release bundle; không DB |
| Instance | `CREATED → STARTING → READY ⇄ DEGRADED → DRAINING → STOPPED`, `START_FAILED`, `BLOCKED` | `decideInstance(prev, event)` | in-memory; `server.status()`; Open-Setup giữ trạng thái mong muốn |
| Module install (operation) | `PLANNED → MIGRATING → HOOKING → INSTALLED`, `FAILED`, `BLOCKED`, `RECOVERY_REQUIRED` | `decideModuleOp(prev, event)` | `module_registry` (+ cột trạng thái — cần số migration lõi, lane R giữ chỗ) |

Bất biến ví dụ (vector): không chuyển `HOOKING → INSTALLED` khi hook ném; module có requires ở `FAILED | BLOCKED` ⇒ chỉ tới được `BLOCKED`; restart từ `INSTALLED` không qua `HOOKING`.

## 9. Lệnh CLI (S005-ML-3) — một bộ thao tác cho CLI / API / MCP

Tên gói giữ `bizcity` (PHASE-005 · 50 §5 đã định); `opensilk` là alias bin cùng gói, không phải CLI thứ hai.

```text
opensilk validate | plan | build | start | status
opensilk migrate plan | migrate apply            # vai migration riêng; start không bao giờ migrate
opensilk module list | install | enable | disable | upgrade | uninstall   # uninstall = gỡ mềm (Q-UAR-7, ADR-0012 §6): status disabled, giữ dữ liệu
opensilk doctor | selfcheck
opensilk template list | check | create          # hấp thụ tools/opensilk-template.mjs (tự ghi là tạm)
```

Mọi lệnh: `--json`, mã thoát khác 0 khi lỗi, `--dry-run` cho thao tác ghi. `purge` không mở ở MVP. <!-- [2026-12-07 04:30 AM Johnny Chu - Chu Hoàng Anh] UAR-AT-15 Q-UAR-7 L-180 --> `uninstall` gọi `uninstallModules` của lõi (đã có mã). <!-- [2026-12-08 10:30 PM Johnny Chu - Chu Hoàng Anh] UAR-AT-35 --> Đợt 1 có mã (`packages/cli`, AT-35): `status`, `module list / enable / disable` (từ xa, gọi action `core.module.*`), `migrate plan / apply`, `module install / uninstall` (tại chỗ), `--json` + `--dry-run`, lệnh của app qua `package.json` `bizcity.cli`. <!-- [2026-12-08 11:30 PM Johnny Chu - Chu Hoàng Anh] S005-ML-3 đợt 2 --> Đợt 2: `doctor` và `doctor --tim`. <!-- [2026-12-07 Johnny Chu - Chu Hoàng Anh] S005-ML-3 module check --> `module check`: kiểm module không cần CSDL. Các lệnh còn lại chưa có mã.
