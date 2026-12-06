// [2026-12-07 02:30 PM Johnny Chu - Chu Hoàng Anh] UAR AT-02 — tiến trình con: MỘT lệnh start (createServer + start) với một vòng nền có lease (`leased`).
//   Mỗi lượt việc kéo AT02_JOB_MS ms. Cha gửi "close\n" qua stdin ⇒ server.close() (gọi HAI lần — lần hai không làm gì), in trạng thái.
//   KHÔNG gọi process.exit: tiến trình phải tự thoát — pool / hẹn giờ / socket còn sót sẽ giữ nó sống (pool pg nhả kết nối rảnh sau 10 s).
process.env.OTEL_SDK_DISABLED = 'true';
const S = await import('../../dist/index.js');
const t0 = Date.now();
const out = (s) => process.stdout.write(`${s} ${Date.now() - t0}\n`);
const JOB_MS = Number(process.env.AT02_JOB_MS ?? 1500);
let n = 0;
const run = S.leased('at02.job', async () => {
  const k = ++n;
  out(`JOB_START ${k}`);
  await new Promise((r) => setTimeout(r, JOB_MS));
  out(`JOB_DONE ${k}`);
});
// vòng thứ hai KHÔNG lease, không chạm CSDL: chỉ runtime sự kiện của lõi chờ được nó (vòng có lease giữ kết nối pool ⇒ pool.end() cũng chờ — che lỗi)
let m = 0;
const PLAIN_MS = Number(process.env.AT02_PLAIN_MS ?? 3500); // dài hơn việc có lease: pool.end() (chờ việc có lease) không che được vòng này
const plain = async () => { const k = ++m; out(`PLAIN_START ${k}`); await new Promise((r) => setTimeout(r, PLAIN_MS)); out(`PLAIN_DONE ${k}`); };
const server = await S.createServer({ profile: 'dev', events: true, loops: [{ name: 'at02.job', everyMs: 200, run }, { name: 'at02.plain', everyMs: 200, run: plain }], tracing: false, observability: false });
await server.start({ port: 0, host: '127.0.0.1' });
out(`READY ${server.status().state}`);
process.stdin.setEncoding('utf8');
process.stdin.on('data', async (d) => {
  if (!d.includes('close')) return;
  process.stdin.destroy(); // ống stdin của phép thử không được giữ tiến trình sống
  out('CLOSE_REQUESTED');
  await server.close();
  await server.close();
  out(`CLOSED ${server.status().state}`);
  // tài nguyên còn sống 300 ms sau close() (đóng socket là bất đồng bộ; hẹn giờ chờ đã chạy xong nên không tính): chỉ được còn ống stdio của phép thử
  await new Promise((r) => setTimeout(r, 300));
  out(`ACTIVE ${process.getActiveResourcesInfo().filter((x) => !/^(PipeWrap|TTYWrap)$/.test(x)).join(",") || "-"}`);
});
