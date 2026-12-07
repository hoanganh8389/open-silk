// [2026-12-05 12:15 PM Johnny Chu - Chu Hoàng Anh] USERS-CORE — sinh danh sách mật khẩu phổ biến của lõi (bizcity_users@1 1.2.0 R-USER-24, Q-USER-3).
//   Nguồn: SecLists (MIT, © Daniel Miessler) Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt — xếp theo tần suất.
//   Chỉ giữ mục có ≥ 10 và ≤ 128 điểm mã sau NFC (mục ngắn hơn đã bị luật length_min chặn, giữ chỉ tốn chỗ), dạng so sánh NFKC + chữ thường,
//   bỏ trùng, giữ thứ tự tần suất, lấy 10 000 mục đầu; cộng thêm mẫu commonSample của tệp vector chuẩn và vài mật khẩu tiếng Việt hay gặp.
//   Chạy lại: node packages/platform/db/auth/build-common-passwords.mjs <tệp nguồn> > packages/platform/db/auth/common-passwords.txt
import { readFileSync } from 'node:fs';

const src = process.argv[2];
if (!src) { process.stderr.write('cách dùng: node build-common-passwords.mjs <xato-net-10-million-passwords-1000000.txt>\n'); process.exit(2); }
const fold = (s) => s.normalize('NFKC').toLowerCase();
const len = (s) => [...s.normalize('NFC')].length;
const EXTRA = [
  // commonSample của schema/users/vectors/auth-algorithms.vectors.json (bizcity-platform) — chuẩn bắt danh sách phải chứa
  '123456789012', 'password1234', 'qwertyuiop12', '1234567890', 'matkhau12345', 'iloveyou1234', 'abc123456789', 'admin1234567',
  // tiếng Việt / bàn phím hay gặp ở Việt Nam
  'matkhau123', 'matkhau1234', 'matkhau123456', 'anhyeuem123', 'anhyeuem1234', 'emyeuanh123', 'emyeuanh1234', 'vietnam123',
  'vietnam1234', 'vietnam12345', 'hanoi12345', 'saigon12345', 'hochiminh123', 'xinchao123', 'xinchao1234', 'quantri123', 'quantri1234',
  'admin123456', 'administrator', 'banhang123', 'banhang1234', '0123456789', '1234567890a',
  'a1234567890', 'qwerty123456', '1qaz2wsx3edc', 'zaq12wsxcde3', 'asdfghjkl1', 'zxcvbnm123',
];
const seen = new Set();
const out = [];
for (const raw of readFileSync(src, 'utf8').split(/\r?\n/)) {
  if (out.length >= 10000) break;
  if (!raw || /[\u0000-\u001f\u007f]/.test(raw)) continue;
  const n = len(raw);
  if (n < 10 || n > 128) continue;
  const f = fold(raw);
  if (seen.has(f)) continue;
  seen.add(f); out.push(f);
}
for (const e of EXTRA) { const f = fold(e); if (!seen.has(f)) { seen.add(f); out.push(f); } }
process.stdout.write(out.join('\n') + '\n');
