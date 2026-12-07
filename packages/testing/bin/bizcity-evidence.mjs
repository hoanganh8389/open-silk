#!/usr/bin/env node
// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-07 Johnny Chu - Chu Hoàng Anh] EL-P2 (ADR-0016 D3, D5) — CLI của Sổ bằng chứng kiểm chứng (@bizcity/testing/evidence). Không runner mới:
//   `run` bọc lệnh có sẵn và ghi một lượt; các lệnh còn lại đọc / kiểm / dựng lại / dọn sổ cục bộ .bizcity/evidence (gitignore).
//   bizcity-evidence run [--kind test] [--scope full|partial] [--name N] [--filter F] [--timeout MS] [--retry-of ID] [--parent ID] [--fl L-123] [--report auto|require|off] [--report-file JUNIT] [--repo R] -- <lệnh…>
//   bizcity-evidence list [--json] · verify [ID|--all] [--json] · rebuild · latest --kind K [--scope full|partial] [--name N] [--json]
//   bizcity-evidence gc --older-than-days N [--dry-run] · pin ID [--reason R] · import <thư mục lượt>
//   Thư mục sổ: --dir > $BIZCITY_EVIDENCE_DIR > <gốc git>/.bizcity/evidence.
//   Mã thoát của `run`: lệnh gốc khác 0 ⇒ giữ nguyên; lệnh thoát 0 mà lượt không PASS ⇒ 1; ghi bằng chứng hỏng ⇒ mã lệnh gốc hoặc 70.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EvidenceError, gc, importRun, latestRun, listRuns, pinRun, readHistory, rebuildHistory, recordCommand, verifyRun,
} from '../dist/evidence/index.js';

const PKG = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8'));
const argv = process.argv.slice(2);
const dd = argv.indexOf('--');
const head = dd === -1 ? argv : argv.slice(0, dd);
const tail = dd === -1 ? [] : argv.slice(dd + 1);
const [cmd, ...rest] = head;
const flag = (n) => rest.includes(`--${n}`);
const opt = (n) => { const i = rest.indexOf(`--${n}`); return i === -1 ? undefined : rest[i + 1]; };
const positional = rest.filter((a, i) => !a.startsWith('--') && !(i > 0 && rest[i - 1].startsWith('--') && !['--json', '--all', '--dry-run'].includes(rest[i - 1])));
const git = (args) => { const r = spawnSync('git', args, { encoding: 'utf8', windowsHide: true }); return r.status === 0 ? r.stdout.trim() : null; };
const gitRoot = git(['rev-parse', '--show-toplevel']);
const root = path.resolve(opt('dir') ?? process.env.BIZCITY_EVIDENCE_DIR ?? path.join(gitRoot ?? process.cwd(), '.bizcity', 'evidence'));
const out = (o) => console.log(JSON.stringify(o, null, 2));
const fail = (msg, code = 2) => { console.error(`bizcity-evidence: ${msg}`); process.exit(code); };

function repoName() {
  if (opt('repo')) return opt('repo');
  const url = git(['remote', 'get-url', 'origin']);
  const cand = (url ? url.replace(/\.git$/, '').split(/[/:]/).pop() : path.basename(gitRoot ?? process.cwd())).toLowerCase();
  return /^[a-z][a-z0-9-]{1,49}$/.test(cand) ? cand : 'unknown-repo';
}

async function run() {
  if (!tail.length) fail('thiếu lệnh sau `--`');
  const ac = new AbortController();
  const onSig = () => ac.abort();
  process.on('SIGINT', onSig); process.on('SIGTERM', onSig);
  const fl = opt('fl');
  const res = await recordCommand({
    argv: tail, root, repo: repoName(), kind: opt('kind') ?? 'test',
    scope: { mode: opt('scope') ?? 'full', ...(opt('name') ? { name: opt('name') } : {}), ...(opt('filter') ? { filter: opt('filter') } : {}) },
    ...(opt('report') ? { report: opt('report') } : {}), ...(opt('report-file') ? { reportFile: opt('report-file') } : {}), ...(opt('timeout') ? { timeoutMs: Number(opt('timeout')) } : {}),
    ...(opt('retry-of') ? { retryOf: opt('retry-of') } : {}), ...(opt('parent') ? { parentRunId: opt('parent') } : {}), ...(fl ? { failureRefs: fl.split(',') } : {}),
    toolVersion: PKG.version, coreVersion: PKG.version, signal: ac.signal,
  });
  const where = path.relative(process.cwd(), path.join(root, 'runs', res.run_id)) || '.';
  const why = res.reason ? ` (${res.reason.code}${res.reason.message ? `: ${res.reason.message}` : ''})` : '';
  const cnt = res.counts ? ` · ca ${res.counts.passed}/${res.counts.total} đạt, ${res.counts.failed} hỏng, ${res.counts.skipped} bỏ qua, ${res.counts.todo} todo, ${res.counts.cancelled} huỷ` : '';
  if (res.evidenceError) {
    console.error(`bằng chứng: KHÔNG GHI ĐƯỢC lượt ${res.run_id} — ${res.evidenceError}. Lệnh gốc: ${res.status}${why}`);
    process.exit(res.exitCode ? res.exitCode : 70);
  }
  console.error(`bằng chứng: ${res.run_id} ${res.status}${why}${cnt} — ${where}`);
  if (res.historyWarning) console.error(`bằng chứng: chỉ mục history.jsonl chưa cập nhật (${res.historyWarning}) — chạy \`bizcity-evidence rebuild\`; manifest đã chốt`);
  if (res.status === 'ABORTED') process.exit(130);
  if (res.exitCode !== null && res.exitCode !== 0) process.exit(res.exitCode);
  process.exit(res.status === 'PASS' ? 0 : 1);
}

try {
  switch (cmd) {
    case 'run': await run(); break;
    case 'list': {
      const runs = listRuns(root).map(({ manifest, ...r }) => ({ ...r, ...(manifest ? { kind: manifest.kind, scope: manifest.scope, started_at: manifest.started_at, commit: manifest.source?.commit ?? null } : {}) }));
      if (flag('json')) out(runs); else for (const r of runs) console.log(`${r.run_id}  ${r.status.padEnd(8)} ${r.state === 'COMMITTED' ? `${r.kind}/${r.scope?.mode}${r.scope?.name ? `:${r.scope.name}` : ''}` : r.problem ?? r.state}`);
      break;
    }
    case 'verify': {
      const ids = flag('all') || !positional[0] ? listRuns(root).map((r) => r.run_id) : [positional[0]];
      const res = ids.map((id) => ({ run_id: id, ...verifyRun(root, id) }));
      const { broken } = readHistory(root);
      if (flag('json')) out({ runs: res, history_broken_lines: broken });
      else {
        for (const r of res) console.log(`${r.ok ? (r.complete ? 'ĐẠT ' : 'ĐẠT*') : 'LỖI '} ${r.run_id}${r.problems.length ? ` — ${r.problems.map((p) => `${p.code}: ${p.message}`).join('; ')}` : ''}`);
        if (broken) console.log(`history.jsonl: ${broken} dòng hỏng — chạy \`bizcity-evidence rebuild\``);
        console.log(`verify: ${res.length} lượt · lỗi ${res.filter((r) => !r.ok).length} · thiếu artifact ${res.filter((r) => !r.complete).length} — ${res.every((r) => r.ok) ? 'ĐẠT' : 'KHÔNG ĐẠT'}`);
      }
      process.exit(res.every((r) => r.ok) ? 0 : 1);
    }
    case 'rebuild': console.log(`rebuild: history.jsonl dựng lại từ ${rebuildHistory(root)} manifest`); break;
    case 'latest': {
      if (!opt('kind')) fail('thiếu --kind');
      const m = latestRun(root, { kind: opt('kind'), mode: opt('scope') ?? 'full', ...(opt('name') ? { name: opt('name') } : {}) });
      if (!m) { console.error('không có lượt nào khớp'); process.exit(1); }
      if (flag('json')) out(m); else console.log(`${m.run_id} ${m.status} ${m.kind}/${m.scope.mode}${m.scope.name ? `:${m.scope.name}` : ''} commit ${m.source?.commit?.slice(0, 12) ?? '?'}`);
      break;
    }
    case 'gc': {
      const days = Number(opt('older-than-days'));
      if (!Number.isFinite(days)) fail('thiếu --older-than-days N');
      const r = gc(root, { olderThanDays: days, dryRun: flag('dry-run') });
      for (const x of r) console.log(`${x.removed ? 'đã xoá' : 'sẽ xoá'} artifacts/ của ${x.run_id} (${x.bytes} byte)`);
      console.log(`gc${flag('dry-run') ? ' --dry-run' : ''}: ${r.length} lượt, ${r.reduce((s, x) => s + x.bytes, 0)} byte; manifest + chỉ mục giữ nguyên; lượt ghim không đụng`);
      break;
    }
    case 'pin': if (!positional[0]) fail('thiếu ID'); pinRun(root, positional[0], opt('reason') ?? 'pinned'); console.log(`đã ghim ${positional[0]}`); break;
    case 'import': {
      if (!positional[0]) fail('thiếu thư mục lượt');
      const r = importRun(root, path.resolve(positional[0]));
      console.log(r.imported ? `đã nhập ${r.run_id}` : `${r.run_id} đã có, cùng băm — không làm gì`);
      break;
    }
    default: fail(`lệnh không biết: ${cmd ?? '(trống)'} — run | list | verify | rebuild | latest | gc | pin | import`);
  }
} catch (e) {
  if (e instanceof EvidenceError) fail(e.message, 1);
  throw e;
}
