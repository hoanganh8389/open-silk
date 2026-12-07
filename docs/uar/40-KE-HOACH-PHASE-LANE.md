# UAR · 40 — Kế hoạch: gắn việc cũ, lane, critical path, phát hành, PR đầu tiên

<!-- [2026-12-05 03:05 PM Johnny Chu - Chu Hoàng Anh] UAR-00 — kế hoạch thi hành UAR; không mở PHASE số mới, gắn vào PHASE-004 W3 / PHASE-005 ML / PHASE-019 open-cake -->

> **UAR là workstream bắc cầu, không phải phase mới.** Mỗi gate gắn vào mã việc đã có; chỉ thêm mã `UAR-*` cho phần thật sự chưa có. Phân công dưới đây là **đề xuất** — không ghi đè CLAIMS đang mở; lane R / T / I nhận việc bằng dòng CLAIMS như thường lệ.

## 1. Gắn gate UAR với việc cũ

| Gate | Nội dung | Mã việc cũ dùng lại | Mã mới (chỉ phần thiếu) | Lane chính · phối hợp |
|---|---|---|---|---|
| UAR-00 | audit, hợp đồng, ADR-0012, kế hoạch (bộ tài liệu này) | — | UAR-00 | R · T, I review |
| UAR-01 | `@bizcity/server` `createServer`, config trước import, health, drain; template chạy từ tarball | **S004-W3-1**, S004-W3-2 | UAR-01a health lõi (TE0-7) | R · I |
| UAR-02 | lockfile, Composer, facade registry + snapshot + freeze | S005-ML-1 (requires, planModules) | UAR-02a lockfile, UAR-02b registry-index | R (composer) · T (registry) · I (evidence) |
| UAR-03 | sửa L-UAR-1…5, ma trận cưỡng chế, danh mục API, CLI, testing | **S005-ML-2**, **S005-ML-3**, **S005-ML-4** | UAR-03a api-surface | R · T |
| UAR-04 | Trust Gate, diễn tập, restore, trung hoà, release check | **S005-UC-1/2**, S004-W1-3b/5a (diễn tập), TE-1 | — | I (Trust) · R (migration) · T (data) |
| UAR-05A | open-cake qua Runner | **S004-W3-3** = open-cake **S019-2/5/6** | — | maintainer open-cake · R/T/I |
| UAR-05B | open-ketoan qua Runner | **S004-W3-4**, S004-W1-7, W2-7; open-ketoan LOI-0.8 | — | maintainer open-ketoan · R/T/I · Thủy |
| UAR-05C | repo khách + Item Master | S005-CC-1…3 (catalog), ADR-0001/0002 | UAR-05C | T · chủ app · I verify |
| UAR-06 | cùng artifact self-host / Open-Setup | — | UAR-06 | R · maintainer Open-Setup |
| UAR-07 | trưởng thành hệ sinh thái | S005-BX-1…3, DX scoreboard | — | R/T/I |

## 2. Critical path

```text
UAR-00 ─► [bizcity-platform: bizcity_app@1 + runner, bizcity_app_lock@1] ─┐
                                                                          ├─► UAR-01 server ─► UAR-02 lock/registry ─► R1 alpha
          L-UAR-1…3 (lifecycle, #317 xong)     ─────────────────────────┘                         │
                                                                                                   ▼
                    UAR-03 CLI/testing/api-surface ─► UAR-04 trust/diễn tập ─► R2 beta ─► UAR-05A cake ─► UAR-05B ketoan ─► R3 rc
                                                                                               ▲                  ▲
                              lõi sửa evidence / redactSecrets ─────────────────────────────────┘                  │
                              open-ketoan LOI-0.8 (zod 4) + đổi tên @bizcity/* cục bộ ──────────────────────────────┘
```

Việc **song song** được ngay (không chạm cùng tệp):

- **R:** `packages/server` (thư mục mới) + sửa `module-lifecycle.ts`.
- **T:** `core/registry-index.ts` (tệp mới) + `core.meta.registry`.
- **I:** `system/health.ts` dùng L1 có sẵn; Trust kết quả cho preflight.
- **open-ketoan (repo riêng):** LOI-0.8, đổi tên gói cục bộ — không cần chờ lõi.

## 3. Ước lượng

Giả định: ba lane R / T / I thật sự song song; PostgreSQL test sẵn; chủ duyệt ADR-0012 trong ≤ 2 ngày làm việc; CI **chưa** khôi phục (kiểm chứng bằng lượt chạy độc lập có log). Đơn vị: ngày làm việc của một lane. Bắt đầu giả định **thứ Hai 07/12/2026**. Không trừ nghỉ lễ.

| Mốc | Công (lane-ngày) | Lịch tham khảo | Khoảng tin cậy |
|---|---:|---|---|
| UAR-00 duyệt (ADR-0012 + PR chuẩn bizcity-platform) | 2–3 | 07–09/12 | cao |
| R1 developer preview: server + config + health + lock tối thiểu + sửa L-UAR-1…3 + template trên tarball | R 8–10 · T 3 · I 2 | 18–23/12 | trung bình |
| R2 beta: CLI, testing, registry snapshot, api-surface, Trust gate, diễn tập + restore | R 10 · T 5 · I 8 | 05–12/01/2027 | trung bình – thấp |
| UAR-05A open-cake qua Runner (gồm nâng 0.8 + sửa evidence ở lõi) | cake 6–8 · R 3 | 15–22/01 | thấp (phụ thuộc parity runtime action) |
| UAR-05B open-ketoan trên bản sao DB | ketoan 10–15 · R 4 · Thủy | 22/01–05/02 | thấp |
| R3 rc → R4 stable | R 5 + sign-off | 05–19/02 | thấp |
| UAR-05C Item Master T01–T14 | theo audit nghiệp vụ | chưa chốt | — |

Nếu chỉ một lane làm: 12–16 tuần. Không đặt ngày production cố định khi gate chưa đạt.

## 4. Phát hành

| Gate | Tag đề xuất (lane R chốt) | Điều kiện | Ghi chú |
|---|---|---|---|
| R0 | `v0.8.0-beta.2` (đã có) | baseline test cục bộ có log; ma trận cake 0.7.4 / ketoan 0.7.8 | |
| R1 | `v0.8.0-beta.3` — mã `@bizcity/server` 0.8.0-beta.3 đã trên main (#319, #327); tag do lane R | UAR-AT-01…07 | **experimental** <!-- [2026-12-06 12:25 AM Johnny Chu - Chu Hoàng Anh] UAR — Q-UAR-4 chủ duyệt 2026-12-05 -->: Q-UAR-4 — server đi trong dãy 0.8, không mở 0.9 song song (R-CORE-1 một số phiên bản cho mọi gói) |
| R2 | `v0.8.0-beta.N` (N do lane R) | AT-08…25 | cùng nhãn experimental |
| R3 | `v0.9.0-rc.1` | AT-26, 27, 28 | API ổn định + CLI (`bizcity`, alias `opensilk`) từ 0.9.0 |
| R4 | `v0.9.0` | AT-29…35 theo phạm vi công bố + sign-off | |

Lane R là người phát hành duy nhất. Release bundle thêm: `SHA256SUMS`, `release-manifest.json` (source SHA, gói, integrity), snapshot API, migration manifest, Trust report, ma trận consumer. Không ghi đè tag cũ.

**Đã chốt (Q-UAR-4, 2026-12-05):** `@bizcity/server` phát hành trong dãy 0.8 beta với nhãn experimental; không có nhánh 0.9 song song. Chưa có tag nào mang gói server tại thời điểm viết (tag mới nhất `v0.8.0-beta.2`).

## 5. Trả lời 10 câu của đặc tả §20

1. **Có thật gì?** Xem [00 §2](00-AUDIT-GAP.md#2-lõi-open-silk--ma-trận-năng-lực): migration nhiều nguồn + lock + checksum, `planModules`, `installModules`, cổng module, registry từng loại, L1 diagnostics, `core.meta.*`, đóng gói tarball — RELEASED trong `v0.8.0-beta.2`. Server / CLI / testing / health route / snapshot registry — chưa có.
2. **Tối thiểu cần thêm:** `packages/server` (lắp các mảnh có sẵn), tách schema env, health route, lockfile, 3 sửa vòng đời, facade registry chỉ đọc. **Không xây lại:** migration runner, module plan, action runtime, registry chuyên biệt, package manager.
3. **Facade registry:** `platform/src/core/registry-index.ts`, adapter đọc registry sẵn có, snapshot JSON + digest trong artifact, `freezeRegistry` sau bước 7, `core.meta.registry` theo quyền. Không bảng DB ([20 §6](20-HOP-DONG.md#6-framework-registry--facade-chỉ-đọc-không-bảng-mới)).
4. **API ổn định:** giữ `"./*"` tới 1.0 (R-CORE-2); phân loại từ import thật; chụp `.d.ts` nhóm stable + sdk; diff ở release ([30 §1](30-TUONG-THICH-CHUYEN-DOI.md#1-bề-mặt-api-công-khai--danh-mục-từ-hai-consumer-thật)).
5. **Lỗ hổng vòng đời:** L-UAR-1 ghi sổ trước hook; L-UAR-2 dependents không bị chặn; L-UAR-3 rehash im lặng; L-UAR-4 hai bản lifecycle; L-UAR-5 Map toàn cục — đọc từ mã, test tái hiện là bước đầu UAR-03.
6. **Consumer:** open-cake `v0.7.4` (đã cài 0.7.3), open-ketoan `v0.7.8`; đường ngắn nhất cake: evidence/redact → 0.8 → `cake.crm` module → `createServer({extend})`; ketoan: LOI-0.8 → đổi tên gói → hooks về app → `onRegister` → `createServer`.
7. **Item Master:** chạy trước trên app độc lập với `@bizcity/catalog`; khi nối open-ketoan dùng authority + mapping (ADR-0001, S004-DB-4 chuyển chủ có epoch). Cần Thủy: T01–T14, `parent_item_id` / lô / serial; cần kế toán: định khoản CCDC / TSCĐ / chuyển công năng. Tài liệu gốc của Thủy **chưa có trong repo** — chờ bản gốc.
8. **Lịch:** §3 trên.
9. **CI:** GitHub Actions của lõi bị khoá thanh toán; open-cake không có workflow. Phương án: (a) khôi phục thanh toán; (b) runner tự host; (c) tạm thời — lượt chạy cục bộ có log + SHA ghi vào `evidence`, gắn nhãn "not CI" và không coi là CI pass.
10. **PR đầu tiên sau đợt 1:** xem §6.

## 6. Ba PR kế tiếp (mỗi đợt ≤ 4 bước)

| PR | Repo | Nội dung | Test chạy được | Không chạm |
|---|---|---|---|---|
| PR-0 (PR này) | open-silk | `docs/uar/*`, ADR-0012 (đề xuất), dòng CLAIMS UAR-00 | `node tools/kiem-lien-ket.mjs` (liên kết tài liệu) | mã |
| PR-1 | bizcity-platform | `bizcity_app@1` thêm `runner` (tuỳ chọn) + schema `bizcity_app_lock@1` + vector good/bad — **đã mở: bizcity-platform #69** (Q-UAR-3 chủ duyệt 2026-12-05) <!-- [2026-12-05 07:16 PM Johnny Chu - Chu Hoàng Anh] UAR-Q --> | `standard-check.mjs` | open-silk |
| PR-2 | open-silk (lane R) | **test tái hiện** L-UAR-1/2/3 (đỏ trước) → sửa `installModules` (không cần migration — #317) | `node --test packages/platform/test/module-lifecycle-*.test.mjs` | `packages/server` |
| PR-3 | open-silk (lane R) | `packages/server` khung: `createServer` bước 1–10 tối thiểu, health lõi, template minimal-app chạy từ tarball | test server + `templates/minimal-app/test` | consumer |

Bàn giao: open-cake (S019) và open-ketoan (LOI-0.8, K1–K3) nhận ghi chú bàn giao theo LANES §5 / R-FLOW của từng repo; open-silk **không** sửa repo app.
