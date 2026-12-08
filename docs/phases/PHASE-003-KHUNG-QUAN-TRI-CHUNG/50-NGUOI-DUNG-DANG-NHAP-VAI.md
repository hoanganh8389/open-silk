# PHASE-003 · 50 — Người dùng, đăng nhập, vai theo đơn vị ở lõi (`core.auth.*` · `core.users.*` · `core.roles.*`)

<!-- [2026-12-04 08:56 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — chủ chỉ đạo 2026-12-04: "Bỏ qua SSO, có thể làm sau. Toàn bộ phần quản lý users, đăng nhập, đăng ký; quản lý người dùng: mời, tạo, khoá, mở khoá, đặt lại mật khẩu; quản lý vai theo đơn vị (tạo vai, gán / thu hồi vai, xem lịch sử) dưới dạng action; cơ chế usermeta framework, role, permission; core.auth.*, core.users.*, core.roles.*; test trên Postgres thật; màn quản trị người dùng / vai, duyệt mockup. Lập tài liệu và đưa về core. Không để open-cake, open-ketoan tự tạo." Tài liệu thiết kế trước mã — chưa có dòng mã, chưa giữ số migration. -->

<!-- [2026-12-04 09:05 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — chủ DUYỆT mockup u1…u9 và chốt Q-U-1…14 theo đề xuất; thứ tự: chuẩn → lõi → chuyển app --> **Mockup — chủ DUYỆT 2026-12-04:** [`docs/ui/mockup-src/nguoi-dung-vai.html`](../../ui/mockup-src/nguoi-dung-vai.html). Mở `#u1` … `#u9` để xem từng khung.
Ảnh: [u1 đăng nhập](../../ui/mockup-shots/u1-dang-nhap.png) · [u2 danh sách người dùng](../../ui/mockup-shots/u2-danh-sach-nguoi-dung.png) · [u3 mời / tạo](../../ui/mockup-shots/u3-moi-tao-nguoi-dung.png) · [u4 chi tiết người dùng](../../ui/mockup-shots/u4-chi-tiet-nguoi-dung.png) · [u5 vai theo đơn vị](../../ui/mockup-shots/u5-vai-theo-don-vi.png) · [u6 lịch sử vai](../../ui/mockup-shots/u6-lich-su-vai.png) · [u7 bốn trạng thái](../../ui/mockup-shots/u7-bon-trang-thai.png) · [u8 điện thoại](../../ui/mockup-shots/u8-dien-thoai.png) · [u9 nhận lời mời / đặt lại mật khẩu](../../ui/mockup-shots/u9-nhan-loi-moi-dat-lai.png).

**Người đọc:** chủ (duyệt mockup, trả lời Q-U-1…Q-U-14) · lane T (chuẩn + lõi: migration, action, test) · lane I (màn ở web-shell) · lane R (open-ketoan theo R-FLOW) · người giữ repo open-cake.

**Thay chữ của f7.** Khung f7 "Người dùng" ở [`web-shell.html`](../../ui/mockup-src/web-shell.html) (chờ duyệt từ 2026-11-28) ghi "app không tạo mật khẩu riêng, đăng nhập một lần BizCity". Chủ 2026-12-04 bỏ SSO khỏi đợt này ⇒ nếu tài liệu này được duyệt, u2 thay f7 và f8 được thay bằng u5 (cùng ý ma trận, thêm vai gốc + Cho / Cấm đúng như `tenant_role_rules`).

## 0. Một câu

**Một bộ action của lõi lo trọn vòng đời người dùng của mọi app — đăng nhập mật khẩu, phiên làm mới được, mời, khoá, đặt lại mật khẩu, vai theo đơn vị có bằng chứng — và một bộ màn ở web-shell; open-cake, open-ketoan bỏ phần tự làm, chỉ khai vai, quyền, khoá tuỳ chọn và nghe sự kiện.**

## 1. Vì sao + hiện trạng

Bảng người dùng / vai / quyền **đã ở lõi** (chuẩn `bizcity_users@1` R-USER-2), nhưng **luồng** trên các bảng đó mỗi app tự viết: open-ketoan có đăng nhập mật khẩu + quản lý người dùng + vai đơn vị bằng route riêng; open-cake chỉ có SSO + `cake.staff.*` / `cake.role.*` chạy SQL thẳng vào bảng nền. Hai bản viết khác nhau cho cùng một việc, khác cả quyền gác (`users:write` vs `settings:write` cho tạo vai), khác giới hạn sai mật khẩu (bộ nhớ từng tiến trình), không bản nào có mời qua email, quên mật khẩu, đăng xuất phía máy chủ, phiên làm mới.

Đo trên `origin/main` ngày 2026-12-04 (open-silk `a19c6ff`, open-ketoan `76ac2d5`, open-cake `origin/main`):

| Mảng | Đã có ở lõi (open-silk) | App đang tự làm | Thiếu ở cả hai |
|---|---|---|---|
| Bảng | `users` (`session_version`, `last_login_at`, `external_sub` 0003), `tenant_roles`, `tenant_role_rules`, `user_role_assignments` (phạm vi `tenant · branch · warehouse · org_unit` × mục đích × hiệu lực, chỉ thêm), `api_keys`, `tenants.authz_version` — `db/migrations/0001_platform_nen_tang.sql`, `0002_platform_vai_theo_app.sql`; RLS FORCE | open-ketoan tự tạo chính các bảng này ở migration của mình (là nguồn gốc, được miễn SC-USER-5 tới P6); open-cake chỉ có `0104_channel_account_members` (phạm vi riêng của app — đúng chỗ) | bảng phiên, lời mời, mã đặt lại, đếm sai mật khẩu dùng chung giữa các tiến trình |
| Mật khẩu | `core/security/password.ts`: scrypt, dạng `scrypt$<salt hex>$<hash hex>`, so thời gian hằng; `generateApiKey` | hai app gọi đúng hàm này (open-ketoan qua re-export `apps/api/src/core/security/password.ts`) ⇒ **hash đã cùng dạng** | chính sách độ mạnh mật khẩu, mật khẩu tạm "phải đổi" |
| Phiên | `core/security/tokens.ts`: JWT HS256 `{sub, tid, sid (= site), role, name, sv, perms?}`, hạn `JWT_TTL_HOURS` = 12; `session-state.ts`: `checkSession` (không đệm, kèm `authz_version`), `bumpSession`, `forgetSession` | open-ketoan: `POST /api/v1/auth/login` (`tenantCode, email, password`), `change-password`, `logout-others` (`apps/api/src/modules/auth/auth.routes.ts`); open-cake: `dev-login`, `wp-sso`, `me` (`apps/api/src/auth/routes.ts`) | đăng xuất phía máy chủ (cả hai chỉ xoá vé ở trình duyệt), vé làm mới, danh sách "phiên đang mở" |
| Quyền | `core/auth.ts` (`PERMISSIONS`, `registerModulePermissions`, `effectivePermissionsWithTenantRoles`, `requirePermission`), `core/roles.ts` (`registerRoles`, `registerApiScopes`, `OWNER_ROLE`), `core/authz/*` (bộ tính, mã `AUTHZ_*`), `security/role-assignments.ts` (`extraAuthz` — **chỉ thi hành dòng phạm vi `tenant` + mục đích `operate`**), `authz-manifest.ts` | open-ketoan `modules/access/access.service.ts`, `role-assignment.service.ts`, `tenant-role.routes.ts` (guard: còn ≥ 1 chủ, không tự sửa mình, không cấp quá quyền mình, `confirmPassword` khi gán quyền rủi ro cao); open-cake `apps/api/src/auth/staff.ts` (R-CAKE-AUTHZ-5: không đụng `owner`, không tự sửa, không cấp quá quyền mình) | action dùng chung cho quản lý người dùng / vai; vai theo **chi nhánh** thật sự cấp quyền (bộ giải phạm vi — B-15 của lane R) |
| Người dùng | — (không có action nào: `grep core.users` = 0) | open-ketoan `core.user.create / update / role-assign / role-revoke` (tên lõi nhưng nằm ở app, mời = admin đặt mật khẩu); open-cake `cake.staff.list / invite / update / set-active` (mời = tạo dòng mật khẩu ngẫu nhiên, vào bằng SSO) | mời qua email + nhận lời mời, quên / đặt lại mật khẩu qua email, mở khoá, gỡ tạm khoá |
| Đăng ký | — | — | tự đăng ký (Q-U-1) |
| Giới hạn sai | — | open-ketoan `LOGIN_LIMITS` trong bộ nhớ (10 / ip+tenant+email, 50 / IP, 15 phút); open-cake 30 lần SSO / IP / 15 phút, bộ nhớ | đếm dùng chung (nhiều bản API), tạm khoá theo tài khoản có hạn |
| Tuỳ chọn cá nhân | `core/user-meta.ts` + `user-meta-actions.ts` (`registerUserMetaKeys`, `ctx.userMeta`, `core.me.meta.list / set / delete`), bảng `user_meta_values` (0017), test `user-meta.test.mjs` | open-cake `0103_flex.sql` `user_meta` (đang dời theo S003-2) | quản trị đọc tuỳ chọn được khai là xem được (Q-U-9) |
| Bằng chứng | runtime action ghi `audit_logs` chuỗi băm + biên nhận; `user_role_assignments` chỉ thêm; `tenant_role_rules.removed_*` | open-ketoan `writeAudit('user.*')`; open-cake `evidence()` + sự kiện `bizcity.cake.*` | một màn "lịch sử vai" đọc từ ba nguồn |
| Màn | — (web-shell chưa có màn người dùng / vai; f7, f8 chỉ là mockup) | open-ketoan `LoginPage.tsx`, `UsersPage.tsx` (HT01), `ChangePasswordModal.tsx` (không có màn sửa vai dù API có); open-cake `screens/staff/{people,sheets,roles,apikeys}.tsx` (không có ô đăng nhập — chỉ nút SSO) | màn chung theo mockup u1…u9 |
| Test | `session-tokens`, `session-state`, `roles`, `role-cache-site`, `user-meta`, `authz-manifest` (CSDL thật) | open-ketoan `wp-sso-sub-aud`, `phan-quyen-man-hinh`; open-cake `auth.http`, `scope.http` | test HTTP thật cho luồng đăng nhập / mời / đặt lại / gán vai |

Điểm trên bảng điểm: [P1](../../scoreboard/SCOREBOARD.md) (người dùng · danh tính) lõi mức 2, [P2](../../scoreboard/SCOREBOARD.md) (vai · quyền) lõi mức 3. Đợt này đưa P1 lõi lên 3 (đăng nhập, mời, đặt lại có test thật) và là điều kiện để open-cake / open-ketoan bỏ mã tự làm.

## 2. Phạm vi

| Trong đợt | Ngoài đợt (để sau) |
|---|---|
| đăng nhập mật khẩu theo đơn vị · đăng xuất (máy này / mọi máy) · làm mới phiên · `me` · đổi mật khẩu · bắt đổi mật khẩu tạm | **WP-SSO / Hub SSO** (`bizcity_identity@1`, `users.external_sub` đã có — để nguyên, route `wp-sso` của app chạy tiếp tới khi lõi làm) |
| quên / đặt lại mật khẩu qua email · nhận lời mời | xác thực hai lớp (2FA / TOTP) — câu hỏi Q-U-7, đề xuất để sau |
| quản trị: danh sách, xem, mời, tạo (mật khẩu tạm), sửa tên / vai chính, khoá, mở khoá, gỡ tạm khoá, đặt lại mật khẩu, thu hồi phiên | tạo đơn vị mới (đăng ký "mở cửa hàng") — là việc dựng site (`bizcity_site_provisioning@1`), không phải đăng ký người dùng |
| vai theo đơn vị: danh sách, tạo, sửa (tên + luật Cho / Cấm), ngừng dùng, gán / thu hồi có phạm vi + hiệu lực + lý do, lịch sử có bằng chứng, sổ quyền | khoá API (`api_keys`): đã có bảng + `generateApiKey`; hai app có action riêng — đề xuất làm `core.apikeys.*` **đợt kế**, cùng khuôn (Q-U-12) |
| khung user meta: thêm "quản trị xem được" + hồ sơ cá nhân | bộ giải phạm vi chi nhánh / kho cho **mọi** route (B-15, lane R): đợt này chỉ lưu đúng phạm vi và hiện đúng; vai phạm vi chi nhánh cấp quyền ở đâu do bộ giải quyết định |
| tự đăng ký vào đơn vị có sẵn **nếu chủ bật** (Q-U-1) | đổi email (cần xác minh hộp thư mới) |

## 3. Thiết kế action

Theo `bizcity_action@1`: mỗi action khai một lần ⇒ route HTTP, mô tả `GET /system/capabilities`, bằng chứng, idempotency do runtime làm. **Lõi không tự mở đường** — như `USER_META_ACTIONS`, lõi xuất ba bộ `AUTH_ACTIONS`, `USER_ACTIONS`, `ROLE_ACTIONS`; app gọi `mountActions(app, …)` và **gỡ route tự làm cùng đường dẫn** (§6).

Quy ước chung cho cả ba nhóm:

- **Không mở cho AI / MCP**: mọi action ở đây `expose.mcp: false, ai: 'deny'` (đổi quyền, mật khẩu, phiên là việc của người; R-SEC-7). Ngoại lệ đề xuất: `core.users.list`, `core.roles.list`, `core.roles.permissions` đọc được qua MCP chỉ đọc khi chủ đồng ý (Q-U-10, đề xuất **không** ở đợt này).
- **Khoá API không gọi được** action ghi của nhóm này (lỗi `AUTHZ_USER_ONLY` đã có).
- **Bằng chứng**: action ghi ⇒ một dòng `audit_logs` (chuỗi băm) + `meta.receipt`; trường mật khẩu, mã mời, mã đặt lại, vé làm mới **bị loại khỏi** đầu vào trước khi băm / lưu `action_requests` (STD-ACT §4.3 — như open-cake đang che khoá API).
- **Sự kiện** (outbox, cùng giao dịch) cho app nghe: `core.user.invited`, `core.user.activated`, `core.user.locked`, `core.user.unlocked`, `core.user.role-changed`, `core.role.assigned`, `core.role.revoked`, `core.role.changed`. Thêm hook đọc đóng `user.beforeDeactivate` (đã có tên ở S003-5) để app **chặn** khoá khi cần (vd còn ca POS mở) — "sau khi khoá" dùng sự kiện, không dùng hook.
- **Quyền gác**: dùng quyền nền sẵn có `users:write` cho quản lý người dùng **và** vai (như open-ketoan); đề xuất thêm hai quyền nền **chỉ đọc** để tách xem / sửa — `users:read`, `roles:read` (Q-U-6). Mọi kiểm "không cấp quá quyền mình" chạy ở máy chủ.

### 3.1 `core.auth.*` — phiên của chính người gọi

Route công khai khai `config.public` (cửa `authPlugin` đã đọc phiên tuỳ chọn cho route công khai — L-01). Mọi route công khai của nhóm này đi qua **bộ hãm** (§5.3).

| Action | HTTP | Quyền | Việc | Idem. | Vào → ra | Lỗi chính |
|---|---|---|---|---|---|---|
| `core.auth.login` | `POST /api/v1/auth/login` | công khai | tìm đơn vị (mã đơn vị hoặc tên miền, Q-U-2) ⇒ đặt ngữ cảnh RLS ⇒ tìm `(tenant, email)` ⇒ `verifyPassword` (người không tồn tại: vẫn chạy scrypt trên một hash giả để thời gian như nhau) ⇒ kiểm `is_active`, tạm khoá ⇒ tạo `user_sessions` + vé truy cập + vé làm mới; ghi `last_login_at` | none (mỗi lần một phiên) | `{tenantCode?, email, password}` → `{accessToken, expiresAt, refreshToken, user, mustChangePassword}` | `AUTH_INVALID_CREDENTIALS` (401, một câu cho mọi trường hợp sai), `AUTH_TEMPORARILY_LOCKED` (429 + `Retry-After`), `AUTH_ACCOUNT_DISABLED` (401, **chỉ** khi mật khẩu đúng) |
| `core.auth.refresh` | `POST /api/v1/auth/refresh` | công khai (mang vé làm mới) | xoay vé: vé cũ hết, cấp vé mới cùng phiên; vé đã xoay mà bị dùng lại ⇒ thu hồi **cả phiên** (dấu hiệu bị lấy cắp) | none | `{refreshToken}` → như login | `AUTH_SESSION_REVOKED`, `AUTH_REFRESH_REUSED` |
| `core.auth.logout` | `POST /api/v1/auth/logout` | đã đăng nhập | thu hồi phiên hiện tại (`all: true` ⇒ mọi phiên + `session_version++`, thay `logout-others` của open-ketoan) | natural | `{all?}` → `{revoked}` | — |
| `core.auth.me` | `GET /api/v1/auth/me` | đã đăng nhập | `{user, role, tenant, permissions[], mustChangePassword, sessions: n}` — thoả SC-USER-7 | đọc | — | `UNAUTHORIZED` |
| `core.auth.change-password` | `POST /api/v1/auth/change-password` | đã đăng nhập (kể cả khi `mustChangePassword`) | kiểm mật khẩu cũ ⇒ chính sách độ mạnh ⇒ ghi hash ⇒ `session_version++` + thu hồi mọi phiên khác ⇒ cấp vé mới cho máy này | none | `{currentPassword, newPassword}` → `{accessToken, refreshToken}` | `AUTH_INVALID_CREDENTIALS`, `AUTH_PASSWORD_WEAK` |
| `core.auth.password.forgot` | `POST /api/v1/auth/password/forgot` | công khai | nếu `(tenant, email)` có và đang hoạt động ⇒ tạo mã đặt lại (băm), huỷ mã cũ, gửi email; **luôn trả cùng một câu** | none | `{tenantCode?, email}` → `{accepted: true}` | `RATE_LIMITED` |
| `core.auth.password.reset` | `POST /api/v1/auth/password/reset` | công khai (mang mã) | mã còn hạn, chưa dùng ⇒ đặt mật khẩu ⇒ đánh dấu dùng ⇒ `session_version++`, thu hồi mọi phiên ⇒ (tuỳ Q-U-4) đăng nhập luôn | none | `{token, newPassword}` → `{ok}` hoặc như login | `AUTH_TOKEN_INVALID` (một câu cho hết hạn / đã dùng / sai), `AUTH_PASSWORD_WEAK` |
| `core.auth.invite.inspect` | `GET /api/v1/auth/invite?token=…` | công khai (mang mã) | đọc lời mời để vẽ u9 ① (đơn vị, email, người mời, vai) — không tiêu mã | đọc | → `{tenantName, email, invitedBy, role}` | `AUTH_TOKEN_INVALID` |
| `core.auth.invite.accept` | `POST /api/v1/auth/invite/accept` | công khai (mang mã) | đặt mật khẩu (+ sửa họ tên) ⇒ tài khoản thành "hoạt động" ⇒ tiêu mã ⇒ phát `core.user.activated` ⇒ đăng nhập luôn | none | `{token, fullName?, newPassword}` → như login | `AUTH_TOKEN_INVALID`, `AUTH_PASSWORD_WEAK` |
| `core.auth.register` | `POST /api/v1/auth/register` | công khai, **chỉ khi** cài đặt `bizcity.auth.self_signup` của đơn vị khác `off` (Q-U-1) | `request` ⇒ tạo người dùng "chờ duyệt" + báo quản trị; `open` ⇒ tạo với vai mặc định của cài đặt, gửi email xác nhận | none | `{tenantCode?, email, fullName, password}` → `{accepted: true}` (cùng câu dù email đã có) | `AUTH_SIGNUP_DISABLED` (404 để không lộ), `AUTH_PASSWORD_WEAK` |

Vé truy cập vẫn là JWT HS256 hiện có (`tokens.ts`), thêm claim **`ssn`** = id phiên (`user_sessions.id`). **Không dùng `sid`** — `sid` đã là site (R-SITE-4). `checkSession` thêm một điều kiện: phiên `ssn` chưa thu hồi (cùng truy vấn khoá chính, không đệm). Vé cũ không có `ssn` vẫn hợp lệ tới hết hạn (thời kỳ chuyển, §6.3).

Bắt đổi mật khẩu tạm: khi `users.must_change_password` = true, `authPlugin` chỉ cho gọi `core.auth.me`, `core.auth.change-password`, `core.auth.logout`; action khác ⇒ `FORBIDDEN` + `AUTH_PASSWORD_CHANGE_REQUIRED` (u9 ②).

### 3.2 `core.users.*` — quản trị người dùng của đơn vị

| Action | HTTP | Quyền | Việc | Idem. | Bằng chứng / sự kiện |
|---|---|---|---|---|---|
| `core.users.list` | `GET /api/v1/users` | `users:read` (Q-U-6; tạm `users:write`) | `defineListAction`: cột tên, email, vai chính, vai còn hiệu lực hôm nay (+ phạm vi), trạng thái suy ra (§4.1), đăng nhập gần nhất, số phiên mở; lọc / sắp / con trỏ / xuất CSV (quyền xuất riêng, có bằng chứng) | đọc | xuất ⇒ bằng chứng |
| `core.users.get` | `GET /api/v1/users/:id` | `users:read` | hồ sơ + lần gán còn hiệu lực + phiên đang mở (thiết bị, IP che 1 khúc, lúc dùng) + tuỳ chọn được khai `adminVisible` | đọc | — |
| `core.users.invite` | `POST /api/v1/users/invite` | `users:write` | tạo dòng `users` (mật khẩu không dùng được, `invited_at`), mã mời băm (Q-U-3: 72 giờ), gửi email; tuỳ chọn một lần gán vai theo đơn vị cùng lúc | required | `core.user.invited` |
| `core.users.invite.resend` / `.revoke` | `POST /api/v1/users/:id/invite/resend` · `/revoke` | `users:write` | gửi lại (huỷ mã cũ, mã mới) / thu hồi lời mời (người chưa nhận ⇒ `is_active = false`, giữ dòng) | natural | bằng chứng |
| `core.users.create` | `POST /api/v1/users` | `users:write` | tạo ngay với **mật khẩu tạm do lõi sinh**, trả **một lần** (che trong `action_requests`), `must_change_password = true` — thay `core.user.create` của open-ketoan (admin tự gõ mật khẩu, R-USER §5 bước 2 cấm mật khẩu mặc định chung) | required | `core.user.activated` |
| `core.users.update` | `PATCH /api/v1/users/:id` | `users:write` | họ tên; **vai chính** (đổi ⇒ `session_version++`, R-USER-5) | required | `core.user.role-changed` |
| `core.users.lock` | `POST /api/v1/users/:id/lock` | `users:write` | hỏi hook `user.beforeDeactivate` ⇒ `is_active = false`, `session_version++`, thu hồi mọi phiên, ghi lý do (bắt buộc) | natural | `core.user.locked` (open-cake nghe để nhả tài khoản kênh + trả hội thoại) |
| `core.users.unlock` | `POST /api/v1/users/:id/unlock` | `users:write` | `is_active = true`, lý do | natural | `core.user.unlocked` |
| `core.users.clear-lockout` | `POST /api/v1/users/:id/clear-lockout` | `users:write` | gỡ **tạm khoá do sai mật khẩu** (khác khoá) | natural | bằng chứng |
| `core.users.reset-password` | `POST /api/v1/users/:id/reset-password` | `users:write` | hai cách: `mode: 'email'` ⇒ như quên mật khẩu (người dùng tự đặt); `mode: 'temporary'` ⇒ mật khẩu tạm hiện một lần + phải đổi. Cả hai: `session_version++`, thu hồi phiên | required | bằng chứng |
| `core.users.sessions.revoke` | `POST /api/v1/users/:id/sessions/revoke` | `users:write` | thu hồi một phiên (`sessionId`) hoặc tất cả | natural | bằng chứng |
| `core.users.effective-permissions` | `GET /api/v1/users/:id/effective-permissions` | `users:read` | "xem như người này": quyền hiệu lực + nguồn (vai chính / vai phụ / Cho / Cấm) — dời từ open-ketoan | đọc | — |

Luật máy chủ (giữ nguyên của hai app, gom một chỗ): còn ≥ 1 chủ sở hữu đang hoạt động (`AUTHZ_LAST_OWNER`) · không tự khoá / đổi vai / đặt lại mật khẩu của chính mình qua action quản trị (`AUTHZ_SELF_ASSIGN`) · không cấp vai có quyền mình không có, không sửa người đang giữ quyền mình không có (`AUTHZ_ROLE_EXCEEDS_GRANTOR`) · không xoá người dùng (R-USER-4) · email trùng trong đơn vị ⇒ `CONFLICT` + `USER_EMAIL_TAKEN` kèm trạng thái dòng cũ (u3).

### 3.3 `core.roles.*` — vai theo đơn vị

"Vai theo đơn vị" = ba thứ đã có bảng: **vai riêng của đơn vị** (`tenant_roles` + `tenant_role_rules`, kế thừa một vai hệ thống) · **lần gán** (`user_role_assignments`: người × vai hệ thống **hoặc** vai riêng × phạm vi `tenant · branch · warehouse · org_unit` × mục đích × hiệu lực) · **vai hệ thống** của app (`registerRoles`, đổi bằng PR).

| Action | HTTP | Quyền | Việc | Idem. | Bằng chứng / sự kiện |
|---|---|---|---|---|---|
| `core.roles.list` | `GET /api/v1/roles` | `roles:read` (Q-U-6) | vai hệ thống (từ sổ, kèm app) + vai riêng (kể cả ngừng dùng) + số người đang giữ | đọc | — |
| `core.roles.get` | `GET /api/v1/roles/:key` | `roles:read` | vai + ma trận quyền: từ vai gốc / Cho / Cấm, nhóm theo module, cột rủi ro (u5) | đọc | — |
| `core.roles.permissions` | `GET /api/v1/roles/permissions` | `roles:read` | sổ quyền đang chạy: khoá, nhãn, module, rủi ro, `impliedBy` (đọc từ `registerModulePermissions` + quyền nền) | đọc | — |
| `core.roles.create` | `POST /api/v1/roles` | `roles:write` (Q-U-5; tạm `users:write`) | mã `r-<slug>`, tên, loại `job · privilege · restriction`, vai gốc (không `owner`), luật ban đầu | required | `core.role.changed` |
| `core.roles.update` | `PATCH /api/v1/roles/:key` | `roles:write` | đổi tên; thêm / gỡ luật (gỡ ghi người + lý do); mỗi lần lưu `version++` ⇒ `authz_version++` (trigger tăng `authz_version` đã có ở 0001, gốc open-ketoan 0075) | required | `core.role.changed` |
| `core.roles.archive` | `POST /api/v1/roles/:key/archive` | `roles:write` | ngừng dùng (`is_active = false`; lần gán còn đó, không cấp gì — CSDL đã chặn xoá) | natural | `core.role.changed` |
| `core.roles.assign` | `POST /api/v1/users/:id/roles` | `users:write` | gán vai (hệ thống hoặc riêng) + phạm vi + mục đích + hiệu lực + lý do; vai có quyền rủi ro cao ⇒ **xác thực lại** (mật khẩu người gán, Q-U-8) như open-ketoan | required | `core.role.assigned` |
| `core.roles.revoke` | `POST /api/v1/users/:id/roles/:assignmentId/revoke` | `users:write` | `revoked_*` + lý do (≥ 3 ký tự, CHECK đã có); không sửa dòng cũ | natural | `core.role.revoked` |
| `core.roles.history` | `GET /api/v1/roles/history` | `roles:read` | hợp nhất: lần gán / thu hồi (`user_role_assignments`), đổi luật (`tenant_role_rules` thêm / gỡ), tạo / ngừng vai, đổi vai chính (`audit_logs`), mỗi dòng kèm biên nhận; lọc theo người, vai, thời gian; xuất CSV (u6) | đọc | — |

Gán / thu hồi / đổi luật **không** đăng xuất người dùng: quyền tính lại ở yêu cầu kế nhờ `authz_version` (cơ chế đang chạy). Chỉ đổi **vai chính** và khoá mới `session_version++`.

### 3.4 Vai, quyền — app khai gì

Không đổi mô hình ba lớp của `bizcity_users@1` §2. App chỉ khai:

```ts
registerModulePermissions('cake', [...])        // lớp 1 — đã có
registerRoles('cake', [{ key: 'manager', ... }]) // lớp 2 — đã có
registerUserMetaKeys('cake', [...])              // khoá tuỳ chọn — đã có
mountActions(app, [...AUTH_ACTIONS, ...USER_ACTIONS, ...ROLE_ACTIONS, ...USER_META_ACTIONS]) // mới
```

và nghe sự kiện `core.user.*` / `core.role.*` cho phần riêng của app (open-cake: `channel_account_members`). Lõi thêm `registerAuthPolicy` **không** — chính sách (độ dài mật khẩu, hạn mời, ngưỡng tạm khoá, tự đăng ký) là **cài đặt** `bizcity.auth.*` qua `bizcity_settings@1` (khoá khai sẵn ở lõi, phạm vi `tenant`, quyền gác `settings:write`), đọc bằng `core.settings.values` như mọi cài đặt khác.

Hai việc của khung vai cần sửa ở lõi khi làm đợt này:

1. `users_role_check` / `user_role_assignments_role_check` chỉ kiểm dạng khoá; action kiểm vai có trong sổ (`isKnownRole`) — đã là luật, viết thành test.
2. `extraAuthz` chỉ thi hành dòng `scope_type = 'tenant'` + `purpose = 'operate'`. Dòng chi nhánh được **lưu và hiện** đúng (u4, u6) nhưng cấp quyền ở đâu do bộ giải phạm vi (B-15, lane R). Màn ghi rõ "phạm vi chi nhánh có hiệu lực ở các màn đã nối bộ giải" cho tới khi B-15 xong — Q-U-11.

### 3.5 Khung user meta

Đã có: `registerUserMetaKeys(app, defs)` (khoá `<app>.<…>`, kiểu, ≤ 16 KB, cấm từ `price, role, perm, password, token…` — R-USER-16), `ctx.userMeta.get / set`, `core.me.meta.list / set / delete`. Thêm:

| Thêm | Vì sao |
|---|---|
| cờ `adminVisible?: boolean` ở định nghĩa khoá (mặc định `false`) | quản trị xem được một số tuỳ chọn ở u4 (vd ngôn ngữ) mà không lộ bộ lọc / ghi chú riêng |
| `core.users.get` trả `meta` chỉ gồm khoá `adminVisible` | không thêm action riêng |
| hồ sơ cá nhân dùng khoá lõi `bizcity.profile.locale`, `bizcity.profile.phone_display` (đăng ký sẵn ở lõi) | thay "thêm cột" cho thông tin hiển thị; **không** dùng để đăng nhập hay phân quyền |
| test: khoá không khai ⇒ từ chối; quản trị đọc khoá không `adminVisible` ⇒ không có trong kết quả | Q-U-9 |

Quyền `core.me.meta.*` hiện gác bằng `documents:read`; đề xuất đổi sang "đã đăng nhập" (người dùng chỉ có vai không có `documents:read` vẫn cần lưu tuỳ chọn của mình) — ghi cùng đợt.

## 4. Dữ liệu

### 4.1 Bảng có sẵn dùng lại

`users`, `tenants`, `tenant_roles`, `tenant_role_rules`, `user_role_assignments`, `user_meta_values`, `setting_values`, `audit_logs`, `action_requests` — không đổi hình, chỉ thêm cột ở `users`. Trạng thái người dùng **suy ra**, không thêm cột "status":

| Trạng thái (u2) | Điều kiện |
|---|---|
| Hoạt động | `is_active` và `password_set_at IS NOT NULL` và không tạm khoá |
| Đã mời — chờ nhận | `invited_at IS NOT NULL` và `password_set_at IS NULL` (có / hết hạn lời mời đọc từ `user_tokens`) |
| Phải đổi mật khẩu | `must_change_password` |
| Tạm khoá | `locked_until > now()` |
| Đã khoá | `NOT is_active` (lý do + người khoá đọc từ bằng chứng) |
| Chờ duyệt (tự đăng ký `request`) | `NOT is_active` và `signup_pending` |

### 4.2 Migration mới (đề xuất số, **chưa giữ** — giữ ở CLAIMS khi bắt đầu; số trống kế tiếp hiện là 0021)

| Số đề xuất | Bảng / cột | Ghi chú |
|---|---|---|
| 0021 | `users` thêm: `password_set_at timestamptz`, `must_change_password bool default false`, `invited_at timestamptz`, `invited_by text`, `signup_pending bool default false`, `failed_login_count int default 0`, `locked_until timestamptz` | backfill `password_set_at = created_at` cho dòng có sẵn (người dùng cũ coi như đã có mật khẩu — kể cả người tạo qua SSO với mật khẩu ngẫu nhiên: họ chưa từng biết mật khẩu, "quên mật khẩu" vẫn đặt được) |
| 0021 | `user_sessions (id, tenant_id, user_id, refresh_hash, family_id, created_at, last_used_at, expires_at, revoked_at, revoked_reason, user_agent, ip_prefix)` | vé làm mới chỉ lưu **băm sha256**; `family_id` để phát hiện dùng lại vé đã xoay; RLS FORCE theo `tenant_id`; dọn dòng hết hạn > 30 ngày bằng việc định kỳ |
| 0022 | `user_tokens (id, tenant_id, user_id, kind ∈ invite · password_reset · signup_verify, token_hash, expires_at, used_at, created_by, revoked_at)` | **một bảng** cho mọi mã dùng một lần (lean); chỉ lưu băm; UNIQUE `token_hash`; một mã còn sống mỗi `(user, kind)` (mã mới huỷ mã cũ); giữ 30 ngày sau khi dùng / hết hạn rồi xoá |
| 0022 | `auth_throttle (bucket_hash, window_start, count)` | bộ hãm dùng chung nhiều bản API: khoá `sha256(loại · tenant · email)` và `sha256(loại · ip)`; **không lưu email / IP rõ**; không RLS (bảng cơ chế trước đăng nhập — truy cập qua hàm `SECURITY DEFINER` hẹp), dọn > 1 ngày |

Đăng nhập chạy **trước** khi có người dùng ⇒ RLS FORCE trên `users`: `core.auth.login` đặt ngữ cảnh đơn vị từ mã đơn vị / tên miền rồi mới đọc `users` (như cửa khoá cài đặt đang làm), **không** dùng vai bỏ RLS. Thêm dòng `CORE_COVERED_BY_KETOAN` cho 0021 / 0022 theo luật LANES §4.

### 4.3 Email

Lõi đã có kênh ngoài `email` ở `notify-rules.ts` (`registerNotificationChannel`, outbox có thử lại, chống trùng theo `idempotencyKey`) nhưng kênh đó gửi cho **người dùng đang hoạt động** theo quy tắc. Mời và đặt lại cần gửi tới **một địa chỉ cụ thể** (người được mời chưa hoạt động). Đề xuất: thêm vào kênh một kiểu thư **giao dịch** (`transactional`, người nhận = địa chỉ, không qua tuỳ chọn tắt thông báo, không gộp), dùng **cùng bộ gửi email** app đã đăng ký; mẫu thư ở lõi (tiếng Việt, có tên đơn vị, người mời, hạn, liên kết). Chưa có bộ gửi email ⇒ `core.users.invite` / `password.forgot` trả `EMAIL_CHANNEL_MISSING` cho quản trị (u3), còn người dùng ở trang quên mật khẩu vẫn thấy cùng một câu (không lộ cấu hình) và quản trị thấy cảnh báo ở Tình trạng nền tảng.

Liên kết trong thư trỏ về trang web của app: `<origin>/#/dang-nhap/moi?token=…` và `…/dat-lai?token=…` (route web-shell, R-ROUTE). Mã nằm sau `#` để không vào log máy chủ web.

## 5. Bảo mật (OWASP ASVS V2 / V3, khớp `tokens.ts`, `password.ts` hiện có)

### 5.1 Mật khẩu

- Giữ scrypt + định dạng `scrypt$…` (hash cũ của cả hai app dùng tiếp, không bắt đổi). Đề xuất nâng tham số scrypt **sau** (đặt `N` rõ trong chuỗi, đọc được cả dạng cũ) — không thuộc đợt này.
- Độ mạnh (Q-U-4): ≥ 10 ký tự, ≤ 128; không trùng email, tên đơn vị; không trong danh sách mật khẩu phổ biến (danh sách ~10 000 mục đóng gói trong lõi, không gọi dịch vụ ngoài); **không** bắt ký tự đặc biệt (NIST 800-63B).
- Không bao giờ ghi mật khẩu, mã mời, mã đặt lại, vé làm mới vào log, `audit_logs`, `action_requests` (STD-ACT §4.3, R-STD-SEC-2).

### 5.2 Phiên

| | Hiện nay | Đề xuất |
|---|---|---|
| vé truy cập | JWT 12 giờ | JWT **30 phút** + `ssn` (Q-U-4); vẫn kiểm `session_version` + `authz_version` mỗi yêu cầu |
| làm mới | không có | vé mờ 32 byte, xoay mỗi lần dùng, hết hạn **14 ngày không dùng / 30 ngày tuyệt đối**; dùng lại vé đã xoay ⇒ thu hồi cả họ phiên + bằng chứng |
| lưu ở trình duyệt | `sessionStorage` (cake) / `tokenStore` (ketoan) | vé truy cập trong bộ nhớ; vé làm mới trong **cookie `HttpOnly; Secure; SameSite=Strict; Path=/api/v1/auth`** khi cùng gốc, thân JSON khi khác gốc (app di động) — Q-U-4 |
| thu hồi | `session_version` | giữ; thêm thu hồi từng phiên; khoá / đổi vai chính / đổi hoặc đặt lại mật khẩu ⇒ thu hồi mọi phiên |

### 5.3 Chống dò và chống đoán

- **Không lộ ai có tài khoản**: login, forgot, register, invite-inspect trả cùng câu / cùng mã cho email có và không có; login với email không có vẫn chạy scrypt (thời gian như nhau). Chỉ khi **đúng mật khẩu** mới nói "tài khoản đã bị khoá".
- **Tạm khoá** (Q-U-4): 5 lần sai liên tiếp theo `(tenant, email)` ⇒ tạm khoá 15 phút (đếm cả email không tồn tại để không lộ), tăng gấp đôi tới tối đa 24 giờ khi lặp; 50 lần sai / IP / 15 phút; quên mật khẩu 3 lần / email / giờ. Trả `429` + `Retry-After` (`bizcity_errors@1` R-ERR-7). Đăng nhập đúng ⇒ về 0. Quản trị gỡ được (`core.users.clear-lockout`).
- Mã mời / đặt lại: 32 byte ngẫu nhiên, lưu sha256, so bằng tra băm (không so chuỗi), dùng một lần, mới huỷ cũ, đặt lại 30 phút, mời 72 giờ.
- Xác thực lại (step-up) trước gán vai có quyền rủi ro cao — giữ cơ chế `confirmPassword` của open-ketoan, đưa vào điều kiện `step_up_minutes` đã có trong `bizcity_authorization@1` §5.

### 5.4 Mã lỗi mới (phải lên `BIZCITY-ERRORS` trước — "mở rộng chuẩn trước")

| `details.reason` | Mã chung (HTTP) | Khi nào |
|---|---|---|
| `AUTH_INVALID_CREDENTIALS` | `UNAUTHORIZED` 401 | email / mật khẩu sai, đơn vị không có |
| `AUTH_ACCOUNT_DISABLED` | `UNAUTHORIZED` 401 | đúng mật khẩu nhưng tài khoản đã khoá / chờ duyệt |
| `AUTH_TEMPORARILY_LOCKED` | `RATE_LIMITED` 429 | tạm khoá; kèm `retryAfter` |
| `AUTH_SESSION_REVOKED` · `AUTH_REFRESH_REUSED` | `UNAUTHORIZED` 401 | phiên bị thu hồi / vé làm mới bị dùng lại |
| `AUTH_TOKEN_INVALID` | `UNAUTHORIZED` 401 | mã mời / đặt lại sai, hết hạn, đã dùng |
| `AUTH_PASSWORD_WEAK` | `VALIDATION_ERROR` 422 | không đạt chính sách; `details.rule` |
| `AUTH_PASSWORD_CHANGE_REQUIRED` | `FORBIDDEN` 403 | đang dùng mật khẩu tạm |
| `AUTH_STEP_UP_REQUIRED` | `FORBIDDEN` 403 | cần nhập lại mật khẩu cho việc rủi ro cao |
| `AUTH_SIGNUP_DISABLED` | `NOT_FOUND` 404 | tự đăng ký đang tắt |
| `USER_EMAIL_TAKEN` | `CONFLICT` 409 | email đã có trong đơn vị |
| `EMAIL_CHANNEL_MISSING` | `VALIDATION_ERROR` 422 | chưa có bộ gửi email |

Dùng lại sẵn có: `AUTHZ_LAST_OWNER`, `AUTHZ_SELF_ASSIGN`, `AUTHZ_ROLE_EXCEEDS_GRANTOR`, `AUTHZ_USER_ONLY`, `AUTHZ_NO_ALLOW`. Mỗi lỗi hiện ở màn có câu + cách sửa + mã (u1, u3, u4, u7, u9).

## 6. Lộ trình chuyển app — open-cake, open-ketoan thôi tự làm

### 6.1 Có phải mở rộng chuẩn trước không — **có**

`bizcity_users@1` 1.1.0 định nghĩa **dữ liệu** (bảng, vai, quyền, user meta, phiên JWT, R-USER-1…17, §5 bốn bước "mời / tạo" ở mức nguyên tắc) nhưng **không** định nghĩa: id action / route của luồng đăng nhập, đăng xuất, làm mới, quên / đặt lại, mời / nhận lời mời, tự đăng ký; bảng phiên / mã một lần / bộ hãm; chính sách mật khẩu, tạm khoá, hạn vé; mã lỗi `AUTH_*`; trạng thái người dùng suy ra; luật "không lộ tài khoản". `bizcity_errors@1` chưa có lý do `AUTH_*`. Theo luật nhà "mở rộng chuẩn trước", bước đầu là một PR ở bizcity-platform:

| Chuẩn | Thêm |
|---|---|
| `BIZCITY-USERS-ROLES` 1.2.0 | §5 viết lại thành luồng (mời, tạo mật khẩu tạm, nhận lời mời, quên / đặt lại, tự đăng ký có cài đặt); §mới "Phiên": vé truy cập + vé làm mới + `ssn`, thu hồi; luật R-USER-18… (không lộ tài khoản, tạm khoá, mã một lần băm, step-up); bảng `user_sessions`, `user_tokens`, `auth_throttle`, cột mới của `users`; trạng thái suy ra; id action `core.auth.* / core.users.* / core.roles.*` là **bộ chuẩn** mọi app dùng; SC-USER-7 thành kiểm thật; SC-USER-8 mới: app không tự đăng ký route `/api/v1/auth/*`, `/api/v1/users*`, `/api/v1/roles*` |
| `BIZCITY-ERRORS` | các lý do ở §5.4 |
| schema + vector | `schema/users/` thêm vector cho chính sách mật khẩu (thuần) và vòng đời mã một lần |

### 6.2 Từng app

| | open-cake (repo của chủ, CLAIMS của open-cake) | open-ketoan (lane R, R-FLOW) |
|---|---|---|
| Đang dùng lõi | `@bizcity/platform` 0.7.4: `authPlugin`, `requirePermission`, `registerRoles`, `hashPassword`, `signSession`, `role-assignments` | `@bizcity/platform` 0.7.8 qua re-export: auth, password, tokens, session-state, role-assignments |
| Gỡ | `apps/api/src/auth/staff.ts` (`cake.staff.*`, `cake.role.*`) · `routes.ts`: `me`, bộ hãm trong bộ nhớ · màn `screens/staff/people.tsx`, `sheets.tsx`, `roles.tsx` · mock `handlers-staff.ts` | `modules/auth/auth.routes.ts` (login, change-password, logout-others, `LOGIN_LIMITS`) · `modules/access/access.routes.ts`, `access.service.ts`, `role-assignment.service.ts`, `tenant-role.routes.ts` · màn `LoginPage.tsx`, `UsersPage.tsx`, `ChangePasswordModal.tsx` |
| Giữ ở app | `wp-sso` + `dev-login` (`CAKE_DEV_AUTH`) tới khi lõi làm SSO · `channel_account_members` + `care/scope.ts` · `apikeys.ts` tới `core.apikeys.*` | `wp-sso.ts` tới khi lõi làm SSO · việc đặt lại chủ của control plane (`provisioning.service.ts`) — **sửa** để thu hồi cả `user_sessions` (chỉ tăng `session_version` vẫn đủ chặn, nhưng phiên cũ còn hiện ở u4) · API keys tới `core.apikeys.*` · `requireScope` |
| Thay bằng | `mountActions(…AUTH_ACTIONS, USER_ACTIONS, ROLE_ACTIONS)`; nghe `core.user.locked` ⇒ nhả `channel_account_members` + trả hội thoại (việc mà `set-active` đang làm); `bizcity.authz.json` sinh lại | `mountActions(…)`; id `core.user.create / update / role-assign / role-revoke` giữ làm **bí danh** trong thời kỳ chuyển (cùng handler) |
| Dữ liệu | không có gì để dời: bảng đã là của lõi; `users.role` giữ là vai chính; dòng `tenant_role_id` giữ nguyên | `0021`, `0022` vào `CORE_COVERED_BY_KETOAN`; hash `scrypt$…` dùng tiếp; vé 12 giờ đang có hợp lệ tới hết hạn |
| Đăng nhập | **mới có** đăng nhập mật khẩu (đóng khoảng trống R-USER-1 ghi ở chuẩn §7); người dùng đang có mật khẩu ngẫu nhiên ⇒ dùng "Quên mật khẩu" hoặc quản trị "Đặt lại" | giữ `tenantCode` ở ô đăng nhập (Q-U-2) |

### 6.3 Thời kỳ chuyển (đề xuất 2 bản phát hành của lane R)

1. **Lõi ra action, app chưa đổi**: action mới mount được nhưng không app nào bắt buộc; route cũ của app chạy tiếp. Đường dẫn trùng (`/api/v1/auth/login`, `/api/v1/users`) ⇒ app chọn **một** bên khi mount (lõi báo lỗi khởi động nếu hai route cùng đường dẫn).
2. **App chuyển**: gỡ route riêng, mount bộ lõi, màn web-shell thay màn riêng; vé cũ (không `ssn`) còn hợp lệ tới hết hạn; client gọi `refresh` từ bản này.
3. **Hết thời kỳ**: bỏ bí danh `core.user.*`; SC-USER-8 chuyển từ cảnh báo sang chặn.

## 7. Câu chờ chủ

| Mã | Câu | Đề xuất |
|---|---|---|
| Q-U-1 | Tự đăng ký có không? | **Mặc định tắt.** Cài đặt đơn vị `bizcity.auth.self_signup` = `off` · `request` (tạo "chờ duyệt", quản trị duyệt ở u2) · `open` (vào ngay với vai mặc định `bizcity.auth.self_signup_role`, chỉ vai không có quyền rủi ro cao), kèm danh sách tên miền email được phép. Không bao giờ tự tạo đơn vị mới. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-2 | Ô "mã đơn vị" ở trang đăng nhập? | Tên miền đã gắn một đơn vị (SITE_MODE single, hoặc multi có tên miền) ⇒ **ẩn**, tự điền; còn lại ⇒ hiện (như open-ketoan). Email chỉ duy nhất trong đơn vị (R-USER-3), nên không đoán đơn vị theo email. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-3 | Hạn lời mời, hạn mã đặt lại? | Mời **72 giờ**, đặt lại **30 phút**, dùng một lần, mã mới huỷ mã cũ; quản trị "Gửi lại lời mời". Đổi được bằng cài đặt `bizcity.auth.invite_ttl_hours`. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-4 | Chính sách mật khẩu + phiên? | ≥ 10 ký tự, không trùng email / đơn vị, chặn mật khẩu phổ biến, không bắt ký tự đặc biệt · vé truy cập 30 phút, làm mới 14 ngày không dùng / 30 ngày tuyệt đối · vé làm mới trong cookie HttpOnly khi cùng gốc · sai 5 lần ⇒ tạm khoá 15 phút (tăng dần, tối đa 24 giờ) · đặt lại xong **không** tự đăng nhập (đăng nhập lại bằng mật khẩu mới). · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-5 | Ai được tạo / sửa vai riêng? | Quyền nền mới **`roles:write`**, mặc định chỉ chủ sở hữu (open-cake đang dùng `settings:write`, open-ketoan `users:write` — gom về một quyền riêng cho rõ); gán / thu hồi vai vẫn là `users:write`. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-6 | Tách quyền xem? | Thêm quyền nền **`users:read`**, **`roles:read`** (xem danh sách / lịch sử mà không sửa — vd kiểm toán); vai hệ thống của app tự quyết vai nào có. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-7 | 2FA làm ngay không? | **Để sau** — đợt riêng (TOTP + mã dự phòng), sau khi phiên mới chạy ổn; bảng `user_sessions` đã có chỗ ghi "đã qua bước 2". Bắt buộc 2FA cho chủ sở hữu là câu hỏi của đợt đó. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-8 | Xác thực lại trước gán quyền rủi ro cao? | **Có**, giữ của open-ketoan: nhập lại mật khẩu, có hiệu lực 10 phút (`step_up_minutes`). · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-9 | Quản trị có xem tuỳ chọn cá nhân của người khác? | Chỉ khoá khai `adminVisible` (vd ngôn ngữ); bộ lọc đã lưu, cột, ghi chú riêng thì **không**. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-10 | Mở danh sách người dùng / vai cho trợ lý AI (MCP chỉ đọc)? | **Không** ở đợt này (danh sách người là dữ liệu cá nhân); xem lại khi có nhu cầu cụ thể. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-11 | Vai phạm vi chi nhánh khi bộ giải phạm vi (B-15) chưa xong? | Cho **gán và hiện** đúng; màn ghi rõ "có hiệu lực ở màn đã nối phạm vi"; không cấp quyền rộng hơn (không coi dòng chi nhánh là cả đơn vị). · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-12 | Gom khoá API (`core.apikeys.*`) vào đợt này? | **Đợt kế**, cùng khuôn; đợt này đã đủ lớn. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-13 | Người gửi email lời mời / đặt lại? | Bộ gửi email của đơn vị (kênh `email` đã cấu hình), tên người gửi = tên đơn vị; chưa cấu hình ⇒ chỉ có "mật khẩu tạm" (u3). Không có máy chủ thư chung của nền ở đợt này. · ✅ **chốt** (chủ 2026-12-04) |
| Q-U-14 | Mở rộng chuẩn trước? | **Có** — PR bizcity-platform (`USERS-ROLES` 1.2.0 + `ERRORS`) là bước 1 của Checklist B, trước migration. · ✅ **chốt** (chủ 2026-12-04) |

## Checklist A — giao diện theo mockup (lane I, sau khi chủ duyệt)

<!-- [2026-12-07 10:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> Chủ đã duyệt u1, u9 và u2…u8 (2026-12-07).

| Mục | Khung | Lớp cài đặt | Trạng thái |
|---|---|---|---|
| Trang đăng nhập: mã đơn vị (ẩn khi theo tên miền) · email · mật khẩu · lỗi một câu · "Quên mật khẩu?" | u1 ① | — | ✅ #485 <!-- [2026-12-07 10:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> |
| Trang quên mật khẩu: một câu cho mọi email · giới hạn | u1 ② | — | ✅ #485 |
| Tạm khoá: đếm ngược theo `Retry-After`, nút khoá | u1 ③ | — | ✅ #485 + lát 2: đếm ngược mm:ss, nút khoá tự mở <!-- [2026-12-07 11:09 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> |
| Danh sách người dùng (`ListScreen` + `core.users.list`): trạng thái suy ra, vai chính + vai theo đơn vị, đăng nhập gần nhất, thao tác theo trạng thái, bộ lọc đã lưu | u2 | 1 | ✅ #503 (khoá / mở khoá xong ở u7, mời / tạo ở u3 #505; còn chờ lõi: ba trường ở LANES §6) — `UsersScreen` (`users-screen.tsx`, `users-model.ts`) trên DataGrid chế độ máy chủ; màn tự gọi gửi lại / thu hồi lời mời, gỡ tạm khoá; khoá / mở khoá / mời / tạo / mở chi tiết là chỗ cắm cho u3 · u4 · u7. Chưa hiện: hạn lời mời, giờ hết tạm khoá, lý do + người khoá (lõi chưa trả ở danh sách — yêu cầu lane T, LANES §6) <!-- [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 --> |
| Sheet mời / tạo: hai cách, vai chính chỉ liệt kê vai ≤ quyền người mời, vai theo đơn vị tuỳ chọn, lý do; mật khẩu tạm hiện một lần; lỗi email trùng, thiếu kênh email trong sheet | u3 | 1 | ✅ `InviteUserSheet` (`invite-sheet.tsx`, `invite-model.ts`): hai cách, vai chính lọc "Chủ sở hữu", vai theo đơn vị gán sau khi tạo (`core.roles.assign`, có lý do; gán hỏng ⇒ vẫn xong, nói rõ), xác thực lại khi tạo, mật khẩu tạm hiện một lần + Chép, lỗi trong sheet (email trùng ⇒ mở tài khoản cũ, thiếu kênh email ⇒ chuyển sang mật khẩu tạm), đóng khi đang nhập ⇒ hỏi lại. Lý do khi mời / tạo: lõi chưa nhận (yêu cầu lane T, LANES §6) <!-- [2026-12-08 06:07 PM Johnny Chu - Chu Hoàng Anh] S003-21 u3 --> |
| Chi tiết người dùng: hồ sơ, vai theo đơn vị (gán / thu hồi có lý do), khoá / mở khoá (hộp xác nhận nói hậu quả), đặt lại mật khẩu, đăng xuất mọi máy, phiên đang mở, "xem như" | u4 | 1 | ✅ u4c (PR này): gán / thu hồi vai theo đơn vị có lý do (`AssignRoleSheet`: vai × phạm vi × mục đích × hiệu lực × lý do, xác thực lại khi vai rủi ro cao; `RevokeRoleSheet`: lần gán nào + hậu quả + lý do) — sheet của lõi khi app không cắm hàm riêng. Chưa hiện cột "người gán · lý do" (lõi chưa trả ở `core.users.get` — yêu cầu lane T, LANES §6); "xem như" là chỗ cắm `onPermissions` <!-- [2026-12-08 06:48 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4c --> · u4b #508: đặt lại mật khẩu (`ResetPasswordSheet`: email 30 phút / mật khẩu tạm hiện một lần, xác thực lại) và đổi vai chính (`ChangeRoleSheet`: hậu quả đăng xuất N máy) — sheet của lõi khi app không cắm hàm riêng <!-- [2026-12-08 06:40 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4b --> · u4a #507: `UserDetail` (`user-detail.tsx`, `user-detail-model.ts`) đọc `core.users.get` — hồ sơ, vai theo đơn vị (chỉ xem), phiên đang mở (thu hồi từng phiên / đăng xuất mọi máy), khoá / mở khoá qua `LockUserSheet`, gỡ tạm khoá, gửi lại / thu hồi lời mời; bốn trạng thái; chính mình ⇒ không nút ghi. Xong cả ba lát. "Xem như": chỗ cắm `onPermissions` <!-- [2026-12-08 06:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a --> |
| Vai & quyền: danh sách vai (hệ thống · riêng · ngừng), ma trận nhóm theo module (từ vai gốc / Cho / Cấm, rủi ro), tạo / sửa / ngừng vai, lọc "chỉ khác vai gốc" | u5 | 1 | ✔ u5c (PR này): "＋ Tạo vai…" (`CreateRoleSheet`: mã `r-<slug>` gợi ý từ tên, loại + vai gốc hợp lệ, Hạn chế không gốc, lý do; tạo xong mở vai mới trên URL) và "Ngừng dùng…" (`ArchiveRoleSheet`: hậu quả + lý do) (`roles-create-model.ts`, `roles-sheets.tsx`) <!-- [2026-12-08 07:22 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5c --> · u5b: sửa ma trận vai riêng theo R-CONFIG-MATRIX — bấm ô chỉ đánh dấu, thanh "N thay đổi chưa lưu", hộp xem & lưu (trước → sau, cảnh báo rủi ro cao, hậu quả, lý do), lưu một lần qua `core.roles.update` có phiên bản, ô khoá luôn có lý do, đổi tên vai, `VERSION_STALE` ⇒ tải lại (`roles-edit-model.ts`) <!-- [2026-12-08 07:08 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5b --> · u5a: `RolesScreen` (`roles-screen.tsx`, `roles-model.ts`) chỉ xem — danh sách vai (liên kết thật, vai đang xem trên URL), ma trận quyền theo module với Rủi ro · Từ vai gốc · Cho · Cấm, lọc Tất cả / Chỉ khác vai gốc / Rủi ro cao + tìm (trên URL), bốn trạng thái. Đủ u5 (xem / sửa / tạo / ngừng) <!-- [2026-12-08 06:57 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a --> |
| Lịch sử vai: bảng hợp nhất, lọc, xuất CSV, sheet bằng chứng | u6 | 1 | ◐ u6b (PR này): "⬇ Xuất CSV" lấy đủ các trang theo bộ lọc (tối đa 5000, quá thì báo cắt), BOM, chặn công thức; liên kết thật "Lịch sử" ở màn Vai & quyền (`historyHref`) — Chi tiết người dùng đã có `onHistory` từ u4a. Còn: sheet bằng chứng chờ lõi trả `evidenceId` (LANES §6 I→T) <!-- [2026-12-08 08:10 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6b --> · u6a: `RoleHistoryScreen` (`role-history.tsx`, `role-history-model.ts`) chỉ đọc từ `core.roles.history` — bảng 7 cột (lúc theo giờ VN, việc, người / vai, phạm vi · hiệu lực, ai làm, lý do, biên nhận rút gọn), lọc trên URL (từ / đến ngày, người, vai, loại việc), tải thêm theo con trỏ, bốn trạng thái. xuất CSV + liên kết: u6b <!-- [2026-12-08 07:45 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a --> |
| Bốn trạng thái + nút khoá có lý do + phiên bị thu hồi ⇒ về đăng nhập | u7 | 1 | ✅ `LockUserSheet` (`lock-sheet.tsx`, `lock-model.ts`): hậu quả trước, lý do bắt buộc, khoá ⇒ xác thực lại, lõi / app chặn ⇒ câu + cách sửa + danh sách việc dở; `UsersScreen` dùng sẵn khi app không đưa `onLock` / `onUnlock`; "Duyệt…" cho người chờ duyệt (= `core.users.unlock`). Bốn trạng thái: không có quyền (không thử lại) · phiên hết (`onSignIn` ⇒ "Đăng nhập lại") · lỗi có cách sửa + mã + thử lại · rỗng có lời mời <!-- [2026-12-08 06:16 PM Johnny Chu - Chu Hoàng Anh] S003-21 u7 --> |
| Điện thoại 390 px: đăng nhập, thẻ người dùng, sheet đáy gán vai, nút 44 px | u8 | 1 | ◐ u8a (PR này): `Sheet` của ui-kit thành sheet đáy khi ≤ 640 px (Confirm giữa màn giữ nguyên), nút chân sheet chia đều 44 px; nút / ô 44 px (token `--control`) ở đăng nhập, Người dùng, Chi tiết người dùng, Vai & quyền (cả ô Cho / Cấm), Lịch sử vai; danh sách người dùng đã thành thẻ ở DataGrid. Self-check `docs/tools/dien-thoai-nguoi-dung.selfcheck.js`. Còn: chạy self-check trên trình duyệt thật 390 × 844 (SKIP) <!-- [2026-12-08 08:54 PM Johnny Chu - Chu Hoàng Anh] S003-21 u8a --> |
| Nhận lời mời · đặt lại mật khẩu · bắt đổi mật khẩu tạm · liên kết hết hạn | u9 | — | ✅ ④ #485; ①②③ lát 2 <!-- [2026-12-07 11:09 PM Johnny Chu - Chu Hoàng Anh] S003-21 --> |
| Self-check trình duyệt chỉ đọc `docs/tools/nguoi-dung.selfcheck.js` (me, danh sách, nút khớp quyền, 390 px) | u2, u4, u5 | — | ◐ phần u2 (danh sách, không lộ khoá bí mật, nút theo trạng thái, nút khoá có lý do, chip = URL, không tràn) · phần u4a ở tệp riêng `docs/tools/chi-tiet-nguoi-dung.selfcheck.js` (hồ sơ, không lộ khoá bí mật, trạng thái = máy chủ, nút đầu màn theo trạng thái, số phiên = máy chủ, nút khoá có lý do, không tràn) · phần u6a ở `docs/tools/lich-su-vai.selfcheck.js` (lọc khớp URL, dòng = máy chủ đúng thứ tự, việc bắt buộc có lý do, biên nhận = máy chủ, không sửa / xoá, không tràn) <!-- [2026-12-08 07:45 PM Johnny Chu - Chu Hoàng Anh] S003-21 u6a --> · phần u5a ở `docs/tools/vai-quyen.selfcheck.js` (danh sách vai, liên kết thật, vai khớp URL, số dòng ma trận = máy chủ sau lọc, Cấm luôn thắng, không tràn) — chưa chạy trên trình duyệt (SKIP) <!-- [2026-12-08 05:51 PM Johnny Chu - Chu Hoàng Anh] S003-21 u2 --> <!-- [2026-12-08 06:29 PM Johnny Chu - Chu Hoàng Anh] S003-21 u4a --> <!-- [2026-12-08 06:59 PM Johnny Chu - Chu Hoàng Anh] S003-21 u5a --> |

## Checklist B — lõi (lane T) và chuyển app

| # | Mục | Lane | Trạng thái |
|---|---|---|---|
| B1 | Chuẩn: `BIZCITY-USERS-ROLES` 1.2.0 + `BIZCITY-ERRORS` (lý do `AUTH_*`, `USER_EMAIL_TAKEN`, `EMAIL_CHANNEL_MISSING`) + vector — PR bizcity-platform, chủ duyệt | T | ☑ đã gộp bizcity-platform (`8cc16cc`: users 1.2.0, errors 1.3.0) <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> |
| B2 | Giữ số migration ở CLAIMS (đề xuất 0021, 0022) · `CORE_COVERED_BY_KETOAN` thêm hai dòng · `db/types.ts` thêm kiểu | T | ☑ CLAIMS 0021 / 0022 · hai dòng "chờ" (R-FLOW) · `UserSessionsTable` / `UserTokensTable` / `AuthThrottleTable` + cột `users` — `nen-tang.test.mjs` <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> |
| B3 | Migration 0021 (`users` cột mới + backfill, `user_sessions`) · 0022 (`user_tokens`, `auth_throttle`), RLS, `kiem-luoc-do` | T | ☑ `0021_platform_nguoi_dung_phien.sql`, `0022_platform_ma_mot_lan_bo_ham.sql` (RLS FORCE trừ `auth_throttle`; hàm `bizcity_auth_throttle_hit`) — `nen-tang.test.mjs`, `kiem-luoc-do.test.mjs`, `auth-actions.test.mjs` (vai `oc_app`) <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> |
| B4 | Thuần: chính sách mật khẩu, trạng thái suy ra, vòng đời mã một lần, xoay vé làm mới — test vector | T | ☑ `core/security/auth-policy.ts` + danh sách 10 021 mật khẩu phổ biến (SecLists, MIT — `db/auth/README.md`) — `users-auth-policy.test.mjs` (mọi ca vector) <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> |
| B5 | `tokens.ts` claim `ssn` · `checkSession` kiểm phiên · `authPlugin` chặn khi `must_change_password` | T | ☑ vé 30 phút có `ssn`; `checkSession(…, ssn)` một truy vấn, không đệm; cổng ở `authPlugin` + `runAction`; vé không `ssn` đi câu cũ (thời kỳ chuyển) — `auth-actions.test.mjs` ca "phải đổi mật khẩu", "thời kỳ chuyển" <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> |
| B6 | `AUTH_ACTIONS` (§3.1) + bộ hãm dùng chung + thư giao dịch qua kênh email | T | ◐ lát 1: `login`, `refresh`, `logout`, `me`, `change-password` + bộ hãm `auth_throttle` + lịch dọn `core.auth-cleanup` — `auth-actions.test.mjs` 16 / 16. Còn: `password.forgot` / `reset`, `invite.*`, `register`, thư giao dịch (lát 2) <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> · ☑ lát 2: `password.forgot`, `password.reset`, `invite.inspect`, `invite.accept`, `register` (mặc định tắt), `signup.verify` (id chốt ở lõi — Q-USER-10), bộ hãm `forgot.email` / `register.ip` / `token.ip`, cổng thư giao dịch `core/mailer.ts` (`registerMailer`, dùng lại kênh `email`, mẫu vi / en), khoá `bizcity.auth.*` — `auth-token-actions.test.mjs` 15 / 15 <!-- [2026-12-05 03:23 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 --> |
| B7 | `USER_ACTIONS` (§3.2) + hook `user.beforeDeactivate` + sự kiện `core.user.*` | T | ◐ lát 2: `core.users.invite` (+ `core.user.invited`, `core.user.activated`). Còn: `invite.resend` / `.revoke`, `create`, `update`, `lock` / `unlock` + hook, `clear-lockout`, `reset-password`, `sessions.revoke`, `list` / `get`, `effective-permissions` (lát 3) <!-- [2026-12-05 03:23 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 --> · ☑ lát 3b: `core/users-admin-actions.ts` — `list` (+ xuất csv / json) · `get` · `effective-permissions` · `invite.resend` / `.revoke` · `create` (mật khẩu tạm) · `update` · `lock` / `unlock` (+ hook `user.beforeDeactivate` ở `core/hooks.ts`, sự kiện `core.user.locked` / `unlocked` / `role-changed` / `activated`) · `clear-lockout` · `reset-password` (email / tạm) · `sessions.revoke`; R-USER-34 (tự sửa, leo thang, quản trị cuối cùng); không migration — `users-admin-actions.test.mjs` 16 / 16 (Postgres thật, `oc_app`). Còn: `adminVisible` của `get` (B9), quyền nền `users:read` (đang gác `users:write`, chờ lane R) <!-- [2026-12-05 05:41 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B --> |
| B8 | `ROLE_ACTIONS` (§3.3) + `core.roles.history` hợp nhất + step-up | T | ◐ lát 3a: `core/role-actions.ts` — 9 action §16.2 (list, get, permissions, create, update, archive, assign, revoke, history); chống leo thang (vai, luật, người được gán), không tự gán, người quản trị cuối, gán vai rủi ro cao đòi xác thực lại (`step_up_at` của phiên hoặc `confirmPassword`), gán / thu hồi lặp không đổi gì, lịch sử hợp nhất ba nguồn + biên nhận + con trỏ; không bảng mới — `role-actions.test.mjs` 14 / 14 (Postgres thật, `oc_app`). Còn: quyền nền `users:read` / `roles:read` / `roles:write` (đang gác `users:write`, chờ lane R thêm vào `KETOAN_PERMISSIONS`), xuất CSV lịch sử, action xác thực lại riêng (lát 3b) <!-- [2026-12-05 05:09 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3 --> · lát 3b: **step-up** — `core/step-up.ts` (`requireStepUp`, `core.auth.step-up`, `step_up_at` ≤ 10 phút, hãm nhập sai theo ngưỡng đơn vị `bizcity.auth.lockout_threshold`); đòi ở `lock`, `reset-password`, `create` (mật khẩu tạm) — `users-admin-actions.test.mjs` ca "xác thực lại" + "hãm xác thực lại". Gộp hai cách xác nhận mật khẩu (3a và 3b) về một chỗ + nhóm hãm riêng theo R-USER-36 của chuẩn 1.2.1: việc kế tiếp <!-- [2026-12-05 05:41 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B --> |
| B9 | user meta: `adminVisible`, khoá `bizcity.profile.*`, quyền `core.me.meta.*` = đã đăng nhập | T | ☐ |
| B10 | Test **trên Postgres thật** (như `session-state.test.mjs`): đăng nhập đúng / sai / email không có (cùng câu, thời gian), tạm khoá + gỡ, đổi mật khẩu thu hồi phiên khác, làm mới xoay + dùng lại ⇒ thu hồi họ, mời ⇒ nhận ⇒ đăng nhập, mã hết hạn / đã dùng, đặt lại (email + tạm), khoá ⇒ 401 ở yêu cầu kế, còn một chủ, không tự sửa, không cấp quá quyền, gán chi nhánh lưu đúng, lịch sử đủ dòng + biên nhận, RLS: đơn vị A không thấy người của B, bí mật không có trong `action_requests` / `audit_logs` | T | ◐ lát 1 + lát 2 (mời ⇒ nhận ⇒ đăng nhập, mã hết hạn / đã dùng / sai loại / bị thay cùng một câu, đặt lại qua email thu hồi phiên, không cấp quá quyền khi mời, RLS: B không thấy người / mã của A, bí mật không vào `action_requests` / `audit_logs` / `event_outbox` / `notifications`). Còn: đặt lại "tạm", khoá ⇒ 401, còn một chủ, không tự sửa, gán chi nhánh, lịch sử (lát 3) <!-- [2026-12-05 03:23 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 --> · lát 3b ☑: đặt lại "tạm" (hiện một lần, buộc đổi, gửi lặp nhận `***`) và qua email (dùng lại mã một lần), khoá ⇒ vé cũ 401 ngay + đăng nhập `AUTH_ACCOUNT_DISABLED`, mở khoá, gỡ tạm khoá + ngưỡng đơn vị, còn một chủ, không tự sửa, không leo thang, xác thực lại bắt buộc / hết hạn / hãm sai, gửi lại / thu hồi lời mời, tạo với mật khẩu tạm, danh sách / hồ sơ không lộ bí mật, RLS (B không thao tác được người của A), bí mật không vào bằng chứng — `users-admin-actions.test.mjs` 16 / 16; đột biến 14 bản đều bị bắt. Còn: gán chi nhánh, lịch sử (lát 3a) <!-- [2026-12-05 05:41 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-3B --> |
| B11 | `tools/users-check.mjs` SC-USER-8 (cảnh báo) · scoreboard P1 / P2 cập nhật bằng chứng | T | ☐ |
| B12 | Phát hành (lane R) — bản có `AUTH_ACTIONS` / `USER_ACTIONS` / `ROLE_ACTIONS` | R | ☐ |
| B13 | open-cake: mount bộ lõi, gỡ `staff.ts` + màn staff, nghe `core.user.locked`, đăng nhập mật khẩu, `bizcity.authz.json` | repo open-cake | ☐ |
| B14 | open-ketoan: mount bộ lõi, bí danh `core.user.*`, gỡ `modules/auth` (trừ wp-sso) + `modules/access`, control plane thu hồi phiên — theo R-FLOW | R | ☐ |
| B15 | Hết thời kỳ chuyển: bỏ bí danh, SC-USER-8 chặn | T · R | ☐ |

## Bằng chứng

- Hiện trạng §1 đọc trên `origin/main` ngày 2026-12-04: open-silk `a19c6ff` (mã lõi, migration 0001 · 0002 · 0003 · 0017, test), bizcity-platform (`BIZCITY-USERS-ROLES-v1.md` 1.1.0, `BIZCITY-AUTHORIZATION-v1.md` 1.2.0-draft, `BIZCITY-ERRORS-v1.md`, `BIZCITY-ACTION-v1.md`, `BIZCITY-SECURITY-v1.md`), open-ketoan `76ac2d5`, open-cake `origin/main` — chỉ đọc, không sửa repo nào.
- Mockup u1…u9 chụp bằng Edge headless 1400 × 900 từ `docs/ui/mockup-src/nguoi-dung-vai.html?one#uX`, đã xem lại từng ảnh và sửa chỗ vỡ bố cục (lớp `.st`, `.sheet`, `.chip`, `.bar`, `.c` của `tokens.css` đè lên khung).
- Chưa có mã, chưa có test: mọi mục Checklist A / B là ☐.
- <!-- [2026-12-05 02:14 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE lát 1 --> 2026-12-05 lát 1 (`feat/users-auth-1`): B1…B5 ☑, B6 ◐, B10 một phần (đăng nhập đúng / sai / email lạ cùng câu + thời gian, tạm khoá + gấp đôi + hết khoá, bộ hãm IP, khoá tài khoản, phải đổi mật khẩu, làm mới xoay + dùng lại ⇒ thu hồi họ, đăng xuất, đổi mật khẩu thu hồi máy khác, vé cũ không `ssn`, bí mật không vào `action_requests` / `audit_logs`). Đột biến 6 bản đều bị bắt (CHANGELOG).
- <!-- [2026-12-05 03:32 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE-2 --> 2026-12-05 lát 2 (`feat/users-auth-2`): B6 ☑, B7 ◐ (`core.users.invite`), B10 thêm phần mã một lần. `auth-token-actions.test.mjs` 15 / 15 + `auth-actions.test.mjs` 16 / 16 + `users-auth-policy.test.mjs` 12 / 12 trên Postgres thật (vai `oc_app`). Đột biến 10 bản trên `dist` đều bị bắt. Cả bộ platform: 632 ca, 629 đạt, 1 bỏ qua, 2 trượt không liên quan (TE0-5 `pg_dump` cổng 5432 — đã biết; `sync-pull.test.mjs` tiến trình thoát mã 0xC0000409 sau khi 13 / 13 ca đạt — chạy riêng 2 lần đạt, bản `main` cũng đạt). Không migration mới.
