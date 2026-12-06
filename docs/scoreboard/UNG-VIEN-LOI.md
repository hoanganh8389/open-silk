# Ứng viên lõi — bảng sinh (không sửa tay)

<!-- sinh bởi tools/ung-vien-loi.mjs 0.1.0 · bizcity_core_candidates@1 · digest 0dd7be3c1f68d369 -->

> Bước ② "nhận ra" của bánh xe Lõi trước (R-CORE-10, PHASE-005 · 95 §2). **Ứng viên ≠ quyết định**: người xem chọn đường A / B / C, và khi đáng thì ghi quan sát CLL ở app nguồn (`docs/learning/obs-<NNNN>.json`, tín hiệu "mã trùng" — `bizcity_capability_learning@1` §3). Công cụ không tự mở ca, không tự gộp.

Lõi `open-silk` @ `cb982647` · ngưỡng: ≥ 60 token và ≥ 6 dòng mỗi hàm.

| App | HEAD | Tệp mã | Hàm đủ ngưỡng | Đánh dấu | Trạng thái |
|---|---|---|---|---|---|
| open-cake | `89cf4597` | 168 | 267 | 0 | đã quét |
| open-ketoan | `bc4f4876` | 1360 | 3564 | 0 | đã quét |
| open-kiot | `4345fee4` | 24 | 18 | 0 | đã quét |

Tổng: 1 ứng viên — 1 trùng giữa app · 0 đã đánh dấu · 0 trùng hàm lõi đã có · 28 bảng trùng tên bảng lõi.

## 1 ứng viên đầu (điểm = số app × số dòng xoá được)

| # | Mã | Loại | App | Dòng | Điểm | Chỗ | Gợi ý |
|---|---|---|---|---|---|---|---|
| 1 | UV-ee5c62267a | trùng giữa app | open-cake, open-kiot | 12 | 24 | open-cake:`apps/api/src/migrate.ts:19`<br>open-kiot:`apps/api/src/migrate.ts:23` | cùng hàm ở 2 app — xét đường A / B (R-CORE-10) |

## Bảng app trùng tên bảng lõi

Trùng tên ≠ phải xoá: bảng do migration đã phát hành tạo ra thì giữ (lõi có thể đã nhận chính bảng đó). Dùng phần này để soát app có còn đọc / ghi một bảng riêng song song với bảng lõi cùng khái niệm.

| Bảng lõi | Bảng ở app |
|---|---|
| `action_requests` | open-ketoan: `action_requests` |
| `api_keys` | open-ketoan: `api_keys` |
| `app_installations` | open-ketoan: `app_installations` |
| `audit_logs` | open-ketoan: `audit_logs` |
| `business_documents` | open-ketoan: `business_documents` |
| `document_attachments` | open-ketoan: `document_attachments` |
| `document_links` | open-ketoan: `document_links` |
| `document_sequences` | open-ketoan: `document_sequences` |
| `document_signatures` | open-ketoan: `document_signatures` |
| `document_versions` | open-ketoan: `document_versions` |
| `event_deliveries` | open-ketoan: `event_deliveries` |
| `event_outbox` | open-ketoan: `event_outbox` |
| `library_change_requests` | open-ketoan: `library_change_requests` |
| `library_settings` | open-ketoan: `library_settings` |
| `mcp_confirm_tokens` | open-ketoan: `mcp_confirm_tokens` |
| `module_registry` | open-ketoan: `module_registry` |
| `notification_reads` | open-ketoan: `notification_reads` |
| `notifications` | open-ketoan: `notifications` |
| `policy_registry` | open-ketoan: `policy_registry` |
| `setting_values` | open-ketoan: `setting_values` |
| `tenant_modules` | open-ketoan: `tenant_modules` |
| `tenant_role_rules` | open-ketoan: `tenant_role_rules` |
| `tenant_roles` | open-ketoan: `tenant_roles` |
| `tenant_secret_keys` | open-ketoan: `tenant_secret_keys` |
| `tenant_secrets` | open-ketoan: `tenant_secrets` |
| `tenants` | open-ketoan: `tenants` |
| `user_role_assignments` | open-ketoan: `user_role_assignments` |
| `users` | open-ketoan: `users` |

## Sinh lại

```bash
node tools/ung-vien-loi.mjs --apps ../open-ketoan,../open-cake,../open-kiot --write   # bản chép main của từng app
node tools/ung-vien-loi.mjs --check                                                  # bảng này khớp ung-vien-loi.json
```
