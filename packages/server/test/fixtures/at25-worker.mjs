// [2026-12-06 06:00 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 — tiến trình con: một bản API chạy @bizcity/server với runtime sự kiện của lõi.
//   AT25_MODE=normal ⇒ handler ghi một dòng hiệu ứng qua ctx.tx (cùng giao dịch với dấu đã xử lý) rồi xong.
//   AT25_MODE=crash  ⇒ handler ghi dòng hiệu ứng qua ctx.tx rồi TỰ GIẾT tiến trình (SIGKILL) trước khi giao dịch commit — mô phỏng sập giữa chừng.
//   Cha đọc dòng "READY" trên stdout; con không tự dừng (cha giết).
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
const { defineSubscriber, registerSubscribers } = await import('@bizcity/platform/core/events');
const { sql } = await import('kysely');

const mode = process.env.AT25_MODE ?? 'normal';
registerSubscribers([defineSubscriber({
  id: 'at25.effect', module: 'at25', on: ['at25.thing.created'], retry: { maxAttempts: 5, baseDelayMs: 50, maxDelayMs: 200 },
  async handle(ctx, e) {
    await sql`INSERT INTO at25_effects (event_id, pid) VALUES (${e.id}::uuid, ${process.pid})`.execute(ctx.tx);
    if (mode === 'crash') {
      process.stdout.write('CRASHING\n');
      process.kill(process.pid, 'SIGKILL'); // không finally, không commit
      await new Promise(() => {});
    }
  },
})]);

const s = await S.createServer({ profile: 'dev', events: true, observability: false });
await s.start({ port: 0, host: '127.0.0.1' });
process.stdout.write('READY\n');
