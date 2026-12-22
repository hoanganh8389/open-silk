#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-22 09:05 PM Johnny Chu - Chu Hoàng Anh] DONG-GOP (việc 4 của chủ 2026-12-21: đo PR thật sự góp tri thức, kế thừa bài học, chặn lỗi cũ) —
//   chỉ ĐỌC git của một repo; mỗi PR đã merge (commit gộp trên nhánh chính) chấm theo BẰNG CHỨNG trong diff của chính PR đó, không theo lời mô tả:
//   · góp     — PR thêm dòng L-xx MỚI vào sổ lỗi (docs/LOI-DA-GAP.md của repo; mã chưa có ở commit cha)
//   · kế thừa — dòng thêm vào mã / test / tài liệu (trừ sổ lỗi, CHANGELOG, CLAIMS, tệp sinh ở docs/trust, docs/scoreboard) nhắc một bài học ĐÃ CÓ trước PR
//   · chặn    — PR thêm / sửa một tệp test mà sổ lỗi (bản sau PR) ghi là chốt chặn của một dòng L-xx
//   PR có ít nhất một loại = "đóng góp thật". Repo khác (open-ketoan, open-cake) không có sổ riêng: đưa sổ lõi bằng --so, mã đọc theo dạng
//   `open-silk L-xx` (bắt buộc ghi nguồn); "đã có trước PR" khi đó so với sổ đưa vào (chỉ biết bản hiện tại — ghi rõ ở báo cáo). Chốt chặn xuyên repo chỉ khớp
//   `<tên repo>:<đường dẫn>` trong sổ (tên tệp trần là của lõi); khai tên repo bằng --ten.
// Dùng: node tools/do-dong-gop.mjs [--repo <thư mục>] [--ref origin/main] [--tu 2026-12-01] [--den 2026-12-31]
//                                  [--so <LOI-DA-GAP.md>] [--ten open-ketoan] [--json] [--chi-dong-gop]
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse } from './kiem-loi-da-gap.mjs';

const CORE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SO = 'docs/LOI-DA-GAP.md';
const BO_QUA = /^(docs\/LOI-DA-GAP\.md|CHANGELOG\.md|docs\/phases\/CLAIMS\.md|docs\/trust\/|docs\/scoreboard\/)|\.jsonl$/;
const MA = /(?<![\w-])L-(\d{1,4})(?!\d)/g;
// Repo khác dùng sổ của lõi (FL-XR): mã phải ghi rõ nguồn, vì số L-xx của nơi khác hoặc số cũ đã đổi trùng số lõi.
const MA_NGOAI = /open-silk[: ]L-(\d{1,4})(?!\d)/g;
const TEST = /\.(?:test|spec)\.(?:mjs|tsx?)$/;
// Test hay tự dựng dòng sổ giả để kiểm máy kiểm: trong test chỉ tính mã ở chú thích / tên test; mọi nơi bỏ ô bảng `| L-xx |`.
const NHAC_TEST = /^\s*(?:\/\/|\*|\/\*)|\b(?:test|it|describe)(?:\.\w+)?\(\s*['"`]/;
const O_BANG = /\|\s*L-\d+\s*\|/;
// Cùng hậu tố bằng chứng với kiem-loi-da-gap (test / model / self-check / vector), có thể có tiền tố repo.
const REF = /(?:(?:open|opensilk|bizcity)-[a-z0-9-]+:)?(?:[\w.@-]+\/)*[\w.-]+(?:\.(?:test|spec)\.(?:mjs|tsx?)|\.model\.mjs|\.selfcheck\.js|\.vectors?\.json)(?![\w.-])/g;

const git = (repo, ...a) => execFileSync('git', ['-C', repo, ...a], { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'pipe'] });
const gitOk = (repo, ...a) => { try { return git(repo, ...a); } catch { return null; } };

/** Dòng L-xx ⇒ { ids, chot: Map<tên tệp | repo:đường, Set<mã>> }. */
export function docSo(md) {
  const rows = md ? parse(md) : [];
  const chot = new Map();
  for (const r of rows) for (const ref of new Set(r.text.match(REF) ?? [])) {
    const k = ref.includes(':') ? ref : ref.split('/').pop();
    if (!chot.has(k)) chot.set(k, new Set());
    chot.get(k).add(r.id);
  }
  return { ids: new Set(rows.map((r) => r.id)), chot };
}

/** Diff một PR ⇒ { tep: [{ path, them: string[] }] } (chỉ dòng thêm). */
export function docDiff(text) {
  const tep = []; let cur = null;
  for (const line of text.split('\n')) {
    if (line.startsWith('diff --git ')) { cur = null; continue; }
    if (line.startsWith('+++ ')) { const p = line.slice(4).trim(); cur = p === '/dev/null' ? null : { path: p.replace(/^b\//, ''), them: [] }; if (cur) tep.push(cur); continue; }
    if (cur && line.startsWith('+')) cur.them.push(line.slice(1));
  }
  return tep;
}

/** Chấm một PR từ diff + sổ trước / sau. `ten` = tên repo (để khớp chốt chặn xuyên repo). */
export function cham(tep, truoc, sau, ten = 'open-silk', ngoai = false) {
  const ma = ngoai ? MA_NGOAI : MA;
  const gop = new Set(), keThua = new Set(), chan = new Set();
  for (const f of tep) {
    if (f.path === SO) {
      for (const l of f.them) { const m = /^\| (L-\d+)/.exec(l); if (m && !truoc.ids.has(m[1])) gop.add(m[1]); }
      continue;
    }
    if (!BO_QUA.test(f.path)) for (const l of f.them.filter((x) => !O_BANG.test(x) && (!TEST.test(f.path) || NHAC_TEST.test(x)))) for (const m of l.matchAll(ma)) { const id = `L-${m[1]}`; if (truoc.ids.has(id) && !gop.has(id)) keThua.add(id); }
    if (TEST.test(f.path)) for (const k of ngoai ? [`${ten}:${f.path}`] : [f.path.split('/').pop(), `${ten}:${f.path}`]) for (const id of sau.chot.get(k) ?? []) if (truoc.ids.has(id)) chan.add(id); // lỗi CŨ: đã có trước PR
  }
  const s = (x) => [...x].sort((a, b) => +a.slice(2) - +b.slice(2));
  return { gop: s(gop), keThua: s(keThua), chan: s(chan), dongGop: gop.size + keThua.size + chan.size > 0 };
}

/** Mọi PR đã merge trên `ref` trong khoảng ngày. */
export function doRepo({ repo = CORE, ref = 'origin/main', tu, den, so, ten } = {}) {
  ten ??= path.basename(path.resolve(repo));
  const soNgoai = so ? docSo(readFileSync(so, 'utf8')) : null;
  const args = ['log', '--first-parent', '--merges', '--date=short', '--format=%H%x09%ad%x09%an%x09%s', ref];
  if (tu) args.push(`--since=${tu}T00:00:00`); if (den) args.push(`--until=${den}T23:59:59`);
  const out = [], cache = new Map(); // nhánh chính đi thẳng: sổ SAU PR này là sổ TRƯỚC PR kế tiếp
  for (const dong of git(repo, ...args).split('\n').filter(Boolean)) {
    const [sha, ngay, tacGia, tieuDe] = dong.split('\t');
    const pr = /#(\d+)/.exec(tieuDe)?.[1] ?? null;
    const doc = (rev) => soNgoai ?? (cache.get(rev) ?? cache.set(rev, docSo(gitOk(repo, 'show', `${rev}:${SO}`))).get(rev));
    const cha = git(repo, 'rev-parse', `${sha}^1`).trim(), tep = docDiff(git(repo, 'diff', '--unified=0', '--no-color', '--no-renames', cha, sha));
    const ten1 = (gitOk(repo, 'log', '-1', '--format=%b', sha) ?? '').split('\n').find((x) => x.trim()) ?? tieuDe;
    out.push({ sha: sha.slice(0, 10), ngay, tacGia, pr: pr && +pr, tieuDe: ten1.trim(), ...cham(tep, doc(cha), doc(sha), ten, !!soNgoai) });
  }
  return { repo: ten, ref, commit: git(repo, 'rev-parse', '--short=10', ref).trim(), tu: tu ?? null, den: den ?? null, soNgoai: !!so, pr: out };
}

export function tomTat(r) {
  const n = r.pr.length, d = r.pr.filter((x) => x.dongGop).length, dem = (k) => r.pr.filter((x) => x[k].length).length;
  return { pr: n, dongGop: d, tyLe: n ? Math.round(1000 * d / n) / 10 : 0, gop: dem('gop'), keThua: dem('keThua'), chan: dem('chan'),
    baiHocMoi: new Set(r.pr.flatMap((x) => x.gop)).size, baiHocKeThua: new Set(r.pr.flatMap((x) => x.keThua)).size, loiCuDuocChan: new Set(r.pr.flatMap((x) => x.chan)).size };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(k); return i < 0 ? undefined : a[i + 1]; };
  const repo = arg('--repo') ?? CORE;
  if (!existsSync(path.join(repo, '.git')) && !gitOk(repo, 'rev-parse', '--git-dir')) { console.error(`do-dong-gop: ${repo} không phải repo git`); process.exit(2); }
  const r = doRepo({ repo, ref: arg('--ref') ?? 'origin/main', tu: arg('--tu'), den: arg('--den'), so: arg('--so'), ten: arg('--ten') });
  const t = tomTat(r);
  if (a.includes('--json')) { console.log(JSON.stringify({ ...r, tomTat: t }, null, 2)); process.exit(0); }
  const ds = a.includes('--chi-dong-gop') ? r.pr.filter((x) => x.dongGop) : r.pr;
  console.log(`Đóng góp · ${r.repo} @ ${r.commit} (${r.ref})${r.tu || r.den ? ` · ${r.tu ?? '…'} → ${r.den ?? '…'}` : ''}${r.soNgoai ? ' · sổ đưa vào (bản hiện tại)' : ''}`);
  console.log('| PR | Ngày | Góp | Kế thừa | Chặn lỗi cũ | Tiêu đề |\n|---|---|---|---|---|---|');
  for (const x of ds) console.log(`| ${x.pr ? '#' + x.pr : x.sha} | ${x.ngay} | ${x.gop.join(' ') || '—'} | ${x.keThua.join(' ') || '—'} | ${x.chan.join(' ') || '—'} | ${x.tieuDe.slice(0, 80).replace(/\|/g, '\\|')} |`);
  console.log(`\n${t.pr} PR · ${t.dongGop} đóng góp thật (${String(t.tyLe).replace('.', ',')} %) · góp ${t.gop} PR / ${t.baiHocMoi} bài học mới · kế thừa ${t.keThua} PR / ${t.baiHocKeThua} bài học · chặn ${t.chan} PR / ${t.loiCuDuocChan} lỗi cũ`);
}
