// Copyright (c) 2026 Johnny Chu (Chu Hoàng Anh) / BizCity. GPL-2.0-or-later. See LICENSE.
// [2026-12-20 09:13 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD Q-ATM-2 — `bizcity phase scoreboard PHASE-nnn [--report f | --evidence dir] [--write | --check]`: đọc / ghi đĩa cho phase-board.mjs
import { appendFileSync, existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildBoard, checkBoardJson, fromLedger, fromVitest, stampOf, withoutHistory } from './phase-board.mjs';

export class BoardError extends Error { constructor(code, message, remedy, usage = false) { super(message); Object.assign(this, { code, remedy, usage }); } }
const fail = (code, message, remedy, usage) => { throw new BoardError(code, message, remedy, usage); };
const text = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
const json = (p, what) => { try { return JSON.parse(readFileSync(p, 'utf8')); } catch (e) { return fail('PHASE_BOARD_INPUT', `${what}: ${e.message}`, 'fix or regenerate that file'); } };

function phaseDir(root, phase) {
  const all = path.join(root, 'docs', 'phases');
  const name = existsSync(all) ? readdirSync(all).find((d) => d === phase || d.startsWith(`${phase}-`)) : null;
  return name ? path.join(all, name) : fail('PHASE_NOT_FOUND', `no folder for ${phase} in docs/phases`, 'run at the repository root, or pass --dir <repository>', true);
}
/** open-ketoan đặt số trước tên tệp (40- / 50-), lõi thì không: theo checklist nào đang có. */
const NAMES = [['CHECKLIST.md', 'SCOREBOARD.md'], ['40-MASTER-CHECKLIST.md', '50-SCOREBOARD.md']];
const namesIn = (dir) => NAMES.find(([c]) => existsSync(path.join(dir, c))) ?? fail('PHASE_BOARD_INPUT', `${path.basename(dir)} has no CHECKLIST.md or 40-MASTER-CHECKLIST.md`, 'the steps of a phase live in its checklist');

// [2026-12-20 09:24 AM Johnny Chu - Chu Hoàng Anh] PHASE-SCOREBOARD — đọc thẳng exports: gói chỉ khai điều kiện `import` nên require.resolve không bao giờ thấy
const WORKSPACES = ['.', 'packages/platform', 'packages/cli', 'packages/testing', 'apps/api'];
const testingDirs = (root) => [path.join(root, 'packages', 'testing'), ...WORKSPACES.map((w) => path.join(root, w, 'node_modules', '@bizcity', 'testing'))];
async function evidenceApi(root) {
  for (const dir of testingDirs(root)) {
    const pkg = path.join(dir, 'package.json');
    const entry = existsSync(pkg) ? json(pkg, '@bizcity/testing package.json').exports?.['./evidence']?.import : null;
    if (entry && existsSync(path.join(dir, entry))) return import(pathToFileURL(path.join(dir, entry)).href);
  }
  return fail('PHASE_BOARD_EVIDENCE', '@bizcity/testing is not installed here, so the ledger cannot be verified', 'install @bizcity/testing (and build it in the open-silk repository), or use --report', true);
}
/** Các lượt bizcity-test dùng được: cây sạch, bằng chứng còn nguyên cả cha lẫn con; mới nhất trước. Lượt bị loại được đếm kèm lý do. */
function ledgerRuns(E, ledger) {
  const runs = []; const rejected = [];
  for (const { manifest: m } of E.listRuns(ledger)) {
    if (m?.runner !== 'bizcity-test') continue;
    const dir = (id, ...rest) => path.join(E.runDir(ledger, id), ...rest);
    const reject = (reason) => rejected.push({ run_id: m.run_id, reason });
    const aggregate = text(dir(m.run_id, 'artifacts', 'aggregate.json'));
    if (m.source?.dirty !== false || !m.source.commit) { reject('not a clean commit'); continue; }
    const sound = (id) => E.verifyRun(ledger, id).problems.every((p) => p.level === 'warn');
    if (!aggregate || !sound(m.run_id)) { reject('evidence does not verify'); continue; }
    // mẻ dùng lại (reused_from) không chạy trong lượt này ⇒ không phải kết quả của lượt
    const ran = JSON.parse(aggregate).batches.filter((b) => !b.reused_from && b.run_id);
    if (!ran.every((b) => sound(b.run_id))) { reject('a batch does not verify'); continue; }
    runs.push({
      run_id: m.run_id, commit: m.source.commit, at: stampOf(new Date(m.started_at)), order: Date.parse(m.started_at),
      files: ran.flatMap((b) => (b.files ?? []).map((f) => ({ path: f.file, failed: f.failed, passed: f.passed, notRun: f.notRun, log: () => text(dir(b.run_id, 'artifacts', 'output.log')) }))),
    });
  }
  return { runs: runs.sort((a, b) => b.order - a.order), rejected };
}

async function freshResults(D, flags, cwd, root) {
  if (flags.report && flags.evidence) fail('CLI_USAGE', 'pass --report or --evidence, not both', USAGE, true);
  if (flags.report) {
    const p = path.resolve(cwd, flags.report); const report = json(p, '--report');
    const ranAt = stampOf(report.startTime ? new Date(report.startTime) : statSync(p).mtime);
    return { fresh: fromVitest(D, report, { name: path.basename(p), at: ranAt }), ranAt, rejected: [] };
  }
  if (!flags.evidence) return { fresh: {}, ranAt: null, rejected: [] };
  const ledger = path.resolve(cwd, flags.evidence);
  if (!existsSync(path.join(ledger, 'runs'))) fail('PHASE_BOARD_INPUT', `${flags.evidence} is not a ledger (no runs/ folder)`, 'pass the folder given to bizcity-test --root', true);
  const { runs, rejected } = ledgerRuns(await evidenceApi(root), ledger);
  const fresh = fromLedger(D, runs);
  const ats = new Set(Object.values(fresh).map((x) => x.luc));
  return { fresh, ranAt: runs.find((r) => ats.has(r.at))?.at ?? null, rejected };
}

export const USAGE = 'bizcity phase scoreboard PHASE-nnn [--report <vitest json> | --evidence <ledger folder>] [--write | --check] [--dir <repository>]';
const rowsOf = (p) => (text(p) ?? '').split(/\r?\n/).filter(Boolean).map((l, i) => { try { return JSON.parse(l); } catch { return fail('PHASE_BOARD_INPUT', `${path.basename(p)} line ${i + 1} is not JSON`, 'restore the file from git'); } });

function checkUsage(pos, flags) {
  if (pos.length !== 1 || !/^PHASE-\d{3}$/.test(pos[0])) fail('CLI_USAGE', 'phase scoreboard needs one phase (PHASE-nnn)', USAGE, true);
  if (flags.check && (flags.write || flags.report || flags.evidence)) fail('CLI_USAGE', '--check compares committed files only: no --write, --report or --evidence', USAGE, true);
}
/** scoreboard.json của phase, đã kiểm dạng. */
function mapOf(dir) {
  const map = path.join(dir, 'scoreboard.json');
  if (!existsSync(map)) fail('PHASE_BOARD_INPUT', `${path.basename(dir)}/scoreboard.json does not exist`, 'map the acceptance cases to tests first: docs/phases/SCOREBOARD-PHASE.md §3');
  const D = json(map, 'scoreboard.json');
  try { checkBoardJson(D); } catch (e) { fail('PHASE_BOARD_INPUT', e.message, 'docs/phases/SCOREBOARD-PHASE.md §3'); }
  return D;
}
/** --check ném khi bảng cũ; --write ghi bảng + lịch sử; không cờ ⇒ không đụng tệp. */
function applyBoard(out, flags, { file, rel, historyFile }) {
  if (flags.check) {
    if (withoutHistory(text(file)) !== withoutHistory(out.md)) fail('PHASE_BOARD_STALE', `${rel} is older than its data`, `bizcity phase scoreboard ${out.summary.phase} --write`);
    return 'up to date';
  }
  if (!flags.write) return 'report only (add --write)';
  writeFileSync(file, out.md);
  if (!out.line) return 'written, history unchanged';
  appendFileSync(historyFile, `${JSON.stringify(out.line)}\n`);
  return 'written, history +1';
}

/** Bảng điểm của một phase. --write ghi bảng + lịch sử; --check ném lỗi khi bảng cũ hơn dữ liệu; không cờ ⇒ chỉ báo cáo. */
export async function phaseBoard(pos, flags, cwd) {
  checkUsage(pos, flags);
  const phase = pos[0];
  const root = path.resolve(cwd, typeof flags.dir === 'string' ? flags.dir : '.');
  const dir = phaseDir(root, phase);
  const D = mapOf(dir);
  const [checklist, board] = namesIn(dir);
  const historyFile = path.join(dir, 'scoreboard-lich-su.jsonl'); const file = path.join(dir, board);
  const { fresh, ranAt, rejected } = await freshResults(D, flags, cwd, root);
  const out = buildBoard({ phase, D, checklist: text(path.join(dir, checklist)), history: rowsOf(historyFile), fresh, ranAt, hasFile: (p) => existsSync(path.join(root, p)), now: stampOf(new Date()) });
  const rel = path.relative(root, file).replaceAll('\\', '/');
  return { ...out.summary, file: rel, action: applyBoard(out, flags, { file, rel, historyFile }), results: Object.keys(fresh).length, rejected };
}
export const renderBoard = (r) => [`${r.phase} · score ${r.score}/100${r.done ? ' · complete' : ''} · cases ${r.cases.dat} pass, ${r.cases.do} red, ${r.cases.chua} not run · steps ${r.steps.done}/${r.steps.total}`,
  ...r.rejected.map((x) => `  not used ${x.run_id}: ${x.reason}`), `${r.file}: ${r.action}`].join('\n');
