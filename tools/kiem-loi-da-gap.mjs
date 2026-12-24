#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-03 07:40 PM Johnny Chu - Chu Hoàng Anh] LOI-DA-GAP — máy kiểm + báo cáo phân loại sổ lỗi (docs/LOI-DA-GAP.md § Phân loại và mức học).
// Mỗi dòng L-xx có cột "Loại" = `<GỐC> · P<n>`: GỐC là loại nguyên nhân (bộ mã đóng bên dưới), P là mức phòng — và P KHÔNG ĐƯỢC vượt bằng chứng ghi trong dòng
// (P2 cần tên tệp test / mô hình / self-check; P3 cần máy kiểm `kiem-*` chạy --check; P4 cần ghi "**thiết kế loại bỏ**" kèm bằng chứng P3).
//   node tools/kiem-loi-da-gap.mjs                 báo cáo: bảng GỐC × P, chuỗi lặp, mức trưởng thành M1–M5
//   node tools/kiem-loi-da-gap.mjs --check         sai khuôn, hoặc dòng "đã sửa" MỚI mà chưa có test (P1) ⇒ thoát 1
//   node tools/kiem-loi-da-gap.mjs --ghi           ghi sổ nợ "đã sửa nhưng chưa có test" (chỉ được giảm; tăng cần --cho-phep-tang)
//   node tools/kiem-loi-da-gap.mjs --tep <md> --no <json>   kiểm tệp khác (test)
//   node tools/kiem-loi-da-gap.mjs --silk [trust.<tên>]   bài học của một Trust Silk; không nêu mã ⇒ mọi sợi có bài học
//   node tools/kiem-loi-da-gap.mjs --tang-truong [--tu D --den D] [--ghi-lich-su]   tăng trưởng hằng ngày (docs/trust/failure-ledger-growth.jsonl)
//   node tools/kiem-loi-da-gap.mjs --json --kho <repo>=<thư mục> --so-bang-chung <repo>=<sổ>   biên nhận xuyên repo
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { silkRefs } from './stability-silk.mjs';

export const GOC = {
  HD: 'Hợp đồng lệch — hai bên hiểu khác API, kiểu, tên, khuôn, quy ước',
  CU: 'Trạng thái cũ — đệm, dist, node_modules, cổng, CSDL thử, mốc so còn giá trị cũ',
  QB: 'Quyền và bảo mật — quyền, xác thực, ranh giới đơn vị, lộ dữ liệu',
  DL: 'Dữ liệu và lược đồ — migration, thứ tự cài, seed, dữ liệu thử thiếu',
  SO: 'Số và tiền — số lớn, chữ số lẻ, làm tròn, tổng',
  TG: 'Thời gian và đồng thời — thứ tự, hết giờ, giao thức nhiều bên, đồng hồ, ngày',
  GD: 'Giao diện — trình bày, bố cục, luồng thao tác',
  KG: 'Kiểm giả — test / bằng chứng không chạm đường thật, kết luận trước khi kiểm',
  QT: 'Quy trình và công cụ — lane, merge, tài liệu lệch, shell, công cụ sửa tệp',
};
export const MUC = {
  0: 'P0 chưa phòng — mới ghi nhận (mở / đường vòng)',
  1: 'P1 luật chữ — người phải nhớ',
  2: 'P2 test hồi quy — chặn đúng ca (tên tệp test / mô hình / self-check)',
  3: 'P3 máy kiểm — chặn cả loại, chạy --check',
  4: 'P4 thiết kế loại bỏ — lỗi không viết ra được nữa',
};
const STATUS = /^\**\s*(mở|đường vòng|đã sửa|luật)(?!\p{L})/iu; // \b của JS không nhận chữ có dấu ("mở") — L-132
const EV3 = /\bkiem-[a-z-]+(?:\.mjs)?\b[^|]*?--check|tools\/kiem-[a-z-]+\.mjs/;
// Keep evidence grading, lookup and application coverage on the same suffix list.
const TEST_SUFFIX = /\.(?:test|spec)\.(?:mjs|tsx?)/.source;
const REF_SUFFIX = '(?:' + TEST_SUFFIX + '|' + /\.model\.mjs|\.selfcheck\.js|\.vectors?\.json/.source + ')';
const REF_END = /(?![\w.-])/.source;
const EV2 = new RegExp(/[\w./-]+/.source + REF_SUFFIX + REF_END + '|' + /\.tla\b/.source);
const REF_FILE = new RegExp(REF_SUFFIX + '$');
// [2026-12-20 09:30 PM Johnny Chu - Chu Hoàng Anh] FL-XR — tham chiếu sang repo khác viết `<tên repo>:<đường dẫn từ gốc repo đó>`; repo phải được khai rõ (`--kho`), không dò theo tên ở repo khác.
const REPO_PREFIX = '(?:(?:open|opensilk|bizcity)-[a-z0-9-]+:)?';
const splitRef = (n) => { const i = n.indexOf(':'); return i < 0 ? { repo: null, file: n } : { repo: n.slice(0, i), file: n.slice(i + 1) }; };
const escapes = (file) => file.startsWith('/') || /^[A-Za-z]:/.test(file) || file.split('/').includes('..');
const baseName = (n) => splitRef(n).file.split('/').pop();
const refsIn = (text, suffix = REF_SUFFIX) => [...new Set(text.match(
  new RegExp(REPO_PREFIX + /(?:[\w.@-]+\/)*[\w.-]+/.source + suffix + REF_END, 'g')) ?? [])];
const EV4 = /\*\*thiết kế loại bỏ\*\*/;
const REPEAT = /(?:lặp(?: lại)?|như|giống)\s+(L-\d+)/gi;

/** Mức phòng cao nhất mà chữ trong dòng chứng minh được. */
export function evidenceLevel(text) {
  if (EV3.test(text)) return EV4.test(text) ? 4 : 3;
  if (EV2.test(text)) return 2;
  return 1;
}
/** Trạng thái chuẩn của ô cuối. */
export function statusOf(cell) {
  const m = STATUS.exec(cell.replace(/<!--.*?-->/g, '').trim());
  return m ? m[1].toLowerCase() : null;
}
/** Mức phòng đúng theo trạng thái + bằng chứng (dùng để gợi ý / gán lần đầu). */
export function levelFor(status, ev) {
  if (status === 'mở') return 0;
  if (status === 'đường vòng') return Math.min(ev, 1);
  return ev;
}

const split = (line) => line.replace(/\\\|/g, '\u0001').split('|').slice(1, -1).map((x) => x.replace(/\u0001/g, '\\|').trim());

/** Đọc mọi bảng có cột "Mã" ⇒ dòng L-xx kèm cột theo TÊN. */
export function parse(md) {
  const lines = md.split('\n'); const rows = []; let head = null; let sec = '';
  lines.forEach((line, i) => {
    const s = /^## (.+)/.exec(line); if (s) { sec = s[1].trim(); head = null; }
    if (/^\| Mã \|/.test(line)) { head = split(line); return; }
    if (!head || !/^\| L-\d+/.test(line)) return;
    const c = split(line); const get = (name) => c[head.indexOf(name)] ?? '';
    const id = /L-\d+/.exec(c[0])[0];
    rows.push({ id, line: i + 1, sec, head, cells: c, loai: head.includes('Loại') ? get('Loại') : null,
      trieuChung: get('Triệu chứng'), nguyenNhan: get('Nguyên nhân'), trangThai: c[c.length - 1], text: c.slice(1).join(' | ') });
  });
  return rows;
}

/** Lỗi khuôn + dòng "đã sửa" chưa có test. */
export function check(rows) {
  const errors = []; const seen = new Map(); const fixedNoTest = [];
  for (const r of rows) {
    const where = `${r.id} (dòng ${r.line})`;
    if (seen.has(r.id)) errors.push(`${where}: mã trùng với dòng ${seen.get(r.id)} — Cách sửa: dùng mã tiếp theo chưa có`);
    seen.set(r.id, r.line);
    // [2026-12-19 05:18 PM Johnny Chu - Chu Hoàng Anh] L-215 — dòng ÍT ô hơn tiêu đề hoặc có ô trống (dấu | trong mã chưa thoát, gộp hai cột vào một) ⇒ mất ô ⇒ lỗi khuôn;
    //   trước đây chỉ test TE-AT-29 bắt.
    // [2026-12-19 05:33 PM Johnny Chu - Chu Hoàng Anh] L-215 — bảng D đã đủ 7 cột ⇒ dòng NHIỀU ô hơn tiêu đề cũng là lỗi khuôn (hết nợ)
    if (r.cells.length !== r.head.length || r.cells.some((x) => !x)) errors.push(`${where}: ${r.cells.length} ô, bảng có ${r.head.length} cột${r.cells.some((x) => !x) ? ', có ô trống' : ''} — Cách sửa: mỗi cột một ô không trống; dấu | trong mã viết \\|`);
    const st = statusOf(r.trangThai);
    if (!st) errors.push(`${where}: trạng thái "${r.trangThai.slice(0, 30)}" — Cách sửa: mở đầu bằng mở · đường vòng · đã sửa · luật`);
    if (r.loai === null) { errors.push(`${where}: bảng thiếu cột "Loại"`); continue; }
    const m = /^([A-Z]{2}) · P([0-4])$/.exec(r.loai);
    if (!m || !GOC[m[1]]) { errors.push(`${where}: Loại "${r.loai}" — Cách sửa: ghi "<GỐC> · P<n>", GỐC ∈ ${Object.keys(GOC).join(' ')}`); continue; }
    const p = Number(m[2]); const ev = evidenceLevel(r.text);
    if (p > ev) errors.push(`${where}: ${r.loai} vượt bằng chứng (P${ev}) — Cách sửa: ghi tên tệp test (P2) / máy kiểm --check (P3) vào cột Cách phòng, hoặc hạ P`);
    if (st === 'mở' && p > 0) errors.push(`${where}: trạng thái mở mà ${r.loai} — Cách sửa: mở ⇒ P0`);
    if (st === 'đường vòng' && p > 1) errors.push(`${where}: đường vòng mà ${r.loai} — Cách sửa: đường vòng ⇒ P0 hoặc P1`);
    if ((st === 'đã sửa' || st === 'luật') && p === 0) errors.push(`${where}: ${st} mà P0 — Cách sửa: ≥ P1`);
    if (st === 'đã sửa' && p < 2) fixedNoTest.push(r.id);
    Object.assign(r, { goc: m[1], p, st });
  }
  return { errors, fixedNoTest };
}

/** Chuỗi lặp: dòng ghi "lặp / như / giống L-xx". */
export function repeats(rows) {
  const out = [];
  for (const r of rows) for (const m of `${r.trieuChung} ${r.nguyenNhan}`.matchAll(REPEAT)) if (m[1] !== r.id) out.push([m[1], r.id]);
  return out;
}

/** Mức trưởng thành của cả sổ: bậc cao nhất mà mọi bậc dưới đều đạt. */
export function maturity(rows) {
  const n = rows.length; const fixed = rows.filter((r) => r.st === 'đã sửa');
  const known = rows.filter((r) => !/chưa rõ|chưa chứng minh/i.test(r.nguyenNhan)).length;
  const big = Object.keys(GOC).filter((g) => rows.filter((r) => r.goc === g).length >= 3);
  const noMachine = big.filter((g) => !rows.some((r) => r.goc === g && r.p >= 3));
  const rep = repeats(rows); const byId = Object.fromEntries(rows.map((r) => [r.id, r]));
  const weakRepeat = rep.filter(([, later]) => (byId[later]?.p ?? 0) < 2);
  const steps = [
    ['M1 Ghi nhận', n > 0 && rows.every((r) => r.trieuChung), `${n} dòng có triệu chứng`],
    ['M2 Hiểu gốc', known / n >= 0.9, `${known}/${n} dòng có nguyên nhân đã chứng minh (cần ≥ 90%)`],
    ['M3 Chặn tái phát bằng test', fixed.length > 0 && fixed.filter((r) => r.p >= 2).length / fixed.length >= 0.8, `${fixed.filter((r) => r.p >= 2).length}/${fixed.length} dòng "đã sửa" có test (cần ≥ 80%)`],
    ['M4 Chặn theo loại bằng máy', noMachine.length === 0, noMachine.length ? `loại chưa có máy kiểm: ${noMachine.join(' ')}` : 'mọi loại ≥ 3 dòng có máy kiểm'],
    ['M5 Học theo loại', weakRepeat.length === 0, weakRepeat.length ? `${weakRepeat.length} lần lặp mà lần sau vẫn < P2: ${weakRepeat.map(([a, b]) => `${a}→${b}`).join(' ')}` : 'lỗi lặp đều đã nâng lên ≥ P2'],
  ];
  let level = 0; for (const [, ok] of steps) { if (!ok) break; level++; }
  return { level, steps };
}

export function report(rows) {
  const gocs = Object.keys(GOC); const out = [];
  out.push(`Sổ lỗi: ${rows.length} dòng`, '', `| GỐC | ${[0, 1, 2, 3, 4].map((p) => `P${p}`).join(' | ')} | Tổng | ≤ P1 |`, `|---|${'---|'.repeat(7)}`);
  for (const g of gocs) {
    const rs = rows.filter((r) => r.goc === g); if (!rs.length) continue;
    const cnt = [0, 1, 2, 3, 4].map((p) => rs.filter((r) => r.p === p).length);
    out.push(`| ${g} ${GOC[g].split(' — ')[0]} | ${cnt.join(' | ')} | ${rs.length} | ${Math.round((100 * (cnt[0] + cnt[1])) / rs.length)}% |`);
  }
  const all = [0, 1, 2, 3, 4].map((p) => rows.filter((r) => r.p === p).length);
  out.push(`| **Tổng** | ${all.join(' | ')} | ${rows.length} | ${Math.round((100 * (all[0] + all[1])) / rows.length)}% |`, '');
  const rep = repeats(rows); if (rep.length) out.push(`Lặp lại: ${rep.map(([a, b]) => `${a}→${b}`).join(' · ')}`, '');
  const m = maturity(rows);
  out.push(`Mức trưởng thành: M${m.level}`, ...m.steps.map(([k, ok, why]) => `  ${ok ? '✓' : '✗'} ${k} — ${why}`));
  return out.join('\n');
}

// [2026-12-03 09:08 PM Johnny Chu - Chu Hoàng Anh] TE-1 / TE-5 (Trust Engine — Engineering Memory, TE-AT-29 / TE-AT-30) — sổ Markdown VẪN là nguồn chính;
//   đây là bản ghi tri thức có cấu trúc SINH từ sổ (không nhập tay lần hai) + tìm kiếm tất định. Mã có tiền tố phạm vi (core.L-119) để mã cũ trùng nhóm không lẫn.
//   Vòng đời suy ra từ bằng chứng trong dòng, không từ lời khen: VERIFIED chỉ khi "đã sửa" + có test / máy kiểm (P ≥ 2).
const SCOPE = { A: 'core', B: 'web-shell', C: 'open-cake', D: 'process', E: 'app-migration' };
const plain = (s) => s.replace(/<!--.*?-->/g, '').replace(/\s+/g, ' ').trim();
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
/** Vòng đời tri thức (đặc tả Trust Engine §10.4), suy từ trạng thái + mức phòng + nguyên nhân. */
export function lifecycleOf(r) {
  if (r.st === 'đã sửa') return r.p >= 2 ? 'VERIFIED' : 'REVIEWED';
  if (r.st === 'luật') return r.p >= 2 ? 'VERIFIED' : 'REVIEWED';
  return /chưa rõ|chưa chứng minh/i.test(r.nguyenNhan) ? 'CANDIDATE' : 'TRIAGED';
}
/** Bản ghi tri thức của mọi dòng (gọi sau check()). Mỗi trường lấy THẲNG từ ô của sổ — kiểm round-trip ở test. */
// [2026-12-06 02:30 PM Johnny Chu - Chu Hoàng Anh] FL-01/02 — Failure Ledger: id liên repo `open-silk:L-xxx` + alias; `lifecycle` GIỮ NGUYÊN làm `legacyLifecycle` (heuristic chữ + mức P);
//   `learningState` mới: `verified` CHỈ khi có biên nhận chạy (PASS, commit, runId, đường dẫn đầy đủ khớp test do dòng nêu ở cột Cách phòng); không có ⇒ `candidate` (không tự VERIFIED từ regex).
//   Test nêu theo tên: tra ra đường dẫn đầy đủ — 0 đường = `missing`, > 1 = `ambiguous` (không nhận làm bằng chứng). Nguyên nhân gốc không bao giờ tự `confirmed` từ văn xuôi.
export const REPO = 'open-silk';
/**
 * Bộ tra từ chỉ mục: tên trần ⇒ mọi tệp trùng tên; đường dẫn có thư mục ⇒ đúng tệp đó (khớp đuôi), 0 hoặc 1 kết quả.
 * `repo:đường/dẫn` tra trong `repos[repo]` theo đường dẫn CHÍNH XÁC; repo chưa khai ⇒ `null` (chưa truy cập được).
 */
export function resolverFor(idx, repos = {}) {
  return (n) => {
    const { repo, file } = splitRef(n);
    if (escapes(file)) return [];
    const from = repo === null || repo === REPO ? idx : Object.hasOwn(repos, repo) ? repos[repo] : null;
    if (!from) return null;
    const all = from.get(file.split('/').pop()) ?? [];
    if (repo !== null) return all.filter((x) => x === file);
    return file.includes('/') ? all.filter((x) => x === file || x.endsWith('/' + file)) : all;
  };
}
/** Chỉ mục tên test → mọi đường dẫn (tương đối gốc repo, dấu `/`), sắp xếp để dựng lại cho cùng kết quả. */
export function indexTests(root) {
  const idx = new Map();
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) {
    if (['node_modules', 'dist', '.git'].includes(e.name)) continue; const p = path.join(d, e.name);
    if (e.isDirectory()) walk(p); else if (REF_FILE.test(e.name)) {
      const rel = path.relative(root, p).split(path.sep).join('/'); idx.set(e.name, [...(idx.get(e.name) ?? []), rel].sort());
    } } };
  walk(root); return idx;
}
const ROOT_UNKNOWN = /chưa rõ|chưa chứng minh/i;
// [2026-12-21 11:40 AM Johnny Chu - Chu Hoàng Anh] FL-CASE — bảo vệ cấp ca: biên nhận vẫn là cấp TỆP (junit không có mã ca), nên đánh dấu thêm khi tệp chứa ca KHÔNG bảo vệ thật.
//   (1) tên ca tự khai "đang lỗi": [lỗ còn] / [đang lỗi] / (đang lỗi) — ca ghi hiện trạng sai, PASS của nó không chứng minh phòng được lỗi;
//   (2) `it.fails` / `test.fails` trong mã tệp test ở đúng commit đo — vitest báo PASS khi ca lỗi như kỳ vọng.
//   Chỉ thêm trường; không đổi `verified` cấp tệp (chỉ số cũ giữ nguyên, so sánh được qua các ngày).
export const CASE_GUARD_VERSION = 'fl-case-guard@1';
const OPEN_CASE_NAME = /\[(?:lỗ còn|đang lỗi)\]|\((?:lỗ còn|đang lỗi)\)/i;
const EXPECTED_FAIL_CALL = /(?<![\w$.])(?:it|test)\.fails\s*\(/;
/** `names` = tên các ca của tệp trong lượt đo; `source` = mã tệp test ở commit đo (hoặc null). Trả mã bảo vệ hoặc null. */
export function caseGuardOf(names = [], source = null) {
  if (names.some((n) => OPEN_CASE_NAME.test(n))) return 'known-open-case';
  if (typeof source === 'string' && source.split('\n').some((l) => !/^\s*(?:\/\/|\*|\/\*)/.test(l) && EXPECTED_FAIL_CALL.test(l))) return 'expected-fail';
  return null;
}
/** Chỉ số cấp ca (cách tính `fl-case-guard@1`): verified cấp tệp VÀ không có ca không-bảo-vệ trong tệp. Song song với chỉ số cũ, không thay. */
export function caseLevelVerified(recs) {
  const fixed = recs.filter((r) => r.status === 'đã sửa' || r.status === 'luật');
  const ok = fixed.filter((r) => r.learningState === 'verified' && !r.caseGuard);
  return { numerator: ok.length, denominator: fixed.length, fileLevelOnly: fixed.filter((r) => r.learningState === 'verified' && r.caseGuard).map((r) => r.legacyId), method: CASE_GUARD_VERSION };
}
/** Trạng thái học (Canon FL §4) từ bằng chứng thật, không từ chữ. */
export function learningStateOf(rec, receipts = []) {
  const mine = receipts.filter((x) => x.failureId === rec.failureId);
  const usable = (x) => x.commit && x.runId && !x.dirty && !x.stale;
  const allFound = rec.testRefs.length > 0 && rec.testRefs.every((t) => t.status === 'found');
  // [2026-12-20 09:30 PM Johnny Chu - Chu Hoàng Anh] FL-XR — PASS chỉ dùng được khi mới hơn MỌI lượt không PASS cùng phạm vi (repo + đường dẫn); thiếu mốc giờ ⇒ không rõ thứ tự ⇒ không nhận.
  const judge = (t) => {
    const { repo } = splitRef(t.name);
    const same = mine.filter((x) => x.path === t.paths[0] && (x.repo ?? REPO) === (repo ?? REPO) && usable(x));
    const bad = same.filter((x) => x.result !== 'PASS');
    const newer = (a, b) => Date.parse(a.at) > Date.parse(b.at);
    const good = same.find((x) => x.result === 'PASS' && bad.every((f) => newer(x, f)));
    return { good, blocked: !good && bad.length ? bad[0] : null };
  };
  const judged = allFound ? rec.testRefs.map(judge) : [];
  if (allFound && judged.every((j) => j.good)) { const g = judged[0].good; const caseGuard = judged.map((j) => j.good.guard).find(Boolean) ?? null; return { state: 'verified', caseGuard, note: `biên nhận ${g.provenance ?? '?'} · ${rec.testRefs.map((t) => (splitRef(t.name).repo ? `${splitRef(t.name).repo}:` : '') + t.paths[0]).join(' + ')} · commit ${String(g.commit).slice(0, 8)} · ${rec.controlProof === 'red-green' ? 'có đối chứng đỏ/xanh' : rec.controlProof === 'stale' ? 'đối chứng cũ (test đã đổi)' : 'chưa có đối chứng (test trên bản lỗi)'}` }; }
  const red = judged.find((j) => j.blocked)?.blocked;
  if (red) return { state: 'candidate', note: `có lượt ${red.result} không cũ hơn lượt PASS: ${red.path} (${red.runId})` };
  const stale = mine.find((x) => x.stale); const dirty = mine.find((x) => x.dirty);
  if (stale) return { state: 'candidate', note: `biên nhận cũ: tệp test đã đổi sau lần đo (${stale.path})` };
  if (dirty) return { state: 'candidate', note: 'biên nhận đo trên cây mã chưa commit' };
  if (rec.status === 'mở' || rec.status === 'đường vòng') return { state: rec.rootCauseStatus === 'unknown' ? 'investigating' : 'pending', note: 'chưa sửa xong' };
  if (rec.missingTests?.length) return { state: 'candidate', note: `test nêu trong dòng không còn trong repo: ${rec.missingTests.join(', ')}` };
  const bad = rec.testRefs.find((t) => t.status !== 'found' && t.status !== 'unresolved');
  if (bad) return { state: 'candidate', note: `test nêu theo tên ${bad.status}: ${bad.name}` };
  return { state: 'candidate', note: rec.preventionTests.length || rec.checkers.length ? 'có tên test / máy kiểm nhưng chưa có biên nhận chạy' : 'chưa nêu test / máy kiểm ở cột Cách phòng' };
}
/** Biên nhận suy từ bằng chứng Trust ĐÃ CÓ (docs/trust/trust-evidence.json) — không kho mới. `shaOf(path)` = sha256 tệp hiện tại (null nếu không còn) ⇒ tệp test đổi sau lần đo ⇒ `stale`. */
export function receiptsFromEvidence(ev, records, shaOf, sourceOf = () => null) {
  const out = [];
  for (const rec of records) for (const t of rec.testRefs) {
    const f = t.status === 'found' ? ev.files?.[t.paths[0]] : null; if (!f) continue;
    const ok = f.exit === 0 && f.tests?.length > 0 && f.tests.every((x) => x.status === 'pass');
    out.push({ failureId: rec.failureId, repo: REPO, at: ev.at, path: t.paths[0], commit: ev.commit, runId: `trust-evidence@${ev.at}`, result: ok ? 'PASS' : f.exit === 0 ? 'UNKNOWN' : 'FAIL',
      provenance: ev.db ? 'LOCAL+DB' : 'LOCAL', dirty: ev.dirty === true, stale: shaOf(t.paths[0]) !== f.sha, guard: caseGuardOf((f.tests ?? []).map((x) => x.name ?? ''), sourceOf(t.paths[0])) });
  }
  return out;
}
// [2026-12-20 09:30 PM Johnny Chu - Chu Hoàng Anh] FL-XR — adapter sang Evidence Ledger đã có (`bizcity_verification_run@1`, `@bizcity/testing/evidence`): không kho mới, không chạy lại test.
//   Chỉ nhận lượt kiểm được băm, đúng repo, có ca của ĐÚNG tệp; tệp test ở cây hiện tại phải y nguyên như ở commit của lượt.
/** Biên nhận của `repoName` đọc từ sổ `ledger` cho các bài học dẫn test ở repo đó; `repoDir` = bản sao repo. */
export async function receiptsFromLedger(ledger, records, repoName, repoDir) {
  const E = await import('../packages/testing/dist/evidence/index.js');
  const git = (...a) => { const r = spawnSync('git', a, { cwd: repoDir, encoding: 'utf8' }); return r.status === 0 ? r.stdout.trim() : null; };
  const root = (git('rev-parse', '--show-toplevel') ?? path.resolve(repoDir)).replace(/\\/g, '/');
  const decode = (t) => t.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  // [2026-12-21 09:13 PM Johnny Chu - Chu Hoàng Anh] L-224 — JUnit của Node 22 không có `file`: chỉ khi lệnh nêu đúng một tệp test thì ca thuộc tệp đó; không thì để trống như cũ (không nhận)
  const soleOf = (command) => { const f = (Array.isArray(command) ? command : []).filter((a) => typeof a === 'string' && !a.startsWith('-') && /\.(test|spec)\.[cm]?[jt]sx?$/.test(a) && !/[*?{]/.test(a)); return f.length === 1 ? f[0] : ''; };
  const casesOf = (xml, sole = '') => [...xml.matchAll(/<testcase\b((?:[^>"]|"[^"]*")*?)(?:\/>|>([\s\S]*?)<\/testcase>)/g)].map((m) => {
    const at = Object.fromEntries([...m[1].matchAll(/([\w-]+)="([^"]*)"/g)].map((x) => [x[1], decode(x[2])]));
    const raw = (at.file ?? (/[./\\]/.test(at.classname ?? '') ? at.classname : sole)).replace(/\\/g, '/');
    const file = path.isAbsolute(raw) ? path.relative(root, raw).replace(/\\/g, '/') : raw.replace(/^\.\//, '');
    return { file, name: at.name ?? '', status: /<(failure|error)\b/.test(m[2] ?? '') ? 'fail' : /<skipped\b/.test(m[2] ?? '') ? 'skip' : 'pass' };
  });
  const runs = E.listRuns(ledger).filter((r) => r.state === 'COMMITTED' && E.verifyRun(ledger, r.run_id).ok).map((r) => r.manifest)
    .filter((m) => String(m.repo ?? '').split('/').pop() === repoName)
    .map((m) => ({ m, cases: (m.artifacts ?? []).filter((a) => a.availability === 'present' && a.path.endsWith('.xml')).flatMap((a) => casesOf(readFileSync(path.join(E.runDir(ledger, m.run_id), a.path), 'utf8'), soleOf(m.recipe?.command))) }));
  const all = git('ls-files')?.split('\n') ?? [];
  const out = [];
  for (const rec of records) for (const t of rec.testRefs) {
    if (t.status !== 'found' || (splitRef(t.name).repo ?? REPO) !== repoName) continue;
    const p = t.paths[0];
    // reporter chạy trong gói con ghi đường dẫn ngắn hơn: chỉ nhận đuôi khi cả repo có đúng một tệp mang đuôi đó
    const same = (f) => f === p || (f !== '' && p.endsWith('/' + f) && all.filter((x) => x === f || x.endsWith('/' + f)).length === 1);
    for (const { m, cases } of runs) {
      const hit = cases.filter((c) => same(c.file)); if (!hit.length) continue;
      const commit = m.source?.commit ?? null;
      const then = commit ? git('rev-parse', `${commit}:${p}`) : null;
      const result = hit.some((c) => c.status === 'fail') ? 'FAIL' : hit.some((c) => c.status === 'skip') || m.status !== 'PASS' ? 'UNKNOWN' : 'PASS';
      const guard = caseGuardOf(hit.map((c) => c.name), commit ? git('show', `${commit}:${p}`) : null);
      out.push({ failureId: rec.failureId, repo: repoName, path: p, commit, runId: m.run_id, at: m.started_at, result, guard,
        provenance: m.environment?.type ?? 'unknown', dirty: m.source?.dirty !== false, stale: then === null || then !== git('hash-object', '--', p) });
    }
  }
  return out;
}
/** Đối chứng đỏ/xanh (docs/trust/fl-doi-chung.json): đưa lỗi trở lại ⇒ test ĐỎ đúng ca, trả bản sửa ⇒ XANH. 'red-green' | 'stale' (tệp test đã đổi) | 'none'. */
// [2026-12-24 02:27 PM Johnny Chu - Chu Hoàng Anh] FL-XR-CP — đối chứng cho test ở repo khác: `test` của đối chứng viết `<repo>:<đường dẫn>` như cột Cách phòng; `shaOf` nhận cùng dạng đó
export function controlProofOf(rec, controls, shaOf) {
  const paths = rec.testRefs.filter((t) => t.status === 'found').map((t) => { const r = splitRef(t.name).repo; return r && r !== REPO ? `${r}:${t.paths[0]}` : t.paths[0]; });
  const c = controls.find((x) => x.failureId === rec.failureId && paths.includes(x.test) && x.red?.fail >= 1 && x.red.failed?.length > 0 && x.green?.exit === 0 && x.green.fail === 0 && x.green.tests > 0);
  if (!c) return 'none';
  return shaOf(c.test) === c.testSha ? 'red-green' : 'stale';
}
// [2026-12-07 04:30 PM Johnny Chu - Chu Hoàng Anh] FL-07 — xác nhận nguyên nhân gốc (quy ước bizcity-platform PHASE-003 · 40, #84): "người sửa ghi, người review duyệt".
//   `rootCauseStatus: confirmed` CHỈ khi docs/trust/xac-nhan-nguyen-nhan.json có mục hợp lệ về HÌNH THỨC; công cụ KHÔNG kiểm danh tính (đảm bảo thật nằm ở lượt duyệt PR). Mục sai ⇒ giữ nguyên trạng thái cũ + `confirmationInvalid`. Không suy từ văn xuôi, không nạp hồi tố.
const AGENT_NAME = /claude|copilot|codex|cursor|gemini|chatgpt|openai|anthropic|agent|\[bot\]|-bot\b/i;
const nonEmpty = (v) => typeof v === 'string' && v.trim() !== '';
export function confirmationOf(rec, entries = []) {
  let valid = null; const invalid = [];
  for (const e of Array.isArray(entries) ? entries : []) {
    if (!e || e.failureId !== rec.failureId) continue;
    if (e.revoked === true) { valid = null; continue; } // thu hồi chỉ HẠ trạng thái, nên luôn được nhận
    const why = [];
    if (!nonEmpty(e.confirmedBy)) why.push('thiếu confirmedBy');
    if (!nonEmpty(e.proposedBy)) why.push('thiếu proposedBy');
    if (nonEmpty(e.confirmedBy) && nonEmpty(e.proposedBy) && e.confirmedBy.trim().toLowerCase() === e.proposedBy.trim().toLowerCase()) why.push('người xác nhận trùng người đề nghị');
    if (nonEmpty(e.confirmedBy) && AGENT_NAME.test(e.confirmedBy)) why.push('người xác nhận là agent');
    if (!nonEmpty(e.confirmedAt) || !Number.isFinite(Date.parse(e.confirmedAt))) why.push('confirmedAt không hợp lệ');
    if (!nonEmpty(e.prRef)) why.push('thiếu prRef');
    if (!nonEmpty(e.rootCause)) why.push('thiếu rootCause');
    const ev = e.evidence;
    if (!ev || !nonEmpty(ev.ref) || !['red-green', 'alternative'].includes(ev.kind)) why.push('evidence thiếu hoặc sai kind');
    else if (ev.kind === 'red-green' && rec.controlProof !== 'red-green') why.push(`đối chứng đỏ/xanh không còn hiệu lực (controlProof=${rec.controlProof})`);
    if (why.length) invalid.push({ confirmedAt: nonEmpty(e.confirmedAt) ? clean(e.confirmedAt, 40) : null, why }); else valid = e;
  }
  return { valid, invalid };
}
/** Đọc tệp xác nhận. Vắng tệp ⇒ không mục nào, không lỗi. Hỏng / sai khuôn ⇒ không mục nào VÀ `error` (không bao giờ nới thành "có xác nhận"). */
export function loadConfirmations(file) {
  if (!existsSync(file)) return { entries: [], error: null };
  try {
    const j = JSON.parse(readFileSync(file, 'utf8'));
    if (!j || !Array.isArray(j.entries)) throw new Error('thiếu mảng entries');
    return { entries: j.entries, error: null };
  } catch (e) { return { entries: [], error: clean(e.message, 120) }; }
}
/** Báo cáo xác nhận: mục không hợp lệ + mục mồ côi (failureId không có trong sổ). Dữ liệu từ tệp là không tin cậy: chỉ in mã + chữ đã làm sạch. */
export function confirmationReport(recs, entries = []) {
  const list = Array.isArray(entries) ? entries : [];
  const ids = new Set(recs.map((r) => r.failureId));
  return {
    entries: list.length,
    valid: recs.filter((r) => r.confirmation).length,
    invalid: recs.filter((r) => r.confirmationInvalid?.length).map((r) => ({ failureId: r.failureId, problems: r.confirmationInvalid })),
    orphans: [...new Set(list.filter((e) => e && !ids.has(e.failureId)).map((e) => clean(e.failureId, 60)))],
  };
}
/** `opts.resolve(name) → mảng đường dẫn` (từ indexTests), `opts.receipts` = biên nhận chạy. Không truyền ⇒ test `unresolved`, không bản ghi nào thành verified. */
// [2026-12-21 09:31 PM Johnny Chu - Chu Hoàng Anh] FL-SILK — hai chiều với Trust Silk: dòng sổ nêu mã sợi, hoặc nêu tệp verifier của thuộc tính (cùng luật với tools/stability-silk.mjs).
/** Trust Silk của một dòng sổ: mã nêu thẳng + sợi có verifier được dòng nhắc tới (cần catalog). */
export function silksOf(text, catalog) {
  const byTest = (catalog?.properties ?? []).filter((p) => (p.verifiers ?? []).some((v) => String(text).includes(path.basename(v.file)))).map((p) => p.silk.id);
  return [...new Set([...silkRefs(text), ...byTest])].sort();
}
/** Mã sợi nêu trong sổ mà catalog không có ⇒ lỗi (liên kết gãy). */
export function badSilkRefs(rows, catalog) {
  const ids = new Set((catalog?.properties ?? []).map((p) => p.silk.id));
  return rows.flatMap((r) => silkRefs(r.text).filter((x) => !ids.has(x)).map((x) => `${r.id}: Trust Silk "${x}" không có trong docs/trust/stability-properties.json — Cách sửa: dùng mã có thật (node tools/kiem-loi-da-gap.mjs --silk)`));
}
export function knowledge(rows, opts = {}) {
  const rep = repeats(rows);
  return rows.map((r) => {
    const get = (name) => plain(r.cells[r.head.indexOf(name)] ?? '');
    const all = plain(r.text);
    const scope = SCOPE[/^([A-E])\./.exec(r.sec)?.[1]] ?? 'other';
    const prevText = r.head.includes('Cách phòng') ? get('Cách phòng') : all;
    const preventionTests = refsIn(prevText);
    const testRefs = preventionTests.map((name) => {
      if (!opts.resolve) return { name, paths: [], status: 'unresolved' };
      const hit = opts.resolve(name);
      if (hit === null) return { name, paths: [], status: 'inaccessible' };
      const paths = hit ?? [];
      return { name, paths, status: escapes(splitRef(name).file) ? 'rejected' : paths.length === 0 ? 'missing' : paths.length === 1 ? 'found' : 'ambiguous' };
    });
    const rec = {
      id: `${scope}.${r.id}`, legacyId: r.id, scope, line: r.line,
      failureId: `${REPO}:${r.id}`, aliases: [`${scope}.${r.id}`, r.id],
      category: r.goc ?? null, categoryLabel: r.goc ? GOC[r.goc].split(' — ')[0] : null, prevention: r.p ?? null,
      status: r.st ?? null, lifecycle: lifecycleOf(r), legacyLifecycle: lifecycleOf(r),
      rootCauseStatus: ROOT_UNKNOWN.test(r.nguyenNhan) ? 'unknown' : 'hypothesis', preventionTests, testRefs,
      symptom: get('Triệu chứng'), rootCause: get('Nguyên nhân'), fix: get('Đã làm'), preventionRule: get('Cách phòng'), statusText: plain(r.trangThai),
      silks: silksOf(r.text, opts.catalog), // FL-SILK: chiều sổ ⇒ Trust Silk
      tests: [...new Set(refsIn(all).map(baseName))],
      checkers: [...new Set(all.match(/\bkiem-[a-z-]+(?=\.mjs|\s+--check|\b)/g) ?? [])].filter((x) => x !== 'kiem-' && !/-$/.test(x)),
      prs: [...new Set(all.match(/#\d{2,4}\b/g) ?? [])],
      repeatOf: rep.filter(([, b]) => b === r.id).map(([a]) => a), repeatedBy: rep.filter(([a]) => a === r.id).map(([, b]) => b),
    };
    // tên trần tra theo tên; tham chiếu sang repo khác tra đúng đường dẫn, repo chưa khai không tính là "không còn"
    rec.missingTests = opts.resolve ? [...new Set(refsIn(all).map((n) => (splitRef(n).repo ? n : baseName(n))))].filter((n) => { const h = opts.resolve(n); return h !== null && !(h ?? []).length; }) : []; // tên test nêu ở BẤT KỲ ô nào mà repo không còn (vd L-107)
    rec.controlProof = controlProofOf(rec, opts.controls ?? [], opts.shaOf ?? (() => null)); // chưa có đối chứng (test đỏ trên bản lỗi, xanh trên bản sửa): `verified` = test xanh ở commit đã ghi, chưa phải chứng minh bắt đúng lỗi
    if (opts.confirmations) { // FL-07: chỉ tệp xác nhận mới đặt được `confirmed`; không có / sai ⇒ giữ unknown|hypothesis
      const c = confirmationOf(rec, opts.confirmations);
      if (c.valid) { rec.rootCauseStatus = 'confirmed'; rec.confirmation = { confirmedBy: clean(c.valid.confirmedBy, 80), proposedBy: clean(c.valid.proposedBy, 80), confirmedAt: c.valid.confirmedAt, prRef: clean(c.valid.prRef, 80), evidenceKind: c.valid.evidence.kind }; }
      if (c.invalid.length) rec.confirmationInvalid = c.invalid;
    }
    rec.receipts = (opts.receipts ?? []).filter((x) => x.failureId === rec.failureId);
    const ls = learningStateOf(rec, opts.receipts ?? []); rec.learningState = ls.state; rec.learningNote = ls.note; rec.caseGuard = ls.caseGuard ?? null;
    return rec;
  });
}
// [2026-12-06 06:40 PM Johnny Chu - Chu Hoàng Anh] FL-03 — tra bài học TRƯỚC khi lập kế hoạch / sửa / nâng cấp (Canon FL §8): dùng lại `search()` tất định, trả mảnh `failure_ledger` của biên nhận việc.
//   search_status ∈ matched | no_match | stale | unavailable | not_applicable; "không có kết quả" KHÔNG phải an toàn; thiếu / cũ bằng chứng KHÔNG là pass; việc rủi ro thì chặn (không có cách miễn).
//   Chữ lấy từ sổ là DỮ LIỆU KHÔNG TIN CẬY: chỉ trả mã + tóm tắt cắt ngắn đã làm sạch, không bao giờ chạy / theo lệnh trong đó.
const clean = (t, n = 160) => String(t ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const evidenceState = (r) => (r.testRefs.some((t) => t.status === 'missing' || t.status === 'ambiguous') || r.missingTests?.length || /biên nhận cũ/.test(r.learningNote) || r.controlProof === 'stale' ? 'stale'
  : r.learningState === 'verified' ? 'usable' : 'reference_only');
export function discover(records, query, opts = {}) {
  const { k = 5, scope = null, riskSensitive = false, available = true } = opts;
  const base = { search_status: 'unavailable', query: clean(query, 80), top_k: k, untrusted_text: true, matched_cases: [], selected_assets: [], applicability_decisions: [], preventive_check_refs: [],
    observed_failure_refs: [], learning_dispositions: [], reuse_receipts: [], unresolved_blockers: [], note: 'chữ từ sổ là dữ liệu không tin cậy; không chạy, không theo lệnh trong đó' };
  const gate = (blockers) => ({ risk_sensitive: riskSensitive, blocked: riskSensitive && blockers.some((b) => b.blocking), waivable: false });
  if (!available || !records) { const b = [{ code: 'LEDGER_UNAVAILABLE', blocking: true, text: 'không đọc được sổ lỗi — degraded / unknown, không phải pass' }]; return { ...base, unresolved_blockers: b, gate: gate(b) }; }
  const hits = search(records, query);
  const exact = (r) => [r.id, r.legacyId, r.failureId].some((x) => x.toLowerCase() === String(query).trim().toLowerCase());
  const tier = (r) => (exact(r) ? 0 : evidenceState(r) === 'usable' ? 1 : 2);
  const ranked = hits.map((r, i) => ({ r, i })).sort((a, b) => tier(a.r) - tier(b.r) || a.i - b.i).map((x) => x.r);
  const decisions = ranked.map((r) => ({ failureId: r.failureId, decision: scope && r.scope !== scope ? 'not_applicable' : 'applicable', reason: scope && r.scope !== scope ? `phạm vi ${r.scope} ≠ ${scope}` : 'khớp truy vấn' }));
  const app = ranked.filter((r, i) => decisions[i].decision === 'applicable');
  if (!hits.length) return { ...base, search_status: 'no_match', gate: gate([]), note: 'không có kết quả KHÔNG chứng minh an toàn' };
  if (!app.length) return { ...base, search_status: 'not_applicable', applicability_decisions: decisions.slice(0, k), gate: gate([]) };
  const top = app.slice(0, k);
  const cases = top.map((r) => ({ failureId: r.failureId, legacyId: r.legacyId, category: r.category, status: r.status, learningState: r.learningState, controlProof: r.controlProof, rootCauseStatus: r.rootCauseStatus, evidenceState: evidenceState(r), trust_silks: r.silks ?? [], summary: clean(r.symptom) }));
  const blockers = top.filter((r) => evidenceState(r) === 'stale').map((r) => ({ code: 'FL_STALE_EVIDENCE', failureId: r.failureId, blocking: true, text: clean(r.learningNote, 120) }));
  const anyUsable = cases.some((c) => c.evidenceState === 'usable'); const allStale = cases.every((c) => c.evidenceState === 'stale');
  return { ...base, search_status: allStale ? 'stale' : 'matched', verified_usable: anyUsable, matched_cases: cases, applicability_decisions: decisions.slice(0, k),
    preventive_check_refs: top.filter((r) => evidenceState(r) === 'usable').flatMap((r) => [...r.testRefs.map((t) => t.paths[0]).filter(Boolean), ...r.checkers]),
    unresolved_blockers: blockers, gate: gate(blockers) };
}
// [2026-12-06 07:55 PM Johnny Chu - Chu Hoàng Anh] FL-03b — tra theo THAO TÁC của UAR (bản đồ docs/trust/fl-nang-luc.json): chạy các truy vấn của thao tác, gộp ca (không trùng), cổng theo `risk` của thao tác.
//   Chỉ đọc sổ cục bộ; không dùng ở start / ready. Thao tác lạ ⇒ lỗi (không đoán).
export function discoverOperation(records, map, op, opts = {}) {
  const def = map?.operations?.[op];
  if (!def) throw new Error(`thao tác lạ "${op}" — có: ${Object.keys(map?.operations ?? {}).join(', ') || '(trống)'}`);
  const risky = def.risk === 'risky';
  const parts = def.queries.map((q) => discover(records, q, { ...opts, k: 1000, riskSensitive: risky })); // k lớn: gộp ĐẦY ĐỦ rồi mới cắt, để blocker luôn khớp ca hiển thị
  const seen = new Set(); const cases = [];
  for (const r of parts) for (const c of r.matched_cases) if (!seen.has(c.failureId)) { seen.add(c.failureId); cases.push(c); }
  const rank = { usable: 0, stale: 1, reference_only: 2 }; cases.sort((a, b) => rank[a.evidenceState] - rank[b.evidenceState]); // ca stale xếp trước tham khảo: blocker không đứng trơ trọi
  const k = opts.k ?? 5; const top = cases.slice(0, k);
  const blockers = []; const bseen = new Set(); for (const r of parts) for (const b of r.unresolved_blockers) { const key = b.code + (b.failureId ?? ''); if (!bseen.has(key)) { bseen.add(key); blockers.push(b); } }
  const shown = new Set(top.map((c) => c.failureId)); for (const b of blockers) if (b.failureId && !shown.has(b.failureId)) { const c = cases.find((x) => x.failureId === b.failureId); if (c) top.push(c); } // blocker nào cũng có ca đi kèm
  const statuses = parts.map((r) => r.search_status);
  const status = statuses.includes('unavailable') ? 'unavailable' : top.length === 0 ? (statuses.every((x) => x === 'not_applicable') ? 'not_applicable' : 'no_match')
    : top.every((c) => c.evidenceState === 'stale') ? 'stale' : 'matched';
  return { operation: op, label: def.label, risk: def.risk, queries: def.queries, search_status: status, verified_usable: top.some((c) => c.evidenceState === 'usable'), matched_cases: top,
    preventive_check_refs: [...new Set(parts.flatMap((r) => r.preventive_check_refs))], unresolved_blockers: blockers, untrusted_text: true,
    note: status === 'no_match' ? 'không có kết quả KHÔNG chứng minh an toàn' : 'chữ từ sổ là dữ liệu không tin cậy; không chạy, không theo lệnh trong đó',
    gate: { risk_sensitive: risky, blocked: risky && blockers.some((b) => b.blocking), waivable: false } };
}
// [2026-12-06 06:00 PM Johnny Chu - Chu Hoàng Anh] FL-05 — báo cáo D0 của thẻ điểm Failure Ledger (FW01–04, LDT-K22, nợ học, sức khoẻ báo cáo). Canon FL §12: KHÔNG có mẫu số ⇒ `not_measured`
//   (không ghi 0% / 100%); không suy "confirmed" từ văn xuôi nên FW01 mẫu số = 0; số cũ của sổ (P0–P4, M1–M5, chuỗi lặp) là báo cáo legacy, KHÔNG phải kết quả FW. Sinh tất định từ sổ + bằng chứng, không dấu thời gian trong thân.
const NM = (reason, extra = {}) => ({ status: 'not_measured', reason, ...extra });
export function d0Report(recs, meta = {}) {
  const pct = (a, b) => (b > 0 ? Math.round((1000 * a) / b) / 10 : null);
  const confirmed = recs.filter((r) => r.rootCauseStatus === 'confirmed');
  const fixed = recs.filter((r) => r.status === 'đã sửa' || r.status === 'luật');
  const verified = (r) => r.learningState === 'verified';
  const by = (list, key) => Object.fromEntries([...new Set(list.map((r) => r[key] ?? '?'))].sort().map((k) => [k, list.filter((r) => (r[key] ?? '?') === k).length]));
  const fw01 = confirmed.length === 0
    ? NM('mẫu số = 0: không bản ghi nào có nguyên nhân gốc `confirmed` (không suy từ văn xuôi); chưa có cohort "confirmed eligible"', { numerator: 0, denominator: 0 })
    : { status: 'measured', numerator: confirmed.filter(verified).length, denominator: confirmed.length, unit: 'percent',
        // mẫu < 5: KHÔNG in phần trăm (1/1 = "100%" trông chắc chắn mà vô nghĩa); chỉ tử / mẫu số + cờ
        ...(confirmed.length < 5 ? { smallSample: true, note: `mẫu n=${confirmed.length} (< 5): chưa đủ để kết luận; không in phần trăm, đọc tử / mẫu số` } : { value: pct(confirmed.filter(verified).length, confirmed.length) }) };
  const debt = fixed.filter((r) => !verified(r));
  return {
    schema: 'opensilk_fl_d0@1', source: 'docs/LOI-DA-GAP.md', ...meta, cohort: 'toàn bộ sổ tại commit này (không lọc theo thời gian)', exclusions: [], retries: 0, sampleSize: recs.length,
    metrics: {
      FW01: fw01,
      FW02: confirmed.length
        ? NM(`đã có confirmedAt cho ${confirmed.length} ca nhưng vẫn thiếu mốc "verified / covered" (biên nhận chưa ghi thời điểm xác nhận học xong); không dùng ngày mở dòng thay`, { confirmedWithTimestamp: confirmed.length })
        : NM('chưa có dấu thời gian "confirmed" và "verified / covered" trong dữ liệu; không dùng ngày mở dòng thay'),
      FW03: NM('chưa có số lượt vận hành đủ điều kiện sau rollout (mẫu số); chuỗi lặp trong sổ là heuristic chữ, không phải FW03', { legacyRepeatPairs: recs.reduce((n, r) => n + r.repeatOf.length, 0) }),
      FW04: NM('0 biên nhận reuse độc lập (đọc / tìm / tải không tính)', { attempted: 0, successful: 0 }),
      'LDT-K22': NM('mẫu số "confirmed eligible" = 0; chưa tách tài sản mới đã review khỏi covered_existing', { numerator: 0, denominator: 0 }),
    },
    learningDebt: {
      confirmedEligibleOverdue: NM('cần cohort confirmed eligible (xem FW01)'),
      rawCandidates: { fixedOrRule: fixed.length, notVerified: debt.length, notVerifiedByCategory: by(debt, 'category'),
        staleReceipt: recs.filter((r) => /biên nhận cũ/.test(r.learningNote)).length,
        testMissingOrAmbiguous: recs.filter((r) => r.testRefs.some((t) => t.status === 'missing' || t.status === 'ambiguous') || r.missingTests?.length).length,
        pendingTriage: recs.filter((r) => r.learningState === 'pending' || r.learningState === 'investigating').length },
      note: 'đếm thô, KHÔNG phải learning debt theo Canon (chưa có xác nhận nguyên nhân / mức nghiêm trọng / hạn)',
    },
    legacyProxy: { note: 'chỉ để theo dõi; KHÔNG phải FW01', fixedOrRule: fixed.length, verified: fixed.filter(verified).length, verifiedWithRedGreenControl: fixed.filter((r) => verified(r) && r.controlProof === 'red-green').length,
      learningState: by(recs, 'learningState'), controlProof: by(recs, 'controlProof') },
    reportingHealth: { ledgerRowsParsed: recs.length, formErrors: meta.formErrors ?? null, sources: meta.sources ?? {}, adapterHealth: NM('chưa có adapter observation; không có số lượt rơi (dropped)') },
  };
}
/** Tìm tất định: mã (L-119 / core.L-119), mã gốc (HD…), tên test / máy kiểm, rồi từ khoá (không dấu, đủ mọi từ). Đã kiểm chứng xếp trước. */
export function search(records, query) {
  const q = query.trim(); const words = fold(q).split(/\s+/).filter(Boolean);
  const scored = [];
  for (const k of records) {
    let s = 0;
    if (k.silks?.includes(q.toLowerCase())) s = 90;
    else if (k.id.toLowerCase() === q.toLowerCase() || k.legacyId.toLowerCase() === q.toLowerCase()) s = 100;
    else if (k.category === q.toUpperCase() && GOC[q.toUpperCase()]) s = 60;
    else if ([...k.tests, ...k.checkers].some((t) => t.toLowerCase() === q.toLowerCase() || t.toLowerCase() === `${q.toLowerCase()}.mjs`)) s = 80;
    else if (words.length) {
      const hay = fold([k.symptom, k.rootCause, k.preventionRule, k.fix].join(' '));
      if (words.every((w) => hay.includes(w))) s = 40;
    }
    if (s) scored.push({ k, s: s + (k.lifecycle === 'VERIFIED' ? 5 : 0) + (k.prevention ?? 0) });
  }
  return scored.sort((a, b) => b.s - a.s || a.k.line - b.k.line).map((x) => x.k);
}

// [2026-12-05 02:09 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 (Trust A09, chủ duyệt "theo đề xuất") — bài học của MỘT app có test chặn tái phát còn thật không:
//   dòng của app = dòng nhắc tên app; "đã sửa" / "luật" ⇒ phải P ≥ 2 VÀ ít nhất một tệp test được nêu còn tồn tại trong repo (test bị xoá mà dòng vẫn
//   khoe "đã sửa" ⇒ bắt); "mở" / "đường vòng" ⇒ đã ghi nhận (không chặn, đếm riêng).
/** Bài học của app `app`: `exists(tênTệp)` = tệp test còn trong repo. */
export function appCoverage(rows, app, exists) {
  const out = rows.filter((r) => r.text.includes(app)).map((r) => {
    const status = statusOf(r.trangThai); const p = Number(/P(\d)/.exec(r.loai ?? '')?.[1] ?? 0);
    const tests = refsIn(r.text, TEST_SUFFIX);
    if (status !== 'đã sửa' && status !== 'luật') return { id: r.id, status, ok: true, documented: true, why: `${status ?? '?'} — đã ghi nhận` };
    if (p < 2) return { id: r.id, status, ok: false, why: `${status} mà P${p} (< P2)` };
    const live = tests.filter(exists);
    if (!live.length) return { id: r.id, status, ok: false, why: tests.length ? `không còn tệp test nào được nêu: ${tests.join(', ')}` : 'không nêu tệp test' };
    return { id: r.id, status, ok: true, why: `P${p} · ${live.join(', ')}` };
  });
  return { app, rows: out, bad: out.filter((x) => !x.ok), documented: out.filter((x) => x.documented).length };
}

// [2026-12-20 09:35 PM Johnny Chu - Chu Hoàng Anh] FL-GROW — tăng trưởng hằng ngày của bộ nhớ kinh nghiệm, cạnh Business Silk và Trust Silk. Chủ chốt 2026-12-20:
//   Failure Ledger là bộ nhớ kinh nghiệm trọng yếu của One Silk (không phải loại Silk thứ ba). Dùng lại parser / knowledge ở trên; số TÍNH LẠI ĐƯỢC từ git
//   (commit cuối của ngày, giờ Việt Nam) như `silk.mjs daily`, không bộ chấm riêng. Thiếu nguồn ⇒ not_measured, không ghi 0.
export const GROWTH_SCHEMA = 'opensilk_fl_growth@1';
const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const engineId = () => sha256(readFileSync(fileURLToPath(import.meta.url), 'utf8').replace(/\r\n/g, '\n')).slice(0, 12);
const dayBefore = (d) => new Date(Date.parse(`${d}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);
function measureDay(dir, ref, date) {
  const run = (...a) => spawnSync('git', a, { cwd: dir, maxBuffer: 64 * 1024 * 1024 });
  const found = run('rev-list', '-1', '--first-parent', `--before=${date}T23:59:59+07:00`, ref);
  if (found.status !== 0) throw new Error(`không đọc được "${ref}" ở ${dir}`);
  const commit = found.stdout.toString().trim();
  if (!commit) return null;
  const blob = (p) => { const r = run('show', `${commit}:${p}`); return r.status === 0 ? r.stdout : null; };
  const json = (p) => { const b = blob(p); if (b === null) return null; try { return JSON.parse(b.toString('utf8')); } catch { return null; } };
  const ledger = blob('docs/LOI-DA-GAP.md');
  if (ledger === null) return { commit, ledger: null };
  const rows = parse(ledger.toString('utf8'));
  const { errors, fixedNoTest } = check(rows);
  const idx = new Map();
  for (const rel of run('ls-tree', '-r', '--name-only', '-z', commit).stdout.toString('utf8').split('\0')) {
    const name = rel.split('/').pop(); if (REF_FILE.test(name)) idx.set(name, [...(idx.get(name) ?? []), rel].sort());
  }
  const resolve = resolverFor(idx);
  const shaOf = (p) => { const b = blob(p); return b === null ? null : sha256(b); };
  const ev = json('docs/trust/trust-evidence.json');
  const recs = knowledge(rows, { resolve, shaOf, receipts: ev ? receiptsFromEvidence(ev, knowledge(rows, { resolve }), shaOf, (p) => blob(p)?.toString('utf8') ?? null) : [],
    // [2026-12-24 09:42 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP Q-LL-3 — nạp catalog tính chất như đường `--json` để dòng sổ ra đủ mã Trust Silk (chiều sổ ⇒ sợi), không chỉ mã viết tay `trust.*`
    catalog: json('docs/trust/stability-properties.json'),
    controls: json('docs/trust/fl-doi-chung.json')?.controls ?? [], confirmations: json('docs/trust/xac-nhan-nguyen-nhan.json')?.entries ?? [] });
  const index = json('docs/silk/index.json');
  const linked = new Set();
  for (const s of index?.items ?? []) {
    const text = blob(s.path)?.toString('utf8') ?? '';
    for (const part of text.split(/^## /m).slice(1)) {
      if (!/^(?:Lỗi đã biết|Known failures)/.test(part)) continue;
      for (const m of part.matchAll(/(?:([a-z0-9-]+):)?\b(L-\d+)\b/g)) if ((m[1] ?? REPO) === REPO) linked.add(m[2]);
    }
  }
  return { commit, ledger: { rows, errors, fixedNoTest, recs, evidence: ev !== null }, silks: index ? index.items : null, linked };
}
const closed = (s) => s === 'đã sửa' || s === 'luật';
/** Ảnh chụp ngày `date` (YYYY-MM-DD, giờ Việt Nam) của repo ở `dir`, kèm biến động so với ngày trước theo TẬP mã. */
export function growthSnapshot(dir, ref, date) {
  const now = measureDay(dir, ref, date);
  const head = { schema: GROWTH_SCHEMA, date, timezone: 'Asia/Ho_Chi_Minh', repo: REPO, engine: engineId() };
  if (!now?.ledger) return { ...head, status: 'not_measured', reason: now ? 'commit không có docs/LOI-DA-GAP.md' : 'chưa có commit' };
  const { rows, errors, fixedNoTest, recs, evidence } = now.ledger;
  const cases = Object.fromEntries(recs.map((r) => [r.legacyId, { status: r.status, p: r.prevention, verified: r.learningState === 'verified' }]));
  const fixed = recs.filter((r) => closed(r.status));
  const repaired = recs.filter((r) => r.status === 'đã sửa'); // cùng định nghĩa với M3 của báo cáo
  const silkIds = now.silks?.map((s) => s.id) ?? null;
  const metrics = {
    ledger: { ids: recs.length, byLevel: Object.fromEntries([0, 1, 2, 3, 4].map((p) => [`P${p}`, recs.filter((r) => r.prevention === p).length])), formErrors: errors.length },
    protection: { fixed: repaired.length, fixedWithTestRef: repaired.filter((r) => r.prevention >= 2).length, testDebt: fixedNoTest.length,
      missingOrAmbiguous: recs.filter((r) => r.testRefs.some((t) => t.status === 'missing' || t.status === 'ambiguous') || r.missingTests?.length).length,
      verified: evidence ? { numerator: fixed.filter((r) => r.learningState === 'verified').length, denominator: fixed.length, caseLevel: caseLevelVerified(recs) } : { status: 'not_measured', reason: 'commit không có docs/trust/trust-evidence.json' } },
    silk: silkIds ? { total: silkIds.length, business: now.silks.filter((s) => s.kind !== 'trust').length, trust: now.silks.filter((s) => s.kind === 'trust').length } : { status: 'not_measured', reason: 'commit không có docs/silk/index.json' },
    // [2026-12-24 09:42 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP Q-LL-3 — "Nối Silk" tính từ HAI chiều (Silk Thread §1b): chiều sợi = mục "Lỗi đã biết"; chiều sổ = mã Trust Silk của dòng có trong chỉ mục (mã gãy không tính). Không ô nào gõ tay.
    linkage: silkIds ? (() => {
      const ids = new Set(silkIds);
      const bySilk = (r) => now.linked.has(r.legacyId), byLedger = (r) => (r.silks ?? []).some((id) => ids.has(id));
      return { linkedCases: fixed.filter((r) => bySilk(r) || byLedger(r)).length, eligibleCases: fixed.length,
        bySide: { silk: fixed.filter(bySilk).length, ledger: fixed.filter(byLedger).length, both: fixed.filter((r) => bySilk(r) && byLedger(r)).length } };
    })() : { status: 'not_measured', reason: 'không có chỉ mục Silk' },
    inheritance: { status: 'not_measured', reason: 'chưa có biên nhận của repo nhận tự chạy ca liên quan' },
  };
  const before = measureDay(dir, ref, dayBefore(date));
  let delta = { status: 'not_measured', reason: 'không có commit ở ngày trước' };
  if (before?.ledger) {
    const old = new Map(before.ledger.recs.map((r) => [r.legacyId, r]));
    const ids = (f) => recs.filter((r) => old.has(r.legacyId) && f(old.get(r.legacyId), r)).map((r) => r.legacyId);
    const added = recs.filter((r) => !old.has(r.legacyId)).map((r) => r.legacyId);
    const removed = [...old.keys()].filter((id) => !cases[id]);
    const oldPairs = new Set(repeats(before.ledger.rows).map((p) => p.join('→')));
    delta = { fromCommit: before.commit, added, removed, net: added.length - removed.length,
      closed: ids((a, b) => !closed(a.status) && closed(b.status)), reopened: ids((a, b) => closed(a.status) && !closed(b.status)),
      newlyVerified: recs.filter((r) => r.learningState === 'verified' && old.get(r.legacyId)?.learningState !== 'verified').map((r) => r.legacyId),
      lostVerified: ids((a, b) => a.learningState === 'verified' && b.learningState !== 'verified'),
      newRepeatPairs: repeats(rows).map((p) => p.join('→')).filter((p) => !oldPairs.has(p)),
      silksAdded: silkIds && before.silks ? silkIds.filter((id) => !before.silks.some((s) => s.id === id)) : null };
  }
  return { ...head, commit: now.commit, metrics, delta, cases };
}
/** Lịch sử chỉ thêm (JSONL). Khoá `ngày + commit + bản máy đo`: chạy lại không nhân đôi; đổi máy đo ⇒ bản hiệu chỉnh mới, bản cũ giữ nguyên. Trả số dòng đã thêm. */
export function appendHistory(file, snapshots, measuredAt = new Date().toISOString()) {
  const key = (x) => `${x.date}|${x.commit}|${x.engine}`;
  const text = existsSync(file) ? readFileSync(file, 'utf8') : '';
  const seen = new Set(text.split('\n').filter(Boolean).map((l) => key(JSON.parse(l))));
  const add = snapshots.filter((x) => x.commit && !seen.has(key(x)));
  if (add.length) writeFileSync(file, `${text}${text && !text.endsWith('\n') ? '\n' : ''}${add.map((x) => JSON.stringify({ ...x, measuredAt })).join('\n')}\n`);
  return add.length;
}
export function growthMarkdown(snapshots) {
  const n = (v) => (v?.status === 'not_measured' ? 'chưa đo' : v);
  const head = ['Ngày', 'SHA', 'Mã', 'Mới / đóng / mở lại / bỏ', 'Đã sửa có test (M3)', 'Nợ test', 'Verified / đã sửa + luật', 'Business / Trust Silk', 'Nối Silk'];
  const line = (s) => {
    if (!s.commit) return [s.date, '—', 'chưa đo', ...Array(6).fill('—')];
    const m = s.metrics; const d = s.delta; const v = m.protection.verified;
    return [s.date, s.commit.slice(0, 10), m.ledger.ids, d.status ? 'chưa đo' : [d.added, d.closed, d.reopened, d.removed].map((x) => x.length).join(' / '),
      `${m.protection.fixedWithTestRef}/${m.protection.fixed}`, m.protection.testDebt, v.status ? n(v) : `${v.numerator}/${v.denominator}`,
      m.silk.status ? n(m.silk) : `${m.silk.business} / ${m.silk.trust}`, m.linkage.status ? n(m.linkage) : `${m.linkage.linkedCases}/${m.linkage.eligibleCases}`];
  };
  return [head, head.map(() => '---'), ...snapshots.map(line)].map((r) => `| ${r.join(' | ')} |`).join('\n');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const here = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const argv = process.argv.slice(2); const flag = (k) => argv.includes(k); const val = (k, d) => (argv.indexOf(k) >= 0 ? path.resolve(argv[argv.indexOf(k) + 1]) : d);
  // [2026-12-20 09:35 PM Johnny Chu - Chu Hoàng Anh] FL-GROW — `--tang-truong [--tu D] [--den D] [--ref origin/main] [--ghi-lich-su] [--json]`
  if (flag('--tang-truong')) {
    const opt = (k, d) => (argv.indexOf(k) >= 0 ? argv[argv.indexOf(k) + 1] : d);
    const today = new Date(Date.now() + 7 * 3600000).toISOString().slice(0, 10);
    const to = opt('--den', today); const from = opt('--tu', to);
    if (![from, to].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) || from > to) { console.error('--tu / --den cần YYYY-MM-DD và --tu ≤ --den'); process.exit(2); }
    const days = []; for (let d = from; d <= to; d = new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10)) days.push(d);
    // [2026-12-21 06:40 PM Johnny Chu - Chu Hoàng Anh] FL-GROW — mất ref / repo: KHÔNG ném lỗi thô, KHÔNG ghi số 0; ngày đó ghi `not_measured` + lý do, không vào lịch sử, thoát 3.
    const snap = (d) => { try { return growthSnapshot(here, opt('--ref', 'origin/main'), d); } catch (e) { return { schema: GROWTH_SCHEMA, date: d, timezone: 'Asia/Ho_Chi_Minh', repo: REPO, status: 'not_measured', unreadable: true, reason: String(e.message).slice(0, 200) }; } };
    const snapshots = days.map(snap);
    const unreadable = snapshots.filter((x) => x.unreadable);
    console.log(flag('--json') ? JSON.stringify(snapshots, null, 2) : growthMarkdown(snapshots));
    if (flag('--ghi-lich-su')) console.error(`lịch sử: thêm ${appendHistory(path.join(here, 'docs/trust/failure-ledger-growth.jsonl'), snapshots.filter((x) => !x.unreadable))} bản`);
    if (unreadable.length) { console.error(`không đo được ${unreadable.length} ngày: ${unreadable[0].reason}`); process.exit(3); }
    process.exit(0);
  }
  const FILE = val('--tep', path.join(here, 'docs/LOI-DA-GAP.md')); const NO = val('--no', path.join(here, 'tools/kiem-loi-da-gap.no.json'));
  let rows = []; let ledgerOk = true;
  try { rows = parse(readFileSync(FILE, 'utf8')); } catch (e) { if (!argv.includes('--tra') && !argv.includes('--thao-tac')) throw e; ledgerOk = false; } // --tra: sổ không đọc được ⇒ unavailable, không sập
  const { errors, fixedNoTest } = check(rows);
  // catalog Trust Silk đi cùng sổ; đọc tệp khác (--tep) thì không kiểm liên kết sợi
  const CAT = path.join(here, 'docs/trust/stability-properties.json'); const catalog = existsSync(CAT) ? JSON.parse(readFileSync(CAT, 'utf8')) : null;
  if (catalog && !argv.includes('--tep')) errors.push(...badSilkRefs(rows, catalog));
  const debt = existsSync(NO) ? JSON.parse(readFileSync(NO, 'utf8')).fixedNoTest ?? [] : [];
  const fresh = fixedNoTest.filter((id) => !debt.includes(id)); const gone = debt.filter((id) => !fixedNoTest.includes(id));
  const note = flag('--json') || flag('--d0') || flag('--tra') || flag('--thao-tac') ? console.error : console.log; // FL-01 G11: --json giữ stdout là JSON thuần
  for (const e of errors) note(`LDG-1.khuon ✗ ${e}`);
  for (const id of fresh) note(`LDG-2.da-sua-chua-test ✗ MỚI ${id}: "đã sửa" mà chưa có test — Cách sửa: thêm test chặn tái phát và ghi tên tệp test ở cột Cách phòng (Phép kiểm #9)`);
  if (gone.length) note(`↓ đã có test: ${gone.join(' ')} (chạy --ghi để giảm sổ nợ)`);
  // [2026-12-03 09:08 PM Johnny Chu - Chu Hoàng Anh] TE-5 — `--json` in bản ghi tri thức; `--tim "<câu>"` tìm tất định (chỉ VERIFIED là gợi ý dùng được, còn lại là tham khảo)
  if (flag('--json') || flag('--d0') || flag('--tra') || flag('--thao-tac')) {
    // `--kho <tên>=<thư mục>` khai repo khác được phép tra; `--so-bang-chung <tên>=<sổ>` biên nhận của repo đó (lặp được)
    const pairs = (k) => argv.flatMap((a, i) => { if (a !== k) return []; const m = /^([a-z0-9-]+)=(.+)$/.exec(argv[i + 1] ?? ''); if (!m) { console.error(`${k} cần <tên repo>=<thư mục>`); process.exit(2); } return [[m[1], path.resolve(m[2])]]; });
    const repoDirs = Object.fromEntries([[REPO, here], ...pairs('--kho')]);
    const idx = indexTests(here); const resolve = resolverFor(idx, Object.fromEntries(pairs('--kho').map(([n, d]) => [n, indexTests(d)])));
    let receipts = argv.includes('--bien-nhan') ? JSON.parse(readFileSync(path.resolve(argv[argv.indexOf('--bien-nhan') + 1]), 'utf8')) : [];
    const EV = path.join(here, 'docs/trust/trust-evidence.json');
    if (existsSync(EV)) { const shaOf = (p) => (existsSync(path.join(here, p)) ? createHash('sha256').update(readFileSync(path.join(here, p))).digest('hex') : null);
      receipts = [...receiptsFromEvidence(JSON.parse(readFileSync(EV, 'utf8')), knowledge(rows, { resolve }), shaOf, (p) => (existsSync(path.join(here, p)) ? readFileSync(path.join(here, p), 'utf8') : null)), ...receipts]; }
    for (const [name, ledger] of pairs('--so-bang-chung')) {
      if (!repoDirs[name]) { console.error(`--so-bang-chung ${name}: thiếu --kho ${name}=<thư mục>`); process.exit(2); }
      receipts.push(...await receiptsFromLedger(ledger, knowledge(rows, { resolve }), name, repoDirs[name]));
    }
    // [2026-12-24 10:45 PM Johnny Chu - Chu Hoàng Anh] EXP-LOOP LL4 (ADR-0016 §8) — gói biên nhận đã lọc được commit (`docs/trust/bien-nhan/`, ghi bằng tools/cong-bo-bien-nhan.mjs)
    //   đọc MẶC ĐỊNH cho mọi repo đã khai (repo này + `--kho`); cùng bộ đọc như `--so-bang-chung`. Chưa dựng gói evidence ⇒ báo, không có biên nhận (đóng, không nới).
    const PUB = path.join(here, 'docs/trust/bien-nhan');
    if (existsSync(path.join(PUB, 'runs'))) {
      try { for (const [name, dir] of Object.entries(repoDirs)) receipts.push(...await receiptsFromLedger(PUB, knowledge(rows, { resolve }), name, dir)); }
      catch (e) { console.error(`kiem-loi-da-gap: không đọc được gói biên nhận ${path.relative(here, PUB)} (${clean(e.message, 120)}) — chạy: pnpm --filter @bizcity/testing run build:evidence`); }
    }
    const CT = path.join(here, 'docs/trust/fl-doi-chung.json'); const controls = existsSync(CT) ? JSON.parse(readFileSync(CT, 'utf8')).controls ?? [] : [];
    // [2026-12-24 02:27 PM Johnny Chu - Chu Hoàng Anh] FL-XR-CP — `<repo>:<đường dẫn>` băm trong thư mục khai bằng `--kho`; repo chưa khai ⇒ null (đối chứng thành stale, không tự coi là còn hiệu lực)
    const shaNow = (p) => { const { repo, file } = splitRef(p); const root = repo && repo !== REPO ? repoDirs[repo] : here; if (!root || escapes(file)) return null; const f = path.join(root, file); return existsSync(f) ? createHash('sha256').update(readFileSync(f)).digest('hex') : null; };
    const XN = path.join(here, 'docs/trust/xac-nhan-nguyen-nhan.json');
    const { entries: confirmations, error: confirmationFileError } = loadConfirmations(XN); // FL-07: tệp hỏng ⇒ KHÔNG ai confirmed (giữ hypothesis), báo lỗi
    const recs = knowledge(rows, { resolve, receipts, controls, shaOf: shaNow, confirmations, catalog });
    if (flag('--thao-tac')) {
      const op = argv[argv.indexOf('--thao-tac') + 1] ?? ''; const MAP = path.join(here, 'docs/trust/fl-nang-luc.json');
      let map = null; try { map = JSON.parse(readFileSync(MAP, 'utf8')); } catch { map = null; }
      let r;
      try { r = map ? discoverOperation(ledgerOk ? recs : null, map, op, { k: Number(argv[argv.indexOf('--toi-da') + 1]) || 5, available: ledgerOk }) : null; } catch (e) { console.error(e.message); process.exit(2); }
      if (!r) { console.log(JSON.stringify({ operation: op, search_status: 'unavailable', unresolved_blockers: [{ code: 'MAP_UNAVAILABLE', blocking: true, text: 'không đọc được docs/trust/fl-nang-luc.json' }], gate: { risk_sensitive: true, blocked: true, waivable: false } }, null, 2)); process.exit(2); }
      console.log(JSON.stringify(r, null, 2)); process.exit(r.gate.blocked ? 2 : 0);
    }
    if (flag('--tra')) {
      const q = argv[argv.indexOf('--tra') + 1] ?? ''; const sc = argv.includes('--pham-vi') ? argv[argv.indexOf('--pham-vi') + 1] : null;
      const r = discover(ledgerOk ? recs : null, q, { k: Number(argv[argv.indexOf('--toi-da') + 1]) || 5, scope: sc, riskSensitive: flag('--rui-ro'), available: ledgerOk });
      console.log(JSON.stringify(r, null, 2)); process.exit(r.gate.blocked ? 2 : 0);
    }
    if (flag('--d0')) {
      const git = (...a) => spawnSync('git', a, { cwd: here, encoding: 'utf8' }).stdout?.trim() ?? '';
      const meta = { baseCommit: git('rev-parse', 'HEAD'), dirtyTree: git('status', '--porcelain', '--untracked-files=no').length > 0, node: process.version, formErrors: errors.length, sources: { trustEvidence: existsSync(EV), redGreenControls: existsSync(CT), rootCauseConfirmations: existsSync(XN) }, confirmations: { ...confirmationReport(recs, confirmations), fileError: confirmationFileError } };
      console.log(JSON.stringify(d0Report(recs, meta), null, 2)); process.exit(errors.length ? 1 : 0);
    }
    console.log(JSON.stringify(recs, null, 2)); process.exit(errors.length ? 1 : 0);
  }
  // [2026-12-05 02:09 PM Johnny Chu - Chu Hoàng Anh] TE-1 đợt 8 — `--app <tên>`: phép kiểm A09 của bảng điểm Trust (thoát 1 nếu có bài học "đã sửa" mà test không còn)
  if (argv.includes('--app')) {
    const app = argv[argv.indexOf('--app') + 1] ?? '';
    if (!/^[a-z0-9-]+$/.test(app)) { console.log('Cần --app <tên-app>'); process.exit(2); }
    const resolve = resolverFor(indexTests(here));
    const res = appCoverage(rows, app, (n) => resolve(n).length === 1);
    for (const x of res.rows) console.log(`  ${x.ok ? '✓' : '✗'} ${x.id} — ${x.why}`);
    console.log(`kiem-loi-da-gap --app ${app}: ${res.rows.length} bài học · ${res.rows.length - res.bad.length} đạt · ${res.documented} đã ghi nhận (mở / đường vòng) · ${res.bad.length} hỏng — ${res.bad.length || !res.rows.length ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
    process.exit(res.bad.length || !res.rows.length ? 1 : 0);
  }
  if (flag('--silk')) { // chiều Trust Silk ⇒ bài học
    const want = /^trust\./.test(argv[argv.indexOf('--silk') + 1] ?? '') ? argv[argv.indexOf('--silk') + 1] : null;
    const ids = (catalog?.properties ?? []).map((p) => p.silk.id);
    if (want && !ids.includes(want)) { console.error(`Không có Trust Silk "${want}" — Cách sửa: chạy --silk không kèm mã để xem danh sách`); process.exit(2); }
    const recs = knowledge(rows, { catalog });
    const out = ids.filter((x) => !want || x === want).map((silk) => ({ silk, lessons: recs.filter((r) => r.silks.includes(silk)).map((r) => ({ failureId: r.failureId, status: r.status, prevention: r.prevention, tests: r.preventionTests, summary: clean(r.symptom) })) })).filter((x) => want || x.lessons.length);
    console.log(JSON.stringify(out, null, 2)); process.exit(0);
  }
  if (argv.includes('--tim')) {
    const q = argv[argv.indexOf('--tim') + 1] ?? ''; const hits = search(knowledge(rows), q).slice(0, Number(argv[argv.indexOf('--toi-da') + 1]) || 5);
    if (!hits.length) console.log(`Không có bản ghi nào khớp "${q}".`);
    for (const k of hits) {
      console.log(`${k.id} (${k.failureId}) · ${k.category} · P${k.prevention} · khai: ${k.legacyLifecycle} · học: ${k.learningState}${k.learningState === 'verified' ? '' : ' (chỉ tham khảo — chưa có biên nhận chạy)'}`);
      console.log(`  Triệu chứng: ${k.symptom.slice(0, 160)}`);
      console.log(`  Cách phòng: ${k.preventionRule.slice(0, 200)}${k.tests.length || k.checkers.length ? `\n  Bằng chứng: ${[...k.checkers, ...k.tests].join(', ')}` : ''}`);
    }
    process.exit(0);
  }
  if (!flag('--check') || flag('--bao-cao')) console.log(`\n${report(rows)}\n`);
  if (flag('--ghi')) {
    if (fresh.length && !flag('--cho-phep-tang')) { console.log('KHÔNG ghi: có dòng mới tăng nợ (thêm --cho-phep-tang nếu chủ đồng ý)'); process.exit(1); }
    writeFileSync(NO, `${JSON.stringify({ $comment: 'LOI-DA-GAP — sổ nợ: dòng "đã sửa" chưa có test (tools/kiem-loi-da-gap.mjs). CHỈ ĐƯỢC GIẢM. Sinh bằng --ghi.', fixedNoTest }, null, 2)}\n`);
    console.log(`đã ghi sổ nợ: ${fixedNoTest.length} dòng`);
  }
  const bad = errors.length + fresh.length;
  console.log(`kiem-loi-da-gap: ${rows.length} dòng · lỗi khuôn ${errors.length} · đã sửa chưa test ${fixedNoTest.length} (sổ nợ ${debt.length}, mới ${fresh.length}) — ${bad ? 'KHÔNG ĐẠT' : 'ĐẠT'}`);
  if (flag('--check') && bad) process.exit(1);
}
