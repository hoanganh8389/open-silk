// [2026-12-06 10:14 PM Johnny Chu - Chu Hoàng Anh] ADR-0013 (cll:0001) — tiến trình con: job triển khai gọi migrate() của @bizcity/server với runtimeRole (CLL1_ROLE; trống ⇒ chỉ env APP_RUNTIME_ROLE).
//   In `RESULT <json>` khi xong; lỗi ⇒ `ERROR <message>`, thoát 1.
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
try {
  const log = (m) => process.stdout.write(`LOG ${m}\n`); // [2026-12-07 08:57 AM Johnny Chu - Chu Hoàng Anh] ADR-0013 phụ lục A — in log của ensureRuntimeRole (cấp / không cấp lại / cảnh báo) để test đọc
  const applied = await S.migrate(process.env.CLL1_ROLE ? { runtimeRole: process.env.CLL1_ROLE, log } : { log });
  process.stdout.write(`RESULT ${JSON.stringify({ applied })}\n`);
  process.exit(0);
} catch (e) {
  process.stdout.write(`ERROR ${e?.message ?? e}${e?.code && !String(e.message).startsWith(e.code) ? ` | code: ${e.code}` : ''}\n`);
  process.exit(1);
}
