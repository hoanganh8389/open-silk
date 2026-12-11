// @bizcity-layer P data
// [2026-12-12 01:22 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role; chỉ chú thích, không đổi hành vi (K0)
// [2026-12-11 05:43 PM Johnny Chu - Chu Hoàng Anh] T09-NO — chạy pg_dump / pg_restore dùng chung cho sao lưu site (db/site-backup) và xuất / khôi phục app (@bizcity/server instance-transfer):
//   trước đây instance-transfer chép lại hai hàm này (jscpd: nợ mới ở 0.8.0-beta.19). Module nhỏ, không nạp pool / registry khi import.
import { spawn } from 'node:child_process';

/**
 * Chạy một lệnh, gom stdout / stderr thành chuỗi. Không tìm thấy lệnh → mã -1, không ném. Tệp sao lưu do chính pg_dump ghi
 * (`--file`), không đẩy luồng qua đây.
 * @bizcity-role DEV
 */
export function runTool(cmd: string, args: string[], opts: { env?: NodeJS.ProcessEnv } = {}): Promise<{ code: number; out: string; err: string }> {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    const p = spawn(cmd, args, { env: opts.env ?? process.env, stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout?.on('data', (d: Buffer) => { out += d.toString(); });
    p.stderr?.on('data', (d: Buffer) => { err += d.toString(); });
    p.on('error', (e) => resolve({ code: -1, out, err: e.message }));
    p.on('close', (code) => resolve({ code: code ?? -1, out, err }));
  });
}

/**
 * Tham số kết nối cho pg_dump / pg_restore từ chuỗi kết nối. Mật khẩu đi qua PGPASSWORD, không nằm trên dòng lệnh.
 * @bizcity-role DAT DEV
 */
export function pgConnArgs(connectionString: string): { args: string[]; db: string; env: NodeJS.ProcessEnv } {
  const u = new URL(connectionString);
  return {
    args: [`--host=${u.hostname}`, `--port=${u.port || '5432'}`, `--username=${decodeURIComponent(u.username)}`],
    db: decodeURIComponent(u.pathname.slice(1)),
    env: { ...process.env, PGPASSWORD: decodeURIComponent(u.password) },
  };
}
