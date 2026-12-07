#!/usr/bin/env node
// [2026-12-06 02:40 AM Johnny Chu - Chu Hoàng Anh] UIF-UI-0 — chụp các khung mockup Hành trình Item bằng Edge headless (cùng cách các mockup khác).
//   node docs/ui/mockup-src/chup-hanh-trinh-item.mjs [j1 j3 …]      # không tham số = chụp hết; EDGE="C:/…/msedge.exe" để đổi Edge
//   Không có Edge ⇒ báo SKIP (không tạo ảnh rỗng).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'mockup-shots');
const edge = process.env.EDGE || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find(existsSync);
if (!edge) { console.log('SKIP: không thấy Edge (đặt EDGE=…)'); process.exit(0); }
const FRAMES = { j0: 'giai-phau', j1: 'tong-quan', j2: 'dong-thoi-gian-serial', j3: 'chuoi-chung-tu', j4: 'chi-tiet-buoc', j5: 'chi-theo-chung-tu', j6: 'bo-loc-url', j7: 'bon-trang-thai-loi', j8: 'loai-phien-ban-ban-do', j9: 'pham-vi-chi-nhanh', j10: 'dien-thoai', j11: 'ky-hieu' };
const H = {"j0":1420,"j1":1420,"j2":1640,"j3":1180,"j4":1340,"j5":1000,"j6":1320,"j7":1180,"j8":1260,"j9":1380,"j10":1100,"j11":1280};
const want = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(FRAMES);
mkdirSync(out, { recursive: true });
for (const id of want) {
  if (!FRAMES[id]) { console.error('khung lạ: ' + id); process.exit(2); }
  const file = path.join(out, `ij${id.slice(1)}-${FRAMES[id]}.png`);
  const url = pathToFileURL(path.join(here, 'hanh-trinh-item.html')).href + '#' + id;
  const r = spawnSync(edge, ['--headless=new', '--disable-gpu', '--hide-scrollbars', `--window-size=1800,${H[id]}`, '--virtual-time-budget=4000', `--screenshot=${file}`, url], { encoding: 'utf8', timeout: 60000 });
  console.log(r.status === 0 && existsSync(file) ? `✔ ${id} → ${path.basename(file)}` : `✗ ${id}: ${r.stderr?.slice(0, 200) || r.status}`);
}
