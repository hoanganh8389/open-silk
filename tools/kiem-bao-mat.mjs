#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-01 12:07 AM Johnny Chu - Chu Hoàng Anh] SEC-1 — máy kiểm bảo mật tĩnh của lõi (chủ duyệt 2026-12-01): chạy trong `pnpm test` mỗi PR; lúc phát hành thêm --phu-thuoc.
// Cùng khuôn kiem-tien: sổ nợ docs/scoreboard/bao-mat.json theo dấu vân (luật | tệp | dòng đã bỏ khoảng trắng) — chỗ CŨ đã biết không chặn, chỗ MỚI chặn.
//   SEC-1.sql-raw        `sql.raw(` — mảnh SQL thô; chỉ được ghép định danh / biểu thức đã khai, không bao giờ giá trị người dùng (dùng tham số `${}` của sql``)
//   SEC-2.eval           `eval(` · `new Function(` · `node:vm` — chạy mã từ chuỗi (không sổ nợ: luôn chặn)
//   SEC-3.html           `dangerouslySetInnerHTML` — chèn HTML thô (XSS)
//   SEC-4.secret         chuỗi giống bí mật (khoá AWS / GitHub / Slack / sk-…, khoá riêng PEM) trong MỌI tệp git theo dõi (không sổ nợ: luôn chặn)
//   SEC-5.query-concat   `.query(` ghép chuỗi bằng `${}` / `+` — SQL ghép tay (không sổ nợ)
//   SEC-6.action-ai      action ghi mở cho MCP (`mcp: true`) mà không khai `ai:` — phải quyết rõ trợ lý được đề xuất hay bị cấm (runAction chặn ai: 'deny')
// Bỏ qua có chủ ý: chú thích `kiem-bao-mat: bỏ qua — <lý do>` trên cùng dòng (SEC-4 không bỏ qua được).
//   node tools/kiem-bao-mat.mjs                in mọi phát hiện + so sổ nợ
//   node tools/kiem-bao-mat.mjs --check        có phát hiện MỚI ⇒ thoát 1 (trong pnpm test)
//   node tools/kiem-bao-mat.mjs --ghi          ghi số đo làm sổ nợ (không ghi khi có chỗ mới trừ khi --cho-phep-tang)
//   node tools/kiem-bao-mat.mjs --phu-thuoc    thêm `pnpm audit --prod --audit-level=high` (cần mạng — dùng lúc phát hành)
//   node tools/kiem-bao-mat.mjs --goc <thư mục> quét thư mục khác (test), không dùng sổ nợ của lõi
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { execSync, spawnSync } from 'node:child_process';
import path from 'node:path';

const here = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const argv = process.argv.slice(2);
const flag = (k) => argv.includes(k);
const gi = argv.indexOf('--goc');
const root = gi >= 0 ? path.resolve(argv[gi + 1]) : here;
const other = root !== here;
const LEDGER = path.join(here, 'docs/scoreboard/bao-mat.json');
const CODE = /\.(ts|tsx|mts|cts|mjs|js|jsx)$/;
const NOT_CODE = /(^|\/)(node_modules|dist|dist-release|build|coverage)(\/|$)|(^|\/)(test|tests|__tests__|fixtures)\/|\.(test|spec)\.[cm]?[jt]sx?$|\.d\.ts$/;
const NOT_SECRET = /(^|\/)(node_modules|dist|dist-release|coverage)(\/|$)|\.(png|jpg|jpeg|gif|webp|ico|pdf|zip|tgz|woff2?)$/i;
const NO_LEDGER = new Set(['SEC-2.eval', 'SEC-4.secret', 'SEC-5.query-concat']);

const FIX = {
  'SEC-1.sql-raw': 'mảnh SQL thô — chỉ ghép định danh / biểu thức ĐÃ KHAI và đã kiểm khuôn; giá trị luôn qua tham số sql`…${v}…`',
  'SEC-2.eval': 'chạy mã từ chuỗi — bỏ; dùng bảng tra / cây điều kiện JSON với toán tử đóng (xem docs/LOI-DA-GAP.md)',
  'SEC-3.html': 'chèn HTML thô — dựng bằng phần tử React; nếu bắt buộc, làm sạch bằng thư viện có danh sách trắng',
  'SEC-4.secret': 'chuỗi giống bí mật trong mã — xoá, xoay (thu hồi) khoá đó, đọc từ biến môi trường / kho bí mật',
  'SEC-5.query-concat': 'SQL ghép tay — dùng sql`…` của Kysely với tham số',
  'SEC-6.action-ai': "action ghi mở cho MCP mà không khai ai — thêm ai: 'propose' (trợ lý chỉ đề xuất) hoặc ai: 'deny'",
};
const SECRET = /(AKIA[0-9A-Z]{16}|ghp_[A-Za-z0-9]{36}|github_pat_[A-Za-z0-9_]{40,}|xox[baprs]-[A-Za-z0-9-]{10,}|\bsk-(live|proj|ant)?-?[A-Za-z0-9]{24,}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/;

function* walk(dir, rel = '') {
  if (!existsSync(dir)) return;
  for (const n of readdirSync(dir)) {
    const p = path.join(dir, n); const r = rel ? `${rel}/${n}` : n;
    if (n === '.git' || n === 'node_modules') continue;
    if (statSync(p).isDirectory()) yield* walk(p, r); else yield r;
  }
}
// [2026-12-05 11:15 PM Johnny Chu - Chu Hoàng Anh] UAR-03 (LOI-DA-GAP L-168) — trước: `git ls-files` chỉ thấy tệp ĐÃ theo dõi ⇒ tệp mới chưa commit lọt qua --check
//   (gặp: packages/testing/src/index.ts báo ĐẠT trước commit, CHẶN sau). Giờ: repo git ⇒ đã theo dõi + chưa theo dõi (bỏ tệp .gitignore); không phải repo git ⇒ duyệt thư mục.
const isGit = (dir) => existsSync(path.join(dir, '.git'));
const files = () => (isGit(root)
  ? execSync('git ls-files --cached --others --exclude-standard', { cwd: root, encoding: 'utf8' }).trim().split('\n').filter((f) => f && existsSync(path.join(root, f)))
  : [...walk(root)]);

export function scan() {
  const out = [];
  const hit = (rule, file, line, raw) => out.push({ rule, file, line, code: raw.trim().slice(0, 140), fp: `${rule}|${file}|${raw.replace(/\s+/g, '')}` });
  for (const f of files()) {
    const abs = path.join(root, f);
    if (!existsSync(abs) || statSync(abs).isDirectory()) continue;
    const isCode = CODE.test(f) && /(^|\/)packages\/[^/]+\/src\//.test(f) && !NOT_CODE.test(f);
    const scanSecret = !NOT_SECRET.test(f) && statSync(abs).size < 2_000_000;
    if (!isCode && !scanSecret) continue;
    const text = readFileSync(abs, 'utf8');
    const lines = text.split('\n');
    lines.forEach((raw, i) => {
      if (scanSecret && SECRET.test(raw)) hit('SEC-4.secret', f, i + 1, raw.replace(SECRET, '<đã che>'));
      if (!isCode) return;
      if (/^\s*(\/\/|\*|\/\*)/.test(raw) || /kiem-bao-mat:\s*bỏ qua\s*—\s*\S/.test(raw)) return;
      const code = raw.replace(/\/\/.*$/, '');
      if (/\bsql\.raw\(/.test(code)) hit('SEC-1.sql-raw', f, i + 1, raw);
      if (/(^|[^.\w])eval\(|\bnew Function\(|['"]node:vm['"]/.test(code)) hit('SEC-2.eval', f, i + 1, raw);
      if (/dangerouslySetInnerHTML/.test(code)) hit('SEC-3.html', f, i + 1, raw);
      if (/\.query\(\s*`[^`]*\$\{|\.query\(\s*['"][^'"]*['"]\s*\+/.test(code)) hit('SEC-5.query-concat', f, i + 1, raw);
    });
    // SEC-6: khối defineAction ghi mở MCP mà không khai ai
    if (isCode) {
      for (const m of text.matchAll(/defineAction\(\{[\s\S]*?async handler/g)) {
        const b = m[0];
        if (/effect:\s*'write'/.test(b) && /mcp:\s*true/.test(b) && !/\bai:\s*'/.test(b) && !/kiem-bao-mat:\s*bỏ qua\s*—\s*\S/.test(b)) {
          const line = text.slice(0, m.index).split('\n').length;
          const id = /id:\s*([`'][^`']+[`'])/.exec(b)?.[1] ?? `dòng ${line}`;
          hit('SEC-6.action-ai', f, line, `defineAction ${id}`);
        }
      }
    }
  }
  return out;
}

const print = (f, tag = '✗') => console.log(`${f.rule} ${tag} ${f.file}:${f.line} ${f.code} — ${FIX[f.rule]}`);
const found = scan();
if (other) {
  for (const f of found) print(f);
  console.log(`kiem-bao-mat: ${root} — ${found.length} phát hiện (quét thư mục khác, không dùng sổ nợ)`);
  process.exit(flag('--check') && found.length ? 1 : 0);
}
const ledger = existsSync(LEDGER) ? JSON.parse(readFileSync(LEDGER, 'utf8')) : { debts: [] };
const known = new Set(ledger.debts.map((d) => d.fp));
const fresh = found.filter((f) => NO_LEDGER.has(f.rule) || !known.has(f.fp));
const now = new Set(found.map((f) => f.fp));
const paid = ledger.debts.filter((d) => !now.has(d.fp));
if (flag('--ghi')) {
  const blocking = found.filter((f) => NO_LEDGER.has(f.rule));
  if (blocking.length) { for (const f of blocking) print(f, '✗ CHẶN'); console.error('\nKHÔNG GHI: luật không có sổ nợ (SEC-2 / SEC-4 / SEC-5) — sửa trước'); process.exit(1); }
  if (fresh.length && !flag('--cho-phep-tang')) { for (const f of fresh) print(f, '✗ MỚI'); console.error(`\nKHÔNG GHI: ${fresh.length} phát hiện mới — sửa trước, hoặc --cho-phep-tang nếu chủ đã duyệt`); process.exit(1); }
  writeFileSync(LEDGER, JSON.stringify({
    $comment: '[2026-12-01 12:07 AM Johnny Chu - Chu Hoàng Anh] SEC-1 — sổ nợ bảo mật tĩnh của lõi (tools/kiem-bao-mat.mjs): chỗ đã biết, CHỈ ĐƯỢC GIẢM. Sinh bằng --ghi.',
    debts: found.map((f) => ({ rule: f.rule, file: f.file, line: f.line, fp: f.fp })).sort((a, b) => a.fp.localeCompare(b.fp)),
  }, null, 2) + '\n');
  console.log(`kiem-bao-mat: ghi sổ nợ ${found.length} mục → ${path.relative(here, LEDGER)}`);
  process.exit(0);
}
for (const f of fresh) print(f, '✗ MỚI');
for (const d of paid) console.log(`  ↓ đã sửa: ${d.rule} ${d.file}:${d.line} (chạy --ghi để bỏ khỏi sổ nợ)`);
let depFail = false;
if (flag('--phu-thuoc')) {
  const r = spawnSync('pnpm audit --prod --audit-level=high', { cwd: here, encoding: 'utf8', shell: true }); // một chuỗi hằng: không ghép tham số vào shell (DEP0190)
  console.log((r.stdout || r.stderr || '').trim().split('\n').slice(-6).join('\n'));
  depFail = r.status !== 0;
  console.log(`phụ thuộc (pnpm audit --prod, mức high): ${depFail ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
}
const byRule = Object.fromEntries(Object.keys(FIX).map((k) => [k, found.filter((f) => f.rule === k).length]));
console.log(`kiem-bao-mat: ${found.length} phát hiện (${Object.entries(byRule).filter(([, n]) => n).map(([k, n]) => `${k} ${n}`).join(' · ') || 'không'}) · sổ nợ ${ledger.debts.length} · mới ${fresh.length} — ${fresh.length || depFail ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
if ((flag('--check') && fresh.length) || depFail) process.exit(1);
