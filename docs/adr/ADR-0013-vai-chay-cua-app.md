# ADR-0013 — Vai chạy của app do `migrate()` của lõi cấp

<!-- [2026-12-06 09:20 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 — chủ duyệt 2026-12-06 ca cll:0001 (CAP-3, đường A): lõi cấp vai CSDL chạy cho app một CSDL, open-cake và open-kiot xoá bản chép ensureAppRole. -->

**Trạng thái:** Chấp nhận — chủ duyệt 2026-12-06 (ca CLL [`cll:0001`](https://github.com/hoanganh8389/bizcity-platform/blob/main/docs/learning/cases/cll-0001.json), CAP-3, đường A). **Phụ lục A** (§5, chủ duyệt 2026-12-07) thay D1 bước 3 và D4: cấp quyền một lần, không cấp lại quyền app đã thu.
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

**D4 — Chạy lại an toàn.** Gọi lại không lỗi, không đổi thuộc tính vai, chỉ cấp thêm quyền trên bảng mới. *(Thay bởi phụ lục A, §5: lần sau không cấp lại; bảng mới có quyền nhờ quyền mặc định.)*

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

## 5. Phụ lục A — không cấp lại quyền app đã thu (2026-12-07)

<!-- [2026-12-07 08:55 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A — chủ duyệt 2026-12-07 ("duyệt, theo phương án"): cấp quyền một lần, đánh dấu bằng quyền mặc định; lần sau không cấp lại. Thay D1 bước 3 và D4. -->

**Trạng thái:** Chấp nhận. Chủ duyệt ngày 2026-12-07, chọn phương án đề xuất.

### A.1 Vấn đề

Bản 0.8.0-beta.8 cấp lại quyền dữ liệu sau **mỗi** lần `migrate()` (D1 bước 3, D4). Một app thu bớt quyền của vai chạy thì sẽ bị lõi trả quyền đó lại.

open-ketoan là ví dụ: app này thu của `ketoan_app` các quyền sau.

- `DELETE` / `TRUNCATE` trên sáu bảng sổ (migration 0086).
- `UPDATE` cả bảng `ledger_lines` / `ledger_entries`, chỉ chừa vài cột trạng thái (migration 0091).
- `EXECUTE` hàm `SECURITY DEFINER` ghi giá vốn (migration 0091).
- `DELETE` trên danh mục (migration 0065, 0075, 0092).

Đã thử trên CSDL nháp: chạy lại đúng `RUNTIME_ROLE_GRANTS` thì vai có lại cả ba loại quyền.

| Quyền | Trước | Sau |
|---|---|---|
| `DELETE` bảng sổ | không | **có** |
| `UPDATE` cột `debit` | không | **có** |
| `EXECUTE` hàm ghi giá vốn | không | **có** |

Hệ quả: open-ketoan không dùng được `migrate({ runtimeRole })` mà vẫn giữ được luật sổ chỉ thêm. Ca `cll:0001` vì thế không lên được `reused` qua open-ketoan.

Hiện chưa app nào bị hở:

- open-ketoan không gọi `migrate()` của lõi;
- open-cake và open-kiot không thu quyền nào.

### A.2 Quyết định

Thay D1 bước 3 và D4 bằng các điểm dưới đây.

**A-D1 — Cấp một lần, đánh dấu bằng quyền mặc định.**

`ensureRuntimeRole` xem `pg_default_acl` có mục quyền mặc định **trên bảng** trong schema `public` không. Mục cần tìm do `CURRENT_USER` (vai chạy migration) đặt, trao cho vai chạy.

- **Chưa có mục** (vai mới tạo, hoặc bản cài cũ trước phụ lục này) ⇒ làm hai việc, một lần duy nhất:
  - cấp quyền dữ liệu trên mọi đối tượng như D1 bước 3;
  - `ALTER DEFAULT PRIVILEGES FOR ROLE CURRENT_USER IN SCHEMA public GRANT …` cho bảng, sequence, hàm (cùng tập quyền).
- **Đã có mục** ⇒ không `GRANT` gì trên đối tượng, không đổi quyền mặc định. Bảng tạo bởi migration sau tự có quyền nhờ quyền mặc định. Quyền app đã thu vẫn bị thu.

Kết quả trả thêm `granted: boolean`, tức lần gọi này có cấp quyền hay không.

**A-D2 — Lần sau vẫn kiểm vai.** Vai đã có mà là superuser hay BYPASSRLS ⇒ vẫn dừng với `RUNTIME_ROLE_PRIVILEGED`. `GRANT <vai> TO CURRENT_USER` vẫn chạy, vì lệnh này không đổi quyền dữ liệu.

**A-D3 — Bảng không ai cấp thì báo, không cấp.** Có bảng trong `public` mà vai chạy không có quyền nào ⇒ ghi log cảnh báo kèm tên bảng, không tự cấp. Hai nguyên nhân thường gặp:

- migration chạy bằng tài khoản khác, nên quyền mặc định không áp;
- app cố ý thu hết quyền trên bảng đó.

**A-D4 — App muốn tự lo quyền.** App đặt quyền mặc định cho vai chạy trong migration của mình, như open-ketoan đã làm ở 0032. Khi đó lõi chỉ tạo và kiểm vai, không bao giờ cấp quyền.

### A.3 Ảnh hưởng

- **open-cake, open-kiot:** lần `migrate()` đầu trên bản lõi mới vẫn cấp đủ quyền như trước, kể cả trên bản cài đã có vai, vì chưa có quyền mặc định. Từ lần sau, bảng mới có quyền nhờ quyền mặc định. Không phải sửa mã.
- **open-ketoan:** đã có quyền mặc định từ migration 0032 ⇒ lõi không cấp lại gì. Dùng được `ensureRuntimeRole` / `migrate({ runtimeRole })` cho `ketoan_app` mà không mất quyền đã thu.
- **Hạn chế:** quyền mặc định chỉ áp cho đối tượng do chính vai chạy migration tạo. Đổi tài khoản chạy migration ⇒ bảng mới không có quyền; A-D3 báo các bảng đó.

### A.4 Nghiệm thu

Test tiến trình thật trên PostgreSQL, thêm vào `cll0001-runtime-role.test.mjs`:

- [ ] Vai mới ⇒ `granted = true`, có quyền dữ liệu, có mục `pg_default_acl` cho bảng.
- [ ] App thu `DELETE`, thu `UPDATE` một cột, thu `EXECUTE` một hàm ⇒ chạy `migrate()` lại thì cả ba quyền vẫn bị thu, `granted = false`.
- [ ] Bảng tạo ở migration sau (cùng tài khoản) ⇒ vai có `SELECT` / `INSERT` / `UPDATE` / `DELETE` mà không cần cấp lại.
- [ ] Bản cài cũ (vai có sẵn, chưa có quyền mặc định) ⇒ lần đầu `granted = true` và đặt quyền mặc định; lần sau `granted = false`.
- [ ] Vai có sẵn được app đặt quyền mặc định trước (kiểu open-ketoan 0032) ⇒ `granted = false` ngay lần đầu.
- [ ] Sáu ca §4 cũ vẫn đạt.

Phát hành trong bản lõi kế tiếp. Ca `cll:0001` lên `reused` khi open-ketoan, một app độc lập với ca, dùng bản đó cho `ketoan_app` và test `app-role.test.ts` của app vẫn xanh.
