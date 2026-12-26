// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-26 12:15 PM Johnny Chu - Chu Hoàng Anh] GROW-DOCTOR (LANES §6 growth → R, opensilk-growth ADR-001 bước 3) — dòng lời mời ủng hộ sau `bizcity doctor` đạt sạch.
//   Chỉ màn của dev / IT ở terminal, một lần, tắt hẳn bằng OPENSILK_NO_SUPPORT=1; im khi --json / CI / không TTY / còn warn hay fail.
//   Chỉ là link thường: không gọi mạng, không đăng nhập, không kiểm Star, không đo đếm; không đổi báo cáo, mã thoát hay đầu ra --json.
//   Chữ theo opensilk-growth brand/messaging.json › support.en.short + hide (CLI nói tiếng Anh). Mẫu: bizcity-open-setup ops/preflight (#83).
//   Việc ghi duy nhất: dấu "đã hiện" ở thư mục cấu hình người dùng (ngoài repo, ngoài app); không ghi được thì thôi.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

/** Mọi lời mời Star dẫn về open-silk; "báo lỗi" về repo người đọc đang dùng — ở đây cũng là open-silk (CLI là của lõi). */
export const SUPPORT_REPO = 'hoanganh8389/open-silk';
/** Khoá trong support-seen.json: dùng chung tệp với các sản phẩm khác (preflight của open-setup), mỗi sản phẩm một khoá. */
export const SUPPORT_KEY = `${SUPPORT_REPO}#cli`;
export const SUPPORT_LINES = [
  `Built in the open by the OpenSilk maintainers — star it or report an issue: https://github.com/${SUPPORT_REPO}`,
  '(hide: OPENSILK_NO_SUPPORT=1)',
];

/** Tệp nhớ "đã hiện" ở thư mục cấu hình của người dùng. */
export function supportSeenFile(env = process.env, home = os.homedir()) {
  const base = env.XDG_CONFIG_HOME || env.APPDATA || path.join(home, '.config');
  return path.join(base, 'opensilk', 'support-seen.json');
}

const on = (v) => Boolean(v) && v !== '0' && v !== 'false';
/** Báo cáo doctor đạt sạch: ok, 0 fail, 0 warn (thiếu summary ⇒ không sạch). */
const cleanReport = (rep) => Boolean(rep?.ok) && rep.summary?.fail === 0 && rep.summary?.warn === 0;
/** Người dùng / máy CI đã tắt: OPENSILK_NO_SUPPORT (trừ '0') hoặc CI (trừ 'false' / '0'). */
const optedOut = (env) => (Boolean(env.OPENSILK_NO_SUPPORT) && env.OPENSILK_NO_SUPPORT !== '0') || on(env.CI);

/** Hàm thuần: có in không. Chỉ khi doctor đạt sạch, đầu ra cho người, terminal thật, không CI, không tắt, chưa hiện. */
export function shouldShowSupport({ rep, json, isTTY, env = {}, seen = false }) {
  return cleanReport(rep) && !json && Boolean(isTTY) && !seen && !optedOut(env);
}

/** Lỗi đọc (trừ chưa có tệp) ⇒ coi như đã hiện: không làm phiền, không bao giờ làm hỏng doctor. */
function seenBefore(file, fs) {
  try { return Boolean(JSON.parse(fs.readFileSync(file, 'utf8'))?.[SUPPORT_KEY]); } catch (e) { return e?.code !== 'ENOENT'; }
}
function markSeen(file, fs, now) {
  try {
    let m = {}; try { m = JSON.parse(fs.readFileSync(file, 'utf8')) ?? {}; } catch { /* tệp mới */ }
    m[SUPPORT_KEY] = new Date(now).toISOString();
    fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, JSON.stringify(m, null, 2));
  } catch { /* không ghi được thì thôi */ }
}

/** Trả chuỗi cần in thêm (rỗng = không in). Ghi dấu "đã hiện" khi trả chuỗi. */
export function supportText({ rep, json, isTTY, env = process.env, fs = { readFileSync, writeFileSync, mkdirSync }, file = supportSeenFile(env), now = Date.now() }) {
  if (!shouldShowSupport({ rep, json, isTTY, env })) return '';
  if (seenBefore(file, fs)) return '';
  markSeen(file, fs, now);
  return `\n${SUPPORT_LINES.map((l) => `  ${l}`).join('\n')}\n`;
}
