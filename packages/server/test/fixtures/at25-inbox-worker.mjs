// [2026-12-06 08:30 AM Johnny Chu - Chu Hoàng Anh] UAR AT-25 (sổ nhận) — tiến trình con: một bản API chạy @bizcity/server, vòng "xử lý sổ nhận" của lõi chạy trong runtime sự kiện.
//   AT25_MODE=normal ⇒ handler ghi một dòng hiệu ứng qua ctx.tx (cùng giao dịch với trạng thái sổ nhận) rồi trả processed.
//   AT25_MODE=crash  ⇒ handler ghi dòng hiệu ứng qua ctx.tx rồi TỰ GIẾT tiến trình (SIGKILL) trước khi giao dịch commit.
//   Cha đặt BIZCITY_INSTANCE (bản cài nhận) và DATABASE_URL; đọc dòng "READY" trên stdout; con không tự dừng.
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
const X = await import('@bizcity/platform/core/sync-inbox'); // nạp mô-đun = đăng ký vòng "xử lý sổ nhận" vào runtime sự kiện
const { sql } = await import('kysely');

const mode = process.env.AT25_MODE ?? 'normal';
X.registerInboxHandler({
  type: 'at25.goi.da-gui', module: 'at25',
  async handle(ctx, e) {
    await sql`INSERT INTO at25_inbox_effects (goi, pid) VALUES (${e.id}::uuid, ${process.pid})`.execute(ctx.tx);
    if (mode === 'crash') {
      process.stdout.write('CRASHING\n');
      process.kill(process.pid, 'SIGKILL'); // không finally, không commit
      await new Promise(() => {});
    }
    return { outcome: 'processed' };
  },
});

const s = await S.createServer({ profile: 'dev', events: true, observability: false });
await s.start({ port: 0, host: '127.0.0.1' });
process.stdout.write('READY\n');
