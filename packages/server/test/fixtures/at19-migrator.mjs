// [2026-12-06 10:20 AM Johnny Chu - Chu Hoàng Anh] UAR AT-19 — tiến trình con: một "job triển khai" chạy thao tác migrate() của @bizcity/server (lõi + nguồn app AT19_DIR).
//   In từng dòng log của runMigrations lên stdout (cha bắt dòng "Áp migration 0103" để giết đúng lúc), rồi một dòng `RESULT <json>` khi xong. Lỗi ⇒ `ERROR <message>`, thoát 1.
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
try {
  const applied = await S.migrate({ migrations: [{ name: 'at19', dir: process.env.AT19_DIR }], log: (m) => process.stdout.write(`LOG ${m}\n`) });
  process.stdout.write(`RESULT ${JSON.stringify({ applied })}\n`);
  process.exit(0);
} catch (e) {
  process.stdout.write(`ERROR ${e?.message ?? e}${e?.cause?.message ? ` | cause: ${e.cause.message}` : ''}\n`);
  process.exit(1);
}
