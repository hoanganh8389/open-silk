# ADR-0013 — Vai chạy của app do `migrate()` của lõi cấp

<!-- [2026-12-06 09:20 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 — chủ duyệt 2026-12-06 ca cll:0001 (CAP-3, đường A): lõi cấp vai CSDL chạy cho app một CSDL, open-cake và open-kiot xoá bản chép ensureAppRole. -->

**Trạng thái:** Chấp nhận — chủ duyệt 2026-12-06 (ca CLL [`cll:0001`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/learning/cases/cll-0001.json), CAP-3, đường A).
**Liên quan:** ADR-0012 (Universal App Runner, `@bizcity/server`) · UAR-AT-17 (`/ready` báo vai đặc quyền `UAR_ROLE_PRIVILEGED` và quyền DDL `UAR_ROLE_DDL`) · `packages/platform/src/db/module-db.ts` (vai module) · `packages/platform/src/db/site-provisioner.ts` (vai theo site) · R-CORE-10, [`bizcity_capability_learning@1`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/standard/BIZCITY-CAPABILITY-LEARNING-v1.md).

## 1. Bối cảnh

RLS chỉ có hiệu lực khi API chạy bằng một vai **không** siêu người dùng, không `BYPASSRLS`. Lõi đã **chặn** chạy sai: `/ready` báo `UAR_ROLE_PRIVILEGED` (production ⇒ `fail`). Nhưng lõi **chưa cấp** vai đó cho app một CSDL:

- vai theo site (`site-provisioner.ts`) chỉ dùng khi chạy nhiều site;
- vai module (`module-db.ts`) chỉ cho schema `mod_<khoá>`.

Nên mỗi app tự viết. `tools/ung-vien-loi.mjs` (lượt đầu, 2026-12-06) bắt được cùng một hàm `ensureAppRole`, gần nguyên văn, ở **hai app**:

- open-cake `apps/api/src/migrate.ts:19` (`CAKE_APP_ROLE`);
- open-kiot `apps/api/src/migrate.ts:23` (`KIOT_APP_ROLE`).

Mỗi bản chép là một chỗ có thể lệch về bảo mật (quên `NOBYPASSRLS`, ghép tên vai vào SQL không kiểm…).

## 2. Quyết định

**D1 — `migrate()` của `@bizcity/server` nhận tuỳ chọn vai chạy.**

```ts
migrate({ migrations, runtimeRole: 'cake_app' })
```

Sau khi áp mọi migration, `migrate()`:

1. tạo vai nếu chưa có, đúng các thuộc tính `NOLOGIN NOSUPERUSER NOBYPASSRLS`;
2. `GRANT <vai> TO CURRENT_USER`, để tài khoản kết nối `SET ROLE` sang được (`DB_SET_ROLE`);
3. cấp lại quyền dữ liệu, không cấp DDL:
   - `USAGE` trên schema `public`;
   - `SELECT, INSERT, UPDATE, DELETE` trên mọi bảng;
   - `USAGE, SELECT` trên mọi sequence;
   - `EXECUTE` trên mọi hàm.

Mặc định lấy từ biến môi trường `APP_RUNTIME_ROLE`; tham số thắng biến môi trường.

**D2 — Chỉ ở bước migrate.** `createServer()` / `start()` **không bao giờ** tạo vai hay cấp quyền, đúng ADR-0012: khởi động không đổi lược đồ. `/ready` vẫn là chỗ báo chạy sai vai.

**D3 — Kiểm tên vai, không ghép chuỗi.**

- Tên vai phải khớp `^[a-z_][a-z0-9_]{1,62}$`.
- Tên sai ⇒ ném lỗi **trước** khi đụng CSDL.
- SQL dùng định danh có trích dẫn (`%I` qua `format()`), như `module-db.ts`.

**D4 — Chạy lại an toàn.** Gọi lại không lỗi, không đổi thuộc tính vai, chỉ cấp thêm quyền trên bảng mới.

**D5 — App xoá bản chép.** Khi lên bản lõi có D1:

- open-cake và open-kiot xoá `ensureAppRole`;
- đổi `CAKE_APP_ROLE` / `KIOT_APP_ROLE` sang `runtimeRole` (giữ tên biến cũ làm bí danh ở app trong một bản);
- ghi tệp đã xoá vào dòng "Dùng lại / dọn bản trùng" của PR.

Đây là bước ④ của Lõi trước và bậc `reused` của ca CLL.

## 3. Không làm

- Không tạo vai đăng nhập, không giữ mật khẩu. Đó là việc của bản cài / `site-provisioner`.
- Không tự đặt `DB_SET_ROLE`.
- Không cấp quyền cho schema `mod_<khoá>`. `module-db.ts` đã làm.
- Không thêm phụ thuộc (R-PLAT-5): `pg` đã có ở `@bizcity/platform`.

## 4. Nghiệm thu (bậc `verified` của ca)

Test tiến trình thật trên PostgreSQL, như UAR-AT-17:

- [ ] vai tạo ra là `NOLOGIN`, không siêu người dùng, không `BYPASSRLS`;
- [ ] app chạy bằng `DB_SET_ROLE = <vai>` ⇒ `/ready` không báo `UAR_ROLE_PRIVILEGED` và RLS chặn đơn vị khác;
- [ ] vai không có quyền DDL (`UAR_ROLE_DDL` không bật);
- [ ] gọi `migrate()` hai lần không lỗi;
- [ ] tên vai sai ⇒ lỗi trước khi kết nối;
- [ ] `createServer()` không tạo vai.

**Bậc `published`** = có trong một bản phát hành lõi (CHANGELOG ghi "Đến từ app: open-cake, open-kiot"). **Bậc `reused`** = cả hai app lên bản đó, xoá bản chép, test của app xanh.
