// [2026-12-02 07:04 PM Johnny Chu - Chu Hoàng Anh] S007-V2-5 — chụp mockup "Thông tin thêm" (docs/ui/mockup-src/truong-mo-rong.html) từng khung #e1…#e4 bằng Edge headless.
//   node packages/web-shell/test/chup/chup-truong-mo-rong.mjs ⇒ docs/ui/mockup-shots/e1…e4-truong-mo-rong-*.png. Không phải test (pnpm test không chạy).
import { copyFileSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const src = path.join(root, 'docs/ui/mockup-src/truong-mo-rong.html');
const out = mkdtempSync(path.join(tmpdir(), 'truong-mo-rong-'));
copyFileSync(path.join(root, 'docs/ui/mockup-src/tokens.css'), path.join(out, 'tokens.css'));
const shots = path.join(root, 'docs/ui/mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
const KHUNG = [['e1', 'e1-truong-mo-rong-form'], ['e2', 'e2-truong-mo-rong-chi-tiet'], ['e3', 'e3-truong-mo-rong-bon-trang-thai'], ['e4', 'e4-truong-mo-rong-dien-thoai']];
let chup = 0;
for (const [id, ten] of KHUNG) {
  // một tệp tạm mỗi khung: chỉ giữ khung đó (headless không giữ :target ổn định khi chụp)
  const html = readFileSync(src, 'utf8').replace(/<section class="fr" id="(e\d)"/g, (m, x) => (x === id ? m : `<section class="fr" hidden id="${x}"`));
  const f = path.join(out, `${id}.html`); writeFileSync(f, html.replace('.fr { width', '.fr[hidden] { display: none; } .fr { width').replace('margin: 24px auto;', 'margin: 0 auto;'));
  if (!edge) continue;
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--user-data-dir=${path.join(out, 'p')}`, '--window-size=1400,900', `--screenshot=${path.join(shots, `${ten}.png`)}`, pathToFileURL(f).href]);
  if (r.status === 0) chup++;
}
console.log(edge ? `ĐẠT: chụp ${chup} / ${KHUNG.length} ảnh vào docs/ui/mockup-shots/e*-truong-mo-rong-*.png` : 'SKIP: không có Edge (đặt EDGE=…)');
