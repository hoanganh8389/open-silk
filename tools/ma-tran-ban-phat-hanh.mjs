#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-05 07:12 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 11 (Trust T04 + A04, lane T — chủ chỉ đạo 2026-12-05) — MA TRẬN app × bản lõi ĐÃ PHÁT HÀNH.
/**
 * Mỗi ô = một app chạy trên một bản lõi đã phát hành. Nguồn: docs/trust/ma-tran-ung-dung.json (apps) × N thẻ v* mới nhất (+ thẻ khai thêm).
 *   mode 'a04'  ⇒ chạy tools/app-tren-ban-phat-hanh.mjs --app <dir> --ref <thẻ> (test của app trên lõi phát hành)
 *   mode 'ngoai' ⇒ repo ngoài chưa chạy được trên lõi khác (UAR-05) ⇒ ô SKIPPED (không tính đạt, nói rõ vì sao)
 * Ô trượt ở bản MỚI NHẤT ⇒ thoát 1. Ô trượt ở bản cũ hơn chỉ báo (app có thể đã bỏ hỗ trợ bản cũ — phải ghi rõ ở manifest sau này).
 *   node tools/ma-tran-ban-phat-hanh.mjs [--n 2] [--json <tệp>]   (cần TEST_DATABASE_URL cho mode a04)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Thẻ phát hành: N mới nhất (sắp theo ngày tạo giảm dần) + thẻ khai thêm, không trùng. */
export const pickCores = (tagsNewestFirst, n, extra = []) => [...new Set([...tagsNewestFirst.slice(0, n), ...extra])];

/** Từ kết quả công cụ A04 (mã thoát + chữ in ra) sang một ô. */
export function cellOfA04(code, out) {
  const m = /(\d+) tệp · (\d+) qua · (\d+) trượt · (\d+) bỏ qua/.exec(out);
  const detail = m ? `${m[2]} qua · ${m[3]} trượt · ${m[4]} bỏ qua` : (out.trim().split(/\r?\n/).filter(Boolean).pop() ?? '').slice(0, 120);
  return { status: code === 0 && /KẾT LUẬN: ĐẠT/.test(out) ? 'PASS' : 'FAIL', detail };
}

/** Ma trận ⇒ { ok, fails[], rows[] }. cores[0] là bản mới nhất; ô FAIL ở đó làm cả ma trận trượt. */
export function summarize(apps, cores, cells) {
  const fails = [], warns = [];
  for (const a of apps) for (let i = 0; i < cores.length; i++) {
    const c = cells[`${a.id}@${cores[i]}`];
    if (c?.status === 'FAIL') (i === 0 ? fails : warns).push(`${a.id}@${cores[i]}`);
  }
  return { ok: !fails.length, fails, warns };
}

export function render(apps, cores, cells) {
  const sym = { PASS: '✓', FAIL: '✗', SKIPPED: '–' };
  const L = [`| app \\ lõi | ${cores.join(' | ')} |`, `|---|${cores.map(() => '---').join('|')}|`];
  for (const a of apps) L.push(`| ${a.id} | ${cores.map((k) => { const c = cells[`${a.id}@${k}`]; return c ? `${sym[c.status]} ${c.status}${c.detail ? ` (${c.detail})` : ''}` : '?'; }).join(' | ')} |`);
  return L.join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
  const reg = JSON.parse(readFileSync(path.join(ROOT, 'docs/trust/ma-tran-ung-dung.json'), 'utf8'));
  const tags = spawnSync('git', ['tag', '--list', 'v*', '--sort=-creatordate'], { cwd: ROOT, encoding: 'utf8' }).stdout.split(/\r?\n/).filter(Boolean);
  const cores = pickCores(tags, Number(arg('n', reg.cores.latest)), reg.cores.them);
  if (!cores.length) { console.log('Không có thẻ phát hành v* — KẾT LUẬN: KHÔNG ĐẠT'); process.exit(1); }
  const cells = {};
  for (const a of reg.apps) for (const k of cores) {
    if (a.mode === 'a04') {
      const r = spawnSync(process.execPath, [path.join(ROOT, 'tools/app-tren-ban-phat-hanh.mjs'), '--app', a.dir, '--ref', k], { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
      cells[`${a.id}@${k}`] = cellOfA04(r.status, `${r.stdout}${r.stderr}`);
    } else cells[`${a.id}@${k}`] = { status: 'SKIPPED', detail: a.ghi_chu ?? 'repo ngoài chưa chạy được trên lõi khác' };
    console.log(`  ${a.id} @ ${k}: ${cells[`${a.id}@${k}`].status}`);
  }
  console.log('\n' + render(reg.apps, cores, cells));
  const s = summarize(reg.apps, cores, cells);
  const skipped = Object.values(cells).filter((c) => c.status === 'SKIPPED').length;
  for (const w of s.warns) console.log(`  ~ ${w} trượt (bản cũ hơn — chỉ báo)`);
  console.log(`ma-tran-ban-phat-hanh: ${reg.apps.length} app × ${cores.length} bản lõi · ${skipped} ô SKIPPED (không tính đạt) · trượt ở bản mới nhất ${s.fails.length}`);
  console.log(`KẾT LUẬN: ${s.ok ? 'ĐẠT' : 'KHÔNG ĐẠT'}${skipped ? ' (còn ô SKIPPED)' : ''}`);
  if (process.argv.includes('--json')) writeFileSync(path.resolve(arg('json')), JSON.stringify({ cores, cells, ...s }, null, 2) + '\n');
  process.exitCode = s.ok ? 0 : 1;
}
