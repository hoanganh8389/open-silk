// [2026-12-06 01:51 AM Johnny Chu - Chu Hoàng Anh] S004-W2-8 — 0.8.0-beta.5: registerLedger* còn là no-op để app cũ lên được mà chưa sửa.
//   Test KIỂU: lời gọi viết theo chữ ký CŨ (hàm có tham số, đối tượng cửa huỷ) phải biên dịch được dưới strict, không lỗi "implicit any"
//   (chữ ký `unknown` làm app.ts của open-ketoan hỏng typecheck khi thử beta.5). Chạy trong pnpm test: tsc -p packages/platform/test/types.
import { registerLedgerCancelGate, registerLedgerReader, registerLedgerSubmitter } from '@bizcity/platform/core/actions';

registerLedgerReader((tx, tenantId, q) => Promise.resolve([{ tx, tenantId, q }]));
registerLedgerSubmitter((tx, auth, doc) => Promise.resolve({ tx, auth, doc }));
registerLedgerCancelGate({
  cancel: (tx, auth, docKey, reason) => Promise.resolve({ requested: true, reversed: 0, tx, auth, docKey, reason }),
  get: (tx, tenantId, docKey) => Promise.resolve({ tx, tenantId, docKey }),
  allocate: (tx, tenantId, input, actor) => Promise.resolve({ allocated: 0, tx, tenantId, input, actor }),
});
