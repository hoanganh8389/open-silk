# AT-32 — Cùng bộ phát hành ở hai nơi: xuất / khôi phục <!-- [2026-12-11 12:06 AM Johnny Chu - Chu Hoàng Anh] UAR-06a (AT-32) — phần lõi + runbook -->

> **Trạng thái:** PARTIAL. Phần lõi (hai thao tác + kiểm trên Postgres thật) đã xong. Open-Setup chưa gọi chúng (việc của maintainer Open-Setup, §4).
> **Ca nghiệm thu:** [50-NGHIEM-THU](50-NGHIEM-THU.md) AT-32 · **Kế hoạch:** [40](40-KE-HOACH-PHASE-LANE.md) UAR-06.

## 1. Lõi cung cấp gì

| Thao tác | API (`@bizcity/server`) | CLI (thư mục app, vai migration) | Làm gì |
|---|---|---|---|
| Xuất | `exportInstance({ file, lock })` | `bizcity instance export <file.dump>` | `pg_dump -Fc` CSDL của app (DATABASE_URL), rồi ghi `<file>.manifest.json`: bộ phát hành (digest lock, bản lõi, vân mã lõi), phiên bản lược đồ, vân lược đồ từng schema (cả `mod_<key>`), số dòng từng bảng, sha256 + kích thước dump. Có ghi chen giữa lúc xuất ⇒ `UAR_STATE`, không để lại tệp |
| Khôi phục | `restoreInstance({ file, lock, allowOtherArtifact })` | `bizcity instance restore <file.dump> [--allow-other-artifact]` | kiểm sha256 ⇒ cùng bộ phát hành ⇒ CSDL đích **trống** ⇒ `pg_restore --no-owner --no-acl` ⇒ đối soát phiên bản lược đồ, vân lược đồ, số dòng từng bảng với manifest |

Lock của app là `bizcity.lock.json` ở thư mục app (CLI tự đọc). Không có lock thì chỉ so bản lõi.

**Mã lỗi** (cùng khung `UarError`, [20 §3](20-HOP-DONG.md#3-lỗi-có-cấu-trúc-của-composer--runner)):

| Mã | Khi nào | Sửa |
|---|---|---|
| `UAR_BACKUP_INVALID` | thiếu manifest, sai định dạng, dump bị cắt / sửa, hoặc sau khôi phục lược đồ / số dòng lệch | chép lại bản xuất từ nguồn, không sửa tay |
| `UAR_ARTIFACT_MISMATCH` | bản xuất của bộ phát hành khác (digest lock / bản lõi / vân mã lõi) | triển khai đúng bộ phát hành của nguồn trước; hoặc `--allow-other-artifact` rồi `migrate apply` (đường nâng cấp) |
| `UAR_RESTORE_TARGET_NOT_EMPTY` | CSDL đích đã có bảng | tạo CSDL mới trống, trỏ DATABASE_URL vào đó — khôi phục không bao giờ ghi đè |
| `UAR_STATE` | ghi chen giữa lúc xuất; thiếu `pg_dump` / `pg_restore` | dừng ghi (drain server) rồi xuất lại; cài công cụ PostgreSQL cùng bản chính |

## 2. Runbook — self-host ⇄ môi trường thử

Hai nơi chạy **cùng một bộ phát hành** (cùng `.tgz` của lõi + app, cùng `bizcity.lock.json`).

1. **Nguồn (self-host):** drain hoặc dừng server của app (không còn ghi). Trong thư mục app, với vai migration:
   `bizcity instance export ./xuat/app-<ngày>.dump` ⇒ được `app-<ngày>.dump` + `app-<ngày>.dump.manifest.json`.
2. **Chép** cả hai tệp sang nơi nhận (kênh có mã hoá; tệp chứa dữ liệu thật — xử lý như bản sao lưu).
3. **Nơi nhận (môi trường thử):** cài cùng bộ phát hành; tạo CSDL **mới, trống**; đặt `DATABASE_URL` vào đó.
   `bizcity instance restore ./app-<ngày>.dump` ⇒ "schema and row counts match the export".
4. **Cấp vai chạy** của nơi nhận: `APP_RUNTIME_ROLE=<vai> bizcity migrate apply` (khôi phục bỏ chủ sở hữu / quyền vì tên vai khác nhau giữa hai nơi; `migrate apply` không áp lại migration nào — sổ migration đi cùng bản xuất).
5. **Môi trường thử:** bật trung hoà staging (AT-21: secret, egress) TRƯỚC khi start, rồi `node main.mjs`; `/api/v1/system/health/ready` phải 200.

Đường nâng cấp (khôi phục bản cũ lên bộ phát hành mới): bước 3 thêm `--allow-other-artifact` (báo khác gì), rồi `migrate apply` áp phần chênh.

## 3. Bằng chứng

`node --test packages/server/test/at32-instance-transfer.test.mjs` (Postgres thật, `pg_dump` / `pg_restore` trong container `TEST_PG_CONTAINER`; mỗi thao tác một tiến trình như lệnh của người vận hành):
xuất ở CSDL A (lõi + bảng app + schema module) ⇒ khôi phục vào B trống: số dòng, nội dung, sổ migration trùng; B đã có dữ liệu ⇒ `UAR_RESTORE_TARGET_NOT_EMPTY`;
lock khác ⇒ `UAR_ARTIFACT_MISMATCH` và CSDL đích không bị chạm, cho phép tường minh ⇒ chạy và nêu khác biệt; dump bị sửa một byte ⇒ `UAR_BACKUP_INVALID`;
ghi chen giữa lúc xuất ⇒ `UAR_STATE`, không còn tệp. Đột biến bỏ chốt "đích trống" hoặc chốt "cùng bộ phát hành" ⇒ test đỏ.

## 4. Còn thiếu để VERIFIED (maintainer Open-Setup)

- Open-Setup (repo bizcity-open-setup, hiện là ứng dụng Frappe quản lý site) chưa có đường nhận một bộ phát hành UAR: cần (a) cài bộ phát hành theo digest, (b) gọi `bizcity instance export` ở nguồn và `bizcity instance restore` ở môi trường thử, (c) bật trung hoà staging trước khi start, (d) ghi kết quả đối soát vào lịch sử triển khai.
- Ca VERIFIED: cùng một bộ phát hành chạy ở self-host và ở môi trường thử Open-Setup, xuất ⇄ khôi phục hai chiều, `ready` 200 ở cả hai.
- Chưa có: nén / mã hoá bản xuất (người vận hành tự lo ở bước 2), xuất theo đơn vị (tenant) — mỗi bản xuất là cả CSDL của app.

## 5. Sao lưu định kỳ dùng chung (S046-8 lát 3c-1) <!-- [2026-12-11 10:53 PM Johnny Chu - Chu Hoàng Anh] S046-8 lát 3c-1 -->

Cùng định dạng với §1 (dump + manifest), thêm ba lệnh để thay các script sao lưu riêng của từng app:

| Lệnh | Việc | Cần CSDL |
|---|---|---|
| `bizcity instance backup [--dir backups] [--keep 14] [--prefix <tên>]` | xuất vào thư mục, tên `<tiền tố>-<giờ UTC>.dump`, giữ N bản mới nhất (bản cũ xoá cả manifest) | CSDL đang chạy (đọc) |
| `bizcity instance check <tệp> \| --latest` | manifest đọc được, dump đủ byte, sha256 khớp | không |
| `bizcity instance verify <tệp> \| --latest --admin-url <url>` | tạo CSDL **tạm** mới, khôi phục, đối soát lược đồ + số dòng, chạy lệnh `verify` của app trên CSDL tạm (`DATABASE_URL` trỏ vào nó), xoá CSDL tạm | kết nối có quyền `CREATE DATABASE` (`BACKUP_ADMIN_URL`) |

Cấu hình của app trong `package.json`: `"bizcity": { "backup": { "dir": "backups", "keep": 14, "prefix": "<tên>", "verify": "<lệnh>" } }` — cờ thắng cấu hình. open-ketoan sẽ đặt `verify` là làn diagnostics của bộ kiểm (Nợ = Có, số dư ngày, chuỗi bằng chứng) ở lát 3c-2. Không lệnh nào ghi vào CSDL đang chạy; verify hỏng (mã thoát khác 0) ⇒ lệnh thoát 1.
