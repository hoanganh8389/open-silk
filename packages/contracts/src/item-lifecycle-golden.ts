// @bizcity-layer P module-sdk
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-11 11:56 PM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// TỆP SINH RA bởi tools/uif-sync-golden.mjs từ open-platform schema/item-lifecycle/golden-profiles.json (bizcity_item_lifecycle@1 1.2.0) — KHÔNG sửa tay.
// [2026-12-05 07:26 PM Johnny Chu - Chu Hoàng Anh] UIF-OS-2 — sáu hồ sơ vòng đời vàng + sổ năng lực: nguồn chủ là open-platform.
import type { GoldenProfiles } from './item-lifecycle.js';

/**
 * sha256 của JSON chuẩn hoá của bản chủ (bỏ $comment): test đối chiếu với open-platform khi có.
 * @bizcity-role CTR DOC
 */
export const GOLDEN_SHA256 = 'fc7514df93eb052dedcd63d5c99045b0441bac80a3662426c808275fda124ba0';
/**
 * The golden item lifecycle profiles (`bizcity_item_lifecycle_golden@1`): capabilities and the reference profiles built from them, as data.
 * @bizcity-role CTR DOC
 */
export const GOLDEN_PROFILES: GoldenProfiles = {
  "schema": "bizcity_item_lifecycle_golden@1",
  "version": "1.2.0",
  "capabilities": [
    {
      "id": "purchase",
      "group": "mua_nhan",
      "nature": "any",
      "label": "Mua"
    },
    {
      "id": "receive",
      "group": "mua_nhan",
      "nature": "physical",
      "label": "Nhận / nhập kho / nghiệm thu vật lý"
    },
    {
      "id": "accept_service",
      "group": "mua_nhan",
      "nature": "service",
      "label": "Nghiệm thu / cung ứng dịch vụ"
    },
    {
      "id": "return_supplier",
      "group": "mua_nhan",
      "nature": "physical",
      "label": "Trả nhà cung cấp",
      "requires": [
        "receive"
      ]
    },
    {
      "id": "stock",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Tồn kho",
      "requires": [
        "receive"
      ]
    },
    {
      "id": "reserve",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Giữ hàng",
      "requires": [
        "stock"
      ]
    },
    {
      "id": "release",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Nhả giữ",
      "requires": [
        "reserve"
      ]
    },
    {
      "id": "transfer",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Điều chuyển vật lý"
    },
    {
      "id": "lot_tracking",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Theo dõi lô"
    },
    {
      "id": "serial_tracking",
      "group": "ton_di_chuyen",
      "nature": "physical",
      "label": "Theo dõi serial / đơn vị"
    },
    {
      "id": "sell",
      "group": "ban_su_dung",
      "nature": "any",
      "label": "Bán / cung ứng cho khách"
    },
    {
      "id": "return_customer",
      "group": "ban_su_dung",
      "nature": "physical",
      "label": "Khách trả hàng",
      "requires": [
        "sell"
      ]
    },
    {
      "id": "use",
      "group": "ban_su_dung",
      "nature": "any",
      "label": "Đưa vào sử dụng / ghi nhận sử dụng"
    },
    {
      "id": "consume",
      "group": "ban_su_dung",
      "nature": "physical",
      "label": "Tiêu hao"
    },
    {
      "id": "issue",
      "group": "ban_su_dung",
      "nature": "physical",
      "label": "Xuất dùng / cấp phát"
    },
    {
      "id": "produce",
      "group": "ban_su_dung",
      "nature": "physical",
      "label": "Đưa vào sản xuất (gắn lệnh, thành phẩm)",
      "requires": [
        "issue"
      ]
    },
    {
      "id": "assign_holder",
      "group": "custody",
      "nature": "physical",
      "label": "Gắn người giữ"
    },
    {
      "id": "handover",
      "group": "custody",
      "nature": "physical",
      "label": "Bàn giao người giữ",
      "requires": [
        "assign_holder"
      ]
    },
    {
      "id": "recall",
      "group": "custody",
      "nature": "physical",
      "label": "Thu hồi"
    },
    {
      "id": "inspect",
      "group": "custody",
      "nature": "physical",
      "label": "Kiểm tra / kiểm kê"
    },
    {
      "id": "repair",
      "group": "custody",
      "nature": "physical",
      "label": "Sửa chữa"
    },
    {
      "id": "reissue",
      "group": "custody",
      "nature": "physical",
      "label": "Tái cấp phát",
      "requires": [
        "recall"
      ]
    },
    {
      "id": "dispose",
      "group": "ket_thuc",
      "nature": "physical",
      "label": "Hủy / thanh lý"
    },
    {
      "id": "write_off",
      "group": "ket_thuc",
      "nature": "any",
      "label": "Ghi giảm / hao hụt"
    },
    {
      "id": "retire_instance",
      "group": "ket_thuc",
      "nature": "physical",
      "label": "Ngừng một đơn vị",
      "requires": [
        "serial_tracking"
      ]
    },
    {
      "id": "recognize_asset",
      "group": "tai_chinh",
      "nature": "any",
      "label": "Ghi tăng tài sản (receipt kế toán)"
    },
    {
      "id": "allocate_cost",
      "group": "tai_chinh",
      "nature": "any",
      "label": "Phân bổ chi phí (receipt kế toán)",
      "conflicts": [
        "depreciate"
      ]
    },
    {
      "id": "depreciate",
      "group": "tai_chinh",
      "nature": "any",
      "label": "Khấu hao (receipt kế toán)",
      "requires": [
        "recognize_asset"
      ],
      "conflicts": [
        "allocate_cost"
      ]
    },
    {
      "id": "settle",
      "group": "tai_chinh",
      "nature": "any",
      "label": "Quyết toán / đối soát"
    },
    {
      "id": "reverse",
      "group": "tai_chinh",
      "nature": "any",
      "label": "Đảo / điều chỉnh có dấu vết"
    }
  ],
  "profiles": [
    {
      "id": "goods",
      "label": {
        "vi": "Hàng hóa",
        "en": "Goods"
      },
      "examples": "Quần áo, điện thoại, thực phẩm",
      "nature": "physical",
      "dm20": [
        "hàng bán",
        "quà"
      ],
      "tracking": [
        "quantity",
        "lot",
        "serial"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "location",
        "lot",
        "serial"
      ],
      "required": [
        "purchase",
        "receive",
        "stock",
        "sell",
        "transfer",
        "return_customer",
        "return_supplier"
      ],
      "optional": [
        "reserve",
        "release",
        "lot_tracking",
        "serial_tracking",
        "consume",
        "issue",
        "assign_holder",
        "recall",
        "dispose",
        "write_off",
        "reverse"
      ],
      "states": [
        "new",
        "ordered",
        "received",
        "in_stock",
        "sold",
        "returned_inspect",
        "returned_supplier",
        "disposed"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "received": {
          "vi": "Đã nhận",
          "en": "Received"
        },
        "in_stock": {
          "vi": "Trong kho",
          "en": "In stock"
        },
        "sold": {
          "vi": "Đã bán",
          "en": "Sold"
        },
        "returned_inspect": {
          "vi": "Hàng trả — chờ kiểm",
          "en": "Returned — inspecting"
        },
        "returned_supplier": {
          "vi": "Đã trả nhà cung cấp",
          "en": "Returned to supplier"
        },
        "disposed": {
          "vi": "Đã thanh lý",
          "en": "Disposed"
        }
      },
      "initial": "new",
      "terminal": [
        "returned_supplier",
        "disposed"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nhap_kho",
          "from": "ordered",
          "to": "received",
          "capability": "receive",
          "link": "source"
        },
        {
          "id": "ton_kho",
          "from": "received",
          "to": "in_stock",
          "capability": "stock",
          "link": "source"
        },
        {
          "id": "ban",
          "from": "in_stock",
          "to": "sold",
          "capability": "sell",
          "link": "source"
        },
        {
          "id": "dieu_chuyen",
          "from": "in_stock",
          "to": "in_stock",
          "capability": "transfer",
          "link": "source"
        },
        {
          "id": "khach_tra",
          "from": "sold",
          "to": "returned_inspect",
          "capability": "return_customer",
          "link": "reverses"
        },
        {
          "id": "nhap_lai",
          "from": "returned_inspect",
          "to": "in_stock",
          "capability": "stock",
          "link": "source"
        },
        {
          "id": "tra_ncc",
          "from": "in_stock",
          "to": "returned_supplier",
          "capability": "return_supplier",
          "link": "reverses"
        },
        {
          "id": "xuat_huy",
          "from": "in_stock",
          "to": "disposed",
          "capability": "dispose",
          "optional": true,
          "link": "source"
        },
        {
          "id": "huy_hang_tra",
          "from": "returned_inspect",
          "to": "disposed",
          "capability": "dispose",
          "optional": true,
          "link": "source"
        }
      ],
      "golden_path": [
        "mua",
        "nhap_kho",
        "ton_kho",
        "ban"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-GOODS-1",
          "case": "bán vượt tồn tại vị trí ⇒ chặn, không tạo movement âm"
        },
        {
          "id": "UIF-NEG-GOODS-2",
          "case": "khách trả nhiều hơn đã bán trên chứng từ nguồn ⇒ chặn"
        },
        {
          "id": "UIF-NEG-GOODS-3",
          "case": "đổi SKU giữa vòng đời ⇒ cùng item_id, lịch sử nối liền (R-ITEM)"
        }
      ],
      "fixture": "mua 100, điều chuyển 20, bán 10, khách trả 2, đổi SKU giữa vòng đời; đối soát số lượng theo vị trí và lịch sử theo item_id"
    },
    {
      "id": "service",
      "label": {
        "vi": "Dịch vụ",
        "en": "Service"
      },
      "examples": "Vận chuyển, sửa chữa, tư vấn",
      "nature": "service",
      "dm20": [
        "dịch vụ"
      ],
      "tracking": [
        "service_acceptance"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "acceptance_ref"
      ],
      "required": [
        "purchase",
        "accept_service",
        "use",
        "sell",
        "reverse"
      ],
      "optional": [
        "allocate_cost",
        "settle"
      ],
      "states": [
        "new",
        "ordered",
        "accepted",
        "used",
        "sold",
        "delivered",
        "cancelled"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "accepted": {
          "vi": "Đã nghiệm thu",
          "en": "Accepted"
        },
        "used": {
          "vi": "Đã sử dụng",
          "en": "Used"
        },
        "sold": {
          "vi": "Đã bán",
          "en": "Sold"
        },
        "delivered": {
          "vi": "Đã cung ứng",
          "en": "Delivered"
        },
        "cancelled": {
          "vi": "Đã huỷ",
          "en": "Cancelled"
        }
      },
      "initial": "new",
      "terminal": [
        "used",
        "delivered",
        "cancelled"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nghiem_thu",
          "from": "ordered",
          "to": "accepted",
          "capability": "accept_service",
          "link": "source"
        },
        {
          "id": "su_dung",
          "from": "accepted",
          "to": "used",
          "capability": "use",
          "link": "source"
        },
        {
          "id": "nghiem_thu_tung_phan",
          "from": "ordered",
          "to": "ordered",
          "capability": "accept_service",
          "link": "source"
        },
        {
          "id": "huy_dieu_chinh",
          "from": "ordered",
          "to": "cancelled",
          "capability": "reverse",
          "link": "adjusts"
        },
        {
          "id": "ban",
          "from": "new",
          "to": "sold",
          "capability": "sell"
        },
        {
          "id": "cung_ung",
          "from": "sold",
          "to": "delivered",
          "capability": "accept_service",
          "link": "source"
        }
      ],
      "golden_path": [
        "mua",
        "nghiem_thu",
        "su_dung"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-SVC-1",
          "case": "bật năng lực stock / transfer cho dịch vụ ⇒ registry chặn (nature service)"
        },
        {
          "id": "UIF-NEG-SVC-2",
          "case": "nghiệm thu vượt khối lượng hợp đồng ⇒ chặn"
        },
        {
          "id": "UIF-NEG-SVC-3",
          "case": "mọi luồng dịch vụ ⇒ không sinh inventory_movements"
        }
      ],
      "fixture": "hợp đồng 10 đơn vị dịch vụ, nghiệm thu 6 rồi 4, điều chỉnh một phần; tồn kho vật lý luôn bằng 0"
    },
    {
      "id": "consumable",
      "label": {
        "vi": "Vật tư tiêu hao",
        "en": "Consumable"
      },
      "examples": "Túi đóng hàng, giấy in, hóa chất",
      "nature": "physical",
      "dm20": [
        "vật tư"
      ],
      "tracking": [
        "quantity",
        "lot"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "location",
        "lot"
      ],
      "required": [
        "purchase",
        "receive",
        "stock",
        "transfer",
        "consume"
      ],
      "optional": [
        "issue",
        "recall",
        "lot_tracking",
        "dispose",
        "write_off",
        "allocate_cost",
        "return_supplier",
        "reverse"
      ],
      "states": [
        "new",
        "ordered",
        "received",
        "in_stock",
        "in_use",
        "consumed",
        "disposed"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "received": {
          "vi": "Đã nhận",
          "en": "Received"
        },
        "in_stock": {
          "vi": "Trong kho",
          "en": "In stock"
        },
        "in_use": {
          "vi": "Đang sử dụng",
          "en": "In use"
        },
        "consumed": {
          "vi": "Đã tiêu hao",
          "en": "Consumed"
        },
        "disposed": {
          "vi": "Đã thanh lý",
          "en": "Disposed"
        }
      },
      "initial": "new",
      "terminal": [
        "consumed",
        "disposed"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nhap_kho",
          "from": "ordered",
          "to": "received",
          "capability": "receive",
          "link": "source"
        },
        {
          "id": "ton_kho",
          "from": "received",
          "to": "in_stock",
          "capability": "stock",
          "link": "source"
        },
        {
          "id": "tieu_hao",
          "from": "in_stock",
          "to": "consumed",
          "capability": "consume",
          "link": "source"
        },
        {
          "id": "dieu_chuyen",
          "from": "in_stock",
          "to": "in_stock",
          "capability": "transfer",
          "link": "source"
        },
        {
          "id": "xuat_dung",
          "from": "in_stock",
          "to": "in_use",
          "capability": "issue",
          "optional": true,
          "link": "source"
        },
        {
          "id": "tieu_hao_sau_xuat",
          "from": "in_use",
          "to": "consumed",
          "capability": "consume",
          "optional": true,
          "link": "source"
        },
        {
          "id": "thu_hoi_chua_dung",
          "from": "in_use",
          "to": "in_stock",
          "capability": "recall",
          "optional": true,
          "link": "reverses"
        },
        {
          "id": "huy",
          "from": "in_stock",
          "to": "disposed",
          "capability": "dispose",
          "optional": true,
          "link": "source"
        }
      ],
      "golden_path": [
        "mua",
        "nhap_kho",
        "ton_kho",
        "tieu_hao"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-CONS-1",
          "case": "thu hồi phần đã tiêu hao (consumed → in_stock) ⇒ không có transition, bị chặn"
        },
        {
          "id": "UIF-NEG-CONS-2",
          "case": "thu hồi nhiều hơn đã xuất dùng ⇒ chặn"
        }
      ],
      "fixture": "mua 100, xuất dùng 30, thu hồi 5 chưa dùng, kiểm kê; không nhập lại phần đã tiêu hao bằng thu hồi đơn thuần"
    },
    {
      "id": "raw_material",
      "label": {
        "vi": "Nguyên vật liệu",
        "en": "Raw material"
      },
      "examples": "Gỗ, thép, bột sữa, linh kiện",
      "nature": "physical",
      "dm20": [],
      "tracking": [
        "quantity",
        "lot"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "location",
        "lot",
        "production_order"
      ],
      "required": [
        "purchase",
        "receive",
        "stock",
        "transfer",
        "issue",
        "produce"
      ],
      "optional": [
        "recall",
        "lot_tracking",
        "write_off",
        "return_supplier",
        "allocate_cost",
        "reverse"
      ],
      "states": [
        "new",
        "ordered",
        "received",
        "in_stock",
        "in_production",
        "produced",
        "written_off"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "received": {
          "vi": "Đã nhận",
          "en": "Received"
        },
        "in_stock": {
          "vi": "Trong kho",
          "en": "In stock"
        },
        "in_production": {
          "vi": "Trong sản xuất",
          "en": "In production"
        },
        "produced": {
          "vi": "Đã thành phẩm",
          "en": "Produced"
        },
        "written_off": {
          "vi": "Đã ghi giảm",
          "en": "Written off"
        }
      },
      "initial": "new",
      "terminal": [
        "produced",
        "written_off"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nhap_kho",
          "from": "ordered",
          "to": "received",
          "capability": "receive",
          "link": "source"
        },
        {
          "id": "ton_kho",
          "from": "received",
          "to": "in_stock",
          "capability": "stock",
          "link": "source"
        },
        {
          "id": "xuat_dung",
          "from": "in_stock",
          "to": "in_production",
          "capability": "issue",
          "link": "source"
        },
        {
          "id": "san_xuat",
          "from": "in_production",
          "to": "produced",
          "capability": "produce",
          "link": "source"
        },
        {
          "id": "dieu_chuyen",
          "from": "in_stock",
          "to": "in_stock",
          "capability": "transfer",
          "link": "source"
        },
        {
          "id": "tra_du",
          "from": "in_production",
          "to": "in_stock",
          "capability": "recall",
          "optional": true,
          "link": "reverses"
        },
        {
          "id": "hao_hut",
          "from": "in_production",
          "to": "written_off",
          "capability": "write_off",
          "optional": true,
          "link": "adjusts"
        }
      ],
      "golden_path": [
        "mua",
        "nhap_kho",
        "ton_kho",
        "xuat_dung",
        "san_xuat"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-RAW-1",
          "case": "xuất sản xuất không gắn lệnh sản xuất ⇒ chặn"
        },
        {
          "id": "UIF-NEG-RAW-2",
          "case": "module sản xuất chưa có ⇒ ghi blocker, KHÔNG giả lập PASS (R-ECP-SCORE)"
        }
      ],
      "fixture": "mua, xuất vào lệnh sản xuất, trả dư, truy liên kết tới thành phẩm; module sản xuất chưa có thì ghi blocker"
    },
    {
      "id": "tool",
      "label": {
        "vi": "Công cụ dụng cụ",
        "en": "Tool"
      },
      "examples": "Máy quét mã, kệ, bàn ghế",
      "nature": "physical",
      "dm20": [
        "CCDC",
        "trưng bày"
      ],
      "tracking": [
        "quantity",
        "serial"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "location",
        "serial",
        "holder"
      ],
      "required": [
        "purchase",
        "receive",
        "issue",
        "assign_holder",
        "handover",
        "transfer",
        "recall",
        "dispose"
      ],
      "optional": [
        "stock",
        "reissue",
        "repair",
        "inspect",
        "serial_tracking",
        "allocate_cost",
        "sell",
        "reverse"
      ],
      "states": [
        "new",
        "ordered",
        "received",
        "in_stock",
        "in_use",
        "recalled",
        "in_repair",
        "disposed"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "received": {
          "vi": "Đã nhận",
          "en": "Received"
        },
        "in_stock": {
          "vi": "Trong kho",
          "en": "In stock"
        },
        "in_use": {
          "vi": "Đang sử dụng",
          "en": "In use"
        },
        "recalled": {
          "vi": "Đã thu hồi",
          "en": "Recalled"
        },
        "in_repair": {
          "vi": "Đang sửa chữa",
          "en": "In repair"
        },
        "disposed": {
          "vi": "Đã thanh lý",
          "en": "Disposed"
        }
      },
      "initial": "new",
      "terminal": [
        "disposed"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nhan",
          "from": "ordered",
          "to": "received",
          "capability": "receive",
          "link": "source"
        },
        {
          "id": "cap_phat",
          "from": "received",
          "to": "in_use",
          "capability": "issue",
          "link": "source"
        },
        {
          "id": "dieu_chuyen",
          "from": "in_use",
          "to": "in_use",
          "capability": "transfer",
          "link": "source"
        },
        {
          "id": "thu_hoi",
          "from": "in_use",
          "to": "recalled",
          "capability": "recall",
          "link": "source"
        },
        {
          "id": "thanh_ly",
          "from": "recalled",
          "to": "disposed",
          "capability": "dispose",
          "link": "source"
        },
        {
          "id": "ban_giao",
          "from": "in_use",
          "to": "in_use",
          "capability": "handover",
          "link": "source"
        },
        {
          "id": "nhap_kho",
          "from": "received",
          "to": "in_stock",
          "capability": "stock",
          "optional": true,
          "link": "source"
        },
        {
          "id": "cap_phat_tu_kho",
          "from": "in_stock",
          "to": "in_use",
          "capability": "issue",
          "optional": true,
          "link": "source"
        },
        {
          "id": "nhap_lai_kho",
          "from": "recalled",
          "to": "in_stock",
          "capability": "stock",
          "optional": true,
          "link": "source"
        },
        {
          "id": "tai_cap_phat",
          "from": "recalled",
          "to": "in_use",
          "capability": "reissue",
          "optional": true,
          "link": "source"
        },
        {
          "id": "sua_chua",
          "from": "recalled",
          "to": "in_repair",
          "capability": "repair",
          "optional": true,
          "link": "source"
        },
        {
          "id": "kiem_tra_sau_sua",
          "from": "in_repair",
          "to": "recalled",
          "capability": "inspect",
          "optional": true,
          "link": "source"
        }
      ],
      "golden_path": [
        "mua",
        "nhan",
        "cap_phat",
        "dieu_chuyen",
        "thu_hoi",
        "thanh_ly"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-TOOL-1",
          "case": "cấp phát một serial đang có người giữ ⇒ chặn (một đơn vị một người giữ tại một thời điểm)"
        },
        {
          "id": "UIF-NEG-TOOL-2",
          "case": "đã phân bổ hết chi phí ⇒ vẫn quản lý custody, vẫn thu hồi / thanh lý được"
        },
        {
          "id": "UIF-NEG-TOOL-3",
          "case": "thu hồi rồi đưa về kho hàng bán không qua chứng từ chuyển mục đích ⇒ chặn"
        }
      ],
      "fixture": "nhận 10 đơn vị, cấp phát theo nhóm hoặc serial, bàn giao, thu hồi, tái sử dụng; đã phân bổ hết vẫn quản lý custody"
    },
    {
      "id": "fixed_asset",
      "label": {
        "vi": "Tài sản cố định",
        "en": "Fixed asset"
      },
      "examples": "Máy móc, phương tiện, thiết bị",
      "nature": "physical",
      "dm20": [
        "tài sản"
      ],
      "tracking": [
        "serial",
        "asset"
      ],
      "keys": [
        "tenant",
        "item_id",
        "type_version",
        "purpose",
        "doc_ref",
        "qty",
        "uom",
        "location",
        "serial",
        "holder",
        "asset_id"
      ],
      "required": [
        "purchase",
        "receive",
        "recognize_asset",
        "use",
        "assign_holder",
        "transfer",
        "recall",
        "depreciate",
        "dispose"
      ],
      "optional": [
        "handover",
        "inspect",
        "repair",
        "reissue",
        "write_off",
        "serial_tracking",
        "stock",
        "sell",
        "reverse"
      ],
      "states": [
        "new",
        "ordered",
        "accepted",
        "recognized",
        "in_use",
        "recalled",
        "in_repair",
        "disposed",
        "written_off"
      ],
      "state_labels": {
        "new": {
          "vi": "Mới",
          "en": "New"
        },
        "ordered": {
          "vi": "Đã đặt mua",
          "en": "Ordered"
        },
        "accepted": {
          "vi": "Đã nghiệm thu",
          "en": "Accepted"
        },
        "recognized": {
          "vi": "Đã ghi tăng",
          "en": "Recognized"
        },
        "in_use": {
          "vi": "Đang sử dụng",
          "en": "In use"
        },
        "recalled": {
          "vi": "Đã thu hồi",
          "en": "Recalled"
        },
        "in_repair": {
          "vi": "Đang sửa chữa",
          "en": "In repair"
        },
        "disposed": {
          "vi": "Đã thanh lý",
          "en": "Disposed"
        },
        "written_off": {
          "vi": "Đã ghi giảm",
          "en": "Written off"
        }
      },
      "initial": "new",
      "terminal": [
        "disposed",
        "written_off"
      ],
      "transitions": [
        {
          "id": "mua",
          "from": "new",
          "to": "ordered",
          "capability": "purchase"
        },
        {
          "id": "nghiem_thu",
          "from": "ordered",
          "to": "accepted",
          "capability": "receive",
          "link": "source"
        },
        {
          "id": "ghi_tang",
          "from": "accepted",
          "to": "recognized",
          "capability": "recognize_asset",
          "link": "ledger"
        },
        {
          "id": "su_dung",
          "from": "recognized",
          "to": "in_use",
          "capability": "use",
          "link": "source"
        },
        {
          "id": "dieu_chuyen",
          "from": "in_use",
          "to": "in_use",
          "capability": "transfer",
          "link": "source"
        },
        {
          "id": "thu_hoi",
          "from": "in_use",
          "to": "recalled",
          "capability": "recall",
          "link": "source"
        },
        {
          "id": "thanh_ly",
          "from": "recalled",
          "to": "disposed",
          "capability": "dispose",
          "link": "source"
        },
        {
          "id": "ban_giao",
          "from": "in_use",
          "to": "in_use",
          "capability": "handover",
          "optional": true,
          "link": "source"
        },
        {
          "id": "kiem_ke",
          "from": "in_use",
          "to": "in_use",
          "capability": "inspect",
          "optional": true,
          "link": "source"
        },
        {
          "id": "tai_su_dung",
          "from": "recalled",
          "to": "in_use",
          "capability": "reissue",
          "optional": true,
          "link": "source"
        },
        {
          "id": "sua_chua",
          "from": "recalled",
          "to": "in_repair",
          "capability": "repair",
          "optional": true,
          "link": "source"
        },
        {
          "id": "xong_sua",
          "from": "in_repair",
          "to": "recalled",
          "capability": "inspect",
          "optional": true,
          "link": "source"
        },
        {
          "id": "ghi_giam",
          "from": "recalled",
          "to": "written_off",
          "capability": "write_off",
          "optional": true,
          "link": "adjusts"
        }
      ],
      "golden_path": [
        "mua",
        "nghiem_thu",
        "ghi_tang",
        "su_dung",
        "dieu_chuyen",
        "thu_hoi",
        "thanh_ly"
      ],
      "negatives": [
        {
          "id": "UIF-NEG-FA-1",
          "case": "một dòng mua 3 đơn vị ⇒ 3 thẻ, tổng nguyên giá = giá trị dòng; retry / đồng thời không ghi tăng trùng"
        },
        {
          "id": "UIF-NEG-FA-2",
          "case": "giá vốn chính thức đổi sau ghi tăng ⇒ chứng từ điều chỉnh, không sửa ngầm nguyên giá kỳ đã khóa"
        },
        {
          "id": "UIF-NEG-FA-3",
          "case": "khấu hao do UI tự tính ⇒ không chấp nhận; khấu hao là receipt từ Open Kế Toán theo policy đã duyệt"
        }
      ],
      "fixture": "mua / ghi tăng nhiều đơn vị từ một nguồn, chuyển người giữ / chi nhánh, điều chỉnh và thanh lý; đối soát nguyên giá, khấu hao, giá trị còn lại"
    }
  ]
};
