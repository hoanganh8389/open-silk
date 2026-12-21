// @bizcity-layer P testing
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-12 01:07 AM Johnny Chu - Chu Hoàng Anh] META-2 (bizcity-platform LCL-META) — TSDoc tiếng Anh cho API công khai còn thiếu mô tả + thẻ @bizcity-role (+ nhãn lớp); chỉ chú thích, không đổi hành vi (K0)
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 · EL-AT-10 (ADR-0016 D8) — lọc trước khi ghi: lệnh và báo cáo gốc (JUnit, nhật ký đầu ra) không mang
//   DSN có mật khẩu, phép gán bí mật, JWT, đường dẫn máy hay tên máy. Đường dẫn trong repo đổi thành tương đối ("."), thư mục nhà thành "~".
//   Cùng danh sách dấu hiệu với R-VR-9 (LEAKS) — sau khi lọc, LEAKS không được khớp nữa (test el-ghi ⑦ kiểm điều này).
import { homedir, hostname } from 'node:os';

/**
 * Options for redaction: directories, host names and home directory to strip from recorded text.
 * @bizcity-role TST CTR
 */
export interface RedactOptions {
  /** Thư mục tuyệt đối được đổi thành "." (repo, thư mục chạy). Thư mục dài hơn được thay trước. */
  roots?: string[];
  /** Mặc định: tên máy hiện tại. */
  hostnames?: string[];
  /** Mặc định: thư mục nhà của người dùng hiện tại. */
  home?: string | null;
}

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Mọi cách một đường dẫn tuyệt đối có thể hiện ra: \ hoặc /, URL file:///, chữ ổ đĩa hoa / thường. */
function pathForms(p: string): RegExp | null {
  const norm = p.replace(/[\\/]+$/, '');
  if (norm.length < 3) return null; // không thay "/" hay "C:" (nuốt cả văn bản)
  const parts = norm.split(/[\\/]+/).map(esc);
  const body = parts.join('[\\\\/]+');
  return new RegExp(`(?:file:\\/\\/\\/?)?${body}(?=[\\\\/"'\\s<>):,;]|$)`, 'gi');
}

/**
 * Lọc một đoạn văn bản (lệnh, báo cáo, nhật ký).
 * @bizcity-role TST
 */
export function redactText(text: string, opt: RedactOptions = {}): string {
  let out = text;
  const roots = [...(opt.roots ?? [])].sort((a, b) => b.length - a.length);
  for (const r of roots) { const re = pathForms(r); if (re) out = out.replace(re, '.'); }
  const home = opt.home === undefined ? homedir() : opt.home;
  if (home) { const re = pathForms(home); if (re) out = out.replace(re, '~'); }
  for (const h of opt.hostnames ?? [hostname()]) if (h && h.length >= 3) out = out.replace(new RegExp(`\\b${esc(h)}\\b`, 'gi'), '<host>');
  // chuỗi thay KHÔNG được còn hình bí mật (user:pass@, TÊN=giá trị) — R-VR-9 chặn cả hình đó khi chốt
  out = out.replace(/([a-z][a-z0-9+.-]*:\/\/)([^\s/:@]+):([^\s/@]+)@/gi, '$1<redacted>@');
  out = out.replace(/\b([A-Z0-9_]*(?:TOKEN|SECRET|PASSWORD|PASSWD|API_KEY|PRIVATE_KEY|ACCESS_KEY)[A-Z0-9_]*)=("[^"]*"|'[^']*'|\S+)/gi, '<redacted:$1>');
  out = out.replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g, '<jwt>');
  // đường dẫn máy còn sót (ngoài repo và nhà): file:///X:/…, X:\…, /home/…
  // [2026-12-21 09:15 PM Johnny Chu - Chu Hoàng Anh] L-224 — giữ TÊN tệp test (thư mục vẫn bị che): mất tên thì mọi ca ngoài repo thành cùng một tệp "<path>" và phép so theo ca lẫn vào nhau
  const hide = (p: string): string => { const n = p.split(/[\\/]/).pop() ?? ''; return /^[\w.-]+\.(test|spec)\.[cm]?[jt]sx?$/.test(n) ? `<path>/${n}` : '<path>'; };
  out = out.replace(/file:\/\/\/?[A-Za-z]:[\\/][^\s"'<>)]*/g, hide);
  out = out.replace(/(^|[\s"'=(])([A-Za-z]:[\\/][^\s"'<>)]*)/gm, (_, a: string, p: string) => a + hide(p));
  out = out.replace(/(^|[\s"'=(])(\/(?:home|Users|root|var\/folders|tmp)\/[^\s"'<>)]*)/gm, (_, a: string, p: string) => a + hide(p));
  return out;
}

/**
 * Lọc một lệnh (argv): mỗi phần tử lọc riêng, cắt ở 400 ký tự, tối đa 60 phần tử (khuôn recipe.command).
 * @bizcity-role TST
 */
export function redactCommand(argv: string[], opt: RedactOptions = {}): string[] {
  const out = argv.slice(0, 60).map((a) => { const r = redactText(a, opt); return r.length > 400 ? `${r.slice(0, 399)}…` : r; });
  return out.length ? out : ['<empty>'];
}
